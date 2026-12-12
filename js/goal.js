// 목표일까지의 감량 계획 (식단 + 운동). 순수 함수만 둔다.
// worker/src/goal.py가 같은 계산을 하고, tests/python/test_parity.py가 결과를 비교한다.
//
// 계산 순서
// 1. 유지 칼로리(TDEE) = 기초대사량(Mifflin-St Jeor) × 활동 계수(운동을 뺀 평소 생활).
// 2. 필요한 하루 적자 = (지금 체중 − 목표 체중) × 7,700kcal ÷ 목표일까지 남은 날.
//    7,700kcal/kg은 흔히 쓰는 근사치다(체지방 1kg에 해당하는 열량으로 알려진 값; 근거 자료에서 직접 확인하지는 못함).
//    질병관리청·대한비만학회 자료의 '하루 500kcal 줄이면 주 약 0.5kg'과 같은 크기다.
// 3. 안전 범위: 감량 속도는 주 1.0kg 이하(대한비만학회 2020: 하루 500~1,000kcal 줄이면 주 0.5~1.0kg),
//    식단으로 줄이는 양은 하루 1,000kcal 이하, 섭취는 남 1,500 / 여 1,200kcal 이상.
// 4. 운동(주 3~4회 × 60~80분 등 설정 범위)을 적은 것부터 늘려 보며, 남은 적자를 식단에서 뺀다.
//    필요한 적자를 채우는 가장 가벼운 조합을 고르고, 어떤 조합도 안 되면 안전 범위 안 최대치로 짜고
//    목표일에 도달 가능한 체중과 목표에 닿는 날짜를 알려준다.
// 5. 운동 소비는 (MET − 1) × 체중 × 시간만 적자에 더한다 (js/exercise.js 참고, 이중 계산 방지).
// 6. 몸무게를 새로 기록하면 그 체중과 남은 날로 다시 계산한다.

import { dailyCalories, MIN_KCAL, KCAL_PER_KG } from './calc.js';
import { dayNumber, addDays, weekday } from './date.js';
import { normalizeExercise, exerciseLevels, weekExercise } from './exercise.js';

export const MAX_KG_PER_WEEK = 1.0;
export const MAX_DAILY_DEFICIT = Math.floor((MAX_KG_PER_WEEK * KCAL_PER_KG) / 7 + 0.5); // 1,100
export const MAX_DIET_DEFICIT = 1000;
export const PLAN_MODES = ['date', 'hard'];
const EPS = 1e-9;

const r = (x) => Math.floor(x + 0.5);
const r1 = (x) => Math.floor(x * 10 + 0.5) / 10;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function ddayLabel(daysLeft) {
  if (daysLeft == null) return '';
  if (daysLeft > 0) return `D-${daysLeft}`;
  if (daysLeft === 0) return 'D-day';
  return `D+${-daysLeft}`;
}

// 운동 조합 하나에 대해 하루 적자 R을 채우는 섭취량
function tryLevel(ex, level, kg, tdee, R, floor) {
  const w = weekExercise(ex, level, kg);
  const exAvg = w.weeklyNet / 7;
  const diet = Math.min(Math.max(R - exAvg, 0), MAX_DIET_DEFICIT);
  const intake = Math.min(Math.max(tdee - diet, floor), tdee);
  let target = Math.floor(intake / 10) * 10; // 10kcal 단위로 내림 (적자가 모자라지 않게)
  if (tdee - target + exAvg > MAX_DAILY_DEFICIT + EPS && target + 10 <= tdee) target += 10; // 내림 때문에 주 1kg을 넘지 않게
  return { w, target, total: tdee - target + exAvg };
}

/**
 * p: { weightKg, heightCm, age, sex, activity, goalKg, goalDate, planMode, exercise }
 * today: 'YYYY-MM-DD' (서울 날짜)
 * 반환: null(정보 부족) 또는 계획 객체
 */
