// 아이폰 폭(390x844) 브라우저 확인 스크립트. 개발용이며 앱에는 포함되지 않는다.
// 준비: 빈 폴더에서 npm i playwright-core, Google Chrome 설치.
// 사이트를 http://localhost:8766/diet-app/ 하위 경로로 띄운 뒤 실행 (README '브라우저 확인' 참고). 주소는 BASE 환경 변수로 바꿀 수 있다.
// e2e: node e2e.mjs <스크린샷 폴더>   update: node update.mjs <사이트 루트> <스크린샷 폴더> (사이트 복사본의 버전을 바꿔 봄)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://localhost:8766/diet-app/';
const log = (...a) => console.log(...a);
const errors = [];
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true,
});
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
let n = 0;
const shot = async (name, full = false) => {
  await page.waitForTimeout(250);
  const css = await page.addStyleTag({ content: full ? '#toast{display:none!important} .tabbar{position:static!important} #view{padding-bottom:16px!important}' : '#toast{display:none!important}' });
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: full });
  await css.evaluate((el) => el.remove());
};
// 번호를 정해 찍는 스크린샷 (새 화면용, 기존 번호를 밀지 않음). sel을 주면 그 요소만
const shotAs = async (file, sel = null) => {
  await page.waitForTimeout(250);
  const css = await page.addStyleTag({ content: '#toast{display:none!important} .tabbar{position:static!important} #view{padding-bottom:16px!important}' });
  if (sel) await page.locator(sel).first().screenshot({ path: `${OUT}/${file}.png` });
  else await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: true });
  await css.evaluate((el) => el.remove());
};
const tab = async (label) => { await page.locator('#tabbar button', { hasText: label }).tap(); await page.waitForTimeout(150);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth); if (sw > 390) errors.push('FAIL: 가로 넘침 ' + label + ' ' + sw); };
const text = async (sel) => (await page.locator(sel).first().innerText()).trim();
const expect = (cond, msg) => { if (!cond) { errors.push('FAIL: ' + msg); log('FAIL', msg); } else log('ok', msg); };

await page.goto(BASE);
await page.waitForFunction(() => document.querySelector('#view h1'));
await page.waitForTimeout(800);
await shot('home-first-run');
expect((await page.content()).includes('내 정보를 먼저 입력해 주세요'), '첫 실행 안내');

// 내 정보
await tab('설정');
await page.fill('input[name=heightCm]', '175');
await page.fill('input[name=weightKg]', '80');
await page.fill('input[name=age]', '30');
await page.fill('input[name=goalKg]', '70');
await page.locator('button[data-action=sex][data-v=male]').tap();
await page.selectOption('select[name=activity]', 'light');
await page.locator('#profile-form button.primary').tap();
await page.waitForTimeout(300);
const t1 = await text('#toast');
expect(/권장 1,920kcal/.test(t1), `권장 칼로리 토스트: ${t1}`);
await shot('settings-profile', true);

// 오늘
await tab('오늘');
await page.locator('button[data-action=water][data-ml="250"]').tap();
await page.locator('button[data-action=water][data-ml="500"]').tap();
expect((await text('.card:has(.cups) .big-num')) === '750', '물 750ml');
expect((await page.content()).includes('목표 2,600ml'), '물 목표 80kg → 2,600ml');
await shot('home', true);

