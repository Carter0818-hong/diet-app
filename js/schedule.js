// 하루 일정(기상·식사·취침)과 달별 점심 시간.

export function defaultLunchTimes() {
  // 1월 11:30, 2월 12:00, 3월 11:30 ... 홀수 달 11:30, 짝수 달 12:00
  return Array.from({ length: 12 }, (_, i) => ((i + 1) % 2 === 1 ? '11:30' : '12:00'));
}

export function defaultSchedule() {
  return {
    wake: '07:00',
    breakfast: '07:30',
    lunchByMonth: defaultLunchTimes(),
    dinner: '19:00',
    bed: '24:00',
    plan: '20:00', // 다음 날 계획 알림 (텔레그램)
    water: ['09:30', '11:00', '14:00', '15:30', '17:00', '21:00'],
    workdays: [1, 2, 3, 4, 5], // 회사 점심을 먹는 요일 (0=일)
  };
}

const TIME_RE = /^([01]?\d|2[0-4]):([0-5]\d)$/;

export function isValidTime(s) {
  const m = TIME_RE.exec(String(s || '').trim());
  if (!m) return false;
  return !(Number(m[1]) === 24 && Number(m[2]) !== 0);
}

// 'HH:MM' -> 분. '24:00'은 1440.
export function toMinutes(s) {
  if (!isValidTime(s)) return NaN;
  const [h, m] = String(s).trim().split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(total) {
  const t = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function lunchTimeFor(schedule, month) {
  const t = schedule?.lunchByMonth?.[month - 1];
  return isValidTime(t) ? t : defaultLunchTimes()[month - 1];
}

// 취침 시각(분). 기상보다 이르면 다음 날로 본다. 예: 기상 07:00, 취침 00:30 -> 1470
export function bedMinutes(schedule) {
  let bed = toMinutes(schedule.bed);
  const wake = toMinutes(schedule.wake);
  if (bed <= wake) bed += 1440;
  return bed;
}

// <input type="time">은 24:00을 못 받으므로 00:00으로 바꿔 보여준다.
export function toInputTime(s) {
  return s === '24:00' ? '00:00' : s;
}
