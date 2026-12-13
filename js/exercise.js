// 운동 계획과 소비 칼로리 추정. 순수 함수만 둔다 (worker/src/goal.py와 같은 결과를 내야 한다).
//
// 소비 칼로리 = MET × 체중(kg) × 시간(h)  (MET 값: 2024 Adult Compendium of Physical Activities)
// 하루 적자 계산에는 (MET − 1) × 체중 × 시간만 더한다. 쉬고 있을 때의 1 MET 몫은
// 기초대사량·활동대사량(활동 계수)에 이미 들어 있어서, 그대로 더하면 이중으로 계산된다.
// 그래서 '활동량'은 운동을 뺀 평소 생활 기준으로 고르게 한다.

// code: Compendium 활동 코드, easy: 아프거나 힘들 때 바꿔 할 쉬운 운동
export const EXERCISES = {
  walk_brisk: { label: '빠르게 걷기', met: 4.8, code: '17200', kind: 'aerobic', easy: 'walk' },
  walk: { label: '보통 걷기', met: 3.8, code: '17190', kind: 'aerobic', easy: null },
  jog: { label: '조깅', met: 7.5, code: '12020', kind: 'aerobic', easy: 'walk_brisk', impact: 'high' },
  bike: { label: '실내 자전거', met: 6.8, code: '01200', kind: 'aerobic', easy: 'bike_easy' },
  bike_easy: { label: '실내 자전거 (가볍게)', met: 5.0, code: '01216', kind: 'aerobic', easy: null },
  elliptical: { label: '일립티컬', met: 5.0, code: '02048', kind: 'aerobic', easy: 'bike_easy' },
  swim: { label: '수영 (자유형, 천천히)', met: 5.8, code: '18240', kind: 'aerobic', easy: 'water_walk' },
  water_walk: { label: '물속 걷기', met: 4.8, code: '18368', kind: 'aerobic', easy: null },
  strength: { label: '근력 운동 (기구·덤벨, 8~15회씩 여러 동작)', met: 3.5, code: '02054', kind: 'strength', easy: 'stretch' },
  calisthenics: { label: '맨몸 근력 (스쿼트·런지·팔굽혀펴기)', met: 3.8, code: '02022', kind: 'strength', easy: 'sit_stand' },
  sit_stand: { label: '의자에서 앉았다 일어서기', met: 2.8, code: '02340', kind: 'strength', easy: null },
  stretch: { label: '스트레칭', met: 2.3, code: '02101', kind: 'strength', easy: null },
};
export const AEROBIC_CHOICES = ['walk_brisk', 'walk', 'jog', 'bike', 'elliptical', 'swim', 'water_walk'];
export const STRENGTH_CHOICES = ['strength', 'calisthenics'];

// BMI 30 이상이면 충격이 큰 운동(달리기·점프류)을 기본 계획에서 빼고 빠르게 걷기로 바꾼다.
// 근거: MSD 매뉴얼 '적절한 운동의 선택' — 걷기는 관절에 비교적 무리가 적고, 자전거·일립티컬은 충격이 적다.
export const LOW_IMPACT_BMI = 30;
export const isHighImpact = (id) => EXERCISES[id]?.impact === 'high';

// 근력 운동은 주 2일 이상 (질병관리청 신체활동 지침, 대한비만학회 2020 지침: 주 2~4회), 한 번에 30분
export const STRENGTH_DAYS = 2;
export const STRENGTH_MINUTES = 30;

export function defaultExercise() {
  return {
    days: [1, 2, 3, 4, 5, 6], // 운동할 수 있는 요일 (0=일)
    sessionsMin: 3, sessionsMax: 4, // 주 3~4회
    minutesMin: 60, minutesMax: 80, // 한 번에 60~80분
    aerobic: 'walk_brisk',
    strength: 'strength',
    easy: false, // 아프거나 힘들 때: 쉬운 대안으로 바꾼다
  };
}

const r = (x) => Math.floor(x + 0.5); // JS Math.round와 같은 동작 (Python 쪽과 맞춘다)

/** 운동 한 가지의 소비 칼로리 추정. gross: MET×kg×h, net: (MET−1)×kg×h */
export function exerciseKcal(id, minutes, kg) {
  const e = EXERCISES[id];
  if (!e || !(kg > 0) || !(minutes > 0)) return { gross: 0, net: 0 };
  return { gross: r((e.met * kg * minutes) / 60), net: r(((e.met - 1) * kg * minutes) / 60) };
}

