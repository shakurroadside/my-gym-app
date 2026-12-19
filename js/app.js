import { LIBRARY, LIB, MUSCLES } from './exercises.js';
import { svg, animate } from './diagram.js';
import { WHY, SCHEDULE, targets, defaultProgram, phase, ROADMAP } from './program.js';
import { load, save, defaults, requestPersist, putPhoto, delPhoto, allPhotos, getPhoto, resizeImage, exportAll, importAll } from './store.js';
import { roundTo, suggest, entryStats, workingSets, uid, dayKey, startOfWeek, fmtDate, fmtDur, fmtClock, fmtW, esc, toKg, e1rm } from './logic.js';
import { lineChart } from './charts.js';
import { bodyMap, MUSCLE_NAMES } from './bodymap.js';
import { HOWTO, breathing, tempo } from './howto.js';
import { FOODS, FOOD, FOOD_CATS, MEALS, MEAL_SLOTS, itemTotals } from './foods.js';
import { GYM, GYM_NAME, NOT_HERE } from './gym.js';
import { getKey, setKey, estimatePlate, extractRecipe } from './ai.js';
import { parseWatch, applyWatch, watchSummary, watchWeek } from './watch.js';

let S = load();
S.migr = S.migr || {};
// Swap kneeling cable crunch → Ab Crunch machine (user preference)
// Rename workouts A/B/C with a suggested weekday (the app follows the order, not the calendar)
if (!S.migr.abc) {
  const N = { f1: ['Workout A · Full Body (Chest focus)', 1], f2: ['Workout B · Back & Hinge', 3], f3: ['Workout C · Core first + Conditioning', 5] };
  for (const d of S.program?.days || []) if (N[d.id]) { d.name = N[d.id][0]; d.day = N[d.id][1]; }
  S.migr.abc = true;
}
if (!S.migr.nocc) {
  for (const d of S.program?.days || []) for (const x of d.items) if (x.exId === 'cable-crunch') x.exId = 'ab-crunch-machine';
  S.migr.nocc = true;
}
if (!S.migr.v3plan) {
  S.program = defaultProgram();
  S.nextDay = 0;
  S.migr.v3plan = true;
  S.migr.v2plan = true;
}
if (!S.migr.v2plan) {
  S.program = defaultProgram();
  S.nextDay = 0;
  S.migr.v2plan = true;
}
if (!S.migr.glute) {
  const d2 = S.program?.days?.find((d) => d.id === 'd2');
  const it = d2?.items.find((x) => x.exId === 'leg-extension');
  if (it && !d2.items.some((x) => x.exId === 'glute-drive')) Object.assign(it, { exId: 'glute-drive', sets: 3, repMin: 10, repMax: 12, rest: 90 });
  S.migr.glute = true;
}
if (!S.migr.delt) {
  const d1 = S.program?.days?.find((d) => d.id === 'd1');
  const it = d1?.items.find((x) => x.exId === 'lateral-raise');
  if (it) it.exId = 'machine-lateral-raise';
  S.migr.delt = true;
}
if (!S.migr.bext) {
  const d3 = S.program?.days?.find((d) => d.id === 'd3');
  const i = d3?.items.findIndex((x) => x.exId === 'ab-crunch-machine') ?? -1;
  if (d3 && !d3.items.some((x) => x.exId === 'machine-back-extension')) d3.items.splice(i >= 0 ? i + 1 : d3.items.length, 0, { exId: 'machine-back-extension', sets: 2, repMin: 12, repMax: 15, rest: 60 });
  S.migr.bext = true;
}
if (!S.migr.curl) {
  for (const d of S.program?.days || []) for (const x of d.items) if (x.exId === 'seated-leg-curl') x.exId = 'lying-leg-curl';
  S.migr.curl = true;
}
// v4: 4-day Upper/Lower (Mon/Tue/Thu/Fri). Keep the block start so the week/phase doesn't restart;
// next workout = the next scheduled weekday from today.
if (!S.migr.v4plan) {
  const oldStart = S.program?.start;
  S.program = defaultProgram();
  if (oldStart) S.program.start = oldStart;
  const today = new Date().getDay();
  const done = (S.workouts || []).some((w) => new Date(w.start).toDateString() === new Date().toDateString());
  const i = S.program.days.findIndex((d) => (done ? d.day > today : d.day >= today));
  S.nextDay = i < 0 ? 0 : i;
  S.migr.v4plan = true;
}
// First smart-scale reading (taken after a workout, at night).
if (!S.migr.scan1) {
  S.scans = S.scans || [];
  S.scans.push({ id: 'scan-first', date: new Date(2026, 11, 18, 21, 0).getTime(), cond: 'after',
    weight: 82.05, bf: 20.4, fatKg: 16.74, skm: 42.1, muscle: 62.11, visceral: 9, water: 57.4, protein: 18.2,
    bmr: 1780, ffm: 65.3, whr: 0.96, trunkFat: 9.21, smi: 8.3 });
  S.migr.scan1 = true;
}
// First morning scan (before breakfast, after the toilet) — the real baseline.
if (!S.migr.scan2) {
  const d = new Date(2026, 11, 20, 8, 0).getTime();
  S.scans = S.scans || [];
  S.scans.push({ id: 'scan-morning1', date: d, cond: 'morning',
    weight: 81.2, bf: 20, fatKg: 16.24, skm: 41.9, muscle: 61.71, visceral: 8, water: 57.8, protein: 18.1,
    bmr: 1773, ffm: 65, whr: 0.98, trunkFat: 8.93, smi: 8.2 });
  S.body = S.body || [];
  if (!S.body.some((b) => dayKey(b.date) === dayKey(d))) S.body.push({ id: 'w-scan-morning1', date: d, kg: 81.2 });
  S.migr.scan2 = true;
}
// User only scans in the morning from now on — remove the after-workout night scan.
if (!S.migr.scan1del) {
  S.scans = (S.scans || []).filter((x) => x.id !== 'scan-first');
  S.migr.scan1del = true;
}
// Block 2 (week 8+): barbell back squat replaces goblet squat on Friday.
function applyBlock2() {
  if (S.migr.block2 || !S.program?.start) return false;
  if (phase(S.program.start).block < 2) return false;
  const d = S.program.days.find((x) => x.items.some((y) => y.exId === 'goblet-squat'));
  const it = d?.items.find((x) => x.exId === 'goblet-squat');
  if (it) Object.assign(it, { exId: 'bb-squat', sets: 3, repMin: 8, repMax: 10, rest: 150 });
  S.migr.block2 = true;
  return true;
}
const block2Started = applyBlock2();
let saveT = 0;
const commit = (now = false) => {
  clearTimeout(saveT);
  if (now) save(S);
  else saveT = setTimeout(() => save(S), 300);
};
window.addEventListener('pagehide', () => save(S));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(S); });

const $ = (sel, root = document) => root.querySelector(sel);
const main = $('#main');
const ui = { libQ: '', libM: 'All', editDay: null, photos: [], photoUrls: {} };

// ───────────────────────── exercises ─────────────────────────
function getEx(id) {
  const base = LIB[id] || S.customEx[id];
  if (!base) return null;
  const ov = S.exOverrides[id] || {};
  const g = GYM[id] || {};
  return { ...base, gym: g.where ? g : null, unit: ov.unit || g.unit || base.unit || 'kg', inc: ov.inc ?? g.inc ?? base.inc ?? 0 };
}
const diagramOf = (ex) => {
  const d = ex?.d || LIB[ex?.like]?.d || LIB.plank.d;
  const h = HOWTO[ex?.id] || HOWTO[ex?.like] || {};
  return { ...d, mus: h.p || [], mus2: h.s || [] };
};
const inPlan = (id) => S.program.days.some((d) => d.items.some((x) => x.exId === id));
const allEx = () => [...LIBRARY.filter((e) => !NOT_HERE.has(e.id) || inPlan(e.id)).map((e) => getEx(e.id)), ...Object.keys(S.customEx).map(getEx)];

function history(exId) {
  const out = [];
  for (let i = S.workouts.length - 1; i >= 0; i--) {
    const w = S.workouts[i];
    for (const e of w.entries) if (e.exId === exId) out.push({ date: w.start, unit: e.unit, sets: e.sets, wid: w.id });
  }
  return out;
}

function latestWeight() {
  const b = [...S.body].sort((a, z) => a.date - z.date);
  return b.length ? b[b.length - 1].kg : S.profile.startWeight;
}

// ───────────────────────── icons ─────────────────────────
const I = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  plan: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  lib: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>',
  prog: '<path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  food: '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 0-3 2.5-3 6s1 4 3 4v8"/>',
};
const icon = (n, cls = '') => `<svg viewBox="0 0 24 24" class="ic ${cls}" aria-hidden="true">${I[n]}</svg>`;

// ───────────────────────── routing ─────────────────────────
const TABS = [
  ['today', 'Today', 'home'],
  ['plan', 'Plan', 'plan'],
  ['food', 'Food', 'food'],
  ['library', 'Exercises', 'lib'],
  ['progress', 'Progress', 'prog'],
];
let route = location.hash.slice(1) || 'today';
window.addEventListener('hashchange', () => { route = location.hash.slice(1) || 'today'; render(true); });
function go(r) { if (location.hash.slice(1) !== r) location.hash = r; else render(true); }

function render(scrollTop = false) {
  if (route === 'workout' && !S.active) route = 'today';
  const views = { today: vToday, plan: vPlan, food: vFood, library: vLibrary, progress: vProgress, settings: vSettings, workout: vWorkout, checkin: vCheckin };
  const y = window.scrollY;
  main.innerHTML = (views[route] || vToday)();
  document.body.classList.toggle('in-workout', route === 'workout');
  $('#nav').innerHTML = TABS.map(([k, label, ic]) => `<button data-act="nav" data-to="${k}" class="${route === k ? 'on' : ''}">${icon(ic)}<span>${label}</span></button>`).join('');
  window.scrollTo(0, scrollTop ? 0 : y);
  const hdr = main.querySelector('header.top');
  if (hdr && !['settings', 'workout', 'checkin'].includes(route) && !hdr.querySelector('[data-to="settings"]'))
    hdr.insertAdjacentHTML('beforeend', `<button class="ib gear" data-act="nav" data-to="settings" aria-label="Settings">${icon('gear')}</button>`);
  if (route === 'progress') loadPhotos();
  if (route === 'food') loadMealPhotos();
  tick();
}

// ───────────────────────── TODAY ─────────────────────────
function weekDots() {
  const wk = startOfWeek();
  const days = new Set(S.workouts.filter((w) => w.start >= wk).map((w) => (new Date(w.start).getDay() + 6) % 7));
  const today = (new Date().getDay() + 6) % 7;
  return ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => `<div class="dot ${days.has(i) ? 'done' : ''} ${i === today ? 'today' : ''}"><span>${d}</span></div>`).join('');
}

function vToday() {
  const P = S.program, day = P.days[S.nextDay % P.days.length];
  const kg = latestWeight();
  const T = myTargets(kg);
  const start = S.profile.startWeight, goal = S.profile.goalWeight;
  const pct = Math.max(0, Math.min(100, ((start - kg) / Math.max(0.1, start - goal)) * 100));
  const wkCount = S.workouts.filter((w) => w.start >= startOfWeek()).length;
  let ups = 0;
  for (const itx of day?.items || []) {
    const ex = getEx(itx.exId);
    if (ex && suggest(ex, itx, history(itx.exId)).kind === 'up') ups++;
  }
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';

  return `
  <header class="top"><div><p class="eyebrow">${fmtDate(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>${hello}${S.profile.name ? ', ' + esc(S.profile.name) : ''}</h1></div><button class="ib" data-act="nav" data-to="settings" aria-label="Settings">${icon('gear')}</button></header>
  ${isIOS && !standalone ? `<div class="card hint">📲 <b>Install on your iPhone:</b> tap the <b>Share</b> button in Safari → <b>Add to Home Screen</b>. It then opens like an app and works offline.</div>` : ''}
  ${resumable() ? `<div class="card undo-card"><div><b>Finished ${esc(resumable().dayName.split('·')[0].trim())} by mistake?</b><small>Ended ${fmtDur(Date.now() - resumable().end)} ago</small></div><button class="btn sm" data-act="wo-resume" data-id="${resumable().id}">↩︎ Resume</button></div>` : ''}
  ${(() => {
    const has = S.workouts.length || S.body.length || Object.keys(S.food || {}).length;
    const age = S.lastBackup ? Math.floor((Date.now() - S.lastBackup) / 864e5) : null;
    if (!has || (age !== null && age < 7)) return '';
    return `<div class="card backup-card"><div><b>💾 Back up your data</b><small>${age === null ? 'Never backed up' : `Last backup ${age} days ago`} — your logs live only on this phone.</small></div><button class="btn sm primary" data-act="export">Save</button></div>`;
  })()}
  ${S.active ? `<button class="card resume" data-act="nav" data-to="workout"><span class="pulse"></span><div><b>Workout in progress</b><small>${esc(S.active.dayName)} · started ${fmtDur(Date.now() - S.active.start)} ago</small></div><span class="chev">Resume ›</span></button>` : ''}

  ${day ? `<section class="card next">
    <p class="eyebrow">Next up</p>
    <h2>${esc(day.name)}</h2>
    ${day.day != null ? (() => {
      const W = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const td = new Date().getDay();
      const doneToday = S.workouts.some((w) => dayKey(w.start) === dayKey(Date.now()));
      const msg = doneToday ? '✅ Done for today — rest and recover.' : td === day.day ? '📅 Scheduled for today' : `Suggested: ${W[day.day]} · fine to do it today if you missed it`;
      return `<p class="muted small">${msg}</p>`;
    })() : ''}
    <p class="muted">${day.items.length} exercises${day.warmup?.min ? ` · ${day.warmup.min} min warm-up` : ''}${day.finisher?.min ? ` · ${day.finisher.min} min incline walk` : ''}</p>
    ${ups ? `<p class="badge up">⬆ ${ups} weight increase${ups > 1 ? 's' : ''} ready</p>` : ''}
    <ul class="mini-list">${day.items.map((x) => `<li>${esc(getEx(x.exId)?.name || x.exId)} <span>${x.sets}×${x.repMin}–${x.repMax}${getEx(x.exId)?.type === 'time' ? 's' : ''}</span></li>`).join('')}</ul>
    ${S.active ? '' : `<button class="btn primary big" data-act="start" data-day="${S.nextDay % P.days.length}">Start workout</button>`}
    <div class="row-scroll">${P.days.map((d, i) => (i === S.nextDay % P.days.length ? '' : `<button class="chip" data-act="${S.active ? 'noop' : 'start'}" data-day="${i}">${esc(d.name.split('·')[0].trim())}</button>`)).join('')}<span class="muted small">or start another day</span></div>
  </section>` : ''}

  <section class="card">
    <div class="split"><div><p class="eyebrow">Goal</p><h3>${fmtW(Math.round(kg * 10) / 10)} kg → ${goal} kg</h3></div><button class="btn sm" data-act="weigh">Log weight</button></div>
    <div class="bar"><span style="width:${pct}%"></span></div>
    <p class="muted small">${T.toLose > 0 ? `${fmtW(Math.round(T.toLose * 10) / 10)} kg to go · about ${T.weeks} weeks at 0.5 kg/week (${fmtDate(Date.now() + T.weeks * 6048e5, { day: 'numeric', month: 'short', year: 'numeric' })})` : '🎉 Goal reached! Set a new one in Settings.'}</p>
  </section>
  ${watchCard()}

  <section class="card">
    ${(() => { const ph = phase(S.program.start); return `<div class="phase ${ph.name.toLowerCase()}"><b>Block ${ph.block} · Week ${ph.week} of 7 · ${ph.name}</b><small>${ph.msg}</small></div>`; })()}
    <div class="split"><div><p class="eyebrow">This week</p><h3>${wkCount} / ${P.days.length} workouts</h3></div></div>
    <div class="dots">${weekDots()}</div>
  </section>

  ${(() => { const ft = dayTotals(dayKey(Date.now())); return `<button class="card food-card" data-act="nav" data-to="food"><div class="split"><div><p class="eyebrow">Food today</p><h3>${r0(ft.k)} / ${T.kcal} kcal</h3></div><span class="chev accent">Log food ›</span></div><div class="bar"><span style="width:${Math.min(100, (ft.k / T.kcal) * 100)}%"></span></div><p class="muted small">Protein ${r0(ft.p)} / ${T.protein} g</p></button>`; })()}
  ${(() => { const dow = (new Date().getDay() + 6) % 7; const due = dow >= 4 || dow === 0; return `<button class="card ci-card ${due ? 'due' : ''}" data-act="checkin"><div class="split"><div><p class="eyebrow">${due ? 'Ready now' : 'Last week'}</p><h3>📋 Weekly check-in</h3><small class="muted">Training · food · weight · calorie coach</small></div><span class="chev accent">Open ›</span></div></button>`; })()}
  <section class="card">
    <p class="eyebrow">Daily targets for fat loss</p>
    <div class="stats">
      <div><b>${T.kcal}</b><small>calories</small></div>
      <div><b>${T.protein} g</b><small>protein</small></div>
      <div><b>8–10k</b><small>steps</small></div>
    </div>
    <p class="muted small">≈ ${T.carbs} g carbs · ${T.fat} g fat · 2.5–3 L water. Protein at every meal keeps your muscle while the fat comes off. Estimated maintenance: ${T.tdee} kcal/day.${T.adj ? ` Includes your coach adjustment (${T.adj > 0 ? '+' : ''}${T.adj} kcal).` : ''}</p>
  </section>`;
}

// ───────────────────────── PLAN ─────────────────────────
function vPlan() {
  const P = S.program;
  return `
  <header class="top"><div><p class="eyebrow">Your program</p><h1>${esc(P.name)}</h1></div></header>
  <p class="muted pad">${SCHEDULE}</p>
  ${P.days.map((d, di) => planDay(d, di)).join('')}
  ${roadmapCard()}
  <details class="card why"><summary><b>Why this plan fits you</b></summary>${WHY.map(([h, t]) => `<h4>${h}</h4><p>${t}</p>`).join('')}</details>
  <button class="btn ghost" data-act="add-day">${icon('plus')} Add a day</button>`;
}

function roadmapCard() {
  const atGoal = latestWeight() <= S.profile.goalWeight;
  const cur = atGoal ? 'p2' : S.migr.block2 ? 'p1b' : 'p1';
  return `<section class="card"><h3>🗺 Your roadmap</h3><ol class="road">${ROADMAP.map((r) => `<li class="${r.id === cur ? 'now' : ''}"><b>${r.title}${r.id === cur ? ' · <span class="accent">you are here</span>' : ''}</b><small>${r.when}</small><p>${r.text}</p></li>`).join('')}</ol>
    ${atGoal ? '<p class="badge up">🎉 Goal weight reached — ask your coach to build your Strength phase.</p>' : ''}</section>`;
}

