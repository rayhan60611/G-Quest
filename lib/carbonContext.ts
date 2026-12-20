import type { LifestyleQuestionnaireV2 } from "./questionnaireV2";

export const confirmations = {
  localBus: "All my bus kilometres were on local buses.",
  regionalRail: "All my train kilometres were on regional trains.",
  separateTrips: "I counted each part of my journeys under only one transport mode.",
  separatePower: "My household electricity figure excludes vehicle charging.",
};

export type Confirmation = keyof typeof confirmations;

export function relevantConfirmations({ answers: a }: LifestyleQuestionnaireV2) {
  const keys: Confirmation[] = [];
  if ((a.bus_km_week.value ?? 0) > 0) keys.push("localBus");
  if ((a.train_km_week.value ?? 0) > 0) keys.push("regionalRail");
  if ([a.bus_km_week, a.train_km_week, a.car_km_week].filter(x => (x.value ?? 0) > 0).length > 1)
    keys.push("separateTrips");
  if ((a.electricity_kwh_month.value ?? 0) > 0) keys.push("separatePower");
  return keys;
}

// Compare final quantities, not intermediate text input events.
export function retainedConfirmations(before: LifestyleQuestionnaireV2, after: LifestyleQuestionnaireV2) {
  const a = before.answers;
  const b = after.answers;
  const bus = a.bus_km_week.value === b.bus_km_week.value;
  const train = a.train_km_week.value === b.train_km_week.value;
  const unchanged: Record<Confirmation, boolean> = {
    localBus: bus,
    regionalRail: train,
    separateTrips: bus && train && a.car_km_week.value === b.car_km_week.value,
    separatePower: a.electricity_kwh_month.value === b.electricity_kwh_month.value,
  };
  return (before.carbonContext ?? []).filter(flag => unchanged[flag]);
}
