// The environment the scene is drawn in: the hour the clock says, the season
// the calendar says, and the weather the season brings. Every element here is
// motivated (UI.md — every environmental element is motivated): the sky follows
// the clock, the season follows the calendar, and the weather follows the
// season. Real data or a deliberate, named rule — never atmosphere for its own
// sake. The view computes this from the wall clock; the server stays
// theme-agnostic and knows nothing of it.

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

export interface Environment {
  /** Hour of the day as a fraction, 0..24 — what the wall clock says. */
  hour: number;
  /** The season the calendar says. */
  season: Season;
  /** Whether the season is snowing — the weather follows the season. */
  snowing: boolean;
}

// The calendar's seasons, three months each, northern hemisphere. A named
// rule, not an ephemeris: the season follows the clock's month, plainly.
const SEASON_OF_MONTH: readonly Season[] = [
  'winter', // January
  'winter', // February
  'spring', // March
  'spring', // April
  'spring', // May
  'summer', // June
  'summer', // July
  'summer', // August
  'autumn', // September
  'autumn', // October
  'autumn', // November
  'winter', // December
];

/** The season the calendar says for a date. */
export function seasonOf(date: Date): Season {
  return SEASON_OF_MONTH[date.getMonth()];
}

/** The environment a date reads: the hour, the season, and the weather the
 *  season brings. Pure, so a scene is drawn from one honest reading. */
export function environmentAt(date: Date): Environment {
  const season = seasonOf(date);
  return {
    hour: date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600,
    season,
    snowing: season === 'winter',
  };
}