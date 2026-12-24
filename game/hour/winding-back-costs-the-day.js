import { HOUR_DAWN, formatHour } from './you-turn-the-sun.js';

// [R] turns the sun on toward dusk for free. [Q] winds it back, and every hour wound back is kept on the day's
// ledger and shown on the HUD and in the final summary. So the order you take the islands in has a price:
// walk a bar before its tide comes in, or come back for it later and pay the hours.

export const DAY_GRADES = [
  { upTo: 0.05, name: 'ONE CLEAN DAY', note: 'the sun only ever turned on' },
  { upTo: 2, name: 'A LONG DAY', note: 'under 2 h wound back' },
  { upTo: 6, name: 'A DAY TWICE TOLD', note: 'under 6 h wound back' },
  { upTo: Infinity, name: 'A TANGLED DAY', note: '6 h or more wound back' },
];

export class DayLedger {
  constructor(startHour = HOUR_DAWN) {
    this.lastHour = startHour;
    this.woundBack = 0;
    this.turnedOn = 0;
    this.latest = startHour;
    this.stops = []; // { hour, what, how } for each dial woken and islet reached, in the order they happened
  }

  // Called with every hour the sun is set to; only movement toward dawn is charged.
  note(hour) {
    const d = hour - this.lastHour;
    if (d < 0) this.woundBack -= d;
    else this.turnedOn += d;
    this.lastHour = hour;
    this.latest = Math.max(this.latest, hour);
  }

  // A fixed hour (a screenshot pose, a test) moves the hand without charging the ledger.
  reset(hour) {
    this.lastHour = hour;
  }

  logStop(hour, what, how) {
    this.stops.push({ hour, what, how });
  }

  get grade() {
    return DAY_GRADES.find((g) => this.woundBack <= g.upTo);
  }

  describe() {
    const h = Math.floor(this.woundBack + 1e-6);
    const m = Math.round((this.woundBack - h) * 60);
    return this.woundBack < 0.017 ? 'Wound back 0h00' : `Wound back ${h}h${String(m).padStart(2, '0')}`;
  }

  timeline() {
    return this.stops.map((s) => `${formatHour(s.hour)} ${s.what} (${s.how})`).join(' → ');
  }
}
