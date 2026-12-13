import { test } from 'node:test';
import assert from 'node:assert/strict';
import { telegramConfig } from '../js/telegram-config.js';
import { defaultState } from '../js/store.js';

test('발송기 설정: 목표일 계획 입력과 운동 설정이 들어가고 토큰·chat ID는 없다', () => {
  const s = defaultState();
  s.profile = { ...s.profile, heightCm: 160, age: 33, sex: 'female', activity: 'sedentary', goalKg: 63, goalDate: '2027-04-11', planMode: 'hard' };
  s.weights = [{ date: '2026-12-01', kg: 71 }, { date: '2026-12-10', kg: 70 }];
  const cfg = telegramConfig(s, { calories: { target: 1400 }, waterGoal: 2300 }, '2026-12-12');
  assert.deepEqual(cfg.goal, {
    sex: 'female', age: 33, heightCm: 160, activity: 'sedentary', weightKg: 70, weightDate: '2026-12-10',
    goalKg: 63, goalDate: '2027-04-11', planMode: 'hard', bodyFatPct: null, exercise: s.exercise,
  });
  assert.equal(cfg.targetKcal, 1400);
  assert.equal(cfg.schedule.plan, '20:00');
  assert.deepEqual(cfg.mealPrefs, { lunchKcal: 500, weekdayBreakfast: 'bw01', foodOverrides: {} });
  s.profile.bodyFatPct = 30;
  const withBf = telegramConfig(s, { calories: { target: 1400, bmr: 1300, bmrFormula: 'katch', tdee: 1600 }, waterGoal: 2300 }, '2026-12-12');
  assert.equal(withBf.goal.bodyFatPct, 30);
  assert.deepEqual([withBf.bmr, withBf.bmrFormula, withBf.tdee], [1300, 'katch', 1600]);
  assert.ok(!/token|chat/i.test(JSON.stringify(cfg)));
  const empty = telegramConfig(defaultState(), { calories: null, waterGoal: 2000 }, '2026-12-12');
  assert.equal(empty.goal, null);
});
