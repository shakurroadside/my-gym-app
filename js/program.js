// Your default program + body targets.
// Built for: male, 32, 175 cm, 83 kg → 77 kg, <1 year training,
// 4 days/week (Mon/Tue/Thu/Fri), priority = belly/core, then upper body.

const it = (exId, sets, repMin, repMax, rest = 90, ss = null) => ({ exId, sets, repMin, repMax, rest, ...(ss ? { ss } : {}) });

// Program v4 — 4 days/week (Mon/Tue/Thu/Fri), Upper/Lower split.
// Built for: male, 32, 175 cm, 83 → 77 kg, <1 year training; priority belly/core, then upper body.
// Principles: straight sets with full rest (no rushing between machines), compound lift first,
// each muscle trained 2×/week, core every session (small core/arm pairs are the only supersets),
// incline walk after every session → 75–80 min total.
export function defaultProgram() {
  const walk = (min) => ({ exId: 'treadmill-incline-walk', min });
  return {
    name: 'Lean & Strong — 4-Day Upper/Lower',
    v: 4,
    start: Date.now(),
    days: [
      {
        id: 'u1', name: 'Workout A · Upper (Chest & Shoulders)', day: 1,
        warmup: walk(5), finisher: walk(10),
        items: [
          it('db-bench-press', 3, 6, 10, 150),
          it('lat-pulldown', 3, 8, 12, 120),
          it('incline-db-press', 3, 8, 12, 90),
          it('seated-cable-row', 3, 10, 12, 90),
          it('machine-lateral-raise', 3, 12, 15, 60),
          it('cable-pushdown', 3, 10, 15, 30, 'A'),
          it('cable-curl', 3, 10, 15, 60, 'A'),
          it('ab-crunch-machine', 3, 10, 15, 30, 'B'),
          it('side-plank', 2, 20, 45, 45, 'B'),
        ],
      },
      {
        id: 'l1', name: 'Workout B · Lower (Legs) + Core', day: 2,
        warmup: walk(5), finisher: walk(20),
        items: [
          it('leg-press', 3, 8, 12, 150),
          it('db-rdl', 3, 8, 12, 120),
          it('leg-extension', 3, 12, 15, 60),
          it('lying-leg-curl', 3, 10, 15, 60),
          it('lying-leg-raise', 3, 10, 15, 30, 'A'),
          it('pallof-press', 3, 10, 12, 45, 'A'),
          it('plank', 2, 30, 60, 45),
        ],
      },
      {
        id: 'u2', name: 'Workout C · Upper (Back & Arms)', day: 4,
        warmup: walk(5), finisher: walk(10),
        items: [
          it('assisted-pullup', 3, 6, 10, 150),
          it('db-shoulder-press', 3, 8, 12, 120),
          it('machine-row', 3, 8, 12, 90),
          it('machine-chest-press', 3, 10, 12, 90),
          it('face-pull', 3, 12, 15, 60),
          it('ez-curl', 3, 8, 12, 30, 'A'),
          it('overhead-triceps', 3, 10, 15, 60, 'A'),
          it('ab-crunch-machine', 3, 10, 15, 30, 'B'),
          it('dead-bug', 3, 8, 12, 45, 'B'),
        ],
      },
      {
        id: 'l2', name: 'Workout D · Lower (Hinge) + Conditioning', day: 5,
        warmup: walk(5), finisher: walk(15),
        items: [
          it('trap-bar-deadlift', 3, 6, 8, 150),
          it('goblet-squat', 3, 10, 12, 90),
          it('glute-drive', 3, 10, 12, 90),
          it('machine-back-extension', 2, 12, 15, 60),
          it('reverse-crunch', 3, 10, 15, 30, 'A'),
          it('pallof-press', 3, 10, 12, 45, 'A'),
          it('sled-push', 4, 20, 30, 15, 'B'),
          it('battle-ropes', 4, 20, 30, 60, 'B'),
        ],
      },
    ],
  };
}

