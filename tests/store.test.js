import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, normalizeState, exportJSON, importJSON } from '../js/store.js';
import { defaultLunchTimes, toMinutes, bedMinutes, fromMinutes, isValidTime, lunchTimeFor } from '../js/schedule.js';

test('기본 시간', () => {
  const s = defaultState().schedule;
  assert.equal(s.wake, '07:00');
  assert.equal(s.bed, '24:00');
  assert.equal(s.dinner, '19:00');
  assert.equal(s.plan, '20:00');
  assert.deepEqual(defaultLunchTimes().slice(0, 4), ['11:30', '12:00', '11:30', '12:00']);
  assert.equal(defaultLunchTimes()[11], '12:00');
  assert.equal(lunchTimeFor(s, 1), '11:30');
  assert.equal(lunchTimeFor(s, 2), '12:00');
});

test('시간 계산', () => {
  assert.equal(toMinutes('24:00'), 1440);
  assert.equal(isValidTime('24:30'), false);
  assert.equal(isValidTime('7:05'), true);
  assert.equal(fromMinutes(1440 - 30), '23:30');
  assert.equal(fromMinutes(1470), '00:30');
  assert.equal(bedMinutes({ wake: '07:00', bed: '00:30' }), 1470);
  assert.equal(bedMinutes({ wake: '07:00', bed: '23:00' }), 1380);
});

test('코드에 개인정보 기본값이 없다', () => {
  const p = defaultState().profile;
  assert.equal(p.heightCm, '');
  assert.equal(p.age, '');
  assert.equal(p.goalKg, '');
  assert.deepEqual(defaultState().weights, []);
});

test('백업 내보내기 → 가져오기 왕복', () => {
  const s = defaultState();
  s.profile = { ...s.profile, heightCm: 170, age: 35, sex: 'female', activity: 'light', goalKg: 60, waterGoalMl: '' };
  s.weights = [{ date: '2026-12-01', kg: 65 }, { date: '2026-12-10', kg: 64.2 }];
  s.foodLog = { '2026-12-10': [
    { id: 'a', name: '김밥', meal: 'lunch', src: 'mfds', foodId: 'D1', unit: 'g', serving: 230, per100: { kcal: 140, p: 4.8, f: 3, c: 20 }, amount: 230 },
    { id: 'b', name: '편의점 샐러드', meal: 'dinner', src: 'custom', perServing: { kcal: 210, p: null, f: null, c: null }, qty: 1 },
  ] };
  s.water = { '2026-12-10': 1200 };
  s.dislikes = ['오이'];
  s.schedule.lunchByMonth[0] = '11:40';
  const back = importJSON(exportJSON(s));
  assert.deepEqual(back, s);
});

test('잘못된 백업은 거절', () => {
  assert.throws(() => importJSON('not json'), /JSON/);
  assert.throws(() => importJSON('{"foo":1}'), /백업/);
});

test('깨진 값은 기본값으로 정리', () => {
  const s = normalizeState({
    schema: 1,
    weights: [{ date: 'bad', kg: 70 }, { date: '2026-12-01', kg: -1 }, { date: '2026-12-02', kg: '71.5' }],
    schedule: { wake: '99:00', lunchByMonth: ['10:00', 'x'], workdays: [1, 9] },
    foodLog: { '2026-12-02': [{ name: '라면', kcal: 500 }, { kcal: 1 }] },
  });
  assert.deepEqual(s.weights, [{ date: '2026-12-02', kg: 71.5 }]);
  assert.equal(s.schedule.wake, '07:00');
  assert.equal(s.schedule.lunchByMonth[0], '10:00');
  assert.equal(s.schedule.lunchByMonth[1], '12:00');
  assert.equal(s.schedule.lunchByMonth.length, 12);
  assert.deepEqual(s.schedule.workdays, [1]);
  assert.equal(s.foodLog['2026-12-02'].length, 1);
  assert.equal(normalizeState(null).schema, 1);
});

test('목표일·운동 설정·운동 기록 정리', () => {
  const s = normalizeState({
    profile: { goalDate: '2027-13', planMode: 'turbo' },
    exercise: { days: [1, 1, 9], sessionsMin: 4, sessionsMax: 3, minutesMin: 65, aerobic: 'x' },
    exerciseLog: { '2026-12-12': [{ id: 'a', ex: 'jog', minutes: 30, gross: 300, net: 260 }, { ex: 'nope', minutes: 10 }, { ex: 'walk', minutes: -5 }], bad: [] },
  });
  assert.equal(s.profile.goalDate, '');
  assert.equal(s.profile.planMode, 'date');
  assert.equal(normalizeState({ profile: { planMode: 'priority' } }).profile.planMode, 'priority');
  assert.deepEqual(s.exercise.days, [1]);
  assert.equal(s.exercise.sessionsMax, 4);
  assert.equal(s.exercise.minutesMin, 60);
  assert.equal(s.exercise.aerobic, 'walk_brisk');
  assert.deepEqual(s.exerciseLog, { '2026-12-12': [{ id: 'a', ex: 'jog', minutes: 30, gross: 300, net: 260 }] });
});

test('식단 설정·체지방률·내일 계획 시각 정리', () => {
  const d = defaultState();
  assert.deepEqual(d.mealPrefs, { lunchKcal: 500, weekdayBreakfast: 'bw01', foodOverrides: {} });
  assert.equal(d.profile.bodyFatPct, '');
  const s = normalizeState({
    schedule: { plan: '26:00' },
    mealPrefs: { lunchKcal: 99999, weekdayBreakfast: '<b>', foodOverrides: { soymilk: { kcal: '140', p: 8.25 }, yopro: { kcal: -1 }, chicken: { kcal: 10 } } },
  });
  assert.equal(s.schedule.plan, '20:00');
  assert.equal(s.mealPrefs.lunchKcal, 500);
  assert.equal(s.mealPrefs.weekdayBreakfast, 'bw01');
  assert.deepEqual(s.mealPrefs.foodOverrides, { soymilk: { kcal: 140, p: 8.3 } });
  const off = normalizeState({ schedule: { plan: '21:30' }, mealPrefs: { lunchKcal: 650, weekdayBreakfast: '' } });
  assert.equal(off.schedule.plan, '21:30');
  assert.equal(off.mealPrefs.lunchKcal, 650);
  assert.equal(off.mealPrefs.weekdayBreakfast, '');
});
