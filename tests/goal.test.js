import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalPlan, ddayLabel, plannedWeight, progress, MAX_DAILY_DEFICIT, MAX_DIET_DEFICIT, WALK_MAX_MIN } from '../js/goal.js';
import { exerciseKcal, weekExercise, pickDays, exerciseLevels, normalizeExercise, EXERCISES, isHighImpact, LOW_IMPACT_BMI } from '../js/exercise.js';
import { addDays, weekday } from '../js/date.js';
import { MIN_KCAL } from '../js/calc.js';

// 테스트용 가상 인물 (실제 사용자 값 아님)
const PEOPLE = [
  { sex: 'male', age: 35, heightCm: 175, weightKg: 85, activity: 'sedentary', goalKg: 75 },
  { sex: 'male', age: 48, heightCm: 168, weightKg: 92.5, activity: 'light', goalKg: 80 },
  { sex: 'female', age: 29, heightCm: 162, weightKg: 68, activity: 'light', goalKg: 60 },
  { sex: 'female', age: 41, heightCm: 158, weightKg: 74.2, activity: 'sedentary', goalKg: 65 },
];
const TODAY = '2026-12-12';

function checkSafe(c, sex) {
  assert.ok(c.target >= MIN_KCAL[sex], `섭취 하한 ${c.target}`);
  assert.ok(c.dietDeficit <= MAX_DIET_DEFICIT, `식단 적자 ${c.dietDeficit}`);
  assert.ok(c.totalDeficit <= MAX_DAILY_DEFICIT, `하루 적자 ${c.totalDeficit}`);
  assert.ok(c.kgPerWeek <= 1.0, `주 ${c.kgPerWeek}kg`);
}

for (const n of [3, 4]) {
  test(`주 ${n}회 운동: 가능한 목표일이면 목표일에 목표 체중이 되고 안전 범위를 지킨다`, () => {
    let onTrack = 0;
    for (const person of PEOPLE) {
      for (let days = 30; days <= 400; days += 7) {
        const goalDate = addDays(TODAY, days);
        const c = goalPlan({ ...person, goalDate, exercise: { sessionsMin: n, sessionsMax: n } }, TODAY);
        checkSafe(c, person.sex);
        assert.equal(c.exercise.sessions, n);
        assert.ok(c.exercise.minutes >= 60 && c.exercise.minutes <= 80, String(c.exercise.minutes));
        if (c.status === 'onTrack') {
          onTrack++;
          assert.ok(c.totalDeficit >= c.need, `${c.totalDeficit} < ${c.need}`);
          assert.ok(c.reachDate <= goalDate, `${c.reachDate} > ${goalDate}`);
          assert.equal(c.weightAtGoalDate, person.goalKg);
          if (c.weeks.length < 52) assert.equal(c.weeks.at(-1).kg, person.goalKg); // 주차 목록은 최대 52주
        } else {
          assert.equal(c.status, 'unsafe');
          assert.ok(c.reachDate > goalDate);
          assert.ok(c.weightAtGoalDate >= person.goalKg);
          assert.equal(c.suggestDate, c.reachDate);
          // 안전 범위 안 최대치: 하루 1,100kcal이거나, 운동 최대(n회 × 80분) + 섭취 하한/식단 1,000kcal
          if (c.totalDeficit < MAX_DAILY_DEFICIT - 10) {
            assert.equal(c.exercise.minutes, 80);
            assert.ok(c.target === MIN_KCAL[person.sex] || c.dietDeficit >= MAX_DIET_DEFICIT - 10);
          }
        }
      }
    }
    assert.ok(onTrack > 50, `onTrack ${onTrack}`);
  });
}

test('운동은 필요한 만큼만: 식단만으로 되면 가장 가벼운 조합(3회 × 60분)', () => {
  const c = goalPlan({ ...PEOPLE[0], goalDate: addDays(TODAY, 365) }, TODAY);
  assert.equal(c.status, 'onTrack');
  assert.deepEqual([c.exercise.sessions, c.exercise.minutes], [3, 60]);
});

