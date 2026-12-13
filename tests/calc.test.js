import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bmr, bmrFormula, tdee, dailyCalories, waterGoalMl, mealBudgets, latestWeight, bmi, MIN_KCAL } from '../js/calc.js';

const base = { heightCm: 175, weightKg: 80, age: 30, sex: 'male', activity: 'sedentary', goalKg: 70 };

test('Mifflin-St Jeor 기초대사량', () => {
  // 10*80 + 6.25*175 - 5*30 + 5 = 1748.75
  assert.equal(bmr(base), 1748.75);
  // 여성: 10*60 + 6.25*162 - 5*28 - 161 = 1311.5
  assert.equal(bmr({ weightKg: 60, heightCm: 162, age: 28, sex: 'female' }), 1311.5);
  assert.ok(Number.isNaN(bmr({ ...base, sex: '' })));
  assert.ok(Number.isNaN(bmr({ ...base, weightKg: '' })));
});

test('활동량 계수 적용', () => {
  assert.equal(tdee(base), 1748.75 * 1.2);
  assert.equal(tdee({ ...base, activity: 'moderate' }), 1748.75 * 1.55);
});

test('감량: 하루 500kcal 또는 20% 중 작은 폭만 줄인다', () => {
  const r = dailyCalories({ ...base, activity: 'light' }); // TDEE 2404.5 -> 20% = 480.9 < 500
  assert.equal(r.mode, 'lose');
  assert.equal(r.tdee, 2405);
  assert.equal(r.target, 1920);
  assert.ok(r.deficit <= 500);
  assert.equal(r.floorApplied, false);
  assert.ok(r.weeklyChangeKg > 0 && r.weeklyChangeKg <= 0.5);
  assert.ok(r.weeksToGoal > 0);

  const active = dailyCalories({ ...base, activity: 'active' }); // TDEE 3016 -> 500
  assert.ok(Math.abs(active.tdee - active.target - 500) <= 10);
});

test('안전 하한: 기초대사량과 성별 최소치 아래로 내려가지 않는다', () => {
  // 앉아서 일하는 80kg 남성: TDEE 2098.5 - 20% = 1679 < BMR 1749 -> BMR로 올림
  const seated = dailyCalories(base);
  assert.equal(seated.floor, 1749);
  assert.equal(seated.target, 1750);
  assert.equal(seated.floorApplied, true);

  const small = { heightCm: 150, weightKg: 50, age: 45, sex: 'female', activity: 'sedentary', goalKg: 45 };
  const r = dailyCalories(small);
  // BMR = 500 + 937.5 - 225 - 161 = 1051.5, TDEE 1261.8 -> 20% 감량하면 1009 < 1200
  assert.equal(r.floor, MIN_KCAL.female);
  assert.equal(r.target, 1200);
  assert.equal(r.floorApplied, true);
  assert.ok(r.target <= r.tdee + 5, '하한 때문에 유지 칼로리보다 많이 먹으라고 하지 않는다');

  const male = dailyCalories({ heightCm: 165, weightKg: 58, age: 50, sex: 'male', activity: 'sedentary', goalKg: 55 });
  assert.ok(male.target >= Math.min(1500, male.tdee - 10));
});

test('목표 근처면 유지, 목표가 더 크면 소폭 증량', () => {
  assert.equal(dailyCalories({ ...base, goalKg: 79.8 }).mode, 'maintain');
  assert.equal(dailyCalories({ ...base, goalKg: 79.8 }).target, 2100);
  const g = dailyCalories({ ...base, goalKg: 85 });
  assert.equal(g.mode, 'gain');
  assert.equal(g.target, 2350);
});

test('몸무게가 바뀌면 다시 계산된다', () => {
  const a = dailyCalories(base).target;
  const b = dailyCalories({ ...base, weightKg: 75 }).target;
  assert.ok(b < a);
});

test('정보가 부족하면 null', () => {
  assert.equal(dailyCalories({ ...base, goalKg: '' }), null);
  assert.equal(dailyCalories({ ...base, activity: 'nope' }), null);
  assert.equal(dailyCalories(null), null);
});

test('문자열 입력도 숫자로 처리', () => {
  const r = dailyCalories({ heightCm: '175', weightKg: '80', age: '30', sex: 'male', activity: 'sedentary', goalKg: '70' });
  assert.equal(r.target, 1750);
});

test('끼니별 배분 합이 대략 목표와 같다', () => {
  const b = mealBudgets(1800);
  assert.deepEqual(b, { breakfast: 450, lunch: 630, dinner: 540, snack: 180 });
});

test('물 목표량: 체중x33ml, 100ml 단위, 1.5~3.5L', () => {
  assert.equal(waterGoalMl(70), 2300);
  assert.equal(waterGoalMl(80), 2600);
  assert.equal(waterGoalMl(30), 1500);
  assert.equal(waterGoalMl(150), 3500);
  assert.equal(waterGoalMl(''), 2000);
});

test('가장 최근 체중', () => {
  assert.equal(latestWeight([]), null);
  assert.deepEqual(latestWeight([{ date: '2026-12-01', kg: 80 }, { date: '2026-12-10', kg: 79 }, { date: '2026-12-05', kg: 79.5 }]), { date: '2026-12-10', kg: 79 });
});

test('BMI', () => {
  assert.equal(Math.round(bmi(80, 175) * 10) / 10, 26.1);
});

test('체지방률을 넣으면 Katch-McArdle, 없거나 범위 밖이면 Mifflin-St Jeor', () => {
  // 가상 값: 80kg, 체지방 25% → 제지방 60kg → 370 + 21.6*60 = 1666
  assert.equal(bmr({ ...base, bodyFatPct: 25 }), 1666);
  assert.equal(bmr({ ...base, bodyFatPct: '25' }), 1666);
  assert.equal(bmrFormula({ ...base, bodyFatPct: 25 }), 'katch');
  for (const bf of ['', null, undefined, 2, 71, 'x']) {
    assert.equal(bmr({ ...base, bodyFatPct: bf }), 1748.75, String(bf));
    assert.equal(bmrFormula({ ...base, bodyFatPct: bf }), 'mifflin');
  }
  assert.equal(dailyCalories({ ...base, bodyFatPct: 25 }).bmrFormula, 'katch');
  assert.equal(dailyCalories(base).bmrFormula, 'mifflin');
  // 몸무게를 새로 기록하면 같은 체지방률로 다시 계산
  assert.ok(bmr({ ...base, weightKg: 75, bodyFatPct: 25 }) < bmr({ ...base, bodyFatPct: 25 }));
});