// 기록
await tab('기록');
await page.fill('#food-q', '김치찌개');
await page.waitForTimeout(200);
const first = await text('#food-results li .name');
expect(first === '김치찌개', `검색 첫 결과: ${first}`);
await page.locator('#food-results li button[data-action=food-pick]').first().tap();
await page.locator('.sheet button[data-s=servings][data-v="1.5"]').tap();
await shot('log-amount-sheet');
const kcal15 = await text('.sheet .info-box strong');
expect(kcal15 === '366kcal', `김치찌개 1.5인분(600g) = ${kcal15}`);
await page.locator('.sheet button[data-s=meal][data-v=lunch]').tap();
await page.locator('.sheet button[data-s=save]').tap();
// g 입력
await page.fill('#food-q', '쌀밥');
await page.waitForTimeout(200);
await page.locator('#food-results li button[data-action=food-pick]').first().tap();
await page.locator('.sheet button[data-s=mode][data-v=amount]').tap();
await page.fill('#amt-input', '200');
await page.waitForTimeout(100);
expect((await text('.sheet .info-box strong')) === '240kcal', '쌀밥 200ml = 240kcal');
await page.locator('.sheet button[data-s=save]').tap();
// 직접 입력
await page.locator('details summary', { hasText: '직접 입력' }).tap();
await page.fill('#custom-food input[name=name]', '편의점 샐러드');
await page.fill('#custom-food input[name=kcal]', '210');
await page.locator('#custom-food button').tap();
await page.waitForTimeout(200);
const statsLog = await page.locator('.stats .v').allInnerTexts();
expect(statsLog[1] === '816', `먹은 칼로리 366+240+210 = ${statsLog[1]}`);
expect(statsLog[2] === '1,104', `남은 칼로리 = ${statsLog[2]}`);
await page.fill('#food-q', '');
await page.dispatchEvent('#food-q', 'input');
await shot('log', true);

// 식단
await tab('식단');
await page.waitForTimeout(200);
await shot('plan-day', true);
const itemsText = await page.locator('.meal-card .meal-items').allInnerTexts();
expect(itemsText.length >= 3 && itemsText.every((t) => t.split('\n').every((l) => /[\d,]+kcal/.test(l))), '음식마다 양과 kcal: ' + itemsText[0].replace(/\n/g, ' / '));
expect(!/찌개|조림|국 /.test(itemsText.join(' ')), '조리 음식 없음');
const names0 = await page.locator('.meal-card .meal-items').allInnerTexts();
await page.locator('button[data-action=swap-meal][data-meal=lunch]').tap();
const names1 = await page.locator('.meal-card .meal-items').allInnerTexts();
expect(names1[1] !== names0[1] && names1[0] === names0[0] && names1[2] === names0[2], `점심만 바뀜: ${names0[1]} → ${names1[1]}`);
await page.locator('button[data-action=swap-day]').tap();
const names2 = await page.locator('.meal-card .meal-items').allInnerTexts();
expect(names2[0] !== names1[0] && names2[1] !== names1[1] && names2[2] !== names1[2], '하루 전체 바뀜');
await page.reload();
await page.waitForTimeout(800);
await tab('식단');
const names3 = await page.locator('.meal-card .meal-items').allInnerTexts();
expect(JSON.stringify(names3.slice(0, 3)) === JSON.stringify(names2.slice(0, 3)), '새로고침 후에도 고른 식단 유지');
expect((await page.content()).includes('식약처 영양성분 데이터'), '출처 안내 표시');
// 다음 날은 다른 메뉴
await page.locator('button[data-action=plan-date][data-delta="1"]').tap();
const tomorrow = await page.locator('.meal-card .meal-items').allInnerTexts();
await page.locator('button[data-action=plan-date][data-delta="1"]').tap();
const day2 = await page.locator('.meal-card .meal-items').allInnerTexts();
expect(tomorrow[1] !== day2[1] && tomorrow[2] !== day2[2], '날짜가 바뀌면 다른 점심·저녁: ' + tomorrow[2].replace(/\n/g, ' / ') + ' | ' + day2[2].replace(/\n/g, ' / '));
await page.locator('button[data-action=plan-date][data-delta=today]').tap();
// 먹었어요
await page.locator('button[data-action=eat-menu][data-meal=breakfast]').tap();
expect(/아침에 기록/.test(await text('#toast')), '추천 메뉴 기록');
// 내일 준비 (내일이 평일이면 아침 고정)
await page.locator('button[data-action=plan-view][data-v=tomorrow]').tap();
const tmr = await page.content();
const tmrWeekday = await page.evaluate(() => { const d = new Date(Date.now() + 86400000); return d.getDay() >= 1 && d.getDay() <= 5; });
expect(tmr.includes('준비할 것') && tmr.includes('계획 섭취') && (!tmrWeekday || tmr.includes('평일 고정')), '내일 준비 화면');
await shotAs('19-plan-tomorrow');
// 식단 설정: 평일 점심 목표, 두유 값 고치기
await page.fill('#meal-prefs-form input[name=lunchKcal]', '450');
await page.fill('#meal-prefs-form input[name=ov-soymilk-kcal]', '140');
await page.locator('#meal-prefs-form button.primary').tap();
await page.waitForTimeout(200);
expect(/식단 설정을 저장/.test(await text('#toast')), '식단 설정 저장');
expect((await page.content()).includes('포장 표시 확인 필요'), '두유: 포장 표시 확인 필요');
await shotAs('20-meal-prefs', '.card:has(#meal-prefs-form)');
await page.locator('button[data-action=plan-view][data-v=tomorrow]').tap();
expect(!tmrWeekday || (await page.content()).includes('(직접 입력한 값)'), '고친 두유 값 표시');
await page.locator('button[data-action=plan-view][data-v=day]').tap();
// 제외 음식
await page.fill('#dislike-form input', '고등어, 계란');
await page.locator('#dislike-form button').tap();
await page.locator('button[data-action=plan-view][data-v=week]').tap();
const weekText = await text('.card:has(.week-row)');
expect(!/고등어|달걀|계란/.test(weekText), '일주일 식단에 고등어·달걀 없음');
await shot('plan-week', true);
// 내 메뉴
await page.selectOption('#menu-form select[name=meal]', 'dinner');
await page.fill('#menu-form input[name=kcal]', '450');
await page.fill('#menu-form input[name=name]', '회사 앞 포케');
await page.fill('#menu-form input[name=items]', '연어, 현미밥, 채소');
await page.locator('#menu-form button').tap();
expect((await page.content()).includes('회사 앞 포케'), '내 메뉴 추가');

