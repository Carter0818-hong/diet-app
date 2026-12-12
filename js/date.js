// 날짜는 기기 로컬 기준 'YYYY-MM-DD' 문자열로 다룬다.

const pad = (n) => String(n).padStart(2, '0');

export function toDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayStr(now = new Date()) {
  return toDateStr(now);
}

export function parseDateStr(s) {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

// 문자열 날짜끼리 계산할 때는 UTC 자정으로 바꿔 시간대/서머타임 영향을 없앤다.
function utc(s) {
  const { y, m, d } = parseDateStr(s);
  return Date.UTC(y, m - 1, d);
}

export function addDays(s, n) {
  const t = new Date(utc(s) + n * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function dayNumber(s) {
  return Math.floor(utc(s) / 86400000);
}

// 0=일 ... 6=토
export function weekday(s) {
  return new Date(utc(s)).getUTCDay();
}

export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

export function formatKo(s, { withYear = false } = {}) {
  const { y, m, d } = parseDateStr(s);
  const base = `${m}월 ${d}일 (${WEEKDAY_KO[weekday(s)]})`;
  return withYear ? `${y}년 ${base}` : base;
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