function ssLabels(items) {
  const count = {}, seen = {};
  for (const x of items) if (x.ss) count[x.ss] = (count[x.ss] || 0) + 1;
  return items.map((x) => {
    if (!x.ss) return '';
    seen[x.ss] = (seen[x.ss] || 0) + 1;
    return count[x.ss] > 1 ? x.ss + seen[x.ss] : x.ss;
  });
}
const ssTag = (l) => (l ? `<em class="tag ss">${l}</em> ` : '');
function estMin(d) {
  let sec = (d.warmup?.min || 0) * 60 + (d.finisher?.min || 0) * 60 + 240;
  for (const x of d.items) sec += x.sets * ((getEx(x.exId)?.type === 'time' ? x.repMax * (getEx(x.exId)?.perSide ? 2 : 1) : 40 * (getEx(x.exId)?.perSide ? 2 : 1)) + x.rest + 15);
  return Math.round(sec / 300) * 5;
}

function planDay(d, di) {
  const L = ssLabels(d.items);
  const editing = ui.editDay === d.id;
  const next = di === S.nextDay % S.program.days.length;
  const rows = d.items.map((x, ii) => {
    const ex = getEx(x.exId);
    const u = ex?.type === 'time' ? 's' : '';
    if (!editing)
      return `<li><button class="link" data-act="ex-detail" data-id="${x.exId}">${svg(diagramOf(ex), 1, 'thumb')}<span><b>${ssTag(L[ii])}${esc(ex?.name || x.exId)}${ex && !ex.gym && !ex.custom ? ' <em class="tag q">not seen yet</em>' : ''}</b><small>${x.sets} sets × ${x.repMin}–${x.repMax}${u}${ex?.perSide ? ' each side' : ''} · rest ${x.rest}s</small></span></button></li>`;
    return `<li class="edit-row">
      <div class="split"><b>${esc(ex?.name || x.exId)}</b><span class="tools">
        <button class="ib" data-act="it-move" data-d="${di}" data-i="${ii}" data-dir="-1" aria-label="Move up">${icon('up')}</button>
        <button class="ib" data-act="it-move" data-d="${di}" data-i="${ii}" data-dir="1" aria-label="Move down">${icon('down')}</button>
        <button class="ib" data-act="it-swap" data-d="${di}" data-i="${ii}" aria-label="Swap">${icon('swap')}</button>
        <button class="ib danger" data-act="it-del" data-d="${di}" data-i="${ii}" aria-label="Remove">${icon('x')}</button></span></div>
      <div class="edit-fields">
        <label>Sets<input type="number" inputmode="numeric" data-in="it" data-d="${di}" data-i="${ii}" data-f="sets" value="${x.sets}"></label>
        <label>${u ? 'Min sec' : 'Min reps'}<input type="number" inputmode="numeric" data-in="it" data-d="${di}" data-i="${ii}" data-f="repMin" value="${x.repMin}"></label>
        <label>${u ? 'Max sec' : 'Max reps'}<input type="number" inputmode="numeric" data-in="it" data-d="${di}" data-i="${ii}" data-f="repMax" value="${x.repMax}"></label>
        <label>Rest s<input type="number" inputmode="numeric" data-in="it" data-d="${di}" data-i="${ii}" data-f="rest" value="${x.rest}"></label>
      </div></li>`;
  }).join('');
  return `<section class="card day ${next ? 'is-next' : ''}">
    <div class="split">
      ${editing ? `<input class="title-input" data-in="day-name" data-d="${di}" value="${esc(d.name)}">` : `<div>${next ? '<p class="eyebrow accent">Up next</p>' : ''}<h3>${esc(d.name)}</h3></div>`}
      <button class="btn sm ${editing ? 'primary' : ''}" data-act="edit-day" data-id="${d.id}">${editing ? 'Done' : 'Edit'}</button>
    </div>
    ${editing ? `<div class="edit-fields two"><label>Warm-up walk (min)<input type="number" inputmode="numeric" data-in="cardio" data-d="${di}" data-f="warmup" value="${d.warmup?.min ?? 0}"></label><label>Incline walk after (min)<input type="number" inputmode="numeric" data-in="cardio" data-d="${di}" data-f="finisher" value="${d.finisher?.min ?? 0}"></label></div>`
      : `<p class="muted small">⏱ ≈ ${estMin(d)} min · 🏃 ${d.warmup?.min ? `${d.warmup.min} min warm-up walk` : 'No warm-up'}${d.finisher?.min ? ` · ${d.finisher.min} min incline walk after` : ''}</p>${d.items.some((x) => x.ss && L.some((l) => l.endsWith('2'))) ? '<p class="muted small">Same letter = superset: do 1, then 2 right away, then rest. Repeat for all sets.</p>' : ''}`}
    <ul class="plan-list">${rows}</ul>
    ${editing ? `<div class="btn-row"><button class="btn sm" data-act="it-add" data-d="${di}">${icon('plus')} Add exercise</button><button class="btn sm" data-act="set-next" data-d="${di}">Make next</button><button class="btn sm danger" data-act="day-del" data-d="${di}">Delete day</button></div>` : ''}
  </section>`;
}

// ───────────────────────── LIBRARY ─────────────────────────
function libList() {
  const q = ui.libQ.trim().toLowerCase();
  const list = allEx().filter((e) => (ui.libM === 'All' || (ui.libM === 'My gym' ? e.gym || e.custom : e.muscle === ui.libM)) && (!q || (e.name + ' ' + e.target + ' ' + e.equip).toLowerCase().includes(q)));
  if (!list.length) return `<p class="muted pad">No exercises match. Add your own machine below.</p>`;
  return list.map((e) => `<button class="lib-row" data-act="ex-detail" data-id="${e.id}">${svg(diagramOf(e), 1, 'thumb')}<span><b>${esc(e.name)}${e.custom || e.gym ? ' <em class="tag">📍</em>' : ''}</b><small>${esc(e.target || e.muscle)} · ${esc(e.equip)}</small></span></button>`).join('');
}

function vLibrary() {
  return `
  <header class="top"><div><p class="eyebrow">${allEx().length} exercises</p><h1>Exercises</h1></div><button class="btn sm primary" data-act="custom-new">${icon('plus')} My machine</button></header>
  <input class="search" type="search" placeholder="Search exercises or machines" data-in="lib-q" value="${esc(ui.libQ)}">
  <div class="row-scroll chips">${['All', 'My gym', ...MUSCLES].map((m) => `<button class="chip ${ui.libM === m ? 'on' : ''}" data-act="lib-m" data-m="${m}">${m}</button>`).join('')}</div>
  <div id="lib-list" class="card list">${libList()}</div>`;
}

// ───────────────────────── PROGRESS ─────────────────────────
// ---------- Body scan (smart scale) ----------
const SCAN_F = [
  ['weight', 'Weight', 'kg', -1], ['bf', 'Body fat', '%', -1], ['fatKg', 'Fat mass', 'kg', -1],
  ['skm', 'Skeletal muscle', 'kg', 1], ['muscle', 'Muscle mass', 'kg', 1], ['ffm', 'Fat-free weight', 'kg', 1],
  ['visceral', 'Visceral fat', '', -1], ['trunkFat', 'Trunk (belly) fat', 'kg', -1], ['whr', 'Waist-to-hip', '', -1],
  ['waist', 'Waist (tape)', 'cm', -1], ['water', 'Body water', '%', 0], ['protein', 'Protein', '%', 0],
  ['smi', 'SMI', '', 1], ['bmr', 'BMR', 'kcal', 0],
];
const SCAN_COND = { morning: 'Morning, before food', after: 'After workout / evening', other: 'Other time' };
const scansSorted = () => [...(S.scans || [])].sort((a, z) => a.date - z.date);
function scanDelta(key, a, b, better) {
  if (a?.[key] == null || b?.[key] == null) return '';
  const d = Math.round((b[key] - a[key]) * 100) / 100;
  if (!d) return '<small class="muted">±0</small>';
  const good = better ? Math.sign(d) === better : null;
  return `<small class="${good == null ? 'muted' : good ? 'dgood' : 'dbad'}">${d > 0 ? '+' : ''}${fmtW(d)}</small>`;
}
function scanCard() {
  const sc = scansSorted();
  const add = '<button class="btn sm" data-act="scan-add">+ Add scan</button>';
  if (!sc.length) return `<section class="card"><div class="split"><h3>Body scan</h3>${add}</div><p class="muted small">Enter the numbers from your smart scale to track fat vs muscle.</p></section>`;
  const l = sc[sc.length - 1];
  const same = sc.filter((x) => x.cond === l.cond);
  const f = same.length > 1 ? same[0] : sc[0];
  const mixed = sc.length > 1 && f.cond !== l.cond;
  const tile = (k) => { const F = SCAN_F.find((x) => x[0] === k); return l[k] == null ? '' : `<div><b>${fmtW(l[k])}${F[2] === '%' ? '%' : ''}</b><small>${F[1]}${F[2] && F[2] !== '%' ? ' ' + F[2] : ''}</small>${sc.length > 1 ? scanDelta(k, f, l, F[3]) : ''}</div>`; };
  let check = '';
  if (sc.length > 1 && f.skm != null && l.skm != null) {
    const d = l.skm - f.skm;
    check = d < -1
      ? `<p class="badge warn">⚠️ Skeletal muscle down ${fmtW(Math.round(-d * 10) / 10)} kg since your first scan. Eat your full protein, push sets hard, and don't cut calories further.</p>`
      : '<p class="badge up">✅ Muscle kept — the weight you lose is fat.</p>';
  }
  const bfPts = sc.filter((x) => x.bf != null).map((x) => ({ x: x.date, y: x.bf }));
  return `<section class="card">
    <div class="split"><h3>Body scan</h3>${add}</div>
    <p class="muted small">Latest: ${fmtDate(l.date, { day: 'numeric', month: 'short' })} · ${SCAN_COND[l.cond] || ''}${sc.length > 1 ? ` · change since ${fmtDate(f.date, { day: 'numeric', month: 'short' })}` : ''}</p>
    ${mixed ? '<p class="muted small">⚠️ Compared with a scan taken at a different time of day — small changes are just water. From your next morning scan, it compares morning with morning.</p>' : ''}
    <div class="stats scan-stats">${['bf', 'skm', 'trunkFat', 'visceral'].map(tile).join('')}</div>
    ${check}
    ${bfPts.length > 1 ? `<h4>Body fat %</h4>${lineChart(bfPts, { unit: '%' })}` : ''}
    ${l.cond !== 'morning' ? '<p class="muted small">💡 For comparable numbers, scan in the <b>morning</b>, after the toilet, before eating or drinking. After a workout or at night, water shifts make body fat read higher or lower. Watch the trend every 2–4 weeks, not single readings.</p>' : '<p class="muted small">Scan every 2–4 weeks, same conditions. Goal: body fat and trunk fat go down, skeletal muscle stays.</p>'}
    <ul class="hist">${[...sc].reverse().map((x) => `<li><button class="link" data-act="scan-view" data-id="${x.id}"><span><b>${fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b><small>${SCAN_COND[x.cond] || ''}</small></span><b>${x.bf != null ? x.bf + '% fat' : ''}${x.skm != null ? ' · ' + x.skm + ' kg muscle' : ''}</b></button></li>`).join('')}</ul>
  </section>`;
}
function scanView(id) {
  const sc = scansSorted(), i = sc.findIndex((x) => x.id === id), x = sc[i], prev = sc[i - 1];
  if (!x) return;
  openSheet(`<h2>Body scan</h2><p class="muted">${fmtDate(x.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${SCAN_COND[x.cond] || ''}</p>
    <ul class="hist">${SCAN_F.filter((F) => x[F[0]] != null).map((F) => `<li><span>${F[1]}</span><span><b>${fmtW(x[F[0]])} ${F[2]}</b> ${prev ? scanDelta(F[0], prev, x, F[3]) : ''}</span></li>`).join('')}</ul>
    ${prev ? '<p class="muted small">Small numbers = change since the previous scan.</p>' : ''}
    <button class="btn ghost danger" data-act="scan-del" data-id="${x.id}">Delete scan</button>`);
}
function scanForm() {
  const today = new Date(); const iso = new Date(today.getTime() - today.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const fld = (F) => `<label class="field">${F[1]}${F[2] ? ' (' + F[2] + ')' : ''}<input name="${F[0]}" type="number" step="any" inputmode="decimal"${F[0] === 'weight' ? ' required' : ''}></label>`;
  openSheet(`<h2>Add body scan</h2><p class="muted">Copy the numbers from your scale app. Leave empty what it doesn't show.</p>
    <form id="scf" class="form">
    <div class="grid2"><label class="field">Date<input name="date" type="date" value="${iso}" required></label>
    <label class="field">When<select name="cond">${Object.entries(SCAN_COND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
    <div class="grid2">${SCAN_F.map(fld).join('')}</div>
    <button class="btn primary big">Save scan</button></form>`, (sh) => {
    $('#scf', sh).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target, [y, m, d] = f.date.value.split('-').map(Number);
      const x = { id: uid(), date: new Date(y, m - 1, d, 8).getTime(), cond: f.cond.value };
      for (const F of SCAN_F) { const v = f[F[0]].value; if (v !== '') x[F[0]] = +v; }
      S.scans = S.scans || []; S.scans.push(x);
      commit(true); closeSheet(); render(); toast('Scan saved');
    });
  });
}

// ---------- Watch (Amazfit → Zepp → Apple Health → Shortcut) ----------
const stepGoal = () => +S.settings.stepGoal || 8000;
function watchCard() {
  const W = watchSummary(S, stepGoal());
  const paste = '<button class="btn sm primary" data-act="watch-paste">📥 Paste watch data</button>';
  if (!W) return `<section class="card"><div class="split"><div><p class="eyebrow">Watch</p><h3>⌚ Connect your Amazfit</h3></div></div><p class="muted small">Steps, sleep and resting heart rate from Zepp → Apple Health, in one tap each morning.</p><div class="btn-row"><button class="btn sm" data-act="watch-setup">Set up (5 min)</button>${paste}</div></section>`;
  const age = W.last ? Math.floor((Date.now() - W.last) / 864e5) : null;
  const pct = W.stepsY != null ? Math.min(100, (W.stepsY / stepGoal()) * 100) : 0;
  return `<section class="card watch">
    <div class="split"><div><p class="eyebrow">Watch${age ? ` · synced ${age} day${age > 1 ? 's' : ''} ago` : ' · synced today'}</p><h3>⌚ Recovery</h3></div>${paste}</div>
    <div class="stats"><div><b>${W.stepsY != null ? W.stepsY.toLocaleString() : '—'}</b><small>steps yesterday</small></div><div><b>${W.sleep != null ? W.sleep + ' h' : '—'}</b><small>sleep</small></div><div><b>${W.rhr ?? '—'}</b><small>resting HR${W.rhrEst ? '*' : ''}${W.rhrAvg ? ` · avg ${W.rhrAvg}` : ''}</small></div></div>
    ${W.stepsY != null ? `<div class="bar thin2"><span style="width:${pct}%"></span></div><p class="muted small">Step goal ${stepGoal().toLocaleString()}</p>` : ''}
    ${W.tips.length ? W.tips.map((t) => `<p class="sug down">${t}</p>`).join('') : '<p class="sug up">✅ Recovered — train as planned.</p>'}
    ${W.rhrEst ? '<p class="muted small">* estimated from your lowest night-time heart rate.</p>' : ''}
  </section>`;
}
function watchProgress() {
  const D = S.watch?.days || {};
  const ks = Object.keys(D).sort().slice(-30);
  if (!ks.length) return '';
  const ts = (k) => new Date(k + 'T12:00').getTime();
  const pts = (f) => ks.filter((k) => D[k][f] != null).map((k) => ({ x: ts(k), y: D[k][f] }));
  const st = pts('steps').filter((x) => dayKey(x.x) !== dayKey(Date.now())), sl = pts('sleep'), hr = pts('rhr'); // today's steps are still counting
  return `<section class="card"><div class="split"><h3>⌚ Watch</h3><small class="muted">last 30 days</small></div>
    ${st.length ? `<h4>Steps</h4>${lineChart(st, { goal: stepGoal(), decimals: 0 })}` : ''}
    ${hr.length ? `<h4>Resting heart rate</h4>${lineChart(hr, { unit: ' bpm', decimals: 0 })}<p class="muted small">Going down over weeks = your heart is getting fitter.</p>` : ''}
    ${sl.length ? `<h4>Sleep (hours)</h4>${lineChart(sl, { goal: 7, unit: ' h' })}` : ''}
  </section>`;
}
function watchImport(text) {
  const P = parseWatch(text);
  if (!P.lines) return false;
  const r = applyWatch(S, P);
  commit(true); closeSheet(); render();
  toast(`⌚ Synced ${r.days} day${r.days === 1 ? '' : 's'}${r.workouts ? ` · heart rate for ${r.workouts} workout${r.workouts > 1 ? 's' : ''}` : ''}`);
  return true;
}
function watchPasteSheet(msg = '') {
  openSheet(`<h2>📥 Paste watch data</h2>${msg ? `<p class="sug down">${msg}</p>` : ''}
    <p class="muted">Run <b>My Gym Sync</b> in Shortcuts first, then long-press the box below → Paste.</p>
    <form id="wpf" class="form"><textarea name="t" rows="6" placeholder="ST;2026-12-20T00:00:00-07:00;8123"></textarea>
    <button class="btn primary big">Import</button></form>
    <button class="link inline small" data-act="watch-setup">How to set up the Shortcut</button>`, (sh) => {
    $('#wpf', sh).addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!watchImport(ev.target.t.value)) toast('No watch data found in that text');
    });
  });
}
function watchSetup() {
  const step = (n, t) => `<li><b>${n}</b><div>${t}</div></li>`;
  openSheet(`<h2>⌚ Set up My Gym Sync</h2>
  <p class="muted">One-time, about 5 minutes. Zepp → Apple Health must be on (it is ✓).</p>
  <ol class="steps">
    ${step(1, 'Open <b>Shortcuts</b> → <b>+</b> → name it <b>My Gym Sync</b>.')}
    ${step(2, '<b>Steps.</b> Add <b>Find Health Samples</b>: Type <b>Steps</b>, filter <b>Start Date is in the last 7 days</b>, <b>Group By: Day</b>.<br>Add <b>Repeat with Each</b>. Inside it add a <b>Text</b> action and type <code>ST;</code> then insert <i>Repeat Item</i> → <b>Start Date</b>, type <code>;</code>, insert <i>Repeat Item</i> → <b>Value</b>.<br>After <b>End Repeat</b>, add <b>Set Variable</b> → name <code>steps</code>.')}
    ${step(3, '<b>Date format (important).</b> In every Text action, tap the Start Date / End Date bubble → <b>Date Format: ISO 8601</b> → turn on <b>Include ISO 8601 Time</b>.')}
    ${step(4, '<b>Resting heart rate.</b> Same as step 2 with Type <b>Resting Heart Rate</b>, last 7 days, no grouping. Text: <code>RHR;</code>Start Date<code>;</code>Value. Variable <code>rhr</code>.')}
    ${step(5, '<b>Sleep.</b> Find Health Samples, Type <b>Sleep Analysis</b>, last <b>3</b> days. Text: <code>SL;</code>Start Date<code>;</code>End Date<code>;</code>Value. Variable <code>sleep</code>.')}
    ${step(6, '<b>Heart rate</b> (for workouts, and a backup resting HR). Type <b>Heart Rate</b>, last <b>2</b> days. Text: <code>HR;</code>Start Date<code>;</code>Value. Variable <code>hr</code>.')}
    ${step(7, 'Add a <b>Text</b> action with the 4 variables, each on its own line: <code>steps</code>, <code>rhr</code>, <code>sleep</code>, <code>hr</code>. Then add <b>Copy to Clipboard</b> and <b>Show Notification</b> “Open My Gym → Paste watch data”.')}
    ${step(8, 'Tap ▶ to run it once and allow Health access for everything.')}
    ${step(9, '<b>Make it automatic:</b> Shortcuts → <b>Automation</b> → <b>+</b> → <b>Time of Day</b> 8:00 AM, daily → <b>Run Immediately</b> → My Gym Sync.')}
  </ol>
  <p class="muted small">Each morning: open My Gym → tap <b>📥 Paste watch data</b> → tap <b>Paste</b> when the iPhone asks. If Zepp doesn't send “Resting Heart Rate” to Health, step 4 finds nothing — that's OK, the app estimates it from your night heart rate.</p>
  <button class="btn big" data-act="watch-manual">Paste manually instead</button>`);
}

