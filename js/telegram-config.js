// 텔레그램 발송기(worker/)에 넣을 설정. 봇 토큰·chat ID는 넣지 않는다.
// 앱 화면과 같은 식단이 나오도록 권장 칼로리, 제외 음식, 내 메뉴, 고정한 메뉴, 시간을 담는다.

import { todayStr, addDays } from './date.js';
import { latestWeight } from './calc.js';

export const CONFIG_VERSION = 2;

export function telegramConfig(state, { calories, waterGoal }, today = todayStr()) {
  const pinned = {};
  for (let i = 0; i < 14; i++) {
    const d = addDays(today, i);
    if (state.pinned?.[d] && Object.keys(state.pinned[d]).length) pinned[d] = state.pinned[d];
  }
  const sc = state.schedule;
  return {
    v: CONFIG_VERSION,
    targetKcal: calories ? calories.target : null,
    waterGoalMl: waterGoal,
    // 기초대사량·유지 칼로리 (알림에 보여줄 값. goal이 있으면 발송기가 그날 체중으로 다시 계산한다)
    bmr: calories ? calories.bmr : null,
    bmrFormula: calories ? calories.bmrFormula : null,
    tdee: calories ? calories.tdee : null,
    // 식단 설정: 평일 점심 목표, 평일 아침 고정 조합, 두유·요프로 값
    mealPrefs: state.mealPrefs,
    schedule: {
      wake: sc.wake,
      lunchByMonth: sc.lunchByMonth,
      dinner: sc.dinner,
      bed: sc.bed,
      plan: sc.plan, // 다음 날 계획 알림 시각 (없는 예전 설정은 발송기가 20:00으로 본다)
      water: sc.water,
      workdays: sc.workdays,
    },
    dislikes: state.dislikes,
    customMenus: state.customMenus.map(({ id, meal, ctx, name, kcal, items }) => ({ id, meal, ctx, name, kcal, items, custom: true })),
    pinned,
    // 목표일 계획 입력 (발송기가 날마다 D-day·이번 주 목표·운동·권장 섭취를 앱과 같은 식으로 계산한다).
    // 키·몸무게 같은 개인 값이므로 저장소가 아니라 Workers secret(CONFIG)에만 넣는다.
    goal: goalInput(state),
  };
}

function goalInput(state) {
  const p = state.profile;
  const last = latestWeight(state.weights);
  if (!last || !p.sex || !(Number(p.goalKg) > 0)) return null;
  return {
    sex: p.sex,
    age: Number(p.age),
    heightCm: Number(p.heightCm),
    activity: p.activity,
    weightKg: last.kg,
    weightDate: last.date,
    goalKg: Number(p.goalKg),
    goalDate: p.goalDate || '',
    planMode: p.planMode || 'date',
    bodyFatPct: p.bodyFatPct === '' || p.bodyFatPct == null ? null : Number(p.bodyFatPct),
    exercise: state.exercise,
  };
}
