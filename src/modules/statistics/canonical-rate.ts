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

export function getCanonicalPercentile(
  canonicalRate: number,
  comparisonPopulation: readonly number[],
): number | null {
  const valid = comparisonPopulation.filter((value) => Number.isFinite(value));
  if (valid.length === 0) return null;
  const atOrBelow = valid.filter((value) => value <= canonicalRate).length;
  return atOrBelow / valid.length;
}

export type CanonicalDynamicStat = {
  definitionId: string;
  key: string;
  label: string;
  sortOrder: number;
  canonicalRate: number | null;
  qualifyingEventCount: number;
  validObservationCount: number;
};

export type CanonicalDynamicObservation = {
  eventId: string;
  eventDurationMinutes: number | null | undefined;
  eventType?: string;
  unitType?: string | null;
  statValues: readonly {
    statDefinitionId: string;
    key: string;
    label: string;
    sortOrder: number;
    value: number;
  }[];
};

export function aggregateCanonicalDynamicStats(
  observations: readonly CanonicalDynamicObservation[],
  definitions: readonly {
    id: string;
    key: string;
    label: string;
    sortOrder: number;
  }[],
  filters: {
    eventType?: string;
    unitType?: string | "ALL";
  } = {},
): CanonicalDynamicStat[] {
  return definitions
    .slice()
    .sort((left, right) =>
      left.sortOrder - right.sortOrder || left.label.localeCompare(right.label),
    )
    .map((definition) => {
      const observationsByEvent = new Map<string, CanonicalEventRateInput>();
      for (const observation of observations) {
        if (filters.eventType && observation.eventType !== filters.eventType) continue;
        if (filters.unitType && filters.unitType !== "ALL" && observation.unitType !== filters.unitType) continue;
        const duration = getValidBattleDurationMinutes(observation.eventDurationMinutes);
        if (duration === null) continue;
        const statValue = observation.statValues.find(
          (entry) => entry.statDefinitionId === definition.id,
        );
        if (!statValue) continue;

        const entry = observationsByEvent.get(observation.eventId) ?? {
          durationMinutes: duration,
          companyObservations: [],
        };
        entry.companyObservations = [...entry.companyObservations, statValue.value];
        observationsByEvent.set(observation.eventId, entry);
      }

      const eventRates = [...observationsByEvent.values()].map((event) => {
        const companyAverage = getEventCompanyAverage(event.companyObservations);
        if (companyAverage === null) return null;
        return companyAverage / (event.durationMinutes ?? 0);
      }).filter((rate): rate is number => rate !== null);

      return {
        definitionId: definition.id,
        key: definition.key,
        label: definition.label,
        sortOrder: definition.sortOrder,
        canonicalRate: eventRates.length === 0
          ? null
          : eventRates.reduce((sum, rate) => sum + rate, 0) / eventRates.length,
        qualifyingEventCount: eventRates.length,
        validObservationCount: [...observationsByEvent.values()]
          .reduce((sum, event) => sum + event.companyObservations.length, 0),
      };
    });
}

export type CanonicalFixedStat = {
  canonicalRate: number | null;
  qualifyingEventCount: number;
  validObservationCount: number;
};

export type CanonicalFixedObservation = {
  eventId: string;
  eventDurationMinutes: number | null | undefined;
  eventType?: string;
  unitType?: string | null;
  playerResults?: readonly {
    gamePlayerId: string;
    kills: number;
    deaths: number;
    assists: number;
  }[];
  unitResults?: {
    tickets: number | null;
    flagCaptures: number | null;
    flagLosses: number | null;
    stars: number | null;
  };
};

export function aggregateCanonicalFixedStat<T extends CanonicalFixedObservation>(
  observations: readonly T[],
  getValues: (observation: T) => readonly number[],
  filters: {
    eventType?: string;
    unitType?: string | "ALL";
  } = {},
): CanonicalFixedStat {
  const byEvent = new Map<string, CanonicalEventRateInput>();
  for (const observation of observations) {
    if (filters.eventType && observation.eventType !== filters.eventType) continue;
    if (filters.unitType && filters.unitType !== "ALL" && observation.unitType !== filters.unitType) continue;
    const duration = getValidBattleDurationMinutes(observation.eventDurationMinutes);
    if (duration === null) continue;
    const values = getValues(observation).filter((value) => Number.isFinite(value));
    if (values.length === 0) continue;
    const entry = byEvent.get(observation.eventId) ?? {
      durationMinutes: duration,
      companyObservations: [],
    };
    entry.companyObservations = [...entry.companyObservations, ...values];
    byEvent.set(observation.eventId, entry);
  }

  const eventRates: number[] = [];
  let validObservationCount = 0;
  for (const event of byEvent.values()) {
    validObservationCount += event.companyObservations.length;
    const average = getEventCompanyAverage(event.companyObservations);
    if (average === null) continue;
    eventRates.push(average / (event.durationMinutes ?? 0));
  }

  return {
    canonicalRate: eventRates.length === 0
      ? null
      : eventRates.reduce((sum, rate) => sum + rate, 0) / eventRates.length,
    qualifyingEventCount: eventRates.length,
    validObservationCount,
  };
}
