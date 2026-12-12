// 아이폰 폭(390x844) 브라우저 확인 스크립트. 개발용이며 앱에는 포함되지 않는다.
// 준비: 빈 폴더에서 npm i playwright-core, Google Chrome 설치.
// 사이트를 http://localhost:8766/diet-app/ 하위 경로로 띄운 뒤 실행 (README '브라우저 확인' 참고). 주소는 BASE 환경 변수로 바꿀 수 있다.
// e2e: node e2e.mjs <스크린샷 폴더>   update: node update.mjs <사이트 루트> <스크린샷 폴더> (사이트 복사본의 버전을 바꿔 봄)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const SITE = process.argv[2], OUT = process.argv[3], SHOT = process.argv[4] || 'update-banner';
const BASE = process.env.BASE || 'http://localhost:8766/diet-app/';
const V1 = fs.readFileSync(`${SITE}/diet-app/sw.js`, 'utf8').match(/VERSION = '([^']+)'/)[1];
const V2 = `${V1}-next`;
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.goto(BASE);
await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(async () => { await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller); });
const v1 = await p.evaluate(() => caches.keys());
for (const f of ['sw.js', 'js/version.js']) {
  const path = `${SITE}/diet-app/${f}`;
  fs.writeFileSync(path, fs.readFileSync(path, 'utf8').replace(V1, V2));
}
await p.locator('#tabbar button', { hasText: '설정' }).tap();
await p.locator('button[data-action=check-update]').tap();
await p.waitForSelector('#update-banner:not([hidden])', { timeout: 15000 });
await p.screenshot({ path: `${OUT}/${SHOT}.png` });
await Promise.all([p.waitForEvent('load'), p.locator('#update-apply').tap()]);
await p.waitForTimeout(800);
await p.locator('#tabbar button', { hasText: '설정' }).tap();
const txt = await p.locator('#view .note', { hasText: '업데이트 확인' }).innerText();
const v2 = await p.evaluate(() => caches.keys());
console.log('caches before', v1, 'after', v2, '|', txt);
console.log(txt.includes(V2) && v2.length === 1 && v2[0].endsWith(V2) ? 'UPDATE OK' : 'UPDATE FAIL');
for (const f of ['sw.js', 'js/version.js']) {
  const path = `${SITE}/diet-app/${f}`;
  fs.writeFileSync(path, fs.readFileSync(path, 'utf8').replace(V2, V1));
}
await b.close();
