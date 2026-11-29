// Every family of measures, in the order the report shows them. To add one,
// add its counts' type to Counts and the family to FAMILIES: TypeScript
// refuses one without the other.
import type { Family } from "./family.ts";
import { type FactoryRuns, factoryRuns } from "./factory-runs/factory-runs.ts";
import { type Slots, slots } from "./slots/slots.ts";

// What one section holds for one period: each family's counts, by its key.
// This is what measurements.json carries under `day` and `week`.
export type Counts = {
  factoryRuns: FactoryRuns;
  slots: Slots;
};

export const FAMILIES: { [Key in keyof Counts]: Family<Counts[Key]> } = {
  factoryRuns,
  slots,
};

type AnyFamily = [keyof Counts, Family<unknown>];

// Each family with its key. Its counts' type is lost here, but each family
// only ever gets back the counts it made.
export const families = (): AnyFamily[] => Object.entries(FAMILIES) as unknown as AnyFamily[];