export const WHY = [
  ['1 · Your belly is a nutrition job — your abs are a training job', 'Controlled trials (e.g. Vispute 2011) found that ab exercises alone don\'t noticeably shrink belly fat — losing body fat overall does. So the calorie target is what flattens your stomach, and the ≈22 sets of core work per week build the muscle that shows when the fat is gone.'],
  ['2 · Why 4 days fixes the rushed feeling', 'With 3 days every session had to touch every muscle, so you jumped machine to machine. Now upper and lower body get their own days: fewer exercises per session (7–9), each done as straight sets — all sets on one machine, full rest, then move on. Every muscle is still trained 2× a week, which is the sweet spot for growth.'],
  ['3 · Core every session, from every angle', 'Flexion (ab crunch machine, leg raise, reverse crunch) for the six-pack; anti-rotation (Pallof, side plank) for a tight waist; anti-extension (dead bug, plank) for deep abs; back extension so your lower back stays balanced. ≈22 core sets per week.'],
  ['4 · Upper body gets the most volume', 'Per week: back ≈15 sets, chest ≈9, shoulders 3 direct + 6 presses + face pulls, biceps 6 and triceps 6 direct. Two upper days (chest-and-shoulder focus Monday, back-and-arms focus Thursday).'],
  ['5 · Big lift first, full rest', 'Each day starts with one heavy compound (bench, leg press, pull-up, trap-bar deadlift) with 2½ min rest — that\'s what keeps your strength while you lose weight. Other big lifts get 1½–2 min. Only small arm and core exercises are paired (A1 → A2), because they don\'t tire each other.'],
  ['6 · How hard to push (RIR = reps in reserve)', 'Learn weeks: stop every set with 3 reps left. Build weeks: stop with 1–2 left. Week 7: deload — same weights, half the sets. The app tells you which week you\'re in on the Today screen.'],
  ['7 · Cardio that works with a diet', '5 min warm-up, incline walk after every session (10 / 20 / 10 / 15 min), plus a sled + battle-rope finisher on Friday. Daily steps (8–10k) burn more than any single cardio session — walk on Wednesday and the weekend.'],
];

export const SCHEDULE = 'Your week: A Monday (upper) · B Tuesday (lower) · rest Wednesday · C Thursday (upper) · D Friday (lower). The app follows the order A → B → C → D, not the calendar. Missed one? Do it the next day — just avoid 3 days in a row. Walk 30–45 min on Wednesday and the weekend.';

export function phase(start) {
  const wk = Math.floor((Date.now() - (start || Date.now())) / 6048e5) % 7; // 7-week blocks
  const block = Math.floor((Date.now() - (start || Date.now())) / 6048e5 / 7) + 1;
  if (wk < 2) return { week: wk + 1, block, name: 'Learn', rir: 3, msg: 'Stop every set with about 3 reps left. Focus on setup and form.' };
  if (wk < 6) return { week: wk + 1, block, name: 'Build', rir: 1, msg: 'Stop every set with 1–2 reps left. Last set of each exercise can go to ~1.' };
  return { week: wk + 1, block, name: 'Deload', rir: 4, msg: 'Recovery week: same weights, do only HALF the sets. Next week we push again.' };
}

export function targets(profile, currentKg, adj = 0) {
  const w = currentKg || profile.startWeight;
  const h = profile.heightCm, a = profile.age;
  const bmr = 10 * w + 6.25 * h - 5 * a + (profile.sex === 'female' ? -161 : 5);
  const tdee = bmr * 1.5;
  const base = Math.round((tdee - 500) / 50) * 50;
  const floor = Math.max(profile.sex === 'female' ? 1400 : 1700, Math.round(bmr / 50) * 50);
  const kcal = Math.max(floor, base + (adj || 0));
  const protein = Math.round((w * 1.8) / 5) * 5;
  const fat = Math.round((kcal * 0.25) / 9 / 5) * 5;
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4 / 5) * 5);
  const toLose = Math.max(0, w - profile.goalWeight);
  const weeks = Math.ceil(toLose / 0.5);
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), base, adj: adj || 0, floor, kcal, protein, fat, carbs, toLose, weeks };
}

// Long-term roadmap shown on the Plan screen.
export const ROADMAP = [
  { id: 'p1', title: 'Phase 1 · Fat loss — Block 1', when: 'Weeks 1–7', text: 'Machines + dumbbells, trap-bar deadlift as your one heavy free-weight lift. Calorie deficit.' },
  { id: 'p1b', title: 'Phase 1 · Fat loss — Block 2', when: 'From week 8', text: 'Barbell back squat replaces the goblet squat on Friday (Workout D): half rack, safety arms set, 8–10 reps, 2–3 in reserve. Everything else stays.' },
  { id: 'p2', title: 'Phase 2 · Strength', when: 'When you reach your goal weight', text: 'Calories up to maintenance. New plan built around barbell squat, bench and deadlift + your favourite machines. Core every session.' },
];
