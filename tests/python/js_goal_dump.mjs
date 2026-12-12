// test_parity.py가 부른다: stdin의 [{p, today}]를 앱의 js/goal.js로 계산해 JSON으로 출력.
import { readFileSync } from 'node:fs';
import { goalPlan } from '../../js/goal.js';

const cases = JSON.parse(readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(cases.map((c) => goalPlan(c.p, c.today))));
