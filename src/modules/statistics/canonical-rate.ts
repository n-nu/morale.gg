export type CanonicalEventRateInput = {
  durationMinutes: number | null | undefined;
  companyObservations: readonly number[];
};

export function getValidBattleDurationMinutes(
  durationMinutes: number | null | undefined,
): number | null {
  if (
    typeof durationMinutes !== "number"
    || !Number.isFinite(durationMinutes)
    || durationMinutes <= 0
  ) {
    return null;
  }
  return durationMinutes;
}

export function getEventCompanyAverage(
  companyObservations: readonly number[],
): number | null {
  const valid = companyObservations.filter(
    (value) => Number.isFinite(value),
  );
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

export function getCanonicalPerMinuteRate(
  events: readonly CanonicalEventRateInput[],
): number | null {
  const eventRates: number[] = [];
  for (const event of events) {
    const duration = getValidBattleDurationMinutes(event.durationMinutes);
    const companyAverage = getEventCompanyAverage(event.companyObservations);
    if (duration === null || companyAverage === null) continue;
    eventRates.push(companyAverage / duration);
  }
  if (eventRates.length === 0) return null;
  return eventRates.reduce((sum, rate) => sum + rate, 0) / eventRates.length;
}

export function getStandardizedDisplayValue(
  canonicalRate: number | null,
  standardizedMinutes: number,
): number | null {
  if (
    canonicalRate === null
    || !Number.isFinite(standardizedMinutes)
    || standardizedMinutes <= 0
  ) {
    return null;
  }
  return canonicalRate * standardizedMinutes;
}
