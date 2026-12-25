import { formatHour } from '../hour/you-turn-the-sun.js';
import { DIAL_HOURS, HOUR_TOLERANCE } from '../sundials/each-dial-wakes-at-its-own-hour.js';
import { TIDE_ISLETS, TIDE_WINDOWS, nextOpening, tideCrossings } from '../tide/4-bars-dry-at-4-different-hours.js';

// Every goal can be reached more than one way, and each way has two prices the panel shows side by side:
// metres (the road the Dijkstra route takes, the sand of a bar, the open water to a reef) and hours (how far the
// sun must turn before the way opens, or how long it stays open). Turning the sun on is free; winding it back is
// charged to the day (hour/winding-back-costs-the-day.js). The panel never picks: it prices, you choose.

export const WAY_KINDS = ['wake the dial', 'walk the bar', 'sail the reef'];
export const WAYS_TO_FIND = TIDE_ISLETS.length * 2 + Object.keys(DIAL_HOURS).length; // 4 bars + 4 reefs + 5 dials

export function routeLength(points) {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return m;
}

export function hoursText(dh) {
  const a = Math.abs(dh);
  const h = Math.floor(a + 1e-6);
  const m = Math.round((a - h) * 60);
  const t = m === 60 ? `${h + 1}h00` : `${h}h${String(m).padStart(2, '0')}`;
  return dh >= 0 ? `+${t}` : `wind back ${t}`;
}

// The price in hours of a way whose open spans are known: open now (and until when), opens later, or only by
// winding back to the last span that has gone.
export function hourPrice(spans, hour) {
  const next = nextOpening(spans, hour);
  if (next && next.open) return { open: true, text: `open until ${formatHour(next.until)}`, cost: 0 };
  if (next) return { open: false, text: `opens ${formatHour(next.from)} (${hoursText(next.from - hour)})`, cost: next.from - hour };
  if (spans.length === 0) return { open: false, text: 'never today', cost: Infinity };
  const last = spans[spans.length - 1][1];
  return { open: false, text: `gone at ${formatHour(last)} (${hoursText(last - hour)})`, cost: hour - last };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Three priced ways for the moment: the active dial by road, and the nearest islet still holding its shard,
// once over its bar and once over its reef.
export function priceTheWays({ hour, focusPos, dial, dialRoute, skiffPos, shardTaken }) {
  const ways = [];
  if (dial) {
    const want = DIAL_HOURS[dial.id];
    const dh = want - hour;
    ways.push({
      kind: 'wake the dial',
      what: `${dial.name} dial`,
      metres: Math.round(routeLength(dialRoute)),
      via: 'by road',
      open: Math.abs(dh) <= HOUR_TOLERANCE,
      hours: Math.abs(dh) <= HOUR_TOLERANCE ? `its hour now · ${formatHour(want)} ±0:30` : `wakes ${formatHour(want)} (${hoursText(dh)})`,
    });
  }
  const left = TIDE_ISLETS.map((t, i) => ({ t, w: TIDE_WINDOWS[i] })).filter(({ t }) => !shardTaken(t.id));
  if (left.length > 0) {
    left.sort((a, b) => dist(focusPos, a.t.shore) - dist(focusPos, b.t.shore));
    const { t, w } = left[0];
    const walk = hourPrice(w.walk, hour);
    ways.push({
      kind: 'walk the bar',
      what: t.name,
      metres: Math.round(dist(focusPos, t.shore) + dist(t.shore, t.islet)),
      via: `over ${t.bar}`,
      open: walk.open,
      hours: walk.text,
    });
    const sail = hourPrice(w.sail, hour);
    ways.push({
      kind: 'sail the reef',
      what: t.name,
      metres: Math.round(dist(focusPos, skiffPos) + dist(skiffPos, t.islet)),
      via: 'by the Salt Skiff',
      open: sail.open,
      hours: sail.text,
    });
  }
  return ways;
}

// What this hour opens across the whole archipelago, as counts.
export function whatTheHourOpens(level, hour) {
  const c = tideCrossings(level);
  const dialsNow = Object.entries(DIAL_HOURS).filter(([, h]) => Math.abs(h - hour) <= HOUR_TOLERANCE).length;
  return { bars: c.filter((x) => x.dry).length, reefs: c.filter((x) => x.sail).length, dials: dialsNow, of: c.length };
}

// The 13 ways the archipelago can be crossed to its goals, each counted the first time the player takes it.
export class WaysFound {
  constructor() {
    this.found = new Set();
  }

  // Reaching within 9 m of an islet's crown counts as crossing to it by the way you came: boots or wheels on the
  // bar, the skiff over the reef.
  update(focusPos, inBoat, hour, ledger) {
    for (const t of TIDE_ISLETS) {
      if (dist(focusPos, t.islet) > 9) continue;
      const key = `${t.id}:${inBoat ? 'reef' : 'bar'}`;
      if (this.found.has(key)) continue;
      this.found.add(key);
      ledger?.logStop(hour, t.name, inBoat ? 'sailed the reef' : 'walked the bar');
    }
  }

  dialWoken(id) {
    this.found.add(`${id}:dial`);
  }

  get count() {
    return this.found.size;
  }
}

export function renderWaysPanel(el, { hour, opens, ways, found, finds }) {
  const rows = ways.map((w) => `<li class="${w.open ? 'way-open' : 'way-shut'}"><b>${w.kind.toUpperCase()}</b>` +
    `<span>${w.what} · ${w.metres} m ${w.via}</span><em>${w.hours}</em></li>`).join('');
  el.innerHTML = `<div class="ways-head">AT ${formatHour(hour)} THE SEA ALLOWS</div>` +
    `<div class="ways-counts"><span>BARS DRY <b>${opens.bars}/${opens.of}</b></span><span>REEFS OPEN <b>${opens.reefs}/${opens.of}</b></span>` +
    `<span>FOUND <b>${found}/${WAYS_TO_FIND}</b></span></div>` +
    (finds ? `<div class="ways-counts ways-finds"><span>LOW-WATER FINDS DRY <b>${finds.dry}/${finds.of}</b></span><span>TAKEN <b>${finds.taken}/${finds.of}</b></span></div>` : '') +
    `<ul>${rows}</ul>`;
}
