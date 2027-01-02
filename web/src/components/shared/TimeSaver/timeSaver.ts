/**
 * What a takeoff costs in hours, by hand and with Meterz. Only the two numbers of the drawings are facts of the
 * reader; the rest are assumptions, shown beside the result and theirs to change. Nothing here is a measured
 * average, and the page says so.
 */
export interface Work {
  drawings: number;
  /** footings, columns, beams and slabs to measure on one drawing */
  elements: number;
  /** to find, measure and write down one element by hand */
  minutesPerElement: number;
  /** a person checks every drawing with Meterz too */
  minutesToCheck: number;
  /** what an hour of that person costs */
  hourCost: number;
}

/** Waiting for Meterz to read one drawing. */
export const MINUTES_TO_READ = 2;

export const STANDARD: Work = { drawings: 12, elements: 40, minutesPerElement: 2, minutesToCheck: 15, hourCost: 30 };

export const PRESETS = {
  house: { drawings: 4, elements: 25 },
  flats: { drawings: 12, elements: 40 },
  tower: { drawings: 40, elements: 70 },
} as const;

export const WORKDAY_HOURS = 8;

export const compare = ({ drawings, elements, minutesPerElement, minutesToCheck, hourCost }: Work) => {
  const byHand = (drawings * elements * minutesPerElement) / 60;
  const withMeterz = (drawings * (MINUTES_TO_READ + minutesToCheck)) / 60;
  // on a few simple drawings checking can take as long as measuring: then nothing is saved
  const saved = Math.max(0, byHand - withMeterz);
  return { byHand, withMeterz, saved, money: saved * hourCost, days: saved / WORKDAY_HOURS };
};

/** Few enough squares to take in at a glance: each is an hour, or a working day when there are many. */
export const squareHours = (mostHours: number) => (mostHours > 96 ? WORKDAY_HOURS : 1);