// 체중
await tab('목표');
await page.fill('#weight-form input[name=date]', '2026-12-01');
await page.fill('#weight-form input[name=kg]', '81.5');
await page.locator('#weight-form button').tap();
await page.fill('#weight-form input[name=date]', '2026-12-06');
await page.fill('#weight-form input[name=kg]', '80.6');
await page.locator('#weight-form button').tap();
const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; });
await page.fill('#weight-form input[name=date]', today);
await page.fill('#weight-form input[name=kg]', '79');
await page.locator('#weight-form button').tap();
const t2 = await text('#toast');
expect(/1,910kcal/.test(t2), `79kg로 다시 계산: ${t2}`);
expect(await page.locator('svg.chart polyline').count() === 1, '그래프');
await shot('body', true);

// 목표일·운동·칼로리 상세 (테스트용 가상 인물)
const addD = (d, n) => { const t = new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000); return t.toISOString().slice(0, 10); };
await tab('설정');
await page.fill('input[name=goalDate]', addD(today, 120));
await page.locator('#profile-form button.primary').tap();
await page.waitForTimeout(300);
await tab('오늘');
expect((await page.locator('.goal-card .dday').innerText()) === 'D-120', '홈 D-day');
expect((await page.content()).includes('목표일까지 하루 약'), '목표일 맞춤 안내');
const homeTarget = Number((await text('.card .stats .v')).replace(/,/g, ''));
// 79→70kg, 120일: 하루 약 578kcal 적자 = 식단 + 운동 평균 (유지 칼로리 2,391kcal)
expect(homeTarget >= 1500 && homeTarget < 2391 && (await page.content()).includes('운동 평균'), `목표일 계획 권장 섭취 ${homeTarget}`);
await shot('home-goal', true);
await tab('목표');
expect((await page.content()).includes('주차별 목표 체중'), '주차별 목표 체중');
const exHead = await text('.card:has(.ex-week) h2');
expect(/주 [34]회 × (60|70|80)분/.test(exHead), `운동 계획 ${exHead}`);
await page.selectOption('#ex-log-form select[name=ex]', 'jog');
await page.fill('#ex-log-form input[name=minutes]', '30');
await page.locator('#ex-log-form button').tap();
await page.waitForTimeout(200);
// 조깅 MET 7.5 × 79kg × 0.5h = 296kcal
expect((await page.content()).includes('조깅 30분') && (await page.content()).includes('약 296kcal'), '운동 기록 (MET × 체중 × 시간)');
expect((await page.content()).includes('순 적자 · 계획'), '칼로리 상세 (하루)');
await shot('goal', true);
await page.locator('button[data-action=cal-view][data-v=week]').tap();
expect((await page.content()).includes('유지 칼로리 × 7일'), '칼로리 상세 (최근 7일)');
await shot('calorie-week');
// 무리한 목표일 → 경고와 가능한 체중·날짜
await tab('설정');
await page.fill('input[name=goalDate]', addD(today, 14));
await page.locator('#profile-form button.primary').tap();
await page.waitForTimeout(300);
await tab('목표');
const warn = await text('.goal-card .warn-box');
expect(warn.includes('목표일이 무리예요') && /목표일에 약 [\d.]+kg/.test(warn) && /년 \d+월 \d+일/.test(warn), '무리한 목표 경고');
await shot('goal-unsafe');
// 빡세게
await tab('설정');
await page.locator('button[data-action=plan-mode][data-v=hard]').tap();
await page.locator('#profile-form button.primary').tap();
await page.waitForTimeout(300);
await tab('목표');
expect((await text('.goal-card .info-box')).includes('빡세게'), '빡세게 계획');
// 목표일 우선 (14일 뒤 목표일: 못 맞추면 가능한 체중·날짜와 경고)
await tab('설정');
await page.locator('button[data-action=plan-mode][data-v=priority]').tap();
await page.locator('#profile-form button.primary').tap();
await page.waitForTimeout(300);
await tab('목표');
const pr = await text('.goal-card');
expect(pr.includes('목표일 우선') && pr.includes('담석') && pr.includes('근육 손실') && /목표일엔 약 [\d.]+kg/.test(pr), '목표일 우선: 가능한 체중과 경고');
expect((await page.content()).includes('보통 걷기 (매일)'), '목표일 우선: 매일 걷기');
await shotAs('22-goal-priority', '.goal-card');
// 운동 설정: 주 4회, 아플 때 쉬운 대안
await tab('설정');
await page.selectOption('select[name=sessionsMin]', '4');
await page.locator('input[name=easy]').check();
await page.locator('#exercise-form button.primary').tap();
await page.waitForTimeout(300);
expect(/주 4회/.test(await text('#toast')), '운동 주 4회 저장');
await shot('settings-exercise', true);
// 원래대로 (뒤 확인은 목표일 없는 완만한 계획 기준)
await page.locator('button[data-action=plan-mode][data-v=date]').tap();
await page.fill('input[name=goalDate]', '');
await page.locator('#profile-form button.primary').tap();
await page.waitForTimeout(300);