test('식단 적자가 모자라면 운동을 늘린다 (여성, 섭취 하한 1,200kcal)', () => {
  const p = { ...PEOPLE[2], goalDate: addDays(TODAY, 70) };
  const c = goalPlan(p, TODAY);
  assert.equal(c.status, 'onTrack');
  assert.ok(c.exercise.sessions * c.exercise.minutes > 180, `${c.exercise.sessions}x${c.exercise.minutes}`);
  assert.ok(c.target >= 1200 && c.target < 1300, String(c.target));
});

test('경계: 목표일이 오늘이면 D-day, 완만한 계획과 새 날짜 제안', () => {
  const c = goalPlan({ ...PEOPLE[0], goalDate: TODAY }, TODAY);
  assert.equal(c.daysLeft, 0);
  assert.equal(c.dday, 'D-day');
  assert.equal(c.status, 'today');
  assert.ok(c.suggestDate > TODAY);
  checkSafe(c, 'male');
});

test('경계: 목표일이 지났으면 D+N, 새 날짜 제안', () => {
  const c = goalPlan({ ...PEOPLE[0], goalDate: '2026-12-01' }, TODAY);
  assert.equal(c.dday, 'D+11');
  assert.equal(c.status, 'passed');
  assert.ok(c.suggestDate);
  assert.equal(c.weightAtGoalDate, null);
});

test('경계: 내일이 목표일(무리한 목표) → 안전 범위 안 최대 계획과 가능한 체중/날짜', () => {
  const c = goalPlan({ ...PEOPLE[0], goalDate: addDays(TODAY, 1) }, TODAY);
  assert.equal(c.dday, 'D-1');
  assert.equal(c.status, 'unsafe');
  assert.ok(c.need > 50000);
  checkSafe(c, 'male');
  assert.ok(c.weightAtGoalDate > 84.8 && c.weightAtGoalDate <= 85);
  assert.equal(c.suggestDate, c.reachDate);
});

test('빡세게: 안전 범위 안에서 목표일 맞춤보다 빠르고, 단백질 위주', () => {
  for (const person of PEOPLE) {
    const goalDate = addDays(TODAY, 300);
    const normal = goalPlan({ ...person, goalDate }, TODAY);
    const hard = goalPlan({ ...person, goalDate, planMode: 'hard' }, TODAY);
    assert.equal(hard.status, 'hard');
    assert.equal(hard.protein, true);
    assert.equal(normal.protein, false);
    checkSafe(hard, person.sex);
    assert.ok(hard.reachDate <= normal.reachDate);
    assert.ok(hard.totalDeficit >= normal.totalDeficit);
  }
});

test('몸무게를 기록하면 남은 기간으로 다시 계산 (빠르면 덜, 느리면 더 줄인다)', () => {
  const goalDate = addDays(TODAY, 120);
  const later = addDays(TODAY, 28);
  const onPlan = goalPlan({ ...PEOPLE[0], goalDate }, TODAY);
  const ahead = goalPlan({ ...PEOPLE[0], weightKg: 81, goalDate }, later);
  const behind = goalPlan({ ...PEOPLE[0], weightKg: 84.5, goalDate }, later);
  assert.ok(ahead.need < onPlan.need, `${ahead.need} ${onPlan.need}`);
  assert.ok(behind.need > onPlan.need);
  assert.equal(behind.reachDate <= goalDate || behind.status === 'unsafe', true);
});

test('목표 체중이면 유지, 더 높으면 증량, 목표일이 없으면 완만하게', () => {
  assert.equal(goalPlan({ ...PEOPLE[0], goalKg: 85.3, goalDate: addDays(TODAY, 60) }, TODAY).status, 'reached');
  assert.equal(goalPlan({ ...PEOPLE[0], goalKg: 90 }, TODAY).status, 'gain');
  const c = goalPlan({ ...PEOPLE[0] }, TODAY);
  assert.equal(c.status, 'noDate');
  assert.equal(c.dday, '');
  assert.equal(goalPlan({ ...PEOPLE[0], heightCm: '' }, TODAY), null);
});

test('운동 소비: MET × 체중 × 시간, 적자에는 (MET − 1)만 (이중 계산 방지)', () => {
  assert.deepEqual(exerciseKcal('walk_brisk', 60, 80), { gross: 384, net: 304 });
  assert.deepEqual(exerciseKcal('jog', 30, 70), { gross: 263, net: 228 });
  assert.deepEqual(exerciseKcal('nope', 30, 70), { gross: 0, net: 0 });
  const c = goalPlan({ ...PEOPLE[0], goalDate: addDays(TODAY, 120) }, TODAY);
  // 순 적자 = 유지 − 섭취 + 운동 net 평균 (gross를 쓰지 않는다)
  assert.equal(c.totalDeficit, Math.round(c.tdee - c.target + c.exercise.weeklyNet / 7));
  assert.ok(c.exercise.weeklyGross > c.exercise.weeklyNet);
});