function vProgress() {
  const body = [...S.body].sort((a, z) => a.date - z.date);
  const kg = latestWeight();
  const first = body[0]?.kg ?? S.profile.startWeight;
  const waist = body.filter((b) => b.waist);
  const prs = [];
  const seen = new Set();
  for (const w of S.workouts) for (const e of w.entries) seen.add(e.exId);
  for (const id of seen) {
    const ex = getEx(id);
    if (!ex || ex.type !== 'reps') continue;
    let best = null;
    for (const h of history(id)) for (const s of workingSets(h)) {
      const v = e1rm(toKg(+s.w || 0, h.unit), +s.reps || 0);
      if (!best || v > best.v) best = { v, s, unit: h.unit, date: h.date };
    }
    if (best && best.v > 0) prs.push({ ex, ...best });
  }
  prs.sort((a, z) => z.date - a.date);
  const wos = [...S.workouts].reverse();

  return `
  <header class="top"><div><p class="eyebrow">Progress</p><h1>${body.length > 1 ? `${fmtW(Math.abs(Math.round((kg - first) * 10) / 10))} kg ${kg <= first ? 'lost' : 'gained'}` : 'Your progress'}</h1></div><div class="btn-row" style="margin:0"><button class="btn sm" data-act="checkin">📋 Check-in</button><button class="btn sm primary" data-act="weigh">Log weight</button></div></header>

  <section class="card">
    <div class="split"><h3>Body weight</h3><small class="muted">${body.length} entries</small></div>
    ${lineChart(body.map((b) => ({ x: b.date, y: b.kg })), { goal: S.profile.goalWeight, unit: 'kg' })}
    <div class="stats"><div><b>${first}</b><small>start kg</small></div><div><b>${fmtW(Math.round(kg * 10) / 10)}</b><small>now kg</small></div><div><b>${fmtW(Math.max(0, Math.round((kg - S.profile.goalWeight) * 10) / 10))}</b><small>to go kg</small></div></div>
    <p class="muted small">Weigh in the morning, after the toilet, before eating. Watch the weekly trend — daily numbers jump around with water.</p>
  </section>

  ${scanCard()}
  ${watchProgress()}

  <section class="card">
    <div class="split"><h3>Waist</h3><small class="muted">best belly-fat tracker</small></div>
    ${waist.length ? lineChart(waist.map((b) => ({ x: b.date, y: b.waist })), { unit: 'cm' }) : '<p class="muted small">Measure around your belly button, relaxed, once a week. Add it when you log your weight.</p>'}
  </section>

  <section class="card">
    <div class="split"><h3>Progress photos</h3><label class="btn sm">${icon('cam')} Add<input type="file" accept="image/*" hidden data-in="photo-add" data-kind="progress"></label></div>
    <div id="photos" class="photos"><p class="muted small">Loading…</p></div>
  </section>

  <section class="card">
    <h3>Personal records</h3>
    ${prs.length ? `<ul class="pr-list">${prs.slice(0, 12).map((p) => `<li><button class="link" data-act="ex-detail" data-id="${p.ex.id}"><span>${esc(p.ex.name)}</span><b>${fmtW(+p.s.w)} ${p.unit} × ${p.s.reps}</b></button></li>`).join('')}</ul>` : '<p class="muted small">Finish a workout to start setting records.</p>'}
  </section>

  <section class="card">
    <div class="split"><h3>Workout history</h3><small class="muted">${S.workouts.length} total</small></div>
    ${wos.length ? `<ul class="hist">${wos.slice(0, 40).map((w) => {
      const vol = w.entries.reduce((a, e) => a + entryStats(e, e.unit).vol, 0);
      return `<li><button class="link" data-act="wo-detail" data-id="${w.id}"><span><b>${esc(w.dayName)}</b><small>${fmtDate(w.start)} · ${fmtDur(w.end - w.start)} · ${w.entries.length} exercises</small></span><b>${Math.round(vol).toLocaleString()} kg</b></button></li>`;
    }).join('')}</ul>` : '<p class="muted small">No workouts yet.</p>'}
  </section>`;
}

async function loadPhotos() {
  const box = $('#photos');
  if (!box) return;
  try {
    ui.photos = (await allPhotos()).filter((p) => p.kind === 'progress').sort((a, z) => z.date - a.date);
  } catch { ui.photos = []; }
  if (!$('#photos')) return;
  $('#photos').innerHTML = ui.photos.length
    ? ui.photos.map((p) => `<button class="ph" data-act="photo-view" data-id="${p.id}"><img src="${photoUrl(p)}" alt=""><span>${fmtDate(p.date, { day: 'numeric', month: 'short' })}</span></button>`).join('')
    : '<p class="muted small">Take a photo every 2 weeks, same spot, same light. The mirror lies less than you think — photos show what the scale can\'t.</p>';
}
function photoUrl(p) {
  if (!ui.photoUrls[p.id]) ui.photoUrls[p.id] = URL.createObjectURL(p.blob);
  return ui.photoUrls[p.id];
}

// ───────────────────────── FOOD ─────────────────────────
const foodOf = (id) => FOOD[id] || S.customFoods?.[id] || null;
const entryFood = (e) => e.x || foodOf(e.fid) || { name: '?', portion: '', k: 0, p: 0, c: 0, f: 0 };
const r0 = (n) => Math.round(n);
function foodDay(day = ui.foodDay) {
  S.food = S.food || {};
  if (!S.food[day]) S.food[day] = { breakfast: [], lunch: [], dinner: [], snack: [], photos: {} };
  return S.food[day];
}
const peekDay = (day) => S.food?.[day] || null;
function slotTotals(list) {
  const t = { k: 0, p: 0, c: 0, f: 0 };
  for (const e of list || []) { const f = entryFood(e); t.k += f.k * e.q; t.p += f.p * e.q; t.c += f.c * e.q; t.f += f.f * e.q; }
  return t;
}
function dayTotals(day) {
  const d = peekDay(day);
  const t = { k: 0, p: 0, c: 0, f: 0 };
  if (!d) return t;
  for (const [slot] of MEAL_SLOTS) { const s = slotTotals(d[slot]); t.k += s.k; t.p += s.p; t.c += s.c; t.f += s.f; }
  return t;
}
const shiftDay = (key, n) => { const d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return dayKey(d.getTime()); };
const qtyTxt = (q) => (q === 0.5 ? '½' : q === 0.25 ? '¼' : q === 0.75 ? '¾' : q === 1.5 ? '1½' : String(q));
const mealLookup = (id) => foodOf(id);

function weekPlan() {
  const wk = startOfWeek();
  if (!S.mealPlan || S.mealPlan.week !== wk) {
    S.mealPlan = { week: wk, days: Array.from({ length: 7 }, (_, i) => ({ breakfast: i % 4, lunch: (i + 1) % 4, dinner: (i + 2) % 4, snack: (i + 3) % 4 })) };
    commit();
  }
  return S.mealPlan;
}

function vFood() {
  ui.foodDay = ui.foodDay || dayKey(Date.now());
  const today = dayKey(Date.now());
  const T = myTargets();
  const ft = ui.foodTab || 'log';
  const tabs = `<div class="seg three">${[['log', 'Food log'], ['plan', 'Meal plan'], ['recipes', 'Recipes']].map(([k, l]) => `<button class="${ft === k ? 'on' : ''}" data-act="food-tab" data-t="${k}">${l}</button>`).join('')}</div>`;
  if (ft === 'recipes') return `<header class="top"><div><p class="eyebrow">From Osta & videos</p><h1>Recipes</h1></div></header>${tabs}${vRecipes()}`;
  if (ui.foodTab === 'plan') return `<header class="top"><div><p class="eyebrow">3 meals + 1 snack</p><h1>Meal plan</h1></div></header>${tabs}${vMealPlan(T)}`;

  const t = dayTotals(ui.foodDay);
  const left = T.kcal - t.k;
  const label = ui.foodDay === today ? 'Today' : ui.foodDay === shiftDay(today, -1) ? 'Yesterday' : fmtDate(new Date(ui.foodDay + 'T12:00:00').getTime());
  const pct = (a, b) => Math.min(100, (a / b) * 100);
  const d = peekDay(ui.foodDay) || {};
  const yest = peekDay(shiftDay(ui.foodDay, -1));
  const plan = weekPlan();
  const dow = (new Date(ui.foodDay + 'T12:00:00').getDay() + 6) % 7;
  return `
  <header class="top"><div><p class="eyebrow">Food</p><h1>${label}</h1></div>
    <div class="daynav"><button class="ib" data-act="food-day" data-n="-1" aria-label="Previous day">${icon('back')}</button><button class="ib flip" data-act="food-day" data-n="1" aria-label="Next day" ${ui.foodDay >= today ? 'disabled' : ''}>${icon('back')}</button></div></header>
  ${tabs}
  <section class="card">
    <div class="split"><div><b class="big-num">${r0(t.k)}</b> <span class="muted">/ ${T.kcal} kcal</span></div><b class="${left < 0 ? 'warn' : 'accent'}">${left >= 0 ? `${r0(left)} left` : `${r0(-left)} over`}</b></div>
    <div class="bar"><span style="width:${pct(t.k, T.kcal)}%;${left < 0 ? 'background:var(--down)' : ''}"></span></div>
    <div class="split small"><span>Protein <b>${r0(t.p)}</b> / ${T.protein} g</span><span class="muted">C ${r0(t.c)} g · F ${r0(t.f)} g</span></div>
    <div class="bar thin2"><span style="width:${pct(t.p, T.protein)}%;background:var(--prot)"></span></div>
  </section>
  ${MEAL_SLOTS.map(([slot, title, emo]) => {
    const list = d[slot] || [];
    const st = slotTotals(list);
    const pid = d.photos?.[slot];
    const pm = scaledDay(plan.days[dow])[slot];
    return `<section class="card meal">
      <div class="split"><h3>${emo} ${title}</h3><span class="muted small">${r0(st.k)} kcal · ${r0(st.p)} g P</span></div>
      ${pid ? `<div class="meal-photo"><img data-photo-id="${pid}" alt="Plate photo"><div class="btn-row"><button class="btn sm primary" data-act="ai-est" data-slot="${slot}">✨ Estimate calories</button><button class="btn sm" data-act="meal-photo-del" data-slot="${slot}">Remove photo</button></div></div>` : ''}
      ${list.length ? `<ul class="food-list">${list.map((e, i) => { const f = entryFood(e); return `<li><button class="link" data-act="fe-edit" data-slot="${slot}" data-i="${i}"><span><b>${esc(f.name)}</b><small>${qtyTxt(e.q)} × ${esc(f.portion)}</small></span><span class="kc">${r0(f.k * e.q)}<small>${r0(f.p * e.q)} g P</small></span></button></li>`; }).join('')}</ul>` : ''}
      <div class="btn-row">
        <button class="btn sm" data-act="food-add" data-slot="${slot}">${icon('plus')} Add food</button>
        <label class="btn sm">${icon('cam')} Photo<input type="file" accept="image/*" hidden data-in="meal-photo" data-slot="${slot}"></label>
        ${!list.length && pm ? `<button class="btn sm" data-act="log-plan" data-slot="${slot}" data-m="${pm.id}">📋 ${esc(pm.name)}</button>` : ''}
        ${!list.length && yest?.[slot]?.length ? `<button class="btn sm" data-act="food-copy" data-slot="${slot}">↺ Same as yesterday</button>` : ''}
        ${list.length > 1 ? `<button class="btn sm" data-act="meal-save" data-slot="${slot}">★ Save meal</button>` : ''}
      </div></section>`;
  }).join('')}
  <p class="muted small pad">Numbers are estimates — being roughly right every day beats being perfect some days. Your weekly weight trend tells you if it's working.</p>`;
}

// Scale a plan day to the current calorie target: protein foods stay the same,
// carb/fat foods are scaled (0.6–1.3×). Portions rounded to ½ (or ¼ under 1).
function scaledDay(day) {
  const T = myTargets();
  const raw = MEAL_SLOTS.map(([slot]) => [slot, MEALS[slot][day[slot]]]);
  const isProt = (f) => f.k > 0 && (f.p * 4) / f.k >= 0.3;
  let pk = 0, ok = 0;
  for (const [, m] of raw) for (const [id, q] of m.items) { const f = FOOD[id]; if (isProt(f)) pk += f.k * q; else ok += f.k * q; }
  const fct = ok ? Math.min(1.3, Math.max(0.6, (T.kcal - pk) / ok)) : 1;
  const rq = (q) => { const v = q * fct; return v >= 1 ? Math.max(0.5, Math.round(v * 2) / 2) : Math.max(0.25, Math.round(v * 4) / 4); };
  const out = {};
  for (const [slot, m] of raw) out[slot] = { ...m, items: m.items.map(([id, q]) => [id, isProt(FOOD[id]) ? q : rq(q)]) };
  return out;
}

function vMealPlan(T) {
  const plan = weekPlan();
  const dow = (new Date().getDay() + 6) % 7;
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return `
  <section class="card">
    <p class="muted small">Target ${T.kcal} kcal · ${T.protein} g protein. Portions are adjusted automatically to your current target (protein stays, carbs & fats move). Tap any meal to swap it. Meal 3 is your post-gym meal — it has the most carbs to refuel.</p>
    <button class="btn sm" data-act="grocery">🛒 Grocery list for the week</button>
  </section>
  ${plan.days.map((day, i) => {
    let tk = 0, tp = 0;
    const rows = MEAL_SLOTS.map(([slot, title, emo]) => {
      const m = scaledDay(day)[slot];
      const t = itemTotals(m.items, mealLookup);
      tk += t.k; tp += t.p;
      return `<li><button class="link" data-act="plan-swap" data-d="${i}" data-slot="${slot}"><span>${emo} <b>${esc(m.name)}</b><small>${m.items.map(([id, q]) => `${qtyTxt(q)} ${esc(FOOD[id].name.toLowerCase())}`).join(', ')}</small></span><span class="kc">${r0(t.k)}<small>${r0(t.p)} g P</small></span></button></li>`;
    }).join('');
    return `<section class="card ${i === dow ? 'is-next' : ''}"><div class="split"><h3>${names[i]}${i === dow ? ' · today' : ''}</h3><span class="muted small">${r0(tk)} kcal · ${r0(tp)} g P</span></div><ul class="food-list">${rows}</ul>
      ${i === dow ? `<button class="btn sm primary" data-act="plan-log-day" data-d="${i}">Log today's plan</button>` : ''}</section>`;
  }).join('')}`;
}

function grocerySheet() {
  const plan = weekPlan();
  const tot = {};
  for (const day of plan.days) { const sd = scaledDay(day); for (const [slot] of MEAL_SLOTS) for (const [id, q] of sd[slot].items) tot[id] = (tot[id] || 0) + q; }
  const rows = Object.entries(tot).sort((a, z) => FOOD[a[0]].cat.localeCompare(FOOD[z[0]].cat)).map(([id, q]) => {
    const f = FOOD[id];
    const grams = f.g ? ` <span class="muted">(≈ ${q * f.g >= 1000 ? (Math.round((q * f.g) / 100) / 10) + ' kg' : Math.round(q * f.g) + ' g'} cooked)</span>` : '';
    const unit = f.portion.replace(/^1 /, '');
    return `<li><label class="chk"><input type="checkbox"><span><b>${esc(f.name)}</b> — ${Math.round(q * 4) / 4} × ${esc(unit)}${grams}</span></label></li>`;
  }).join('');
  openSheet(`<h2>🛒 Grocery list</h2><p class="muted">Everything for this week's plan. Raw meat weighs about ⅓ more than cooked.</p><ul class="groc">${rows}</ul>`);
}

function addFoodSheet(slot) {
  ui.addSlot = slot;
  ui.foodQ = '';
  ui.foodCat = ui.foodCat || 'Recent';
  openSheet(`<h2>Add to ${esc(MEAL_SLOTS.find((x) => x[0] === slot)[1])}</h2>
    <input class="search" type="search" placeholder="Search: injera, chicken, eggs…" data-in="food-q">
    <div class="row-scroll chips">${['Recent', 'My meals', 'Recipes', ...FOOD_CATS, 'My foods'].map((c) => `<button class="chip ${ui.foodCat === c ? 'on' : ''}" data-act="food-cat" data-c="${c}">${c}</button>`).join('')}</div>
    <div id="food-results" class="list">${foodResults()}</div>
    <div class="btn-row"><button class="btn sm" data-act="quick-add">⚡ Quick add calories</button><button class="btn sm" data-act="food-new">${icon('plus')} Create a food</button></div>`);
}

function recentFoods() {
  const seen = new Map();
  const days = Object.keys(S.food || {}).sort().reverse().slice(0, 14);
  for (const d of days) for (const [slot] of MEAL_SLOTS) for (const e of S.food[d][slot] || []) if (e.fid && !seen.has(e.fid)) seen.set(e.fid, e.q);
  return [...seen.keys()].map(foodOf).filter(Boolean);
}

function foodResults() {
  const q = (ui.foodQ || '').trim().toLowerCase();
  const all = [...FOODS, ...Object.values(S.customFoods || {})];
  if (!q && ui.foodCat === 'My meals') {
    const ms = S.savedMeals || [];
    return ms.length ? ms.map((m) => { const t = itemTotals(m.items, mealLookup); return `<button class="lib-row" data-act="meal-use" data-id="${m.id}"><span><b>★ ${esc(m.name)}</b><small>${m.items.length} foods · ${r0(t.k)} kcal · ${r0(t.p)} g P</small></span></button>`; }).join('')
      : '<p class="muted small pad">No saved meals yet. Log a meal, then tap ★ Save meal to reuse it with one tap.</p>';
  }
  let list;
  if (q) {
    const rs = (S.recipes || []).filter((r) => r.name.toLowerCase().includes(q));
    list = all.filter((f) => (f.name + ' ' + f.cat).toLowerCase().includes(q));
    const rh = rs.map((r) => `<button class="lib-row" data-act="rec-pick" data-id="${r.id}"><span><b>🍽 ${esc(r.name)}</b><small>recipe · 1 serving · ${r.per.k} kcal · ${r.per.p} g P</small></span></button>`).join('');
    if (rh) return rh + list.map((f) => `<button class="lib-row" data-act="food-pick" data-id="${f.id}"><span><b>${esc(f.name)}</b><small>${esc(f.portion)} · ${f.k} kcal · ${f.p} g P</small></span></button>`).join('');
  }
  else if (ui.foodCat === 'Recent') { list = recentFoods(); if (!list.length) list = FOODS.filter((f) => ['leanfit-choc', 'injera', 'egg', 'chicken-breast', 'rice', 'potato', 'shiro', 'tibs', 'cheddar', 'ayib', 'misir'].includes(f.id)); }
  else if (ui.foodCat === 'Recipes') {
    const rs = S.recipes || [];
    return rs.length ? rs.map((r) => `<button class="lib-row" data-act="rec-pick" data-id="${r.id}"><span><b>${esc(r.name)}</b><small>1 serving · ${r.per.k} kcal · ${r.per.p} g P</small></span></button>`).join('') : '<p class="muted small pad">No recipes yet — add them in Food → Recipes.</p>';
  }
  else if (ui.foodCat === 'My foods') list = Object.values(S.customFoods || {});
  else list = all.filter((f) => f.cat === ui.foodCat);
  if (!list.length) return '<p class="muted small pad">Nothing here yet. Use “Create a food” for anything missing.</p>';
  return list.map((f) => `<button class="lib-row" data-act="food-pick" data-id="${f.id}"><span><b>${esc(f.name)}</b><small>${esc(f.portion)} · ${f.k} kcal · ${f.p} g P</small></span></button>`).join('');
}