// 알림·백업
await tab('설정');
await page.fill('input[name=lunch2]', '12:40');
await page.locator('#schedule-form button.primary').tap();
await page.waitForTimeout(200);
expect((await page.inputValue('input[name=lunch2]')) === '12:40', '3월 점심 12:40 저장');
await page.locator('details summary', { hasText: '캘린더' }).tap();
const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('button[data-action=ics-save]').tap()]);
const icsPath = `${OUT}/diet-reminders.ics`;
await dl.saveAs(icsPath);
const ics = fs.readFileSync(icsPath, 'utf8');
expect(ics.includes('RRULE:FREQ=DAILY;BYMONTH=1') && ics.includes('TZID=Asia/Seoul:20270101T113000') && ics.includes('BEGIN:VALARM') && /UID:diet-lunch-m03@diet-app.local[\s\S]*?T124000/.test(ics.replace(/\r\n /g, '')), '.ics 내려받기 내용 (3월 12:40 반영)');
await page.locator('button[data-action=tg-config]').tap();
await page.waitForTimeout(200);
const cfg = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
expect(cfg.targetKcal === 1910 && cfg.dislikes.includes('고등어') && cfg.customMenus.length === 1 && !('token' in cfg) && cfg.goal && cfg.goal.weightKg === 79 && cfg.goal.exercise.sessionsMin === 4, '텔레그램 설정 복사 (목표·운동 포함)');
expect(cfg.schedule.plan === '20:00' && cfg.mealPrefs.lunchKcal === 450 && cfg.mealPrefs.foodOverrides.soymilk.kcal === 140 && cfg.bmr > 0 && cfg.tdee > cfg.bmr && cfg.bmrFormula === 'mifflin', '설정 복사: 내일 계획 시각·식단 설정·BMR/TDEE');
fs.writeFileSync(`${OUT}/telegram-config-sample.json`, JSON.stringify(cfg, null, 2));
const [bk] = await Promise.all([page.waitForEvent('download'), page.locator('button[data-action=export]').tap()]);
await bk.saveAs(`${OUT}/backup.json`);
await shot('settings-reminders', true);

