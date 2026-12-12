// 식사·물·취침 알림을 iCalendar(.ics) 파일로 만든다. (RFC 5545)
// - 시간대: Asia/Seoul (VTIMEZONE 포함)
// - 반복: RRULE, 알림: VALARM
// - UID 고정: 같은 알림을 다시 가져와도 새 일정이 아니라 기존 일정 갱신으로 처리되게 한다.

import { addDays, parseDateStr, weekday } from './date.js';
import { fromMinutes, toMinutes, lunchTimeFor, bedMinutes, isValidTime } from './schedule.js';

export const TZID = 'Asia/Seoul';
export const UID_DOMAIN = 'diet-app.local';
const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function defaultReminderOptions() {
  return {
    breakfast: true,
    lunch: true,
    dinner: true,
    water: true,
    bed: true,
    lunchWorkdaysOnly: false, // 켜면 점심 알림은 회사 가는 요일에만
    alarmBefore: 0, // 몇 분 전에 울릴지
    bedWindDown: 30, // 취침 몇 분 전에 '잘 준비' 알림
  };
}

// ---- 텍스트 처리 ----

export function escapeText(s) {
  return String(s)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

const enc = new TextEncoder();
const byteLen = (s) => enc.encode(s).length;

// 한 줄을 75바이트(UTF-8) 이하로 접는다. 한글 글자 중간에서 자르지 않는다.
export function foldLine(line) {
  if (byteLen(line) <= 75) return line;
  const out = [];
  let cur = '';
  let limit = 75;
  for (const ch of line) {
    if (byteLen(cur + ch) > limit) {
      out.push(cur);
      cur = ch;
      limit = 74; // 이어지는 줄은 앞에 공백 1바이트가 붙는다
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.join('\r\n ');
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

export function formatLocal(dateStr, hhmm) {
  const { y, m, d } = parseDateStr(dateStr);
  const [hh, mm] = hhmm.split(':');
  return `${y}${pad(m)}${pad(d)}T${hh}${mm}00`;
}

export function formatUtc(date) {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

// ---- 일정 계산 ----

// start 이후(포함) 처음으로 month 달이면서 허용 요일인 날짜
export function firstDateInMonth(start, month, days = null) {
  const s = parseDateStr(start);
  const y = month < s.m ? s.y + 1 : s.y;
  let d = month === s.m ? start : `${y}-${pad(month)}-01`;
  // 최대 1년 + 한 달 안에서 찾는다
  for (let i = 0; i < 400; i++) {
    const p = parseDateStr(d);
    if (p.m === month && (!days || days.includes(weekday(d)))) return d;
    d = addDays(d, 1);
  }
  return null;
}

function byDay(days) {
  const sorted = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return sorted.map((d) => DAY_CODES[d]).join(',');
}

/**
 * 알림 일정 목록(아직 문자열 아님)을 만든다.
 * schedule: schedule.js의 defaultSchedule() 형태
 * opts: defaultReminderOptions() 형태
 * ctx: { today: 'YYYY-MM-DD', budgets?: {breakfast,lunch,dinner}, waterGoalMl? }
 */
export function buildReminderEvents(schedule, opts, ctx) {
  const today = ctx.today;
  const events = [];
  const budgets = ctx.budgets || {};
  const kcalNote = (k) => (budgets[k] ? `권장 약 ${budgets[k]}kcal` : '');

  if (opts.breakfast && isValidTime(schedule.breakfast)) {
    events.push({
      uid: `diet-breakfast@${UID_DOMAIN}`,
      summary: '🍳 아침 식사',
      description: joinLines(['아침 먹을 시간이에요.', kcalNote('breakfast')]),
      date: today,
      time: fromMinutes(toMinutes(schedule.breakfast)),
      rrule: 'FREQ=DAILY',
    });
  }

  if (opts.lunch) {
    const workdays = opts.lunchWorkdaysOnly && schedule.workdays?.length ? schedule.workdays : null;
    for (let month = 1; month <= 12; month++) {
      const date = firstDateInMonth(today, month, workdays);
      if (!date) continue;
      let rrule = `FREQ=DAILY;BYMONTH=${month}`;
      if (workdays) rrule += `;BYDAY=${byDay(workdays)}`;
      events.push({
        uid: `diet-lunch-m${pad(month)}@${UID_DOMAIN}`,
        summary: '🍱 점심 식사',
        description: joinLines([`${month}월 점심 시간 알림이에요.`, kcalNote('lunch')]),
        date,
        time: fromMinutes(toMinutes(lunchTimeFor(schedule, month))),
        rrule,
      });
    }
  }

  if (opts.dinner && isValidTime(schedule.dinner)) {
    events.push({
      uid: `diet-dinner@${UID_DOMAIN}`,
      summary: '🍲 저녁 식사',
      description: joinLines(['저녁 먹을 시간이에요. 늦어도 8시 전에 마무리해요.', kcalNote('dinner')]),
      date: today,
      time: fromMinutes(toMinutes(schedule.dinner)),
      rrule: 'FREQ=DAILY',
    });
  }

  if (opts.water && Array.isArray(schedule.water)) {
    const times = [...new Set(schedule.water.filter(isValidTime).map((t) => fromMinutes(toMinutes(t))))].sort();
    const each = ctx.waterGoalMl && times.length ? Math.round(ctx.waterGoalMl / times.length / 50) * 50 : 0;
    times.forEach((t, i) => {
      events.push({
        uid: `diet-water-${i + 1}@${UID_DOMAIN}`,
        summary: '💧 물 마시기',
        description: joinLines(['물 한 잔 마셔요.', each ? `이번에 약 ${each}ml` : '']),
        date: today,
        time: t,
        rrule: 'FREQ=DAILY',
      });
    });
  }

  if (opts.bed && isValidTime(schedule.bed)) {
    const remind = bedMinutes(schedule) - (Number(opts.bedWindDown) || 0);
    events.push({
      uid: `diet-bed@${UID_DOMAIN}`,
      summary: '🌙 잘 준비',
      description: `취침 시간(${schedule.bed === '24:00' ? '자정' : schedule.bed})이 다가와요. 야식은 쉬고 잘 준비해요.`,
      date: today,
      time: fromMinutes(remind),
      rrule: 'FREQ=DAILY',
    });
  }

  return events;
}

function joinLines(lines) {
  return lines.filter(Boolean).join('\n');
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZID}`,
  'X-LIC-LOCATION:Asia/Seoul',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0900',
  'TZOFFSETTO:+0900',
  'TZNAME:KST',
  'DTSTART:19700101T000000',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/** 일정 목록을 .ics 문자열(CRLF)로 */
export function buildCalendar(events, { now = new Date(), alarmBefore = 0, durationMin = 10 } = {}) {
  const stamp = formatUtc(now);
  // 다시 가져올 때 '더 새 버전'으로 인식되도록 분 단위 증가 값
  const sequence = Math.floor(now.getTime() / 60000) % 2000000000;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//diet-app//식단 관리//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:식단 알림',
    `X-WR-TIMEZONE:${TZID}`,
    ...VTIMEZONE,
  ];
  const before = Math.max(0, Math.round(Number(alarmBefore) || 0));
  for (const ev of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.uid}`,
      `DTSTAMP:${stamp}`,
      `LAST-MODIFIED:${stamp}`,
      `SEQUENCE:${sequence}`,
      `DTSTART;TZID=${TZID}:${formatLocal(ev.date, ev.time)}`,
      `DURATION:PT${durationMin}M`,
      `RRULE:${ev.rrule}`,
      `SUMMARY:${escapeText(ev.summary)}`,
    );
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    lines.push(
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(ev.summary)}`,
      `TRIGGER:${before ? `-PT${before}M` : 'PT0M'}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function buildReminderCalendar(schedule, opts, ctx) {
  const events = buildReminderEvents(schedule, opts, ctx);
  return buildCalendar(events, { now: ctx.now || new Date(), alarmBefore: opts.alarmBefore });
}
