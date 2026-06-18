/**
 * Bornes du « jour commercial » — logique pure (offset en minutes au MVP, sans dépendance lourde).
 *
 * `tzOffsetMinutes` est le décalage du fuseau local par rapport à UTC (ex. Africa/Lagos = +60,
 * Africa/Kinshasa = +60, Africa/Abidjan = 0). Les bornes sont renvoyées en UTC pour des agrégats
 * analytiques corrects multi-pays.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

function assertValidOffset(tzOffsetMinutes: number): void {
  if (!Number.isInteger(tzOffsetMinutes) || Math.abs(tzOffsetMinutes) > 14 * 60) {
    throw new Error('tzOffsetMinutes doit être un entier de minutes dans [-840, 840]');
  }
}

/** Début (00:00 heure locale) du jour commercial contenant `now`, exprimé en UTC. */
export function startOfBusinessDayUtc(now: Date, tzOffsetMinutes: number): Date {
  assertValidOffset(tzOffsetMinutes);
  const offsetMs = tzOffsetMinutes * 60 * 1000;
  const localMs = now.getTime() + offsetMs;
  const localDayStartMs = Math.floor(localMs / DAY_MS) * DAY_MS;
  return new Date(localDayStartMs - offsetMs);
}

/**
 * Fin du jour commercial contenant `now`, exprimée en UTC (dernière milliseconde inclusive,
 * soit 23:59:59.999 heure locale).
 */
export function endOfBusinessDayUtc(now: Date, tzOffsetMinutes: number): Date {
  const start = startOfBusinessDayUtc(now, tzOffsetMinutes);
  return new Date(start.getTime() + DAY_MS - 1);
}
