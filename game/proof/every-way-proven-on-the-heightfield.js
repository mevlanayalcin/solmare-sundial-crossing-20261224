import { HOUR_DAWN, HOUR_DUSK, formatHour } from '../hour/you-turn-the-sun.js';
import { tideAt } from '../tide/the-sea-rises-with-the-sun.js';
import { TIDE_ISLETS, TIDE_WINDOWS, FOOTING, SKIFF_DRAFT } from '../tide/4-bars-dry-at-4-different-hours.js';
import { DIAL_HOURS, HOUR_TOLERANCE } from '../sundials/each-dial-wakes-at-its-own-hour.js';
import { getTerrainHeight, LANDMARK_DEFS } from '../world/archipelago-heightfield.js';
import { routeLength } from '../route/3-ways-priced-in-metres-and-hours.js';
import { LOW_WATER_FINDS, findIsUncovered } from '../tide/24-finds-the-low-sea-uncovers.js';

// Runs when the game opens. It does not trust the timetable: it walks the real heightfield at every 10 minutes of
// the day and checks that each bar is dry along its whole length exactly when the timetable says it can be walked
// (and floods somewhere when it says it cannot), that each reef is deep enough for the skiff's draft exactly in its
// sailing hours, that a road route reaches each of the 5 dials, and it searches for a day that takes all 9 goals
// (5 dials + 4 islets) in hour order without winding the sun back once. The result is shown on the victory card.

const STEP = 10 / 60;
const inSpans = (spans, h) => spans.some(([a, b]) => h >= a - 1e-9 && h <= b + 1e-9);

function barProfile(t, samples = 48) {
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    pts.push(getTerrainHeight(t.shore.x + (t.islet.x - t.shore.x) * f, t.shore.z + (t.islet.z - t.shore.z) * f));
  }
  return pts;
}

// The skiff's way onto the reef: from 28 m out on the seaward side of the islet in to 12 m, where it lands.
function reefProfile(t, samples = 32) {
  const ax = t.islet.x - t.shore.x;
  const az = t.islet.z - t.shore.z;
  const len = Math.hypot(ax, az);
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const r = 28 - (16 * i) / samples;
    pts.push(getTerrainHeight(t.islet.x + (ax / len) * r, t.islet.z + (az / len) * r));
  }
  return pts;
}

export function proveTheTides() {
  let checks = 0;
  let failures = 0;
  const islets = TIDE_ISLETS.map((t, i) => {
    const w = TIDE_WINDOWS[i];
    const bar = barProfile(t);
    const reef = reefProfile(t);
    let barOk = true;
    let reefOk = true;
    for (let h = HOUR_DAWN; h <= HOUR_DUSK + 1e-9; h += STEP) {
      const level = tideAt(h);
      const walkable = bar.every((y) => y >= level + FOOTING - 1e-6);
      const sailable = reef.every((y) => level - y >= SKIFF_DRAFT - 1e-6);
      checks += 2;
      if (walkable !== inSpans(w.walk, h)) { barOk = false; failures++; }
      if (sailable !== inSpans(w.sail, h)) { reefOk = false; failures++; }
    }
    return { id: t.id, name: t.name, barOk, reefOk, lowestSand: Math.min(...bar), shallowestReef: Math.max(...reef) };
  });
  return { islets, checks, failures };
}

