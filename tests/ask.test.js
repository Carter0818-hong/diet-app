import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAskText } from '../js/ask.js';

test('질문 글에 권장 칼로리·먹은 음식·추천 식단·제외 음식이 들어간다', () => {
  const text = buildAskText({
    question: '저녁에 치킨 먹어도 될까요?',
    date: '2026-12-12',
    target: 1750,
    eaten: [
      { name: '김밥', meal: 'lunch', per100: { kcal: 140 }, unit: 'g', serving: 230, amount: 230 },
      { name: '바나나', meal: 'snack', perServing: { kcal: 90 }, qty: 2 },
    ],
    plan: { meals: { breakfast: { name: '그릭요거트 볼', kcal: 380 }, lunch: { name: '비빔밥', kcal: 600 }, dinner: { name: '연어 샐러드', kcal: 450 }, snack: null }, total: 1430 },
    dislikes: ['오이', '고등어'],
  });
  assert.match(text, /1750kcal/);
  assert.match(text, /점심: 김밥 1인분 \(230g\) \(322kcal\)/);
  assert.match(text, /간식: 바나나 x2 \(180kcal\)/);
  assert.match(text, /합계 502kcal, 남은 칼로리 1248kcal/);
  assert.match(text, /저녁: 연어 샐러드 \(약 450kcal\)/);
  assert.match(text, /식약처 영양성분 데이터로 계산한 추정치/);
  assert.match(text, /오이, 고등어/);
  assert.match(text, /저녁에 치킨 먹어도 될까요\?$/);
});

test('신체 정보·신원 정보 항목은 담지 않는다', () => {
  const text = buildAskText({ question: 'q', date: '2026-12-12', target: null, eaten: [], plan: null, dislikes: [] });
  for (const w of ['키', '몸무게', '나이', '이름', '이메일', '성별']) assert.ok(!text.includes(`[${w}`), w);
  assert.match(text, /내 정보 미입력/);
  assert.match(text, /아직 기록 없음/);
});