test('운동 계획: 가능한 요일에만, 고르게, 근력 주 2회, 아프면 쉬운 대안', () => {
  assert.deepEqual(pickDays([1, 2, 3, 4, 5, 6], 3), [1, 3, 5]);
  assert.deepEqual(pickDays([1, 2, 3, 4, 5, 6], 4), [1, 2, 4, 5]);
  assert.deepEqual(pickDays([0, 6], 3), [6, 0]);
  const ex = normalizeExercise({ days: [2, 4, 6, 0] });
  const w = weekExercise(ex, { sessions: 4, minutes: 70 }, 80);
  const used = Object.entries(w.byWeekday).filter(([, l]) => l.length).map(([d]) => Number(d));
  assert.deepEqual(used.sort(), [0, 2, 4, 6]);
  const strength = Object.values(w.byWeekday).flat().filter((x) => EXERCISES[x.id].kind === 'strength');
  assert.equal(strength.length, 2);
  assert.ok(Object.values(w.byWeekday).every((l) => l.reduce((a, x) => a + x.minutes, 0) in { 0: 1, 70: 1 }));
  const easy = weekExercise({ ...ex, aerobic: 'jog', easy: true }, { sessions: 4, minutes: 70 }, 80);
  const ids = new Set(Object.values(easy.byWeekday).flat().map((x) => x.id));
  assert.deepEqual([...ids].sort(), ['stretch', 'walk_brisk']);
  assert.deepEqual(exerciseLevels(normalizeExercise({})).map((l) => `${l.sessions}x${l.minutes}`), ['3x60', '3x70', '3x80', '4x60', '4x70', '4x80']);
});

test('오늘 운동은 그 요일 계획', () => {
  const c = goalPlan({ ...PEOPLE[0], goalDate: addDays(TODAY, 120) }, '2026-12-14');
  assert.deepEqual(c.todayExercise, c.exercise.byWeekday[weekday('2026-12-14')]);
  assert.ok(c.todayExercise.length > 0); // 월요일은 운동일
});

test('D-day 표기, 계획 체중, 진행률', () => {
  assert.equal(ddayLabel(5), 'D-5');
  assert.equal(ddayLabel(0), 'D-day');
  assert.equal(ddayLabel(-3), 'D+3');
  const g = { startDate: '2026-12-01', startKg: 80, goalDate: '2027-01-01', goalKg: 77 };
  assert.equal(plannedWeight(g, '2026-12-01'), 80);
  assert.equal(plannedWeight(g, '2027-01-01'), 77);
  assert.equal(plannedWeight(g, '2027-03-01'), 77);
  assert.equal(progress(80, 78.5, 77), 0.5);
  assert.equal(progress(80, 81, 77), 0);
});

test('BMI 30 이상이면 달리기 대신 관절 충격이 적은 운동 (가상 인물)', () => {
  const tall = { sex: 'male', age: 40, heightCm: 180, activity: 'light', goalKg: 80, goalDate: addDays(TODAY, 200),
    exercise: { aerobic: 'jog', sessionsMin: 4, sessionsMax: 4 } };
  const heavy = goalPlan({ ...tall, weightKg: 100 }, TODAY); // BMI 30.9
  const light = goalPlan({ ...tall, weightKg: 95 }, TODAY); // BMI 29.3
  assert.equal(LOW_IMPACT_BMI, 30);
  assert.equal(heavy.lowImpact, true);
  assert.equal(light.lowImpact, false);
  const all = (g) => { const out = []; for (let i = 0; i < 7; i++) out.push(...(goalPlan({ ...tall, weightKg: g }, addDays(TODAY, i)).todayExercise || [])); return out; };
  const heavyEx = all(100);
  assert.ok(heavyEx.length > 0);
  assert.ok(heavyEx.every((x) => !isHighImpact(x.id)), JSON.stringify(heavyEx.map((x) => x.label)));
  assert.ok(all(95).some((x) => isHighImpact(x.id)));
});

