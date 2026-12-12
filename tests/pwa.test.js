import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { APP_VERSION } from '../js/version.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const sw = read('sw.js');
const assets = JSON.parse(`[${/const ASSETS = \[([\s\S]*?)\];/.exec(sw)[1].replace(/'/g, '"').replace(/,\s*$/, '')}]`);

test('sw.js VERSION과 앱 버전이 같다', () => {
  assert.equal(/const VERSION = '([^']+)'/.exec(sw)[1], APP_VERSION);
});

test('미리 받는 파일이 모두 있고, js 파일이 빠짐없이 들어 있다', () => {
  for (const a of assets) if (a !== './') assert.ok(existsSync(new URL(a, root)), a);
  for (const f of readdirSync(new URL('js/', root))) assert.ok(assets.includes(`js/${f}`), `js/${f} 미포함`);
});

test('하위 경로(GitHub Pages)에서도 되도록 상대 경로만 쓴다', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(!m[1].startsWith('/') && !/^https?:/.test(m[1]), m[1]);
  for (const a of assets) assert.ok(!a.startsWith('/'), a);
  const man = JSON.parse(read('manifest.webmanifest'));
  assert.equal(man.start_url, './');
  assert.equal(man.scope, './');
  for (const i of man.icons) assert.ok(existsSync(new URL(i.src, root)), i.src);
  assert.match(html, /rel="apple-touch-icon" href="icons\/apple-touch-icon.png"/);
  assert.ok(!/fetch\('\//.test(read('js/app.js')));
});

test('코드에 개인정보·비밀값이 없다', () => {
  const files = ['js/app.js', 'js/store.js', 'worker/wrangler.toml', 'worker/src/entry.py', 'worker/src/notify.py'];
  for (const f of files) {
    const s = read(f);
    assert.ok(!/@gmail\.com|bot\d{6,}:/.test(s), f);
  }
});