function qtySheet({ food, q = 1, title, onSave, onDelete }) {
  ui.q = q;
  ui.qFood = food;
  ui.qSave = onSave;
  ui.qDel = onDelete;
  openSheet(`<h2>${esc(food.name)}</h2>
    <p class="muted">1 portion = ${esc(food.portion)}${food.hint ? ` · ${esc(food.hint)}` : ''}</p>
    <div class="stepper"><button class="btn" data-act="q-step" data-d="-0.5" aria-label="Less">−</button><b id="q-val">${qtyTxt(q)}</b><button class="btn" data-act="q-step" data-d="0.5" aria-label="More">+</button></div>
    <div class="row-wrap center-row">${[0.5, 1, 1.5, 2, 3].map((v) => `<button class="chip" data-act="q-set" data-v="${v}">${qtyTxt(v)}</button>`).join('')}</div>
    <div class="stats" id="q-tot">${qtyStats()}</div>
    <button class="btn primary big" data-act="q-save">${title || 'Add'}</button>
    ${onDelete ? '<button class="btn ghost danger" data-act="q-del">Remove</button>' : ''}`);
}
function qtyStats() {
  const f = ui.qFood, q = ui.q;
  return `<div><b>${r0(f.k * q)}</b><small>kcal</small></div><div><b>${r0(f.p * q)} g</b><small>protein</small></div><div><b>${r0(f.c * q)}/${r0(f.f * q)}</b><small>carbs/fat g</small></div>`;
}

function quickAddSheet() {
  openSheet(`<h2>Quick add</h2><p class="muted">For restaurant meals or when you already know the numbers.</p>
    <form id="qa" class="form"><label class="field">What was it?<input name="name" placeholder="e.g. Dinner at a friend's" required></label>
    <div class="grid2"><label class="field">Calories<input name="k" type="number" inputmode="numeric" required></label><label class="field">Protein g (optional)<input name="p" type="number" inputmode="numeric"></label></div>
    <button class="btn primary big">Add</button></form>`, (sh) => {
    $('#qa', sh).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target;
      foodDay()[ui.addSlot].push({ id: uid(), q: 1, x: { name: f.name.value.trim(), portion: 'quick add', k: +f.k.value || 0, p: +f.p.value || 0, c: 0, f: 0 } });
      commit(); closeSheet(); render(); toast('Added');
    });
  });
}

function newFoodSheet() {
  openSheet(`<h2>Create a food</h2><p class="muted">Check the label, or give your best guess. It's saved for next time.</p>
    <form id="nf" class="form"><label class="field">Name<input name="name" required placeholder="e.g. Mom's shiro"></label>
    <label class="field">1 portion is…<input name="portion" required placeholder="e.g. 1 cup, 1 piece, 100 g"></label>
    <div class="grid2"><label class="field">Calories<input name="k" type="number" inputmode="decimal" required></label><label class="field">Protein g<input name="p" type="number" inputmode="decimal" value="0"></label>
    <label class="field">Carbs g<input name="c" type="number" inputmode="decimal" value="0"></label><label class="field">Fat g<input name="f" type="number" inputmode="decimal" value="0"></label></div>
    <button class="btn primary big">Save & add</button></form>`, (sh) => {
    $('#nf', sh).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const id = 'cf-' + uid();
      S.customFoods = S.customFoods || {};
      S.customFoods[id] = { id, name: f.name.value.trim(), cat: 'My foods', portion: f.portion.value.trim(), k: +f.k.value || 0, p: +f.p.value || 0, c: +f.c.value || 0, f: +f.f.value || 0, g: 0 };
      foodDay()[ui.addSlot].push({ id: uid(), fid: id, q: 1 });
      commit(); closeSheet(); render(); toast('Saved & added');
    });
  });
}

async function loadMealPhotos() {
  const imgs = document.querySelectorAll('img[data-photo-id]');
  if (!imgs.length) return;
  for (const img of imgs) {
    try { const p = await getPhoto(img.dataset.photoId); if (p) img.src = photoUrl(p); } catch {}
  }
}

async function aiEstimate(slot) {
  const pid = foodDay().photos?.[slot];
  if (!pid) return;
  if (!getKey()) {
    openSheet(`<h2>✨ Photo calorie estimates</h2>
      <p>This uses Claude (AI) to look at your plate photo and estimate each food. It needs your own Anthropic API key — a one-time setup. Each photo costs about 1–2 US cents.</p>
      <ol class="cues"><li>On a computer or phone, go to <b>console.anthropic.com</b> and sign up.</li><li>Add a little credit under <b>Billing</b> (e.g. $5 lasts for hundreds of photos).</li><li>Go to <b>API Keys → Create key</b> and copy it.</li><li>Paste it in <b>Settings → Photo calorie estimates</b> in this app.</li></ol>
      <p class="muted small">The key is stored only on this phone. Until then, add the foods by hand — the photo stays as a reminder.</p>
      <button class="btn primary big" data-act="go-settings">Open Settings</button>`);
    return;
  }
  const p = await getPhoto(pid);
  openSheet(`<div class="done-sheet"><div class="big-emoji spin">✨</div><h2>Looking at your plate…</h2><p class="muted">This takes about 10–20 seconds.</p></div>`);
  try {
    const out = await estimatePlate(p.blob);
    ui.aiItems = out.items.map((it) => ({ ...it, on: true }));
    ui.aiNote = out.note;
    ui.aiSlot = slot;
    aiResultSheet();
  } catch (e) {
    openSheet(`<div class="done-sheet"><div class="big-emoji">😕</div><h2>Couldn't estimate</h2><p>${esc(e.message)}</p><button class="btn big" data-act="sheet-close">OK</button></div>`);
  }
}
function aiResultSheet() {
  const on = ui.aiItems.filter((x) => x.on);
  const tk = on.reduce((a, x) => a + x.kcal, 0), tp = on.reduce((a, x) => a + x.protein_g, 0);
  openSheet(`<h2>✨ What I see</h2><p class="muted small">${esc(ui.aiNote || '')}</p>
    <ul class="food-list">${ui.aiItems.map((it, i) => `<li><label class="chk"><input type="checkbox" data-in="ai-on" data-i="${i}" ${it.on ? 'checked' : ''}><span><b>${esc(it.name)}</b><small>${esc(it.portion)}</small></span><span class="kc">${r0(it.kcal)}<small>${r0(it.protein_g)} g P</small></span></label></li>`).join('')}</ul>
    <div class="stats"><div><b>${r0(tk)}</b><small>kcal</small></div><div><b>${r0(tp)} g</b><small>protein</small></div><div><b>${on.length}</b><small>foods</small></div></div>
    <p class="muted small">AI estimates can be off by 20–30%, mostly from hidden oil. Untick anything wrong, then fix portions later by tapping the food.</p>
    <button class="btn primary big" data-act="ai-add">Add ${on.length} to meal</button>`);
}

// ───────────────────────── RECIPES ─────────────────────────
const recipeFood = (r) => ({ id: r.id, name: r.name, portion: '1 serving', k: r.per.k, p: r.per.p, c: r.per.c, f: r.per.f });

// Best-effort reader for text shared from Osta / websites (no AI needed).
function parseRecipeText(txt) {
  const lines = txt.split(/\r?\n/).map((l) => l.trim());
  const num = (re) => { const m = txt.match(re); return m ? parseFloat(m[1]) : 0; };
  const link = (txt.match(/https?:\/\/\S+/) || [''])[0].replace(/[)\].,]+$/, '');
  const name = lines.find((l) => l && !/^https?:/i.test(l) && !/^(ingredients|instructions|directions|steps|method|nutrition)/i.test(l)) || '';
  const section = (start, stop) => {
    const i = lines.findIndex((l) => start.test(l));
    if (i < 0) return [];
    const out = [];
    for (const l of lines.slice(i + 1)) { if (stop.test(l)) break; if (l) out.push(l.replace(/^(?:[-•*▢☐◦]\s*|\d+[.)]\s+)/, '').trim()); }
    return out.filter(Boolean);
  };
  return {
    name, link,
    servings: num(/(?:serves|servings?|portions?)\s*[:\-]?\s*(\d+)/i) || 1,
    ingredients: section(/^ingredients/i, /^(instructions|directions|steps|method|preparation|nutrition|macros)/i),
    steps: section(/^(instructions|directions|steps|method|preparation)/i, /^(nutrition|macros|notes)/i),
    per: {
      k: num(/(\d+(?:\.\d+)?)\s*(?:k?cal|calories)/i) || num(/calories\s*[:\-]?\s*(\d+(?:\.\d+)?)/i),
      p: num(/protein\s*[:\-]?\s*(\d+(?:\.\d+)?)/i) || num(/(\d+(?:\.\d+)?)\s*g\s*protein/i),
      c: num(/carb(?:ohydrate)?s?\s*[:\-]?\s*(\d+(?:\.\d+)?)/i) || num(/(\d+(?:\.\d+)?)\s*g\s*carbs?/i),
      f: num(/fats?\s*[:\-]?\s*(\d+(?:\.\d+)?)/i) || num(/(\d+(?:\.\d+)?)\s*g\s*fats?/i),
    },
  };
}

function vRecipes() {
  const q = (ui.recQ || '').toLowerCase();
  const list = (S.recipes || []).filter((r) => !q || (r.name + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q));
  return `
  <div class="split pad"><p class="muted small">${(S.recipes || []).length} recipes</p><button class="btn sm primary" data-act="rec-new">${icon('plus')} Add recipe</button></div>
  ${(S.recipes || []).length ? `<input class="search" type="search" placeholder="Search recipes or ingredients" data-in="rec-q" value="${esc(ui.recQ || '')}">` : ''}
  <div id="rec-list">${recList(list)}</div>`;
}
function recList(list) {
  if (!(S.recipes || []).length) return `<section class="card"><h3>Bring your Osta recipes here</h3>
    <ol class="cues"><li>In Osta, open a recipe and tap <b>Share → Copy</b> (or take <b>screenshots</b> of the recipe page).</li><li>Here, tap <b>Add recipe</b> and paste the text or pick the screenshots.</li><li>Check the numbers and save. Then log a serving into any meal with one tap.</li></ol></section>`;
  if (!list.length) return '<p class="muted pad">No recipes match.</p>';
  return `<div class="card list">${list.map((r) => `<button class="lib-row" data-act="rec-view" data-id="${r.id}"><span class="rec-ic">${r.link ? '▶' : '🍽'}</span><span><b>${esc(r.name)}</b><small>${r.per.k} kcal · ${r.per.p} g protein per serving${r.est ? ' · estimated' : ''}</small></span></button>`).join('')}</div>`;
}

function recipeAddSheet() {
  const ai = !!getKey();
  ui.pendingShots = [];
  openSheet(`<h2>Add a recipe</h2>
    <h4>📸 From Instagram / TikTok</h4>
    <ol class="cues small-cues">
      <li><b>In Instagram:</b> tap <b>…more</b> under the post to open the full caption, then <b>take a screenshot</b> (press side button + volume up). Take 2–3 if it's long.</li>
      <li>Still there: tap <b>Share (✈︎) → Copy link</b>.</li>
      <li><b>Here:</b> tap <b>Paste link</b>, then <b>Add screenshots</b>.</li>
    </ol>
    <div class="link-row"><input id="rec-link" class="paste" type="url" inputmode="url" placeholder="Video link" value="${esc(ui.recLink || '')}"><button class="btn sm" data-act="rec-paste-link">📋 Paste link</button></div>
    <label class="btn primary big">${icon('cam')} Add screenshots<input type="file" accept="image/*" multiple hidden data-in="rec-shots"></label>
    <p class="muted small">${ai ? '✨ The AI will read the screenshots and fill in everything.' : 'The screenshots are saved inside the recipe so you can always read the ingredients. You just type the name, calories and protein.'}</p>
    <h4>📋 Or paste the recipe text</h4>
    <details class="tip"><summary>Instagram won't let you copy the caption? Use this iPhone trick</summary>
      <ol class="cues small-cues"><li>Open your caption screenshot in the <b>Photos</b> app.</li><li><b>Press and hold</b> on the words until they highlight (Live Text).</li><li>Tap <b>Select All → Copy</b>.</li><li>Come back here and paste in the box below.</li></ol></details>
    <textarea id="rec-paste" class="paste" rows="5" placeholder="Paste recipe text (from Osta, Photos Live Text, or a website)"></textarea>
    <div class="btn-row"><button class="btn sm primary" data-act="rec-parse">Read it</button>${ai ? '<button class="btn sm" data-act="rec-parse-ai">✨ Read it with AI</button>' : ''}</div>
    <button class="btn ghost" data-act="rec-link-manual">Type everything in myself</button>`);
}
const curLink = () => ($('#rec-link')?.value || ui.recLink || '').trim();

function shotsHtml(ids = []) {
  if (!ids?.length) return '';
  return `<div class="shots">${ids.map((id) => `<img data-photo-id="${id}" alt="Recipe screenshot" data-act="shot-view">`).join('')}</div>`;
}

function recipeForm(r = {}, editId = null) {
  const per = r.per || { k: '', p: '', c: '', f: '' };
  openSheet(`<h2>${editId ? 'Edit recipe' : 'Check & save'}</h2>
    ${r.warning ? `<p class="avoid">⚠️ ${esc(r.warning)}</p>` : ''}
    ${r.est ? '<p class="muted small">Calories were not in the recipe, so they were estimated from the ingredients.</p>' : ''}
    ${shotsHtml(r.shots || ui.pendingShots)}
    ${(r.shots || ui.pendingShots || []).length && !r.name ? '<p class="muted small">👆 Swipe through your screenshots and copy the numbers into the boxes below. Ingredients are optional — the screenshots stay saved in the recipe.</p>' : ''}
    <form id="rf" class="form">
      <label class="field">Name<input name="name" required value="${esc(r.name || '')}"></label>
      <label class="field">Video / website link<input name="link" type="url" inputmode="url" placeholder="https://www.tiktok.com/…" value="${esc(r.link || '')}"></label>
      <label class="field">Servings the recipe makes<input name="servings" type="number" inputmode="decimal" step="any" value="${r.servings || 1}"></label>
      <p class="eyebrow">Per serving</p>
      <div class="grid2"><label class="field">Calories<input name="k" type="number" inputmode="decimal" step="any" required value="${per.k}"></label><label class="field">Protein g<input name="p" type="number" inputmode="decimal" step="any" value="${per.p}"></label>
      <label class="field">Carbs g<input name="c" type="number" inputmode="decimal" step="any" value="${per.c}"></label><label class="field">Fat g<input name="f" type="number" inputmode="decimal" step="any" value="${per.f}"></label></div>
      <label class="toggle"><span>These numbers are for the WHOLE recipe</span><input type="checkbox" name="whole"></label>
      <label class="field">Ingredients (one per line)<textarea name="ing" rows="6">${esc((r.ingredients || []).join('\n'))}</textarea></label>
      <label class="field">Steps (one per line)<textarea name="steps" rows="5">${esc((r.steps || []).join('\n'))}</textarea></label>
      <button class="btn primary big">Save recipe</button>
    </form>`, (sh) => {
    loadMealPhotos();
    $('#rf', sh).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const sv = +f.servings.value || 1;
      const div = f.whole.checked ? sv : 1;
      const rr = (v) => Math.round(((+v || 0) / div) * 10) / 10;
      const rec = {
        id: editId || 'r-' + uid(), name: f.name.value.trim(), link: f.link.value.trim(), servings: sv,
        per: { k: Math.round((+f.k.value || 0) / div), p: rr(f.p.value), c: rr(f.c.value), f: rr(f.f.value) },
        ingredients: f.ing.value.split('\n').map((x) => x.trim()).filter(Boolean),
        steps: f.steps.value.split('\n').map((x) => x.trim()).filter(Boolean),
        est: !!r.est, created: r.created || Date.now(),
        shots: r.shots || ui.pendingShots || [],
      };
      ui.pendingShots = [];
      S.recipes = S.recipes || [];
      const i = S.recipes.findIndex((x) => x.id === rec.id);
      if (i >= 0) S.recipes[i] = rec; else S.recipes.unshift(rec);
      commit(true); closeSheet(); ui.foodTab = 'recipes'; render(); toast('Recipe saved');
    });
  });
}

