// 저장 형식과 백업(JSON) 처리. localStorage 접근은 app.js에서만 한다.

import { defaultSchedule, defaultLunchTimes, isValidTime } from './schedule.js';
import { defaultReminderOptions } from './ics.js';
import { defaultExercise, normalizeExercise, EXERCISES } from './exercise.js';
import { normalizePrefs } from './plan.js';
import { normalizeOverrides } from './menu-data.js';

export const STORAGE_KEY = 'diet-app/v1';
export const SCHEMA_VERSION = 1;

export function defaultState() {
  return {
    schema: SCHEMA_VERSION,
    // goalDate: 감량 목표일, planMode: 'date'(목표일 맞춤) | 'hard'(빡세게) | 'priority'(목표일 우선), goalStart*: 목표를 정한 날과 그때 체중
    // bodyFatPct: 체지방률(%, 선택). 넣으면 기초대사량을 Katch-McArdle로 계산한다.
    profile: { heightCm: '', age: '', sex: '', activity: 'sedentary', goalKg: '', waterGoalMl: '', goalDate: '', planMode: 'date', goalStartKg: '', goalStartDate: '', bodyFatPct: '' },
    weights: [], // [{ date, kg }]
    foodLog: {}, // { 'YYYY-MM-DD': [기록 항목] }  항목 형식은 nutrition.js 참고
    water: {}, // { 'YYYY-MM-DD': ml }
    customFoods: [], // [{ id, name, kcal, unit, cat }]
    customMenus: [], // [{ id, meal, ctx, name, items, kcal, tip }]
    dislikes: [],
    pinned: {}, // { 'YYYY-MM-DD': { meal: menuId } }
    schedule: defaultSchedule(),
    reminders: defaultReminderOptions(),
    exercise: defaultExercise(), // 운동 가능 요일·횟수·시간·종류
    exerciseLog: {}, // { 'YYYY-MM-DD': [{ id, ex, minutes, gross, net }] }
    // 식단 설정: 평일 점심 목표 kcal, 평일 아침 고정 조합('' = 날마다 바꾸기), 두유·요프로 값 고치기
    mealPrefs: { lunchKcal: 500, weekdayBreakfast: 'bw01', foodOverrides: {} },
  };
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 저장된(또는 가져온) 값을 현재 형식에 맞게 정리. 모르는 값은 기본값으로. */
export function normalizeState(raw) {
  const d = defaultState();
  if (!isObj(raw)) return d;
  const s = { ...d };

  if (isObj(raw.profile)) s.profile = { ...d.profile, ...pick(raw.profile, Object.keys(d.profile)) };
  if (Array.isArray(raw.weights)) {
    const byDate = new Map();
    for (const w of raw.weights) {
      const kg = Number(w?.kg);
      if (DATE_RE.test(w?.date) && kg > 0 && kg < 500) byDate.set(w.date, { date: w.date, kg });
    }
    s.weights = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  if (isObj(raw.foodLog)) {
    s.foodLog = {};
    for (const [date, list] of Object.entries(raw.foodLog)) {
      if (!DATE_RE.test(date) || !Array.isArray(list)) continue;
      const clean = list.map(cleanEntry).filter(Boolean);
      if (clean.length) s.foodLog[date] = clean;
    }
  }
  if (isObj(raw.water)) {
    s.water = {};
    for (const [date, ml] of Object.entries(raw.water)) if (DATE_RE.test(date) && Number(ml) > 0) s.water[date] = Number(ml);
  }
  if (Array.isArray(raw.customFoods)) s.customFoods = raw.customFoods.filter((f) => f && f.name && Number.isFinite(Number(f.kcal)));
  if (Array.isArray(raw.customMenus)) s.customMenus = raw.customMenus.filter((m) => m && m.name && m.meal && Number.isFinite(Number(m.kcal)));
  if (Array.isArray(raw.dislikes)) s.dislikes = raw.dislikes.filter((x) => typeof x === 'string' && x.trim());
  if (isObj(raw.pinned)) s.pinned = raw.pinned;

  if (isObj(raw.schedule)) {
    const sc = { ...d.schedule };
    for (const k of ['wake', 'breakfast', 'dinner', 'bed', 'plan']) if (isValidTime(raw.schedule[k])) sc[k] = raw.schedule[k];
    if (Array.isArray(raw.schedule.lunchByMonth)) {
      const def = defaultLunchTimes();
      sc.lunchByMonth = def.map((t, i) => (isValidTime(raw.schedule.lunchByMonth[i]) ? raw.schedule.lunchByMonth[i] : t));
    }
    if (Array.isArray(raw.schedule.water)) sc.water = raw.schedule.water.filter(isValidTime);
    if (Array.isArray(raw.schedule.workdays)) sc.workdays = raw.schedule.workdays.map(Number).filter((n) => n >= 0 && n <= 6);
    s.schedule = sc;
  }
  if (isObj(raw.exercise)) s.exercise = normalizeExercise(raw.exercise);
  if (isObj(raw.exerciseLog)) {
    s.exerciseLog = {};
    for (const [date, list] of Object.entries(raw.exerciseLog)) {
      if (!DATE_RE.test(date) || !Array.isArray(list)) continue;
      const clean = list
        .filter((x) => isObj(x) && EXERCISES[x.ex] && Number(x.minutes) > 0 && Number(x.minutes) <= 600)
        .map((x) => ({ id: String(x.id || ''), ex: x.ex, minutes: Number(x.minutes), gross: Number(x.gross) || 0, net: Number(x.net) || 0 }));
      if (clean.length) s.exerciseLog[date] = clean;
    }
  }
  if (!['date', 'hard', 'priority'].includes(s.profile.planMode)) s.profile.planMode = 'date';
  if (s.profile.goalDate && !DATE_RE.test(s.profile.goalDate)) s.profile.goalDate = '';
  if (isObj(raw.mealPrefs)) s.mealPrefs = { ...normalizePrefs(raw.mealPrefs), foodOverrides: normalizeOverrides(raw.mealPrefs.foodOverrides) };
  if (isObj(raw.reminders)) s.reminders = { ...d.reminders, ...pick(raw.reminders, Object.keys(d.reminders)) };
  return s;
}

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const finite = (v) => Number.isFinite(Number(v));
const nOrNull = (v) => (v == null || v === '' || !finite(v) ? null : Number(v));
const macros = (o) => ({ kcal: Number(o.kcal), p: nOrNull(o.p), f: nOrNull(o.f), c: nOrNull(o.c) });

function cleanEntry(e) {
  if (!e || typeof e.name !== 'string' || !e.name.trim()) return null;
  const base = { id: String(e.id || uid()), name: e.name.slice(0, 80), meal: MEALS.includes(e.meal) ? e.meal : 'snack' };
  if (e.per100 && finite(e.per100.kcal) && Number(e.amount) > 0) {
    return {
      ...base, src: 'mfds', foodId: String(e.foodId || ''), unit: e.unit === 'ml' ? 'ml' : 'g',
      serving: Number(e.serving) > 0 ? Number(e.serving) : null, per100: macros(e.per100), amount: Number(e.amount),
    };
  }
  if (e.perServing && finite(e.perServing.kcal)) {
    return { ...base, src: 'custom', perServing: macros(e.perServing), qty: Number(e.qty) > 0 ? Number(e.qty) : 1 };
  }
  if (finite(e.kcal)) {
    return { ...base, src: 'custom', perServing: { kcal: Number(e.kcal), p: null, f: null, c: null }, qty: Number(e.qty) > 0 ? Number(e.qty) : 1 };
  }
  return null;
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out;
}

export function exportJSON(state, now = new Date()) {
  return JSON.stringify({ app: 'diet-app', exportedAt: now.toISOString(), ...state }, null, 2);
}

export function importJSON(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('JSON 형식이 아니에요.');
  }
  if (!isObj(raw) || (raw.app !== 'diet-app' && raw.schema !== SCHEMA_VERSION)) {
    throw new Error('이 앱에서 내보낸 백업 파일이 아니에요.');
  }
  return normalizeState(raw);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