// 출처
await page.locator('button[data-action=sources]').first().tap();
await shot('sources-sheet');
await page.locator('.sheet button[data-action=sheet-close]').tap();

// Claude에게 물어보기
await tab('오늘');
await page.locator('button[data-action=ask-open]').tap();
await page.fill('#ask-q', '저녁 회식 전에 점심은 어떻게 먹을까요?');
await page.locator('.sheet button[data-s=copy]').tap();
await page.waitForTimeout(200);
const clip = await page.evaluate(() => navigator.clipboard.readText());
expect(clip.includes('[하루 권장 칼로리] 1910kcal') && clip.includes('김치찌개') && clip.includes('고등어, 계란') && clip.endsWith('어떻게 먹을까요?'), '질문 글 복사');
expect(!/175|79kg|30세/.test(clip), '복사 글에 키·몸무게·나이 없음');
fs.writeFileSync(`${OUT}/ask-sample.txt`, clip);
await shot('ask-sheet');
await page.locator('.sheet button[data-action=sheet-close]').tap();

// 체지방률 → Katch-McArdle (가상 값)
await tab('설정');
await page.fill('input[name=bodyFatPct]', '25');
await page.locator('#profile-form button.primary').tap();
await page.waitForTimeout(300);
expect((await page.content()).includes('Katch-McArdle'), '체지방률 입력 → Katch-McArdle 표시');
await shotAs('21-profile-bodyfat', '.card:has(#profile-form)');
await page.locator('button[data-action=tg-config]').tap();
await page.waitForTimeout(200);
const cfg2 = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
// 79kg, 25% → 370 + 21.6 × 59.25 = 1,650
expect(cfg2.bmrFormula === 'katch' && cfg2.bmr === 1650 && cfg2.goal.bodyFatPct === 25, `설정 복사 Katch BMR ${cfg2.bmr}`);

// 백업 가져오기: 지우고 복원
page.once('dialog', (d) => d.accept());
await tab('설정');
await page.locator('button[data-action=reset]').tap();
await page.waitForTimeout(200);
page.once('dialog', (d) => d.accept());
await page.setInputFiles('#import-file', `${OUT}/backup.json`);
await page.waitForTimeout(400);
await tab('목표');
expect((await page.locator('.card:has(#weight-form) .stats .v').first().innerText()) === '79', '백업 복원 후 체중 79');

// 오프라인
await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 }).catch(() => {});
await page.reload();
await page.waitForTimeout(800);
await ctx.setOffline(true);
await page.reload();
await page.waitForTimeout(1000);
await tab('기록');
await page.fill('#food-q', '비빔밥');
await page.waitForTimeout(200);
expect((await page.locator('#food-results li').count()) > 3, '오프라인에서 열고 음식 검색');
await shot('offline-log');
await ctx.setOffline(false);

fs.writeFileSync(`${OUT}/errors.txt`, errors.join('\n'));
log('\nERRORS:', errors.length ? errors : 'none');
await browser.close();