function recipeView(id) {
  const r = (S.recipes || []).find((x) => x.id === id);
  if (!r) return;
  const safeLink = /^https?:\/\//i.test(r.link || '') ? r.link : '';
  openSheet(`<h2>${esc(r.name)}</h2>
    ${safeLink ? `<a class="btn primary big" href="${esc(safeLink)}" target="_blank" rel="noopener">▶ Watch the video</a>` : ''}
    <div class="stats"><div><b>${r.per.k}</b><small>kcal / serving</small></div><div><b>${r.per.p} g</b><small>protein</small></div><div><b>${r.per.c}/${r.per.f}</b><small>carbs/fat g</small></div></div>
    <p class="muted small">Makes ${r.servings} serving${r.servings === 1 ? '' : 's'}${r.est ? ' · calories estimated' : ''}</p>
    ${shotsHtml(r.shots)}
    <h4>Log a serving to</h4>
    <div class="row-wrap">${MEAL_SLOTS.map(([slot, title, emo]) => `<button class="chip" data-act="rec-log" data-id="${r.id}" data-slot="${slot}">${emo} ${esc(title.split('·')[1]?.trim() || title)}</button>`).join('')}</div>
    ${r.ingredients.length ? `<h4>Ingredients</h4><ul class="groc">${r.ingredients.map((x) => `<li><label class="chk"><input type="checkbox"><span>${esc(x)}</span></label></li>`).join('')}</ul>` : ''}
    ${r.steps.length ? `<h4>Steps</h4><ol class="cues">${r.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    <div class="btn-row"><button class="btn sm" data-act="rec-edit" data-id="${r.id}">Edit</button><button class="btn sm danger" data-act="rec-del" data-id="${r.id}">Delete</button></div>`, () => loadMealPhotos());
}

async function recipeAI(blobs, text) {
  openSheet(`<div class="done-sheet"><div class="big-emoji spin">✨</div><h2>Reading the recipe…</h2><p class="muted">About 10–30 seconds.</p></div>`);
  try {
    const o = await extractRecipe(blobs, text);
    recipeForm({ name: o.name, link: o.link || (text.match(/https?:\/\/\S+/) || [''])[0], servings: o.servings, ingredients: o.ingredients, steps: o.steps, warning: o.warning, est: o.macros_source === 'estimated',
      per: { k: Math.round(o.per_serving.kcal), p: Math.round(o.per_serving.protein_g), c: Math.round(o.per_serving.carbs_g), f: Math.round(o.per_serving.fat_g) } });
  } catch (e) {
    openSheet(`<div class="done-sheet"><div class="big-emoji">😕</div><h2>Couldn't read it</h2><p>${esc(e.message)}</p><button class="btn big" data-act="rec-new">Try another way</button></div>`);
  }
}

// ───────────────────────── WEEKLY CHECK-IN + CALORIE COACH ─────────────────────────
const DAY = 864e5;
const myTargets = (kg = latestWeight()) => targets(S.profile, kg, S.kcalAdj || 0);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

function weighAvg(a, b) {
  const xs = (S.body || []).filter((x) => x.date >= a && x.date < b).map((x) => +x.kg);
  return xs.length ? { avg: mean(xs), n: xs.length } : null;
}
function waistAvg(a, b) {
  const xs = (S.body || []).filter((x) => x.date >= a && x.date < b && x.waist).map((x) => +x.waist);
  return xs.length ? mean(xs) : null;
}
// kg lost per week, from 7-day averages (2-week span when possible)
function weightRate(end) {
  const w0 = weighAvg(end - 7 * DAY, end), w1 = weighAvg(end - 14 * DAY, end - 7 * DAY), w2 = weighAvg(end - 21 * DAY, end - 14 * DAY);
  if (!w0 || w0.n < 2) return null;
  if (w2 && w2.n >= 2) return { rate: (w2.avg - w0.avg) / 2, cur: w0.avg, prev: w1?.avg ?? null, span: 2 };
  if (w1 && w1.n >= 2) return { rate: w1.avg - w0.avg, cur: w0.avg, prev: w1.avg, span: 1 };
  return null;
}
function weekKeys(ws) {
  const out = [];
  const d = new Date(ws);
  for (let i = 0; i < 7; i++) { out.push(dayKey(d.getTime())); d.setDate(d.getDate() + 1); }
  return out;
}
function foodWeek(ws) {
  const days = weekKeys(ws).filter((k) => { const d = peekDay(k); return d && MEAL_SLOTS.some(([sl]) => d[sl]?.length); });
  if (!days.length) return { days: 0 };
  const tots = days.map(dayTotals);
  return { days: days.length, kcal: mean(tots.map((t) => t.k)), protein: mean(tots.map((t) => t.p)), proteinHit: tots.filter((t) => t.p >= myTargets().protein * 0.9).length };
}

function calorieCoach(end, fw) {
  const T = myTargets();
  const r = weightRate(end);
  const last = (S.kcalLog || []).slice(-1)[0];
  const waitUntil = last ? last.date + 13 * DAY : 0;
  if (!r) return { status: 'data', title: 'Need more weigh-ins', msg: 'Weigh yourself at least 3 mornings a week (after the toilet, before eating). After 2 weeks I can tune your calories.', delta: 0 };
  const lo = r.cur * 0.004, hi = r.cur * 0.01;
  const rateTxt = `${r.rate >= 0 ? 'Losing' : 'Gaining'} ${Math.abs(Math.round(r.rate * 100) / 100)} kg/week (target ${Math.round(lo * 10) / 10}–${Math.round(hi * 10) / 10})`;
  if (fw.days >= 4 && fw.kcal > T.kcal + 150 && r.rate < lo)
    return { status: 'adherence', title: 'Hit the target first', msg: `${rateTxt}. You averaged ${r0(fw.kcal)} kcal on logged days — ${r0(fw.kcal - T.kcal)} over your ${T.kcal} target. Lowering the target won't help until you're eating close to it.`, delta: 0 };
  let delta = 0, title = 'On track 👌', msg = `${rateTxt}. Keep calories at ${T.kcal}.`;
  if (r.rate < lo) { delta = r.rate <= 0 ? -150 : -100; title = 'Progress slowed'; msg = `${rateTxt}. Lower your target by ${-delta} kcal to get fat loss moving again.`; }
  else if (r.rate > hi) { delta = 100; title = 'Losing too fast'; msg = `${rateTxt}. Faster than this risks losing muscle and energy for training. Add ${delta} kcal (mostly carbs around workouts).`; }
  if (delta && T.kcal + delta < T.floor) { delta = 0; title = 'At the minimum'; msg = `${rateTxt}. Your target is already at the safe minimum (${T.floor} kcal). Add 2,000 steps a day instead of eating less.`; }
  if (last && Date.now() - last.date < DAY) return { status: 'ok', title: 'Change applied ✓', msg: `New target: ${T.kcal} kcal/day from today. Stick to it for 2 weeks, keep weighing in, and the next check-in will tell us if it worked.`, delta: 0 };
  if (delta && Date.now() < waitUntil) return { status: 'wait', title, msg: msg + ` Your last change was ${fmtDate(last.date, { day: 'numeric', month: 'short' })} — give it 2 weeks; next change possible ${fmtDate(waitUntil, { weekday: 'short', day: 'numeric', month: 'short' })}.`, delta: 0, pending: delta };
  return { status: delta ? 'change' : 'ok', title, msg, delta, rate: r };
}

function checkinWeekStart() {
  const off = ui.ciOff || 0;
  const dow = (new Date().getDay() + 6) % 7; // Mon=0
  const base = startOfWeek() - (dow < 4 ? 7 * DAY : 0); // Mon–Thu: review last week; Fri–Sun: this week
  return startOfWeek(base - off * 7 * DAY + DAY);
}

function vCheckin() {
  const ws = checkinWeekStart(), we = ws + 7 * DAY, now = Date.now();
  const end = Math.min(we, now);
  const T = myTargets();
  const P = S.program;
  const wos = S.workouts.filter((w) => w.start >= ws && w.start < we);
  const planned = {}, done = {};
  for (const d of P.days) for (const x of d.items) { const ex = getEx(x.exId); if (ex && ex.muscle !== 'Cardio') planned[ex.muscle] = (planned[ex.muscle] || 0) + x.sets; }
  let vol = 0, mins = 0, cardioMin = 0;
  for (const w of wos) {
    mins += (w.end - w.start) / 60000;
    for (const c of w.cardio || []) cardioMin += +c.min || 0;
    for (const e of w.entries) {
      const ex = getEx(e.exId);
      vol += entryStats(e, e.unit).vol;
      if (ex && ex.muscle !== 'Cardio') done[ex.muscle] = (done[ex.muscle] || 0) + workingSets(e).length;
    }
  }
  // records & weight increases this week
  const prs = [];
  for (const w of wos) for (const e of w.entries) {
    const ex = getEx(e.exId);
    if (ex?.type !== 'reps') continue;
    const before = S.workouts.filter((o) => o.start < w.start).flatMap((o) => o.entries.filter((x) => x.exId === e.exId)).reduce((m, h) => Math.max(m, entryStats(h, h.unit).best), 0);
    if (before > 0 && entryStats(e, e.unit).best > before + 0.01 && !prs.includes(ex.name)) prs.push(ex.name);
  }
  const fw = foodWeek(ws);
  const wk = weighAvg(ws, we), wkPrev = weighAvg(ws - 7 * DAY, ws);
  const waist = waistAvg(ws, we), waistPrev = waistAvg(ws - 28 * DAY, ws);
  const coach = calorieCoach(end, fw);
  const ph = phase(P.start);
  const nextPh = phase((P.start || now) - 7 * DAY);

  // recommendations
  const rec = [];
  if (wos.length < P.days.length) rec.push(['📅', `You trained ${wos.length} of ${P.days.length} days. Consistency beats everything — book your sessions like appointments (Mon · Tue · Thu · Fri).`]);
  else rec.push(['✅', `All ${P.days.length} workouts done. That's exactly how results happen.`]);
  if (fw.days < 4) rec.push(['🍽', `Food logged on ${fw.days}/7 days. Log at least 5 days (photo + quick add counts) so the calorie advice is accurate.`]);
  if (fw.days >= 3 && fw.protein < T.protein * 0.9) rec.push(['🥚', `Protein averaged ${r0(fw.protein)} g (target ${T.protein} g). Easy wins: +3 eggs at breakfast, a palm of chicken at lunch, ayib or Greek yogurt as a snack.`]);
  if (!wk || wk.n < 3) rec.push(['⚖️', `Weighed in ${wk?.n || 0}× this week. Aim for 3+ mornings so we see the real trend, not water.`]);
  if (wos.length >= P.days.length) {
    const low = Object.entries(planned).filter(([m, n]) => (done[m] || 0) < n * 0.7).map(([m, n]) => `${m} ${done[m] || 0}/${n}`);
    if (low.length) rec.push(['💪', `Some sets were skipped (${low.join(', ')}). Finish every pair — ${low.some((l) => l.startsWith('Core')) ? 'your core work is at the end of each session and it\'s your #1 goal.' : 'those sets are what build the muscle.'}`]);
  }
  const flop = [...new Set(wos.flatMap((w) => w.entries.filter((e) => e.felt === -1).map((e) => getEx(e.exId)?.name).filter(Boolean)))];
  if (flop.length) rec.push(['🎯', `Didn't feel it: ${flop.slice(0, 4).join(', ')}. Go ~10% lighter with 3 s down and a 1 s squeeze. If it keeps happening, ask your coach to swap it.`]);
  const ww = watchWeek(S, ws, we);
  if (ww.steps) rec.push(['🚶', `Steps averaged ${Math.round(ww.steps.v).toLocaleString()}/day (goal ${stepGoal().toLocaleString()}).${ww.steps.v < stepGoal() * 0.9 ? ' Add a 20–30 min walk on rest days — steps are the easiest fat burner.' : ' Great — keep it up.'}`]);
  if (ww.sleep) rec.push(['😴', `Sleep averaged ${Math.round(ww.sleep.v * 10) / 10} h.${ww.sleep.v < 7 ? ' Under 7 h makes fat loss harder and hunger stronger — aim for 7–8 h.' : ' Good recovery.'}`]);
  if (ww.rhr) rec.push(['❤️', `Resting heart rate averaged ${Math.round(ww.rhr.v)} bpm. Lower over the weeks = fitter.`]);
  if (prs.length) rec.push(['🏆', `New records: ${prs.slice(0, 4).join(', ')}${prs.length > 4 ? '…' : ''}.`]);
  rec.push(['🗓', nextPh.name === 'Deload' ? 'Next week is a DELOAD: same weights, half the sets. The app does it for you.' : nextPh.name === 'Learn' ? 'Next week: leave ~3 reps in reserve and nail your form.' : 'Next week: push to 1–2 reps in reserve and beat last week by one rep or one weight step.']);

  const muscles = MUSCLES.filter((m) => planned[m]);
  const label = `${fmtDate(ws, { day: 'numeric', month: 'short' })} – ${fmtDate(we - DAY, { day: 'numeric', month: 'short' })}`;
  const chg = (a, b, u, inv = false) => (a != null && b != null ? `<b class="${(a - b <= 0) !== inv ? 'accent' : 'warn'}">${a - b > 0 ? '+' : ''}${Math.round((a - b) * 10) / 10} ${u}</b>` : '<span class="muted">—</span>');
  return `
  <header class="top"><div><p class="eyebrow">Weekly check-in</p><h1>${label}</h1></div>
    <div class="daynav"><button class="ib" data-act="ci-week" data-n="1" aria-label="Previous week">${icon('back')}</button><button class="ib flip" data-act="ci-week" data-n="-1" aria-label="Next week" ${!ui.ciOff ? 'disabled' : ''}>${icon('back')}</button></div></header>
  <div class="phase ${ph.name.toLowerCase()}"><b>Block ${ph.block} · Week ${ph.week} · ${ph.name}</b><small>${ph.msg}</small></div>

  <section class="card">
    <h3>Training</h3>
    <div class="stats"><div><b>${wos.length}/${P.days.length}</b><small>workouts</small></div><div><b>${Math.round(mins)}</b><small>minutes</small></div><div><b>${Math.round(vol).toLocaleString()}</b><small>kg lifted</small></div></div>
    <p class="muted small">🏃 ${Math.round(cardioMin)} min treadmill logged</p>
    <h4>Sets per muscle (done / planned)</h4>
    ${muscles.map((m) => { const d = done[m] || 0, pl = planned[m]; return `<div class="mrow"><span>${m}</span><div class="bar"><span style="width:${Math.min(100, (d / pl) * 100)}%;${d < pl * 0.7 ? 'background:var(--down)' : ''}"></span></div><b>${d}/${pl}</b></div>`; }).join('')}
  </section>

  <section class="card">
    <h3>Nutrition</h3>
    ${fw.days ? `<div class="stats"><div><b>${r0(fw.kcal)}</b><small>avg kcal (${T.kcal})</small></div><div><b>${r0(fw.protein)} g</b><small>avg protein (${T.protein})</small></div><div><b>${fw.days}/7</b><small>days logged</small></div></div>
      <p class="muted small">Protein target hit on ${fw.proteinHit} of ${fw.days} logged days.</p>` : '<p class="muted small">No food logged this week.</p>'}
  </section>

  <section class="card">
    <h3>Body</h3>
    <div class="stats"><div><b>${wk ? Math.round(wk.avg * 10) / 10 : '—'}</b><small>avg kg (${wk?.n || 0} weigh-ins)</small></div><div>${chg(wk?.avg ?? null, wkPrev?.avg ?? null, 'kg')}<small>vs last week</small></div><div>${chg(waist, waistPrev, 'cm')}<small>waist vs month</small></div></div>
  </section>

  <section class="card coach ${coach.status}">
    <p class="eyebrow">Calorie coach</p>
    <h3>${coach.title}</h3>
    <p>${coach.msg}</p>
    <div class="stats"><div><b>${T.kcal}</b><small>current target</small></div><div><b>${T.base}</b><small>calculated base</small></div><div><b>${T.adj > 0 ? '+' : ''}${T.adj}</b><small>adjustment</small></div></div>
    ${coach.status === 'change' ? `<button class="btn primary big" data-act="kcal-apply" data-d="${coach.delta}">Apply: ${coach.delta > 0 ? '+' : ''}${coach.delta} kcal → ${T.kcal + coach.delta}/day</button>` : ''}
    ${(S.kcalLog || []).length ? `<h4>Changes</h4><ul class="hist small">${S.kcalLog.slice(-5).reverse().map((l) => `<li><span>${fmtDate(l.date, { day: 'numeric', month: 'short' })}</span><span>${l.delta > 0 ? '+' : ''}${l.delta} → ${l.to} kcal</span></li>`).join('')}</ul><button class="link inline small" data-act="kcal-reset">Reset to calculated target</button>` : ''}
  </section>

  <section class="card">
    <h3>Coach's notes for next week</h3>
    <ul class="recs">${rec.map(([i, t]) => `<li><span>${i}</span><span>${esc(t)}</span></li>`).join('')}</ul>
  </section>
  <button class="btn ghost" data-act="nav" data-to="today">Back to Today</button>`;
}

// ───────────────────────── SETTINGS ─────────────────────────
function vSettings() {
  const p = S.profile;
  const f = (k, label, type = 'number', extra = '') => `<label>${label}<input type="${type}" ${type === 'number' ? 'inputmode="decimal"' : ''} data-in="profile" data-f="${k}" value="${esc(p[k])}" ${extra}></label>`;
  return `
  <header class="top"><div><p class="eyebrow">Settings</p><h1>You</h1></div></header>
  <section class="card form">
    ${f('name', 'Name', 'text')}
    <div class="grid2">${f('age', 'Age')}${f('heightCm', 'Height (cm)')}${f('startWeight', 'Start weight (kg)')}${f('goalWeight', 'Goal weight (kg)')}</div>
    <label>Sex<select data-in="profile" data-f="sex"><option value="male" ${p.sex === 'male' ? 'selected' : ''}>Male</option><option value="female" ${p.sex === 'female' ? 'selected' : ''}>Female</option></select></label>
    <p class="muted small">Used for your calorie & protein targets.</p>
  </section>
  <section class="card form">
    <h3>Workout</h3>
    <label class="toggle"><span>Beep when rest is over</span><input type="checkbox" data-in="setting" data-f="sound" ${S.settings.sound ? 'checked' : ''}></label>
    <label class="toggle"><span>Soft ticks in the tempo guide</span><input type="checkbox" data-in="setting" data-f="tempoSound" ${S.settings.tempoSound !== false ? 'checked' : ''}></label>
    <label>Daily step goal<input type="number" inputmode="numeric" data-in="setting" data-f="stepGoal" value="${stepGoal()}"></label>
    <button class="link inline small" data-act="watch-setup">⌚ Watch sync setup guide</button>
    <p class="muted small">Sounds mix with your music — they never pause it. iPhone on silent = no sounds (the screen still guides you).</p>
    <p class="muted small">Each exercise remembers its own unit (kg or lb) and weight jump — change them on the exercise's page or by tapping the KG/LB header during a workout.</p>
  </section>
  <section class="card form">
    <h3>Photo calorie estimates (optional)</h3>
    <p class="muted small">Snap your plate and Claude estimates each food. Needs your own Anthropic API key from console.anthropic.com (about 1–2 cents per photo). The key stays on this phone only — it's not in backups or on GitHub.</p>
    <label class="field">API key<input type="password" autocomplete="off" data-in="ai-key" placeholder="sk-ant-…" value="${getKey() ? '••••••••••••' : ''}"></label>
    ${getKey() ? '<button class="btn sm danger" data-act="ai-key-del">Remove key</button>' : ''}
  </section>
  <section class="card form">
    <h3>Backup</h3>
    <p class="muted small">Your data is stored only on this phone. Tap Save backup → <b>Save to Files</b> → <b>iCloud Drive</b>. The app reminds you every 7 days.${S.lastBackup ? ` Last backup: ${fmtDate(S.lastBackup)}.` : ''}</p>
    <div class="btn-row"><button class="btn" data-act="export">Save backup</button><label class="btn">Restore backup<input type="file" accept="application/json,.json" hidden data-in="import"></label></div>
  </section>
  <section class="card form">
    <h3>Reset</h3>
    <div class="btn-row"><button class="btn" data-act="reset-plan">Reset plan to recommended</button><button class="btn danger" data-act="wipe">Erase all data</button></div>
  </section>
  <p class="muted small center">My Gym · works offline · v1</p>`;
}

// ───────────────────────── WORKOUT ─────────────────────────
function makeEntry(exId, item, planIdx = null) {
  const ex = getEx(exId);
  const hist = history(exId);
  const sug = suggest(ex, item, hist);
  const last = hist.find((h) => workingSets(h).length);
  const lastW = last ? Math.max(...workingSets(last).map((s) => +s.w || 0)) : '';
  const w = sug.w ?? (last && last.unit === ex.unit ? lastW : '');
  const sets = Array.from({ length: item.sets }, () => ({
    w: ex.type === 'reps' && !(ex.bw && !w) ? (w === 0 && !ex.bw ? '' : w) : '',
    reps: ex.type === 'reps' ? sug.reps ?? '' : '',
    secs: ex.type === 'time' ? sug.secs ?? item.repMin : '',
    done: false,
  }));
  return { exId, unit: ex.unit, item: { ...item }, sug, sets, planIdx };
}

// Deload week = half the sets. Main lift gets 2 automatic warm-up sets (50% × 8, 75% × 4).
function buildEntries(d) {
  const deload = phase(S.program.start).name === 'Deload';
  return d.items.map((x, i) => {
    const item = deload ? { ...x, sets: Math.max(1, Math.ceil(x.sets / 2)) } : x;
    const e = makeEntry(x.exId, item, i);
    const ex = getEx(x.exId);
    if (i === 0 && ex && ex.type === 'reps' && !ex.bw && ex.muscle !== 'Core') {
      const w = +e.sets[0]?.w || 0;
      const r = (f) => (w ? Math.max(0, roundTo(w * f, ex.inc || 1)) : '');
      e.sets.unshift({ w: r(0.5), reps: 8, warm: true, done: false }, { w: r(0.75), reps: 4, warm: true, done: false });
    }
    if (deload) {
      const last = history(x.exId).find((h) => workingSets(h).length);
      if (last && last.unit === e.unit && ex?.type === 'reps') {
        const lw = Math.max(...workingSets(last).map((z) => +z.w || 0));
        for (const st of e.sets) if (!st.warm && lw) st.w = lw;
      }
      e.sug = { kind: 'same', msg: '🔄 Deload week: same weight as last time, half the sets. Let your body recover.' };
    }
    return e;
  });
}

function startWorkout(di) {
  const d = S.program.days[di];
  if (!d) return;
  S.active = {
    id: uid(), dayIdx: di, dayId: d.id, dayName: d.name, start: Date.now(),
    warm: d.warmup?.min ? { exId: d.warmup.exId, min: d.warmup.min, speed: '', incline: '', done: false } : null,
    fin: d.finisher?.min ? { exId: d.finisher.exId, min: d.finisher.min, speed: '', incline: '', done: false } : null,
    entries: buildEntries(d),
  };
  commit(true);
  wake(true);
  unlockAudio();
  go('workout');
}

function cardioCard(c, key, title) {
  if (!c) return '';
  const ex = getEx(c.exId);
  return `<section class="card cardio ${c.done ? 'is-done' : ''}">
    <div class="split"><button class="link" data-act="ex-detail" data-id="${c.exId}">${svg(diagramOf(ex), 1, 'thumb sm')}<span><p class="eyebrow">${title}</p><b>${esc(ex?.name)}</b></span></button>
    <button class="check ${c.done ? 'on' : ''}" data-act="cardio-done" data-k="${key}" aria-label="Done">${icon('check')}</button></div>
    <div class="edit-fields three">
      <label>Minutes<input type="number" inputmode="decimal" data-in="cardio-log" data-k="${key}" data-f="min" value="${esc(c.min)}"></label>
      <label>Speed km/h<input type="number" inputmode="decimal" data-in="cardio-log" data-k="${key}" data-f="speed" value="${esc(c.speed)}" placeholder="5.5"></label>
      <label>Incline %<input type="number" inputmode="decimal" data-in="cardio-log" data-k="${key}" data-f="incline" value="${esc(c.incline)}" placeholder="10"></label>
    </div></section>`;
}

function vWorkout() {
  const A = S.active;
  const done = A.entries.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);
  const total = A.entries.reduce((a, e) => a + e.sets.length, 0);
  return `
  <header class="wk-head">
    <button class="ib" data-act="nav" data-to="today" aria-label="Minimise">${icon('back')}</button>
    <div class="wk-title"><b>${esc(A.dayName)}</b><small><span id="elapsed">0:00</span> · ${done}/${total} sets</small></div>
    <button class="btn sm primary" data-act="finish">Finish</button>
  </header>
  <div class="bar thin"><span style="width:${total ? (done / total) * 100 : 0}%"></span></div>
  ${cardioCard(A.warm, 'warm', 'Warm-up')}
  ${(() => { const L = ssLabels(A.entries.map((e) => e.item)); return A.entries.map((e, i) => exCard(e, i, L[i])).join(''); })()}
  ${cardioCard(A.fin, 'fin', 'Fat-burn finisher')}
  <button class="btn ghost" data-act="wk-add">${icon('plus')} Add exercise</button>
  <button class="btn ghost danger" data-act="discard">Discard workout</button>`;
}