test('체지방률이 있으면 목표 계산도 Katch-McArdle 기초대사량을 쓴다 (가상 인물)', () => {
  const p = { ...PEOPLE[0], goalDate: addDays(TODAY, 200) };
  const a = goalPlan(p, TODAY);
  const b = goalPlan({ ...p, bodyFatPct: 30 }, TODAY);
  assert.equal(a.bmrFormula, 'mifflin');
  assert.equal(b.bmrFormula, 'katch');
  assert.equal(b.bmr, Math.round(370 + 21.6 * p.weightKg * 0.7));
});

test('목표일 우선: 섭취 하한은 지키고, 운동 최대치 + 매일 걷기(최대치 이하)로 목표일을 맞추거나 가능한 체중을 알려 준다 (가상 인물)', () => {
  let met = 0, short = 0;
  for (const person of PEOPLE) {
    for (let days = 14; days <= 300; days += 13) {
      const goalDate = addDays(TODAY, days);
      const c = goalPlan({ ...person, goalDate, planMode: 'priority' }, TODAY);
      assert.ok(c.priority && c.protein);
      assert.ok(c.target >= MIN_KCAL[person.sex], `섭취 하한 ${c.target}`);
      assert.ok(c.walkMinutes >= 0 && c.walkMinutes <= WALK_MAX_MIN && c.walkMinutes % 10 === 0);
      assert.equal(c.exercise.sessions, 4); // 기본 운동 설정 최대치: 주 4회 × 80분
      assert.equal(c.exercise.minutes, 80);
      if (c.walkMinutes) for (let d = 0; d < 7; d++) assert.ok(c.exercise.byWeekday[d].some((x) => x.daily && x.minutes === c.walkMinutes));
      const safe = goalPlan({ ...person, goalDate }, TODAY);
      assert.ok(c.weightAtGoalDate <= safe.weightAtGoalDate + 0.1, `${days}일: 우선 ${c.weightAtGoalDate} / 맞춤 ${safe.weightAtGoalDate}`);
      if (c.status === 'priority') {
        met++;
        assert.equal(c.weightAtGoalDate, person.goalKg);
        assert.ok(c.reachDate <= goalDate);
      } else {
        short++;
        assert.equal(c.status, 'priorityShort');
        assert.equal(c.target, MIN_KCAL[person.sex]); // 가장 센 계획
        assert.equal(c.walkMinutes, WALK_MAX_MIN);
        assert.ok(c.weightAtGoalDate > person.goalKg);
        if (c.reachDate) assert.ok(c.reachDate > goalDate && c.suggestDate === c.reachDate);
      }
      // 체중이 줄면 유지 칼로리가 줄어드는 것을 반영: 주차별 감량 폭이 점점 줄어든다
      const drops = c.weeks.slice(0, 6).map((w, i, a) => (i ? a[i - 1].kg - w.kg : null)).slice(1).filter((x) => x != null);
      if (drops.length >= 4) assert.ok(drops[drops.length - 1] <= drops[0] + 0.1001);
    }
  }
  assert.ok(met > 20 && short > 5, `met ${met} short ${short}`);
});

test('목표일 우선 경계: 목표일이 없거나 오늘·지났으면 완만한 계획, 처음 기본값은 목표일 맞춤', () => {
  const p = { ...PEOPLE[0], planMode: 'priority' };
  assert.equal(goalPlan({ ...p, goalDate: '' }, TODAY).status, 'noDate');
  assert.equal(goalPlan({ ...p, goalDate: TODAY }, TODAY).status, 'today');
  assert.equal(goalPlan({ ...p, goalDate: addDays(TODAY, -3) }, TODAY).status, 'passed');
  assert.equal(goalPlan({ ...p, goalDate: '' }, TODAY).priority, false);
  assert.equal(goalPlan({ ...PEOPLE[0], goalDate: addDays(TODAY, 30) }, TODAY).planMode, 'date');
  const tomorrow = goalPlan({ ...p, goalDate: addDays(TODAY, 1) }, TODAY);
  assert.equal(tomorrow.status, 'priorityShort');
  assert.ok(tomorrow.target >= MIN_KCAL[p.sex]);
});
