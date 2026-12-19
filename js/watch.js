// Watch data (Amazfit → Zepp → Apple Health → "My Gym Sync" Shortcut → clipboard → this parser).
// Lines the Shortcut produces (dates in ISO 8601):
//   ST;<start>;<steps for that day>        (Steps, grouped by day)
//   RHR;<start>;<bpm>                      (Resting Heart Rate)
//   SL;<start>;<end>;<Asleep|Core|Deep|REM|In Bed|Awake>   (Sleep Analysis)
//   HR;<start>;<bpm>                       (Heart Rate samples, last 2 days)
import { dayKey } from './logic.js';

const num = (s) => {
  const n = parseFloat(String(s ?? '').replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
function date(s) {
  if (!s) return null;
  let t = Date.parse(s.trim());
  if (Number.isNaN(t)) t = Date.parse(s.trim().replace(' at ', ' ').replace(/\u202f/g, ' '));
  return Number.isNaN(t) ? null : t;
}

export function parseWatch(text) {
  const out = { steps: {}, rhr: {}, sleep: [], hr: [], lines: 0 };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const p = raw.split(';').map((x) => x.trim());
    const tag = p[0]?.toUpperCase();
    if (tag === 'ST') { const t = date(p[1]), v = num(p[2]); if (t && v != null) { const k = dayKey(t); out.steps[k] = Math.max(out.steps[k] || 0, Math.round(v)); out.lines++; } }
    else if (tag === 'RHR') { const t = date(p[1]), v = num(p[2]); if (t && v) { const k = dayKey(t); out.rhr[k] = Math.min(out.rhr[k] || 999, Math.round(v)); out.lines++; } }
    else if (tag === 'SL') { const a = date(p[1]), b = date(p[2]); if (a && b && b > a) { out.sleep.push({ a, b, v: (p[3] || '').toLowerCase() }); out.lines++; } }
    else if (tag === 'HR') { const t = date(p[1]), v = num(p[2]); if (t && v) { out.hr.push({ t, v }); out.lines++; } }
  }
  return out;
}

// Merge parsed data into state. Returns how many days were updated.
export function applyWatch(S, P) {
  S.watch = S.watch || { days: {} };
  const D = S.watch.days;
  const day = (k) => (D[k] = D[k] || {});
  const touched = new Set();
  for (const [k, v] of Object.entries(P.steps)) { day(k).steps = v; touched.add(k); }
  for (const [k, v] of Object.entries(P.rhr)) { day(k).rhr = v; delete day(k).rhrEst; touched.add(k); }
  // sleep: count asleep stages; assign to the day you woke up. Fall back to "in bed" if no stages.
  const asleep = {}, inbed = {};
  for (const s of P.sleep) {
    const k = dayKey(s.b), h = (s.b - s.a) / 36e5;
    if (/awake/.test(s.v)) continue;
    if (/bed/.test(s.v)) inbed[k] = (inbed[k] || 0) + h;
    else asleep[k] = (asleep[k] || 0) + h;
  }
  for (const k of new Set([...Object.keys(asleep), ...Object.keys(inbed)])) {
    const h = asleep[k] || inbed[k];
    if (h > 0.5 && h < 16) { day(k).sleep = Math.round(h * 10) / 10; touched.add(k); }
  }
  // resting HR fallback: average of the lowest 10% of night readings (00:00–07:00)
  const night = {};
  for (const x of P.hr) { const d = new Date(x.t); if (d.getHours() < 7) (night[dayKey(x.t)] = night[dayKey(x.t)] || []).push(x.v); }
  for (const [k, arr] of Object.entries(night)) {
    if (day(k).rhr && !day(k).rhrEst) continue;
    if (arr.length < 10) continue;
    arr.sort((a, z) => a - z);
    const low = arr.slice(0, Math.max(3, Math.round(arr.length * 0.1)));
    day(k).rhr = Math.round(low.reduce((a, b) => a + b, 0) / low.length);
    day(k).rhrEst = true;
    touched.add(k);
  }
  // workout heart rate from samples inside each workout's time window
  let wHR = 0;
  for (const w of S.workouts || []) {
    const xs = P.hr.filter((x) => x.t >= w.start && x.t <= w.end).map((x) => x.v);
    if (xs.length >= 5) { w.hr = { avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), max: Math.max(...xs) }; wHR++; }
  }
  S.watch.last = Date.now();
  return { days: touched.size, workouts: wHR };
}

// Recent stats + recovery tips for Today.
export function watchSummary(S, goal = 8000) {
  const D = S.watch?.days || {};
  const today = dayKey(Date.now()), yest = dayKey(Date.now() - 864e5);
  const keys = Object.keys(D).sort();
  if (!keys.length) return null;
  const rhrKeys = keys.filter((k) => D[k].rhr);
  const lastR = rhrKeys[rhrKeys.length - 1];
  const prevR = rhrKeys.filter((k) => k < lastR).slice(-7).map((k) => D[k].rhr);
  const rhrAvg = prevR.length >= 3 ? Math.round(prevR.reduce((a, b) => a + b, 0) / prevR.length) : null;
  const sleepK = D[today]?.sleep != null ? today : D[yest]?.sleep != null ? yest : null;
  const stepsY = D[yest]?.steps ?? null;
  const tips = [];
  if (sleepK && D[sleepK].sleep < 6) tips.push(`😴 Only ${D[sleepK].sleep} h sleep. Train, but keep the same weights as last time — no extra sets today.`);
  if (lastR && rhrAvg && D[lastR].rhr >= rhrAvg + 5 && lastR >= yest) tips.push(`❤️ Resting heart rate ${D[lastR].rhr} bpm — ${D[lastR].rhr - rhrAvg} above your normal. Could be poor recovery or a cold coming: go lighter today or take an extra rest day.`);
  if (stepsY != null && stepsY < goal * 0.75) tips.push(`🚶 ${stepsY.toLocaleString()} steps yesterday. Add a 20–30 min walk today (goal ${goal.toLocaleString()}).`);
  const last7 = keys.filter((k) => k >= dayKey(Date.now() - 7 * 864e5) && k < today);
  const avg = (f) => { const v = last7.map((k) => D[k][f]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return { today, yest, stepsY, stepsToday: D[today]?.steps ?? null, sleep: sleepK ? D[sleepK].sleep : null, rhr: lastR ? D[lastR].rhr : null, rhrEst: lastR ? !!D[lastR].rhrEst : false, rhrAvg, tips, avgSteps: avg('steps'), avgSleep: avg('sleep'), avgRhr: avg('rhr'), last: S.watch.last };
}

// Week averages for the check-in.
export function watchWeek(S, ws, we) {
  const D = S.watch?.days || {};
  const ks = Object.keys(D).filter((k) => k >= dayKey(ws) && k < dayKey(we));
  const avg = (f) => { const v = ks.map((k) => D[k][f]).filter((x) => x != null); return v.length ? { v: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : null; };
  return { steps: avg('steps'), sleep: avg('sleep'), rhr: avg('rhr') };
}