function feltMuscle(ex) {
  const p = HOWTO[ex.id]?.p;
  const m = Array.isArray(p) ? p[0] : p;
  return ((m && (MUSCLE_NAMES[m] || m)) || ex.muscle || 'target muscle').toLowerCase();
}
// Last 3 times you rated this exercise — 2+ thumbs-down → coaching tip.
function feltHistory(exId) {
  return S.workouts.flatMap((w) => w.entries.filter((e) => e.exId === exId && e.felt).map((e) => e.felt)).slice(-3);
}
function feltHint(exId) {
  const h = feltHistory(exId), bad = h.filter((v) => v < 0).length;
  if (bad < 2) return '';
  return `<p class="sug down">👎 You didn't feel this ${bad} of the last ${h.length} times. This time go ~10% lighter than the tip above, 3 s down, 1 s squeeze, full stretch at the bottom. Still nothing next time? We'll swap it.</p>`;
}

function exCard(e, i, lbl = '') {
  const ex = getEx(e.exId);
  const hist = history(e.exId);
  const prev = hist.find((h) => workingSets(h).length);
  const prevSets = prev ? workingSets(prev) : [];
  const isTime = ex.type === 'time';
  const bwOnly = ex.bw && !ex.inc;
  const note = S.exNotes[e.exId] || '';
  const allDone = e.sets.length && e.sets.every((s) => s.done);
  let wn = 0;
  const rows = e.sets.map((s, j) => {
    const p = s.warm ? null : prevSets[wn];
    const num = s.warm ? 'W' : ++wn;
    const prevTxt = p ? (isTime ? `${p.secs}s` : `${+p.w ? fmtW(+p.w) + '×' : ''}${p.reps}`) : '—';
    return `<div class="set-row ${s.done ? 'done' : ''}">
      <button class="set-n ${s.warm ? 'warm' : ''}" data-act="set-warm" data-i="${i}" data-j="${j}" aria-label="Toggle warm-up set">${num}</button>
      <span class="prev">${prevTxt}</span>
      ${isTime
        ? `<input type="number" inputmode="numeric" data-in="set" data-i="${i}" data-j="${j}" data-f="secs" value="${esc(s.secs)}" placeholder="${e.item.repMin}"><button class="ib hold" data-act="hold" data-i="${i}" data-j="${j}" aria-label="Start hold timer">${icon('play')}</button>`
        : `<input type="number" inputmode="decimal" step="any" data-in="set" data-i="${i}" data-j="${j}" data-f="w" value="${esc(s.w)}" placeholder="${bwOnly ? 'BW' : e.unit}">
           <input type="number" inputmode="numeric" data-in="set" data-i="${i}" data-j="${j}" data-f="reps" value="${esc(s.reps)}" placeholder="${e.item.repMin}-${e.item.repMax}">`}
      <button class="check ${s.done ? 'on' : ''}" data-act="set-done" data-i="${i}" data-j="${j}" aria-label="Set done">${icon('check')}</button>
    </div>`;
  }).join('');
  const sugCls = e.sug?.kind === 'up' ? 'up' : e.sug?.kind === 'down' ? 'down' : '';
  return `<section class="card ex ${allDone ? 'is-done' : ''}" id="ex-${i}">
    <div class="ex-head">
      <button class="link" data-act="ex-detail" data-id="${e.exId}">${svg(diagramOf(ex), 1, 'thumb')}<span><b>${ssTag(lbl)}${esc(ex.name)}</b><small>${lbl.endsWith('1') ? `Superset · then walk to ${lbl.slice(0, -1)}2 (${e.item.rest}s to get there) · ` : ''}${e.item.sets} × ${e.item.repMin}–${e.item.repMax}${isTime ? 's' : ''}${ex.perSide ? ' each side' : ''}${lbl.endsWith('1') ? '' : ` · rest ${e.item.rest}s`}</small></span></button>
      <div class="tools"><button class="ib" data-act="ex-detail" data-id="${e.exId}" aria-label="How to">${icon('info')}</button><button class="ib" data-act="wk-swap" data-i="${i}" aria-label="Swap">${icon('swap')}</button><button class="ib" data-act="wk-del" data-i="${i}" aria-label="Remove">${icon('x')}</button></div>
    </div>
    ${e.sug?.msg ? `<p class="sug ${sugCls}">${esc(e.sug.msg)}</p>` : ''}
    ${feltHint(e.exId)}
    ${ex.type === 'reps' ? `<div class="tempo-row"><span>⬆ 1 s · ⏸ 1 s squeeze · ⬇ <b>3 s down</b></span><button class="btn sm" data-act="tempo-go" data-i="${i}">▶ Tempo guide</button></div>` : ''}
    <input class="note" data-in="ex-note" data-id="${e.exId}" value="${esc(note)}" placeholder="📝 Machine settings (seat, pin, handle)…">
    <div class="set-row head"><span>Set</span><span>Last</span>${isTime ? '<span>Seconds</span><span></span>' : `<button class="unit" data-act="ex-unit" data-i="${i}">${bwOnly ? '+kg' : e.unit.toUpperCase()} ⇄</button><span>Reps</span>`}<span>✓</span></div>
    ${rows}
    <div class="btn-row"><button class="btn sm" data-act="set-add" data-i="${i}">${icon('plus')} Set</button>${e.sets.length > 1 ? `<button class="btn sm" data-act="set-rm" data-i="${i}">− Set</button>` : ''}</div>
    ${allDone && ex.type === 'reps' ? `<div class="felt"><span>Did you feel it in the ${esc(feltMuscle(ex))}?</span><button class="chip ${e.felt === 1 ? 'on' : ''}" data-act="felt" data-i="${i}" data-v="1">👍 Yes</button><button class="chip ${e.felt === -1 ? 'on bad' : ''}" data-act="felt" data-i="${i}" data-v="-1">👎 Not really</button></div>` : ''}
  </section>`;
}