// Each of the 24 low-water finds: at every 10 minutes it is dry, the whole beach from it up to dry land must be
// dry for boots too (sampled every 0.5 m on the heightfield along its shore bearing), and at noon it must be
// under the sea. A find that could be seen dry but not walked to, or that never goes under, fails.
export function proveTheFinds() {
  let checks = 0;
  let failures = 0;
  const finds = LOW_WATER_FINDS.map((f) => {
    const a = (f.shore[0] * Math.PI) / 16;
    const path = [];
    for (let s = 0; s <= f.shore[1] + 1e-9; s += 0.5) path.push(getTerrainHeight(f.x + Math.cos(a) * s, f.z + Math.sin(a) * s));
    let ok = true;
    let dryHours = 0;
    for (let h = HOUR_DAWN; h <= HOUR_DUSK + 1e-9; h += STEP) {
      const level = tideAt(h);
      if (!findIsUncovered(f, level)) continue;
      dryHours += STEP;
      checks++;
      if (!path.every((y) => y >= level + FOOTING - 1e-6)) { ok = false; failures++; }
    }
    checks++;
    if (findIsUncovered(f, tideAt(12))) { ok = false; failures++; }
    if (dryHours === 0) { ok = false; failures++; }
    return { id: f.id, ok, dryHours };
  });
  return { finds, checks, failures, ok: finds.filter((x) => x.ok).length };
}

export function proveTheRoads(mapSystem, from) {
  return LANDMARK_DEFS.map((lm) => {
    const pts = mapSystem.computeRoute(from, lm, false).slice();
    const end = pts[pts.length - 1];
    const reaches = Boolean(end) && Math.hypot(end.x - lm.shrineX, end.z - lm.shrineZ) < 1;
    return { id: lm.id, name: lm.name, reaches, metres: Math.round(routeLength(pts)) };
  });
}

// Earliest-deadline-first over the 9 goals' open hours: at each step take, of the goals that can still open at or
// after the current hour, the one whose open span closes first. Each goal is an open span list; an islet's is the
// union of its bar's and its reef's.
export function planOneForwardDay() {
  const goals = [
    ...Object.entries(DIAL_HOURS).map(([id, h]) => ({
      what: LANDMARK_DEFS.find((l) => l.id === id).name, spans: [[h - HOUR_TOLERANCE, h + HOUR_TOLERANCE]], how: 'wake the dial',
    })),
    ...TIDE_ISLETS.map((t, i) => ({
      what: t.name,
      spans: [...TIDE_WINDOWS[i].walk.map((s) => [...s, 'walk the bar']), ...TIDE_WINDOWS[i].sail.map((s) => [...s, 'sail the reef'])]
        .sort((a, b) => a[0] - b[0]),
    })),
  ];
  let hour = HOUR_DAWN;
  const plan = [];
  const left = goals.slice();
  while (left.length > 0) {
    let best = null;
    for (const g of left) {
      for (const s of g.spans) {
        if (s[1] < hour) continue;
        const at = Math.max(hour, s[0]);
        if (!best || s[1] < best.closes || (s[1] === best.closes && at < best.at)) {
          best = { g, at, closes: s[1], how: s[2] || g.how };
        }
        break;
      }
    }
    if (!best) return null;
    plan.push({ hour: best.at, what: best.g.what, how: best.how });
    hour = best.at;
    left.splice(left.indexOf(best.g), 1);
  }
  return plan;
}

export function proveEveryWay(mapSystem, from) {
  const tides = proveTheTides();
  const finds = proveTheFinds();
  const roads = proveTheRoads(mapSystem, from);
  const day = planOneForwardDay();
  const bars = tides.islets.filter((x) => x.barOk).length;
  const reefs = tides.islets.filter((x) => x.reefOk).length;
  const dials = roads.filter((r) => r.reaches).length;
  return {
    tides, finds, roads, day, bars, reefs, dials,
    line: `PROVEN on the heightfield: ${bars}/4 bars · ${reefs}/4 reefs · ${dials}/5 dial roads · ` +
      `${tides.checks - tides.failures}/${tides.checks} tide checks · ` +
      `${finds.ok}/${LOW_WATER_FINDS.length} low-water finds walkable whenever dry (${finds.checks - finds.failures}/${finds.checks} checks) · ` +
      (day ? `a ${day.length}-stop day with no hour wound back, ${formatHour(day[0].hour)}→${formatHour(day[day.length - 1].hour)}` : 'no forward-only day found'),
  };
}
