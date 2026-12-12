import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeText, foldLine, formatLocal, firstDateInMonth, buildReminderEvents, buildCalendar, buildReminderCalendar, defaultReminderOptions } from '../js/ics.js';
import { defaultSchedule } from '../js/schedule.js';

const today = '2026-12-12'; // 토요일
const now = new Date('2026-12-12T03:00:00Z');
const byteLen = (s) => new TextEncoder().encode(s).length;

function unfold(ics) {
  return ics.replace(/\r\n /g, '');
}
function eventsOf(ics) {
  return unfold(ics).split('BEGIN:VEVENT').slice(1).map((b) => b.split('END:VEVENT')[0]);
}
const field = (block, name) => {
  const m = new RegExp(`^${name}[:;](.*)$`, 'm').exec(block);
  return m && m[1].replace(/\r$/, '');
};

test('텍스트 이스케이프', () => {
  assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('75바이트 줄 접기: 한글을 자르지 않고 CRLF+공백으로 잇는다', () => {
  const long = 'DESCRIPTION:' + '물을 마셔요 '.repeat(20);
  const folded = foldLine(long);
  const parts = folded.split('\r\n');
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(byteLen(p) <= 75, `${byteLen(p)} bytes`);
  parts.slice(1).forEach((p) => assert.ok(p.startsWith(' ')));
  assert.equal(folded.replace(/\r\n /g, ''), long);
  assert.equal(foldLine('SHORT:abc'), 'SHORT:abc');
});

test('현지 시각 포맷', () => {
  assert.equal(formatLocal('2026-01-05', '11:30'), '20260105T113000');
});

test('달별 첫 날짜 계산', () => {
  assert.equal(firstDateInMonth(today, 12), '2026-12-12');
  assert.equal(firstDateInMonth(today, 1), '2027-01-01');
  assert.equal(firstDateInMonth(today, 2), '2027-02-01');
  assert.equal(firstDateInMonth(today, 11), '2027-11-01');
  // 평일만: 12/12(토) -> 12/14(월), 2027-05-01(토) -> 05-03(월)
  assert.equal(firstDateInMonth(today, 12, [1, 2, 3, 4, 5]), '2026-12-14');
  assert.equal(firstDateInMonth(today, 5, [1, 2, 3, 4, 5]), '2027-05-03');
  // 이번 달에 남은 평일이 없으면 내년 같은 달
  assert.equal(firstDateInMonth('2026-10-31', 10, [1, 2, 3, 4, 5]), '2027-10-01');
});

test('기본 일정으로 만든 알림 목록', () => {
  const evs = buildReminderEvents(defaultSchedule(), defaultReminderOptions(), { today });
  const uids = evs.map((e) => e.uid);
  assert.equal(new Set(uids).size, uids.length, 'UID 중복 없음');
  // 아침 1 + 점심 12 + 저녁 1 + 물 6 + 취침 1
  assert.equal(evs.length, 21);
  const lunch = evs.filter((e) => e.uid.startsWith('diet-lunch-'));
  assert.equal(lunch.length, 12);
  for (const e of lunch) {
    const m = Number(/m(\d\d)@/.exec(e.uid)[1]);
    assert.equal(e.time, m % 2 === 1 ? '11:30' : '12:00', `${m}월`);
    assert.equal(e.rrule, `FREQ=DAILY;BYMONTH=${m}`);
    assert.equal(Number(e.date.slice(5, 7)), m);
  }
  const bed = evs.find((e) => e.uid.startsWith('diet-bed'));
  assert.equal(bed.time, '23:30', '취침 24:00의 30분 전');
  assert.equal(evs.find((e) => e.uid.startsWith('diet-dinner')).time, '19:00');
  assert.equal(evs.find((e) => e.uid.startsWith('diet-breakfast')).time, '07:30');
});

test('달별 점심 시간을 바꾸면 그 달 알림에 반영된다', () => {
  const sc = defaultSchedule();
  sc.lunchByMonth[2] = '12:40'; // 3월
  const evs = buildReminderEvents(sc, defaultReminderOptions(), { today });
  assert.equal(evs.find((e) => e.uid === 'diet-lunch-m03@diet-app.local').time, '12:40');
  assert.equal(evs.find((e) => e.uid === 'diet-lunch-m01@diet-app.local').time, '11:30');
});

test('점심을 회사 가는 요일에만', () => {
  const opts = { ...defaultReminderOptions(), lunchWorkdaysOnly: true };
  const evs = buildReminderEvents(defaultSchedule(), opts, { today });
  const dec = evs.find((e) => e.uid === 'diet-lunch-m12@diet-app.local');
  assert.equal(dec.rrule, 'FREQ=DAILY;BYMONTH=12;BYDAY=MO,TU,WE,TH,FR');
  assert.equal(dec.date, '2026-12-14');
});

test('끈 알림은 빠진다', () => {
  const opts = { ...defaultReminderOptions(), water: false, lunch: false };
  const evs = buildReminderEvents(defaultSchedule(), opts, { today });
  assert.equal(evs.length, 3);
});

test('.ics 전체 형식', () => {
  const ics = buildReminderCalendar(defaultSchedule(), { ...defaultReminderOptions(), alarmBefore: 10 }, { today, now, budgets: { breakfast: 450, lunch: 630, dinner: 540 }, waterGoalMl: 2400 });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), '줄바꿈은 모두 CRLF');
  for (const line of ics.split('\r\n')) assert.ok(byteLen(line) <= 75, line);
  const flat = unfold(ics);
  assert.match(flat, /BEGIN:VTIMEZONE\r\nTZID:Asia\/Seoul/);
  assert.match(flat, /TZOFFSETTO:\+0900/);

  const evs = eventsOf(ics);
  assert.equal(evs.length, 21);
  assert.equal((flat.match(/BEGIN:VEVENT/g) || []).length, (flat.match(/END:VEVENT/g) || []).length);
  assert.equal((flat.match(/BEGIN:VALARM/g) || []).length, 21);
  for (const ev of evs) {
    assert.ok(field(ev, 'UID'));
    assert.match(field(ev, 'DTSTART'), /^TZID=Asia\/Seoul:\d{8}T\d{6}$/);
    assert.equal(field(ev, 'DTSTAMP'), '20261212T030000Z');
    assert.ok(field(ev, 'RRULE').startsWith('FREQ=DAILY'));
    assert.equal(field(ev, 'TRIGGER'), '-PT10M');
    assert.equal(field(ev, 'ACTION'), 'DISPLAY');
  }
  const jan = evs.find((e) => field(e, 'UID') === 'diet-lunch-m01@diet-app.local');
  assert.equal(field(jan, 'DTSTART'), 'TZID=Asia/Seoul:20270101T113000');
  assert.equal(field(jan, 'RRULE'), 'FREQ=DAILY;BYMONTH=1');
  const feb = evs.find((e) => field(e, 'UID') === 'diet-lunch-m02@diet-app.local');
  assert.equal(field(feb, 'DTSTART'), 'TZID=Asia/Seoul:20270201T120000');
  assert.match(flat, /권장 약 630kcal/);
  assert.match(flat, /이번에 약 400ml/);
});

test('다시 만들어도 UID는 같다 (중복 등록 방지)', () => {
  const a = buildReminderCalendar(defaultSchedule(), defaultReminderOptions(), { today, now });
  const b = buildReminderCalendar(defaultSchedule(), defaultReminderOptions(), { today: '2027-03-02', now: new Date('2027-03-02T00:00:00Z') });
  const uids = (s) => eventsOf(s).map((e) => field(e, 'UID')).sort();
  assert.deepEqual(uids(a), uids(b));
  const seq = (s) => Number(field(eventsOf(s)[0], 'SEQUENCE'));
  assert.ok(seq(b) > seq(a), '나중에 만든 파일의 SEQUENCE가 더 크다');
});

test('알림 0분 전은 PT0M', () => {
  const ics = buildCalendar([{ uid: 'x@y', summary: 'a', date: today, time: '07:00', rrule: 'FREQ=DAILY' }], { now });
  assert.match(ics, /TRIGGER:PT0M/);
});