export function goalPlan(p, today) {
  const base = dailyCalories(p);
  if (!base) return null;
  const ex = normalizeExercise(p.exercise);
  const kg = parseFloat(p.weightKg);
  const goal = parseFloat(p.goalKg);
  const planMode = PLAN_MODES.includes(p.planMode) ? p.planMode : 'date';
  const goalDate = typeof p.goalDate === 'string' && DATE_RE.test(p.goalDate) ? p.goalDate : null;
  const daysLeft = goalDate ? dayNumber(goalDate) - dayNumber(today) : null;
  const tdee = base.tdee;
  const levels = exerciseLevels(ex);

  let status;
  let need = null;
  let pick;
  let floor = base.floor;
  if (base.mode !== 'lose') {
    status = base.mode === 'maintain' ? 'reached' : 'gain';
    const w = weekExercise(ex, levels[0] || null, kg);
    pick = { w, target: base.target, total: tdee - base.target + w.weeklyNet / 7 };
  } else if (planMode === 'hard' || (daysLeft != null && daysLeft > 0)) {
    floor = MIN_KCAL[p.sex];
    if (planMode === 'hard') {
      status = 'hard';
      need = MAX_DAILY_DEFICIT;
    } else {
      need = ((kg - goal) * KCAL_PER_KG) / daysLeft;
      status = 'onTrack';
    }
    const R = Math.min(need, MAX_DAILY_DEFICIT);
    for (const level of levels.length ? levels : [null]) {
      pick = tryLevel(ex, level, kg, tdee, R, floor);
      if (pick.total + EPS >= R) break;
    }
    if (status === 'onTrack' && pick.total + EPS < need) status = 'unsafe';
  } else {
    // 목표일이 없거나 오늘이거나 지났으면: 기본(완만한) 감량 + 가장 가벼운 운동
    status = daysLeft == null ? 'noDate' : daysLeft === 0 ? 'today' : 'passed';
    const w = weekExercise(ex, levels[0] || null, kg);
    pick = { w, target: base.target, total: tdee - base.target + w.weeklyNet / 7 };
  }

  const total = pick.total;
  const losing = base.mode === 'lose' && total > 0;
  const reachDays = losing ? Math.ceil(((kg - goal) * KCAL_PER_KG) / total) : null;
  const weeks = [];
  if (losing) {
    for (let i = 1; i <= 52; i++) {
      const w = Math.max(goal, r1(kg - (total * 7 * i) / KCAL_PER_KG));
      weeks.push({ date: addDays(today, 7 * i), kg: w });
      if (w <= goal) break;
    }
  }
  let suggestDate = null;
  if (status === 'unsafe') suggestDate = addDays(today, reachDays);
  else if (status === 'today' || status === 'passed') {
    const hard = goalPlan({ ...p, planMode: 'hard' }, today);
    suggestDate = hard && hard.reachDate;
  }

  return {
    today,
    bmr: base.bmr,
    tdee,
    activityKcal: tdee - base.bmr,
    floor,
    mode: base.mode,
    planMode,
    status,
    goalKg: goal,
    weightKg: kg,
    goalDate,
    daysLeft,
    dday: ddayLabel(daysLeft),
    need: need == null ? null : r(need),
    target: pick.target,
    dietDeficit: tdee - pick.target,
    exercise: pick.w,
    exAvgNet: r(pick.w.weeklyNet / 7),
    todayExercise: pick.w.byWeekday[weekday(today)],
    totalDeficit: r(total),
    kgPerWeek: Math.floor(((total * 7) / KCAL_PER_KG) * 100 + 0.5) / 100,
    reachDate: reachDays == null ? null : addDays(today, reachDays),
    weightAtGoalDate: losing && daysLeft > 0 ? Math.max(goal, r1(kg - (total * daysLeft) / KCAL_PER_KG)) : null,
    weeks,
    suggestDate,
    protein: planMode === 'hard',
  };
}

/** 계획 시작(startDate, startKg)부터 목표일까지 일정한 속도로 줄였을 때 date의 체중 (화면의 빠름/느림 비교용) */
export function plannedWeight({ startDate, startKg, goalDate, goalKg }, date) {
  const total = dayNumber(goalDate) - dayNumber(startDate);
  if (!(total > 0)) return goalKg;
  const t = Math.min(1, Math.max(0, (dayNumber(date) - dayNumber(startDate)) / total));
  return r1(startKg - (startKg - goalKg) * t);
}

/** 시작 체중 대비 진행률 0~1 */
export function progress(startKg, nowKg, goalKg) {
  const span = startKg - goalKg;
  if (!(span > 0)) return nowKg <= goalKg ? 1 : 0;
  return Math.min(1, Math.max(0, (startKg - nowKg) / span));
}