function finishWorkout() {
  const A = S.active;
  const entries = A.entries
    .map((e) => ({ exId: e.exId, unit: e.unit, ...(e.felt ? { felt: e.felt } : {}), sets: e.sets.filter((s) => s.done).map(({ w, reps, secs, warm }) => ({ w: w === '' ? 0 : +w, reps: +reps || 0, secs: +secs || 0, warm: !!warm, done: true })) }))
    .filter((e) => e.sets.length);
  const cardio = [A.warm, A.fin].filter((c) => c && c.done).map((c) => ({ exId: c.exId, min: +c.min || 0, speed: +c.speed || 0, incline: +c.incline || 0 }));
  if (!entries.length && !cardio.length) {
    if (confirm('No sets ticked off. Discard this workout?')) { S.active = null; commit(true); wake(false); go('today'); }
    return;
  }
  // records
  const prs = [];
  for (const e of entries) {
    const ex = getEx(e.exId);
    if (ex?.type !== 'reps') continue;
    const now = entryStats(e, e.unit).best;
    const before = history(e.exId).reduce((m, h) => Math.max(m, entryStats(h, h.unit).best), 0);
    if (before > 0 && now > before + 0.01) prs.push(ex.name);
  }
  const w = { id: A.id, dayId: A.dayId, dayName: A.dayName, start: A.start, end: Date.now(), entries, cardio };
  // keep a full copy so a mistaken "Finish" can be undone (only the latest workout keeps one)
  for (const o of S.workouts) delete o.snap;
  w.snap = JSON.parse(JSON.stringify({ ...A, prevNext: S.nextDay }));
  S.workouts.push(w);
  if (A.dayIdx != null) S.nextDay = (A.dayIdx + 1) % S.program.days.length;
  S.active = null;
  stopTimer();
  commit(true);
  wake(false);
  const vol = entries.reduce((a, e) => a + entryStats(e, e.unit).vol, 0);
  const sets = entries.reduce((a, e) => a + workingSets(e).length, 0);
  go('today');
  openSheet(`<div class="done-sheet">
    <div class="big-emoji">💪</div><h2>Workout done!</h2>
    <div class="stats"><div><b>${fmtDur(w.end - w.start)}</b><small>time</small></div><div><b>${sets}</b><small>sets</small></div><div><b>${Math.round(vol).toLocaleString()}</b><small>kg lifted</small></div></div>
    ${prs.length ? `<div class="card pr"><b>🏆 New records</b><ul>${prs.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
    ${cardio.length ? `<p class="muted">🏃 ${cardio.reduce((a, c) => a + c.min, 0)} min on the treadmill</p>` : ''}
    <p class="muted">Next up: <b>${esc(S.program.days[S.nextDay % S.program.days.length]?.name || '')}</b></p>
    <button class="btn primary big" data-act="sheet-close">Nice</button>
    <button class="btn ghost" data-act="wo-resume" data-id="${w.id}">↩︎ Oops, I wasn't done — resume workout</button></div>`);
}

function resumeWorkout(id) {
  if (S.active) return toast('Finish or discard your current workout first');
  const w = S.workouts.find((x) => x.id === id);
  if (!w?.snap) return toast('This workout can\'t be resumed');
  const A = w.snap;
  A.start += Date.now() - w.end; // don't count the time it was closed
  if (A.prevNext != null) S.nextDay = A.prevNext;
  delete A.prevNext;
  S.workouts = S.workouts.filter((x) => x.id !== id);
  S.active = A;
  commit(true);
  closeSheet();
  wake(true);
  go('workout');
  toast('Workout resumed 💪');
}
const resumable = () => {
  const w = S.workouts[S.workouts.length - 1];
  return !S.active && w?.snap && Date.now() - w.end < 12 * 3600e3 ? w : null;
};

// ───────────────────────── timer, sound, wake lock ─────────────────────────
let T = null;
let actx = null;
function unlockAudio() {
  try {
    // iPhone: mix our beeps into your music instead of pausing it
    if (navigator.audioSession && navigator.audioSession.type !== 'ambient') navigator.audioSession.type = 'ambient';
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch {}
}
function beep(n = 3) {
  if (!S.settings.sound || !actx) return;
  for (let k = 0; k < n; k++) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = k === n - 1 ? 1320 : 880;
    o.connect(g); g.connect(actx.destination);
    const t = actx.currentTime + k * 0.28;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.start(t); o.stop(t + 0.24);
  }
  navigator.vibrate?.([200, 100, 200]);
}
function tone(freq, dur = 0.12, vol = 0.25) {
  if (!actx) return;
  try {
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
    o.frequency.value = freq; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.02);
  } catch {}
}

// ── Tempo guide: on-screen 1-1-3 countdown (UP 1s · SQUEEZE 1s · DOWN 3s), optional soft ticks ──
const TEMPO = [['UP', 1, 'up'], ['SQUEEZE', 1, 'hold'], ['DOWN', 3, 'down']];
const REP_SEC = TEMPO.reduce((a, x) => a + x[1], 0);
let TG = null;
function tempoStart(i) {
  const e = S.active?.entries[i];
  if (!e) return;
  unlockAudio();
  TG = { i, start: Date.now() + 3000, max: e.item.repMax, name: getEx(e.exId)?.name || '', lastKey: '', reps: 0 };
  let el = $('#tempo');
  if (!el) { el = document.createElement('div'); el.id = 'tempo'; el.className = 'tempo-ov'; document.body.appendChild(el); }
  el.hidden = false;
  TG.iv = setInterval(tempoTick, 80);
  tempoTick();
}
function tempoTick() {
  const el = $('#tempo');
  if (!TG || !el) return;
  const now = Date.now(), snd = S.settings.tempoSound !== false;
  let word, count, cls, key;
  if (now < TG.start) {
    count = Math.ceil((TG.start - now) / 1000); word = 'GET READY'; cls = 'ready'; key = 'r' + count;
    if (key !== TG.lastKey && snd) tone(660, 0.08, 0.15);
  } else {
    const t = (now - TG.start) / 1000, rep = Math.floor(t / REP_SEC);
    TG.reps = rep;
    if (rep >= TG.max) return tempoStop(true);
    let r = t - rep * REP_SEC, k = 0;
    while (r >= TEMPO[k][1]) { r -= TEMPO[k][1]; k++; }
    const [w, len, c] = TEMPO[k];
    word = w; cls = c; count = len > 1 ? Math.ceil(len - r) : '';
    key = rep + ':' + k + ':' + count;
    if (key !== TG.lastKey && snd) tone(c === 'up' ? 1046 : c === 'hold' ? 784 : 523, c === 'down' ? 0.09 : 0.14, c === 'down' ? 0.14 : 0.22);
  }
  if (key === TG.lastKey) return;
  TG.lastKey = key;
  el.className = 'tempo-ov tg-' + cls;
  el.innerHTML = `<p class="tg-name">${esc(TG.name)} · 1 s up · 1 s squeeze · 3 s down</p>
    <div class="tg-word">${word}</div><div class="tg-count">${count}</div>
    <p class="tg-reps">Rep <b>${Math.min(TG.reps + 1, TG.max)}</b> of ${TG.max}</p>
    <div class="tg-btns"><button class="btn big" data-act="tempo-snd">${S.settings.tempoSound !== false ? '🔊 Sound on' : '🔇 Sound off'}</button><button class="btn primary big" data-act="tempo-stop">Done</button></div>`;
}
function tempoStop(full = false) {
  if (!TG) return;
  clearInterval(TG.iv);
  const reps = full ? TG.max : TG.reps, i = TG.i;
  TG = null;
  const el = $('#tempo'); if (el) el.hidden = true;
  const e = S.active?.entries[i];
  if (e && reps > 0) {
    const s = e.sets.find((x) => !x.done && !x.warm);
    if (s) { s.reps = reps; commit(); render(); }
    toast(`${reps} slow reps logged in your next set — tick it ✓`);
  }
}

function startTimer(sec, label = 'Rest', after = null) {
  T = { end: Date.now() + sec * 1000, total: sec, label, after };
  tick();
}
function stopTimer() { T = null; tick(); }
function tick() {
  const el = $('#timer');
  const ep = $('#elapsed');
  if (ep && S.active) ep.textContent = fmtClock((Date.now() - S.active.start) / 1000);
  if (!T) { el.hidden = true; return; }
  const left = (T.end - Date.now()) / 1000;
  if (left <= 0) {
    const lbl = T.label, after = T.after;
    T = null;
    el.hidden = true;
    beep();
    if (after) { toast('Switch sides! 🔄'); startTimer(after.sec, after.label); return; }
    toast(lbl.startsWith('Hold') ? 'Time! ✅ Tick the set.' : lbl.startsWith('Go to') ? `${lbl} now 💪` : 'Rest over — next set! 💪');
    return;
  }
  el.hidden = false;
  el.innerHTML = `<div class="t-fill" style="width:${(left / T.total) * 100}%"></div>
    <span class="t-lbl">${T.label}</span><b class="t-time">${fmtClock(left)}</b>
    <button data-act="t-add" data-s="-15">−15</button><button data-act="t-add" data-s="15">+15</button><button data-act="t-skip">Skip</button>`;
}
setInterval(tick, 250);

let lock = null;
async function wake(on) {
  try {
    if (on && 'wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => (lock = null)); }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.active) wake(true); });

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

// ───────────────────────── sheets ─────────────────────────
let stopAnim = () => {};
function openSheet(html, mount) {
  stopAnim();
  const sh = $('#sheet');
  sh.innerHTML = `<div class="sheet-bg" data-act="sheet-close"></div><div class="sheet-body" role="dialog"><button class="ib sheet-x" data-act="sheet-close" aria-label="Close">${icon('x')}</button>${html}</div>`;
  sh.hidden = false;
  document.body.classList.add('sheet-open');
  requestAnimationFrame(() => sh.classList.add('open'));
  mount?.(sh);
}
function closeSheet() {
  stopAnim();
  const sh = $('#sheet');
  sh.classList.remove('open');
  document.body.classList.remove('sheet-open');
  setTimeout(() => { if (!sh.classList.contains('open')) { sh.hidden = true; sh.innerHTML = ''; } }, 220);
}

const dgState = { paused: false, speed: 1 };
const howOf = (ex) => HOWTO[ex.id] || HOWTO[ex.like] || {};

async function exDetail(id) {
  const ex = getEx(id);
  if (!ex) return;
  const hist = history(id);
  const pts = [];
  for (const h of [...hist].reverse()) {
    const st = entryStats(h, h.unit);
    if (ex.type === 'reps' && st.best > 0) pts.push({ x: h.date, y: Math.round(st.best * 10) / 10 });
    if (ex.type === 'time') pts.push({ x: h.date, y: Math.max(...workingSets(h).map((s) => +s.secs || 0)) });
  }
  let machinePhoto = null;
  try { machinePhoto = (await allPhotos()).filter((p) => p.kind === 'machine' && p.exId === id).sort((a, z) => z.date - a.date)[0]; } catch {}
  const H = howOf(ex);
  const d = diagramOf(ex);
  const cues = ex.cues?.length ? ex.cues : LIB[ex.like]?.cues || [];
  const setup = H.setup || [];
  const prim = H.p || [], sec = H.s || [];
  const avoid = ex.avoid || LIB[ex.like]?.avoid;
  const tp = tempo(ex);
  dgState.paused = false; dgState.speed = 1;
  openSheet(`
    <div class="dg-big"><svg viewBox="0 0 200 160" class="dg" id="dg-anim"></svg></div>
    <div class="dg-ctrl"><button class="chip" data-act="dg-pause">❚❚ Pause</button><button class="chip" data-act="dg-slow">🐢 Slow motion</button></div>
    <div class="dg-steps"><figure>${svg(d, 0)}<figcaption>1 · Start position</figcaption></figure><figure>${svg(d, 1)}<figcaption>2 · End position</figcaption></figure></div>
    <h2>${esc(ex.name)}</h2>
    <div class="row-wrap"><span class="chip on">${esc(ex.muscle)}</span><span class="chip">${esc(ex.equip)}</span>${ex.perSide ? '<span class="chip">each side</span>' : ''}</div>
    ${ex.gym ? `<div class="gym-box">📍 <div><b>At your gym:</b> ${esc(ex.gym.where)}${ex.gym.tip ? `<small>${esc(ex.gym.tip)}</small>` : ''}</div></div>`
      : ex.custom ? '' : `<div class="gym-box warnbox">❓ <div><b>Not seen at ${GYM_NAME} yet.</b><small>Send a photo if you find it — or tap ⇄ in your plan to swap it.</small></div></div>`}
    ${prim.length ? `<h4>Muscles worked</h4><div class="bm-wrap">${bodyMap(prim, sec)}
      <div class="bm-legend"><p><span class="lg p"></span><b>Main:</b> ${prim.map((k) => MUSCLE_NAMES[k]).join(', ')}</p>${sec.length ? `<p><span class="lg s"></span><b>Helping:</b> ${sec.map((k) => MUSCLE_NAMES[k]).join(', ')}</p>` : ''}</div></div>`
      : ex.target ? `<p class="muted">Works: ${esc(ex.target)}</p>` : ''}
    ${setup.length ? `<h4>Step 1 · Setup & stance</h4><ol class="cues">${setup.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
    ${cues.length ? `<h4>Step 2 · The movement</h4><ol class="cues">${cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
    <div class="tips"><p>🫁 <span>${breathing(ex)}</span></p>${tp ? `<p>⏱ <span>${tp}</span></p>` : ''}</div>
    ${avoid ? `<p class="avoid">⚠️ Avoid: ${esc(avoid)}</p>` : ''}
    <h4>Your machine</h4>
    ${machinePhoto ? `<img class="machine-photo" src="${photoUrl(machinePhoto)}" alt="">` : ''}
    <label class="btn sm">${icon('cam')} ${machinePhoto ? 'Replace photo' : 'Add photo of your machine'}<input type="file" accept="image/*" hidden data-in="photo-add" data-kind="machine" data-id="${id}"></label>
    <label class="field">Notes (seat height, pin, grip…)<textarea data-in="ex-note" data-id="${id}" rows="2">${esc(S.exNotes[id] || '')}</textarea></label>
    ${ex.type === 'reps' ? `<div class="grid2">
      <label class="field">Unit on this machine<select data-in="ex-ov" data-id="${id}" data-f="unit"><option value="kg" ${ex.unit === 'kg' ? 'selected' : ''}>kg</option><option value="lb" ${ex.unit === 'lb' ? 'selected' : ''}>lb</option></select></label>
      <label class="field">Weight jump (${ex.unit})<input type="number" inputmode="decimal" step="any" data-in="ex-ov" data-id="${id}" data-f="inc" value="${ex.inc}"></label></div>` : ''}
    ${pts.length ? `<h4>${ex.type === 'time' ? 'Best hold (s)' : 'Strength trend (est. 1-rep max, kg)'}</h4>${lineChart(pts, {})}` : ''}
    ${hist.length ? `<h4>Recent sessions</h4><ul class="hist small">${hist.slice(0, 6).map((h) => `<li><span>${fmtDate(h.date)}</span><span>${workingSets(h).map((s) => (ex.type === 'time' ? `${s.secs}s` : `${+s.w ? fmtW(+s.w) + h.unit + '×' : ''}${s.reps}`)).join(' · ')}</span></li>`).join('')}</ul>` : ''}
    ${ex.custom ? `<button class="btn ghost danger" data-act="custom-del" data-id="${id}">Delete this exercise</button>` : ''}
  `, (sh) => { stopAnim = animate($('#dg-anim', sh), d, { speed: () => dgState.speed, paused: () => dgState.paused }); });
}

function pickExercise(title, onPick, muscle = null) {
  const list = allEx().filter((e) => !muscle || e.muscle === muscle);
  const groups = muscle ? [muscle] : MUSCLES;
  ui.onPick = onPick;
  openSheet(`<h2>${title}</h2>
    ${muscle ? `<p class="muted">Same muscle group: ${muscle}. <button class="link inline" data-act="pick-all">Show all</button></p>` : ''}
    ${groups.map((g) => {
      const items = list.filter((e) => e.muscle === g);
      return items.length ? `<h4>${g}</h4><div class="list">${items.map((e) => `<button class="lib-row" data-act="pick" data-id="${e.id}">${svg(diagramOf(e), 1, 'thumb')}<span><b>${esc(e.name)}</b><small>${esc(e.target || '')}</small></span></button>`).join('')}</div>` : '';
    }).join('')}`);
  ui.pickTitle = title;
}

function customForm() {
  openSheet(`<h2>Add your machine</h2>
    <p class="muted">Use the name on the machine. Pick the diagram that moves the same way.</p>
    <form id="cf" class="form">
      <label class="field">Name<input name="name" required placeholder="e.g. Hammer Strength Iso Row"></label>
      <div class="grid2">
        <label class="field">Muscle group<select name="muscle">${MUSCLES.map((m) => `<option>${m}</option>`).join('')}</select></label>
        <label class="field">Type<select name="type"><option value="reps">Weight × reps</option><option value="bw">Bodyweight reps</option><option value="time">Timed hold</option></select></label>
        <label class="field">Unit<select name="unit"><option value="lb">lb</option><option value="kg">kg</option></select></label>
        <label class="field">Weight jump<input name="inc" type="number" step="any" inputmode="decimal" value="5"></label>
      </div>
      <label class="field">Diagram looks like<select name="like">${LIBRARY.map((e) => `<option value="${e.id}">${esc(e.muscle)} — ${esc(e.name)}</option>`).join('')}</select></label>
      <label class="field">What it works (optional)<input name="target" placeholder="e.g. upper back, lats"></label>
      <label class="field">Steps / cues — one per line (optional)<textarea name="cues" rows="3"></textarea></label>
      <button class="btn primary big" type="submit">Save machine</button>
    </form>`, (sh) => {
    const fm = $('#cf', sh);
    const sync = () => {
      const m = fm.muscle.value;
      const first = LIBRARY.find((e) => e.muscle === m);
      if (first && LIB[fm.like.value]?.muscle !== m) fm.like.value = first.id;
    };
    fm.muscle.addEventListener('change', sync);
    fm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const id = 'c-' + uid();
      const type = fm.type.value;
      S.customEx[id] = {
        id, custom: true, name: fm.name.value.trim(), muscle: fm.muscle.value, target: fm.target.value.trim(),
        equip: 'Machine', type: type === 'bw' ? 'reps' : type, bw: type !== 'reps', unit: fm.unit.value,
        inc: +fm.inc.value || 0, like: fm.like.value, cues: fm.cues.value.split('\n').map((x) => x.trim()).filter(Boolean),
        avoid: '',
      };
      commit(true);
      toast('Machine added');
      closeSheet();
      render();
      exDetail(id);
    });
  });
}

function weighForm() {
  const last = [...S.body].sort((a, z) => z.date - a.date)[0];
  openSheet(`<h2>Log weight</h2><form id="wf" class="form">
    <div class="grid2"><label class="field">Weight (kg)<input name="kg" type="number" step="0.1" inputmode="decimal" required value="${last?.kg ?? S.profile.startWeight}"></label>
    <label class="field">Waist (cm, optional)<input name="waist" type="number" step="0.1" inputmode="decimal" value="${last?.waist ?? ''}"></label></div>
    <button class="btn primary big" type="submit">Save</button>
    ${S.body.length ? `<h4>Recent</h4><ul class="hist small">${[...S.body].sort((a, z) => z.date - a.date).slice(0, 8).map((b) => `<li><span>${fmtDate(b.date)}</span><span>${b.kg} kg${b.waist ? ' · ' + b.waist + ' cm' : ''} <button type="button" class="link inline danger" data-act="body-del" data-id="${b.id}">delete</button></span></li>`).join('')}</ul>` : ''}
  </form>`, (sh) => {
    $('#wf', sh).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const today = dayKey(Date.now());
      S.body = S.body.filter((b) => dayKey(b.date) !== today);
      S.body.push({ id: uid(), date: Date.now(), kg: +f.kg.value, waist: f.waist.value ? +f.waist.value : null });
      commit(true);
      closeSheet();
      render();
      toast('Weight saved');
    });
  });
}

function woDetail(id) {
  const w = S.workouts.find((x) => x.id === id);
  if (!w) return;
  openSheet(`<h2>${esc(w.dayName)}</h2><p class="muted">${fmtDate(w.start, { weekday: 'long', day: 'numeric', month: 'long' })} · ${fmtDur(w.end - w.start)}${w.hr ? ` · ❤️ avg ${w.hr.avg} / max ${w.hr.max} bpm` : ''}</p>
    ${(w.cardio || []).map((c) => `<p>🏃 ${esc(getEx(c.exId)?.name)}: ${c.min} min${c.speed ? ` @ ${c.speed} km/h` : ''}${c.incline ? `, ${c.incline}%` : ''}</p>`).join('')}
    <ul class="hist">${w.entries.map((e) => {
      const ex = getEx(e.exId);
      return `<li><span><b>${esc(ex?.name || e.exId)}</b><small>${e.sets.map((s) => (ex?.type === 'time' ? `${s.secs}s` : `${s.w ? fmtW(s.w) + e.unit + '×' : ''}${s.reps}`) + (s.warm ? ' (W)' : '')).join(' · ')}</small></span></li>`;
    }).join('')}</ul>
    ${w.snap && !S.active ? `<button class="btn ghost" data-act="wo-resume" data-id="${w.id}">↩︎ Resume this workout</button>` : ''}
    <button class="btn ghost danger" data-act="wo-del" data-id="${w.id}">Delete this workout</button>`);
}

// ───────────────────────── actions ─────────────────────────
const A = {
  checkin: () => { ui.ciOff = 0; go('checkin'); },
  'ci-week': (el) => { ui.ciOff = Math.max(0, (ui.ciOff || 0) + +el.dataset.n); render(true); },
  'kcal-apply': (el) => {
    const d = +el.dataset.d, T = myTargets();
    S.kcalAdj = (S.kcalAdj || 0) + d;
    S.kcalLog = [...(S.kcalLog || []), { date: Date.now(), delta: d, from: T.kcal, to: myTargets().kcal }];
    commit(true); render(); toast(`New target: ${myTargets().kcal} kcal/day`);
  },
  'kcal-reset': () => {
    if (!confirm('Reset your calorie target to the calculated base?')) return;
    S.kcalAdj = 0; S.kcalLog = [...(S.kcalLog || []), { date: Date.now(), delta: 0, from: 0, to: myTargets().kcal }];
    commit(true); render();
  },
  'rec-new': recipeAddSheet,
  'rec-blank': () => recipeForm({}),
  'shot-view': (el) => el.classList.toggle('zoom'),
  'rec-paste-link': async () => {
    try {
      const t = (await navigator.clipboard.readText()) || '';
      const m = t.match(/https?:\/\/\S+/);
      if (!m) return toast('No link copied — tap Share → Copy link on the post first');
      ui.recLink = m[0];
      $('#rec-link').value = m[0];
      toast(/instagram|tiktok|youtu/i.test(m[0]) ? 'Link pasted ✓' : 'Link pasted');
    } catch {
      $('#rec-link')?.focus();
      toast('Tap the box, then long-press → Paste');
    }
  },
  'rec-link-manual': () => { const link = curLink(); ui.recLink = ''; recipeForm({ link }); },
  'rec-parse': () => {
    const t = $('#rec-paste')?.value || '';
    if (!t.trim()) return toast('Paste the recipe first');
    const r = parseRecipeText(t);
    if (!r.per.k && getKey()) { recipeAI([], t); return; }
    recipeForm(r);
  },
  'rec-parse-ai': () => { const t = $('#rec-paste')?.value || ''; if (!t.trim()) return toast('Paste the recipe first'); recipeAI([], t); },
  'rec-view': (el) => recipeView(el.dataset.id),
  'rec-edit': (el) => { const r = S.recipes.find((x) => x.id === el.dataset.id); recipeForm(r, r.id); },
  'rec-del': (el) => { if (!confirm('Delete this recipe? Meals you already logged stay.')) return; for (const id of S.recipes.find((x) => x.id === el.dataset.id)?.shots || []) delPhoto(id).catch(() => {}); S.recipes = S.recipes.filter((x) => x.id !== el.dataset.id); commit(true); closeSheet(); render(); },
  'rec-log': (el) => {
    const r = S.recipes.find((x) => x.id === el.dataset.id), slot = el.dataset.slot;
    ui.foodDay = ui.foodDay || dayKey(Date.now());
    qtySheet({ food: recipeFood(r), q: 1, title: 'Add to meal', onSave: (q) => { foodDay()[slot].push({ id: uid(), q, x: { ...recipeFood(r), name: r.name }, rid: r.id }); toast('Logged'); } });
  },
  'rec-pick': (el) => {
    const r = S.recipes.find((x) => x.id === el.dataset.id), slot = ui.addSlot;
    qtySheet({ food: recipeFood(r), q: 1, title: 'Add', onSave: (q) => { foodDay()[slot].push({ id: uid(), q, x: { ...recipeFood(r), name: r.name }, rid: r.id }); toast(`Added ${r.name}`); } });
  },
  'food-tab': (el) => { ui.foodTab = el.dataset.t; render(true); },
  'food-day': (el) => { ui.foodDay = shiftDay(ui.foodDay, +el.dataset.n); render(); },
  'food-add': (el) => addFoodSheet(el.dataset.slot),
  'food-cat': (el) => { ui.foodCat = el.dataset.c; ui.foodQ = ''; const s = $('.sheet .search'); if (s) s.value = ''; document.querySelectorAll('.sheet .chips .chip').forEach((c) => c.classList.toggle('on', c.dataset.c === ui.foodCat)); $('#food-results').innerHTML = foodResults(); },
  'food-pick': (el) => {
    const f = foodOf(el.dataset.id), slot = ui.addSlot;
    qtySheet({ food: f, q: 1, title: 'Add', onSave: (q) => { foodDay()[slot].push({ id: uid(), fid: f.id, q }); toast(`Added ${f.name}`); } });
  },
  'fe-edit': (el) => {
    const list = foodDay()[el.dataset.slot], i = +el.dataset.i, e = list[i];
    qtySheet({ food: entryFood(e), q: e.q, title: 'Save', onSave: (q) => { e.q = q; }, onDelete: () => list.splice(i, 1) });
  },
  'q-step': (el) => { ui.q = Math.max(0.25, Math.round((ui.q + +el.dataset.d) * 4) / 4); $('#q-val').textContent = qtyTxt(ui.q); $('#q-tot').innerHTML = qtyStats(); },
  'q-set': (el) => { ui.q = +el.dataset.v; $('#q-val').textContent = qtyTxt(ui.q); $('#q-tot').innerHTML = qtyStats(); },
  'q-save': () => { ui.qSave?.(ui.q); commit(); closeSheet(); render(); },
  'q-del': () => { ui.qDel?.(); commit(); closeSheet(); render(); },
  'quick-add': quickAddSheet,
  'food-new': newFoodSheet,
  'food-copy': (el) => {
    const slot = el.dataset.slot, y = peekDay(shiftDay(ui.foodDay, -1));
    foodDay()[slot] = (y?.[slot] || []).map((e) => ({ ...e, id: uid() }));
    commit(); render(); toast('Copied from yesterday');
  },
  'log-plan': (el) => {
    const slot = el.dataset.slot, plan = weekPlan(), dow = (new Date(ui.foodDay + 'T12:00:00').getDay() + 6) % 7;
    const m = scaledDay(plan.days[dow])[slot];
    foodDay()[slot].push(...m.items.map(([fid, q]) => ({ id: uid(), fid, q })));
    commit(); render(); toast(`Logged ${m.name}`);
  },
  'plan-log-day': (el) => {
    const day = weekPlan().days[+el.dataset.d];
    ui.foodDay = dayKey(Date.now());
    const fd = foodDay();
    const sd = scaledDay(day);
    for (const [slot] of MEAL_SLOTS) if (!fd[slot].length) fd[slot].push(...sd[slot].items.map(([fid, q]) => ({ id: uid(), fid, q })));
    ui.foodTab = 'log'; commit(); render(true); toast('Today\'s plan logged — adjust anything you changed');
  },
  'plan-swap': (el) => { const d = weekPlan().days[+el.dataset.d], s = el.dataset.slot; d[s] = (d[s] + 1) % MEALS[s].length; commit(); render(); },
  grocery: grocerySheet,
  'meal-save': (el) => {
    const slot = el.dataset.slot, list = foodDay()[slot];
    const name = prompt('Name this meal (e.g. "My usual breakfast")');
    if (!name) return;
    S.savedMeals = S.savedMeals || [];
    const items = list.filter((e) => e.fid).map((e) => [e.fid, e.q]);
    if (!items.length) return toast('Only foods from the list can be saved');
    S.savedMeals.unshift({ id: uid(), name: name.trim(), items });
    commit(); toast('Meal saved ★');
  },
  'meal-use': (el) => {
    const m = (S.savedMeals || []).find((x) => x.id === el.dataset.id);
    if (!m) return;
    foodDay()[ui.addSlot].push(...m.items.map(([fid, q]) => ({ id: uid(), fid, q })));
    commit(); closeSheet(); render(); toast(`Added ${m.name}`);
  },
  'meal-photo-del': async (el) => {
    const d = foodDay(), pid = d.photos?.[el.dataset.slot];
    if (pid) { try { await delPhoto(pid); } catch {} delete d.photos[el.dataset.slot]; }
    commit(); render();
  },
  'ai-est': (el) => aiEstimate(el.dataset.slot),
  'ai-add': () => {
    const list = foodDay()[ui.aiSlot];
    for (const it of ui.aiItems.filter((x) => x.on)) list.push({ id: uid(), q: 1, x: { name: it.name, portion: it.portion + ' (AI estimate)', k: r0(it.kcal), p: r0(it.protein_g), c: r0(it.carbs_g), f: r0(it.fat_g) } });
    commit(); closeSheet(); render(); toast('Added to your meal');
  },
  'ai-key-del': () => { setKey(''); render(); toast('Key removed'); },
  'go-settings': () => { closeSheet(); go('settings'); },
  nav: (el) => go(el.dataset.to),
  noop: () => toast('Finish your current workout first'),
  start: (el) => startWorkout(+el.dataset.day),
  weigh: weighForm,
  'scan-add': scanForm,
  'watch-setup': watchSetup,
  'watch-manual': () => watchPasteSheet(),
  'watch-paste': async () => {
    let t = '';
    try { t = await navigator.clipboard.readText(); } catch {}
    if (t && watchImport(t)) return;
    watchPasteSheet(t ? 'The clipboard doesn\'t contain watch data — run My Gym Sync first.' : '');
  },
  'scan-view': (el) => scanView(el.dataset.id),
  'scan-del': (el) => { if (!confirm('Delete this scan?')) return; S.scans = (S.scans || []).filter((x) => x.id !== el.dataset.id); commit(true); closeSheet(); render(); },
  'sheet-close': closeSheet,
  'ex-detail': (el) => exDetail(el.dataset.id),
  'wo-detail': (el) => woDetail(el.dataset.id),
  'wo-del': (el) => {
    if (!confirm('Delete this workout from your history?')) return;
    S.workouts = S.workouts.filter((w) => w.id !== el.dataset.id);
    commit(true); closeSheet(); render();
  },
  'body-del': (el) => { S.body = S.body.filter((b) => b.id !== el.dataset.id); commit(true); closeSheet(); render(); },
  'lib-m': (el) => { ui.libM = el.dataset.m; render(); },
  'custom-new': customForm,
  'custom-del': (el) => {
    const id = el.dataset.id;
    const used = S.program.days.some((d) => d.items.some((x) => x.exId === id));
    if (used) return alert('This exercise is in your plan. Remove it from the plan first.');
    if (!confirm('Delete this exercise? Its past logs stay in history.')) return;
    delete S.customEx[id];
    commit(true); closeSheet(); render();
  },
  pick: (el) => { const f = ui.onPick; closeSheet(); f?.(el.dataset.id); },
  'pick-all': () => pickExercise(ui.pickTitle, ui.onPick),

  // plan
  'edit-day': (el) => { ui.editDay = ui.editDay === el.dataset.id ? null : el.dataset.id; render(); },
  'it-move': (el) => {
    const d = S.program.days[+el.dataset.d], i = +el.dataset.i, j = i + +el.dataset.dir;
    if (j < 0 || j >= d.items.length) return;
    [d.items[i], d.items[j]] = [d.items[j], d.items[i]];
    commit(); render();
  },
  'it-del': (el) => { S.program.days[+el.dataset.d].items.splice(+el.dataset.i, 1); commit(); render(); },
  'it-swap': (el) => {
    const d = S.program.days[+el.dataset.d], it = d.items[+el.dataset.i];
    pickExercise('Swap for…', (id) => { it.exId = id; fixRange(it, getEx(id)); commit(); render(); }, getEx(it.exId)?.muscle);
  },
  'it-add': (el) => {
    const d = S.program.days[+el.dataset.d];
    pickExercise('Add exercise', (id) => {
      const it = { exId: id, sets: 3, repMin: 8, repMax: 12, rest: 90 };
      fixRange(it, getEx(id));
      d.items.push(it); commit(); render();
    });
  },
  'set-next': (el) => { S.nextDay = +el.dataset.d; commit(); toast('Set as next workout'); render(); },
  'day-del': (el) => {
    if (S.program.days.length <= 1) return alert('You need at least one day.');
    if (!confirm('Delete this whole day?')) return;
    S.program.days.splice(+el.dataset.d, 1);
    S.nextDay = S.nextDay % S.program.days.length;
    commit(); render();
  },
  'add-day': () => {
    const id = 'd' + uid();
    S.program.days.push({ id, name: `Day ${S.program.days.length + 1} · New`, warmup: { exId: 'treadmill-incline-walk', min: 5 }, finisher: { exId: 'treadmill-incline-walk', min: 15 }, items: [] });
    ui.editDay = id; commit(); render();
  },

  // workout
  'set-done': (el) => {
    const e = S.active.entries[+el.dataset.i], s = e.sets[+el.dataset.j];
    const ex = getEx(e.exId);
    unlockAudio();
    s.done = !s.done;
    if (s.done) {
      if (ex.type === 'reps' && s.reps === '') s.reps = e.sug?.reps ?? e.item.repMin;
      if (ex.type === 'time' && s.secs === '') s.secs = e.item.repMin;
      const isLastSet = e.sets.every((x) => x.done);
      const isLastEx = S.active.entries.every((x) => x.sets.every((y) => y.done));
      const L = ssLabels(S.active.entries.map((x) => x.item))[+el.dataset.i];
      const goNext = L.endsWith('1') && !isLastSet;
      if (!isLastEx) startTimer(isLastSet ? Math.max(60, e.item.rest) : e.item.rest, goNext ? `Go to ${L.slice(0, -1)}2` : 'Rest');
      else stopTimer();
      navigator.vibrate?.(30);
    }
    commit(); render();
  },
  felt: (el) => { const e = S.active.entries[+el.dataset.i], v = +el.dataset.v; e.felt = e.felt === v ? 0 : v; commit(); render(); if (e.felt === -1) toast('Noted — next time: lighter, slower, squeeze'); },
  'tempo-go': (el) => tempoStart(+el.dataset.i),
  'tempo-stop': () => tempoStop(),
  'tempo-snd': () => { S.settings.tempoSound = S.settings.tempoSound === false; commit(); if (TG) TG.lastKey = ''; tempoTick(); },
  'set-warm': (el) => { const s = S.active.entries[+el.dataset.i].sets[+el.dataset.j]; s.warm = !s.warm; commit(); render(); },
  'set-add': (el) => {
    const e = S.active.entries[+el.dataset.i];
    const l = e.sets[e.sets.length - 1] || {};
    e.sets.push({ w: l.w ?? '', reps: l.reps ?? '', secs: l.secs ?? '', done: false });
    commit(); render();
  },
  'set-rm': (el) => { const e = S.active.entries[+el.dataset.i]; if (e.sets.length > 1) e.sets.pop(); commit(); render(); },
  hold: (el) => {
    const e = S.active.entries[+el.dataset.i], s = e.sets[+el.dataset.j];
    unlockAudio();
    const sec = +s.secs || e.item.repMin;
    if (getEx(e.exId)?.perSide) startTimer(sec, 'Hold · side 1', { sec: sec + 5, label: 'Hold · side 2' });
    else startTimer(sec, 'Hold');
  },
  'ex-unit': (el) => {
    const e = S.active.entries[+el.dataset.i];
    const ex = getEx(e.exId);
    if (ex.bw && !ex.inc) return toast('Bodyweight exercise — type extra weight in kg if you add any');
    e.unit = e.unit === 'kg' ? 'lb' : 'kg';
    S.exOverrides[e.exId] = { ...(S.exOverrides[e.exId] || {}), unit: e.unit, inc: e.unit === 'lb' ? (ex.equip === 'Dumbbell' ? 5 : 10) : ex.equip === 'Dumbbell' ? 2 : 5 };
    toast(`${ex.name}: now in ${e.unit.toUpperCase()}`);
    commit(); render();
  },
  'wk-swap': (el) => {
    const i = +el.dataset.i, e = S.active.entries[i];
    pickExercise('Swap for…', (id) => {
      const fresh = makeEntry(id, fixRange({ ...e.item }, getEx(id)), e.planIdx);
      S.active.entries[i] = fresh;
      if (e.planIdx != null && confirm('Also use this exercise in your plan from now on?')) {
        const d = S.program.days.find((x) => x.id === S.active.dayId);
        if (d?.items[e.planIdx]) { d.items[e.planIdx].exId = id; fixRange(d.items[e.planIdx], getEx(id)); }
      }
      commit(); render();
    }, getEx(e.exId)?.muscle);
  },
  'wk-del': (el) => { if (confirm('Remove this exercise from today\'s workout?')) { S.active.entries.splice(+el.dataset.i, 1); commit(); render(); } },
  'wk-add': () => pickExercise('Add exercise', (id) => {
    const it = fixRange({ exId: id, sets: 3, repMin: 8, repMax: 12, rest: 90 }, getEx(id));
    S.active.entries.push(makeEntry(id, it));
    commit(); render();
    setTimeout(() => $(`#ex-${S.active.entries.length - 1}`)?.scrollIntoView({ behavior: 'smooth' }), 50);
  }),
  'cardio-done': (el) => { const c = S.active[el.dataset.k]; c.done = !c.done; commit(); render(); },
  finish: () => {
    const open = S.active.entries.reduce((a, e) => a + e.sets.filter((s) => !s.done).length, 0);
    const done = S.active.entries.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);
    openSheet(`<div class="done-sheet"><div class="big-emoji">🏁</div><h2>Finish workout?</h2>
      <p class="muted">${done} set${done === 1 ? '' : 's'} done${open ? ` · <b class="warn">${open} not ticked</b> (they won't be saved)` : ''}</p>
      <button class="btn big" data-act="sheet-close">Keep training</button>
      <button class="btn primary big" data-act="finish-yes">Yes, finish & save</button>
      <p class="muted small">Pressed by mistake later? You can still resume it from the Today screen.</p></div>`);
  },
  'finish-yes': () => { closeSheet(); finishWorkout(); },
  'wo-resume': (el) => resumeWorkout(el.dataset.id),
  'dg-pause': (el) => { dgState.paused = !dgState.paused; el.textContent = dgState.paused ? '▶ Play' : '❚❚ Pause'; },
  'dg-slow': (el) => { dgState.speed = dgState.speed === 1 ? 0.4 : 1; el.textContent = dgState.speed === 1 ? '🐢 Slow motion' : '⚡ Normal speed'; el.classList.toggle('on', dgState.speed !== 1); },
  discard: () => { if (confirm('Discard this workout? Nothing will be saved.')) { S.active = null; stopTimer(); commit(true); wake(false); go('today'); } },
  't-add': (el) => { if (T) { T.end += +el.dataset.s * 1000; T.total = Math.max(T.total, (T.end - Date.now()) / 1000); tick(); } },
  't-skip': stopTimer,

  // photos
  'photo-view': (el) => {
    const p = ui.photos.find((x) => x.id === el.dataset.id);
    if (!p) return;
    openSheet(`<h2>${fmtDate(p.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</h2><img class="full-photo" src="${photoUrl(p)}" alt=""><button class="btn ghost danger" data-act="photo-del" data-id="${p.id}">Delete photo</button>`);
  },
  'photo-del': async (el) => { if (!confirm('Delete this photo?')) return; await delPhoto(el.dataset.id); closeSheet(); render(); },

  // settings
  export: async () => {
    S.lastBackup = Date.now(); commit(true);
    const json = await exportAll(S);
    const name = `my-gym-backup-${dayKey(Date.now())}.json`;
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My Gym backup' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },
  'reset-plan': () => { if (confirm('Replace your plan with the recommended 4-day plan? Your history stays.')) { S.program = defaultProgram(); S.nextDay = 0; commit(true); render(); toast('Plan reset'); } },
  wipe: () => {
    if (!confirm('Erase ALL data on this phone — workouts, weights, plan? This cannot be undone.')) return;
    if (!confirm('Really erase everything?')) return;
    S = defaults(); commit(true); indexedDB.deleteDatabase('mygym-photos'); location.hash = 'today'; location.reload();
  },
};

function fixRange(it, ex) {
  if (ex?.type === 'time' && it.repMax <= 20) { it.repMin = 30; it.repMax = 60; it.rest = 45; }
  else if (ex?.type === 'reps' && it.repMax > 25) { it.repMin = 8; it.repMax = 12; it.rest = 90; }
  return it;
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const fn = A[el.dataset.act];
  if (fn) { ev.preventDefault(); fn(el, ev); }
});

// ───────────────────────── inputs ─────────────────────────
const IN = {
  'rec-q': (el) => { ui.recQ = el.value; const q = el.value.toLowerCase(); $('#rec-list').innerHTML = recList((S.recipes || []).filter((r) => (r.name + ' ' + r.ingredients.join(' ')).toLowerCase().includes(q))); },
  'rec-shots': async (el) => {
    const files = [...(el.files || [])].slice(0, 6);
    if (!files.length) return;
    const link = curLink();
    ui.recLink = '';
    toast('Saving screenshots…');
    const blobs = [];
    ui.pendingShots = [];
    for (const f of files) {
      const b = await resizeImage(f, 1568);
      blobs.push(b);
      const id = uid();
      await putPhoto({ id, kind: 'recipe', date: Date.now(), blob: b });
      ui.pendingShots.push(id);
    }
    if (getKey()) recipeAI(blobs, link ? `Video link: ${link}\nRead the recipe from the caption screenshots.` : '');
    else recipeForm({ link });
  },
  'food-q': (el) => { ui.foodQ = el.value; $('#food-results').innerHTML = foodResults(); },
  'ai-on': (el) => { ui.aiItems[+el.dataset.i].on = el.checked; aiResultSheet(); },
  'ai-key': (el) => { const v = el.value.trim(); if (v && !v.startsWith('•')) { setKey(v); toast('Key saved on this phone'); render(); } },
  'meal-photo': async (el) => {
    const file = el.files?.[0];
    if (!file) return;
    try {
      const blob = await resizeImage(file, 1280);
      const id = uid();
      await putPhoto({ id, kind: 'meal', day: ui.foodDay, date: Date.now(), blob });
      const d = foodDay();
      d.photos = d.photos || {};
      if (d.photos[el.dataset.slot]) { try { await delPhoto(d.photos[el.dataset.slot]); } catch {} }
      d.photos[el.dataset.slot] = id;
      commit(true); render();
      if (getKey()) aiEstimate(el.dataset.slot); else toast('Photo saved');
    } catch (e) { alert('Could not save photo: ' + e.message); }
  },
  set: (el) => { S.active.entries[+el.dataset.i].sets[+el.dataset.j][el.dataset.f] = el.value; commit(); },
  'ex-note': (el) => { S.exNotes[el.dataset.id] = el.value; commit(); },
  'lib-q': (el) => { ui.libQ = el.value; $('#lib-list').innerHTML = libList(); },
  it: (el) => {
    const it = S.program.days[+el.dataset.d].items[+el.dataset.i];
    const v = parseInt(el.value, 10);
    if (v > 0) { it[el.dataset.f] = v; if (it.repMin > it.repMax && el.dataset.f !== 'sets' && el.dataset.f !== 'rest') {} commit(); }
  },
  'day-name': (el) => { S.program.days[+el.dataset.d].name = el.value; commit(); },
  cardio: (el) => {
    const d = S.program.days[+el.dataset.d], k = el.dataset.f;
    d[k] = { exId: d[k]?.exId || 'treadmill-incline-walk', min: Math.max(0, parseInt(el.value, 10) || 0) };
    commit();
  },
  'cardio-log': (el) => { S.active[el.dataset.k][el.dataset.f] = el.value; commit(); },
  profile: (el) => {
    const f = el.dataset.f;
    S.profile[f] = el.type === 'number' ? (parseFloat(el.value) || 0) : el.value;
    commit();
  },
  setting: (el) => { S.settings[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value; commit(); },
  'ex-ov': (el) => {
    const id = el.dataset.id, f = el.dataset.f;
    S.exOverrides[id] = { ...(S.exOverrides[id] || {}), [f]: f === 'inc' ? parseFloat(el.value) || 0 : el.value };
    if (S.active) for (const e of S.active.entries) if (e.exId === id && f === 'unit') e.unit = el.value;
    commit();
  },
  'photo-add': async (el) => {
    const file = el.files?.[0];
    if (!file) return;
    try {
      const blob = await resizeImage(file);
      const kind = el.dataset.kind;
      if (kind === 'machine') {
        const old = (await allPhotos()).filter((p) => p.kind === 'machine' && p.exId === el.dataset.id);
        for (const p of old) await delPhoto(p.id);
      }
      await putPhoto({ id: uid(), kind, exId: el.dataset.id || null, date: Date.now(), blob });
      toast('Photo saved');
      if (kind === 'machine') exDetail(el.dataset.id);
      else render();
    } catch (e) { alert('Could not save photo: ' + e.message); }
  },
  import: async (el) => {
    const file = el.files?.[0];
    if (!file) return;
    try {
      const st = await importAll(await file.text());
      if (!confirm('Replace the data on this phone with this backup?')) return;
      S = { ...defaults(), ...st }; commit(true); render(); toast('Backup restored');
    } catch (e) { alert(e.message); }
  },
};
const onIn = (ev) => {
  const el = ev.target.closest('[data-in]');
  if (!el) return;
  const fn = IN[el.dataset.in];
  if (!fn) return;
  // file inputs and selects only on change; text on input
  if ((el.type === 'file' || el.tagName === 'SELECT' || el.type === 'checkbox') && ev.type !== 'change') return;
  if (el.dataset.in === 'it' && ev.type === 'change') { fn(el); render(); return; }
  if (el.dataset.in === 'ai-key') { if (ev.type === 'change') fn(el); return; }
  if (el.type !== 'file' && el.tagName !== 'SELECT' && el.type !== 'checkbox' && ev.type === 'change') return;
  fn(el);
};
document.addEventListener('input', onIn);
document.addEventListener('change', onIn);

// select-all on focus makes typing new numbers fast
document.addEventListener('focusin', (ev) => { if (ev.target.matches('.set-row input')) setTimeout(() => ev.target.select?.(), 0); });

// ───────────────────────── boot ─────────────────────────
requestPersist();
if (S.active) wake(true);
render(true);
if (block2Started) { commit(true); setTimeout(() => toast('Block 2 starts: barbell squat is back on Friday 💪'), 600); }
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
