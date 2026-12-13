// 칼로리·물 계산. 화면 코드와 분리해 테스트할 수 있게 순수 함수로만 둔다.

// 활동 계수는 '운동을 뺀 평소 생활' 기준이다. 계획한 운동 소비는 js/exercise.js에서 따로 더한다(이중 계산 방지).
export const ACTIVITY_LEVELS = [
  { id: 'sedentary', label: '거의 앉아서 지냄 (사무직)', factor: 1.2 },
  { id: 'light', label: '조금 움직임 (자주 걷거나 서 있음)', factor: 1.375 },
  { id: 'moderate', label: '꽤 움직임 (서서 일하고 많이 걸음)', factor: 1.55 },
  { id: 'active', label: '많이 움직임 (몸 쓰는 일)', factor: 1.725 },
  { id: 'very', label: '매우 많이 움직임 (힘든 육체노동)', factor: 1.9 },
];

// 하루 섭취 하한. 이보다 적게 먹는 계획은 만들지 않는다.
export const MIN_KCAL = { male: 1500, female: 1200 };
// 감량 폭 상한: 하루 500kcal 또는 유지 칼로리의 20% 중 작은 쪽 (대략 주 0.5kg 이하)
export const MAX_DEFICIT = 500;
export const MAX_DEFICIT_RATIO = 0.2;
export const KCAL_PER_KG = 7700;
// 목표 체중과 이 정도 이내면 유지로 본다.
const GOAL_TOLERANCE_KG = 0.5;
const GAIN_SURPLUS = 250;

const roundTo = (v, step) => Math.round(v / step) * step;

function num(v) {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return Number.isFinite(n) ? n : NaN;
}

export function activityFactor(id) {
  const a = ACTIVITY_LEVELS.find((x) => x.id === id);
  return a ? a.factor : NaN;
}

// 체지방률(%)을 넣었으면 쓸 수 있는 범위
export const BODY_FAT_MIN = 3;
export const BODY_FAT_MAX = 70;

export function bodyFatPct(p) {
  const b = num(p?.bodyFatPct);
  return b >= BODY_FAT_MIN && b <= BODY_FAT_MAX ? b : NaN;
}

/** 기초대사량 공식: 체지방률이 있으면 Katch-McArdle, 없으면 Mifflin-St Jeor */
export function bmrFormula(p) {
  return Number.isFinite(bodyFatPct(p)) ? 'katch' : 'mifflin';
}
export const BMR_FORMULA_LABEL = {
  mifflin: 'Mifflin-St Jeor (키·몸무게·나이·성별)',
  katch: 'Katch-McArdle (370 + 21.6 × 제지방량)',
};

// 기초대사량. Katch-McArdle: 370 + 21.6 × 제지방량(kg), 제지방량 = 체중 × (1 − 체지방률/100)
// Mifflin-St Jeor: 10×체중 + 6.25×키 − 5×나이 + (남 +5 / 여 −161)
export function bmr(p) {
  const { weightKg, heightCm, age, sex } = p;
  const w = num(weightKg), h = num(heightCm), a = num(age);
  if (!(w > 0 && h > 0 && a > 0) || (sex !== 'male' && sex !== 'female')) return NaN;
  const bf = bodyFatPct(p);
  if (Number.isFinite(bf)) return 370 + 21.6 * w * (1 - bf / 100);
  return 10 * w + 6.25 * h - 5 * a + (sex === 'male' ? 5 : -161);
}

export function tdee(p) {
  return bmr(p) * activityFactor(p.activity);
}

export function bmi(weightKg, heightCm) {
  const w = num(weightKg), h = num(heightCm) / 100;
  if (!(w > 0 && h > 0)) return NaN;
  return w / (h * h);
}

export function isProfileComplete(p) {
  return !!p && Number.isFinite(tdee(p)) && num(p.goalKg) > 0;
}

/**
 * 하루 권장 칼로리.
 * p: { weightKg, heightCm, age, sex, activity, goalKg }
 * 반환: null(정보 부족) 또는 { bmr, tdee, target, deficit, mode, floor, floorApplied, weeklyChangeKg, weeksToGoal }
 */
export function dailyCalories(p) {
  if (!isProfileComplete(p)) return null;
  const b = bmr(p);
  const t = tdee(p);
  const w = num(p.weightKg);
  const goal = num(p.goalKg);
  const floor = Math.max(MIN_KCAL[p.sex], Math.round(b));

  let mode = 'maintain';
  if (w - goal > GOAL_TOLERANCE_KG) mode = 'lose';
  else if (goal - w > GOAL_TOLERANCE_KG) mode = 'gain';

  let target = t;
  let floorApplied = false;
  if (mode === 'lose') {
    const deficit = Math.min(MAX_DEFICIT, t * MAX_DEFICIT_RATIO);
    target = t - deficit;
    if (target < floor) {
      // 하한을 지키되, 유지 칼로리보다 많이 먹으라고 하지는 않는다.
      target = Math.min(floor, t);
      floorApplied = true;
    }
  } else if (mode === 'gain') {
    target = t + GAIN_SURPLUS;
  }

  target = roundTo(target, 10);
  const tdeeR = Math.round(t);
  const deficit = Math.max(0, tdeeR - target);
  const weeklyChangeKg = mode === 'gain'
    ? (GAIN_SURPLUS * 7) / KCAL_PER_KG
    : (deficit * 7) / KCAL_PER_KG;
  let weeksToGoal = null;
  if (mode !== 'maintain' && weeklyChangeKg > 0) {
    weeksToGoal = Math.ceil(Math.abs(w - goal) / weeklyChangeKg);
  }

  return {
    bmr: Math.round(b),
    bmrFormula: bmrFormula(p),
    tdee: tdeeR,
    target,
    deficit,
    mode,
    floor,
    floorApplied,
    weeklyChangeKg: Math.round(weeklyChangeKg * 100) / 100,
    weeksToGoal,
  };
}

// 끼니별 배분 (아침/점심/저녁/간식)
export const MEAL_SPLIT = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };

export function mealBudgets(target) {
  const out = {};
  for (const [k, r] of Object.entries(MEAL_SPLIT)) out[k] = roundTo(target * r, 10);
  return out;
}

// 하루 물 목표: 체중 1kg당 33ml, 100ml 단위, 1.5~3.5L 사이
export function waterGoalMl(weightKg) {
  const w = num(weightKg);
  if (!(w > 0)) return 2000;
  return Math.min(3500, Math.max(1500, roundTo(w * 33, 100)));
}

// 체중 기록 중 가장 최근 값 (날짜 기준)
export function latestWeight(weights) {
  if (!Array.isArray(weights) || weights.length === 0) return null;
  return [...weights].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
}