/** 주 n회 · 한 번 m분의 조합. 한 주 운동 시간이 적은 것부터. */
export function exerciseLevels(ex) {
  const avail = (ex.days || []).length;
  const out = [];
  const nMax = Math.min(ex.sessionsMax, avail);
  const nMin = Math.min(ex.sessionsMin, nMax);
  for (let n = nMin; n <= nMax; n++) {
    for (let m = ex.minutesMin; m <= ex.minutesMax; m += 10) if (n > 0 && m > 0) out.push({ sessions: n, minutes: m });
  }
  return out.sort((a, b) => a.sessions * a.minutes - b.sessions * b.minutes || a.sessions - b.sessions);
}

/** 운동할 수 있는 요일 중 n일을 고르게 뽑는다 (월요일 쪽부터). */
export function pickDays(days, n) {
  const sorted = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // 월~일 순
  if (n >= sorted.length) return sorted;
  return Array.from({ length: n }, (_, i) => sorted[Math.floor((i * sorted.length) / n)]);
}

/**
 * 한 주 운동 계획.
 * 반환: { sessions, minutes, byWeekday: {0..6: [{id,label,minutes,met,code,gross,net}]}, weeklyGross, weeklyNet }
 */
export function weekExercise(ex, level, kg, lowImpact = false) {
  const byWeekday = {};
  for (let d = 0; d < 7; d++) byWeekday[d] = [];
  if (!level) return { sessions: 0, minutes: 0, byWeekday, weeklyGross: 0, weeklyNet: 0 };
  const days = pickDays(ex.days || [], level.sessions);
  const swap = (id) => {
    const x = ex.easy && EXERCISES[id].easy ? EXERCISES[id].easy : id;
    return lowImpact && isHighImpact(x) ? 'walk_brisk' : x;
  };
  let weeklyGross = 0;
  let weeklyNet = 0;
  days.forEach((d, i) => {
    // 근력 운동 날은 고르게: 1·3번째 운동일 (주 3~4회 기준)
    const strengthDay = i % 2 === 0 && Math.floor(i / 2) < STRENGTH_DAYS;
    const parts = [];
    if (strengthDay) parts.push([swap(ex.strength), Math.min(STRENGTH_MINUTES, level.minutes)]);
    const rest = level.minutes - (strengthDay ? Math.min(STRENGTH_MINUTES, level.minutes) : 0);
    if (rest > 0) parts.push([swap(ex.aerobic), rest]);
    for (const [id, minutes] of parts) {
      const e = EXERCISES[id];
      const k = exerciseKcal(id, minutes, kg);
      byWeekday[d].push({ id, label: e.label, minutes, met: e.met, code: e.code, gross: k.gross, net: k.net });
      weeklyGross += k.gross;
      weeklyNet += k.net;
    }
  });
  return { sessions: level.sessions, minutes: level.minutes, byWeekday, weeklyGross, weeklyNet };
}

export function normalizeExercise(raw) {
  const d = defaultExercise();
  const o = raw && typeof raw === 'object' ? raw : {};
  const int = (v, lo, hi, def) => (Number.isInteger(v) && v >= lo && v <= hi ? v : def);
  const days = Array.isArray(o.days) ? [...new Set(o.days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))] : d.days;
  const sessionsMin = int(o.sessionsMin, 1, 7, d.sessionsMin);
  const sessionsMax = Math.max(sessionsMin, int(o.sessionsMax, 1, 7, d.sessionsMax));
  const minutesMin = int(o.minutesMin, 10, 180, d.minutesMin);
  const minutesMax = Math.max(minutesMin, int(o.minutesMax, 10, 180, d.minutesMax));
  return {
    days,
    sessionsMin, sessionsMax,
    minutesMin: minutesMin - (minutesMin % 10), minutesMax: minutesMax - (minutesMax % 10),
    aerobic: AEROBIC_CHOICES.includes(o.aerobic) ? o.aerobic : d.aerobic,
    strength: STRENGTH_CHOICES.includes(o.strength) ? o.strength : d.strength,
    easy: o.easy === true,
  };
}
