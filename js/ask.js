// 'Claude에게 물어보기': 질문과 함께 붙여 넣을 글을 만든다.
// 이름·연락처 같은 신원 정보는 앱에 저장하지 않으며, 여기에도 넣지 않는다.
// 키·몸무게·나이 같은 신체 정보도 넣지 않고, 계산된 권장 칼로리만 담는다.

import { MEAL_LABEL, MEAL_ORDER } from './meals.js';
import { entryTotals, amountLabel } from './nutrition.js';
import { formatKo } from './date.js';

/**
 * ctx: {
 *   question, date, target(권장 kcal 또는 null), eaten: 기록 항목(nutrition.js 형식),
 *   plan: { meals: {breakfast, lunch, dinner, snack}, total }, dislikes: []
 * }
 */
export function buildAskText({ question, date, target, eaten = [], plan, dislikes = [] }) {
  const lines = [];
  lines.push('식단 관리 앱에서 가져온 정보예요. 이걸 참고해서 아래 질문에 답해 주세요.');
  lines.push('');
  lines.push(`[날짜] ${formatKo(date, { withYear: true })}`);
  lines.push(`[하루 권장 칼로리] ${target ? `${target}kcal` : '아직 계산 전 (내 정보 미입력)'}`);

  const eatenTotal = eaten.reduce((s, e) => s + entryTotals(e).kcal, 0);
  lines.push('');
  lines.push(`[오늘 먹은 음식] 합계 ${Math.round(eatenTotal)}kcal${target ? `, 남은 칼로리 ${Math.round(target - eatenTotal)}kcal` : ''}`);
  if (!eaten.length) lines.push('- 아직 기록 없음');
  for (const meal of MEAL_ORDER) {
    for (const e of eaten.filter((x) => x.meal === meal)) {
      lines.push(`- ${MEAL_LABEL[meal]}: ${e.name} ${amountLabel(e)} (${entryTotals(e).kcal}kcal)`);
    }
  }

  lines.push('');
  lines.push('[앱이 추천한 오늘 식단] (칼로리는 식약처 영양성분 데이터로 계산한 추정치, 권장 칼로리에 맞춰 양을 배수로 조절)');
  if (plan) {
    for (const meal of MEAL_ORDER) {
      const m = plan.meals?.[meal];
      if (m) lines.push(`- ${MEAL_LABEL[meal]}: ${m.name}${m.portion && m.portion !== 1 ? ` (양 ${m.portion}배)` : ''} (약 ${m.kcal}kcal)`);
    }
    lines.push(`- 합계 약 ${plan.total}kcal`);
  } else {
    lines.push('- 없음');
  }

  lines.push('');
  lines.push(`[먹지 않는 음식] ${dislikes.length ? dislikes.join(', ') : '없음'}`);
  lines.push('');
  lines.push('[질문]');
  lines.push(String(question || '').trim() || '(질문을 적어 주세요)');
  return lines.join('\n');
}
