// Built-in plans that were taken out of the catalogue, by id, with the plan their page now leads to.
// Copies players started keep working (a copy never depends on its built-in plan); only the plans'
// own pages (/library/plans/<id>) would otherwise be gone, and they may be bookmarked or indexed.

/**
 * The Earliest plans, retired in December 2026 (docs/planning.md, "Built-in plans"): each one's
 * page leads to the same weapon's Balanced plan.
 */
export const RETIRED_PLANS: Readonly<Record<string, string>> = {
  "dark-cloud-15c5a7": "dark-cloud-eb26a8",
  "five-star-armlet-123147": "five-star-armlet-ac0de1",
  "flamingo-edbeaa": "flamingo-bf6a8a",
  "grade-zero-a2946f": "grade-zero-32f9ed",
  "griffon-fork-ca2c7d": "griffon-fork-9be0cd",
  "island-king-8555ef": "island-king-42c60d",
  "last-resort-6e3474": "last-resort-57dc73",
  "legend-449d2e": "legend-66488c",
  "love-e879ce": "love-c201b6",
  "sigma-bazooka-7bfc02": "sigma-bazooka-f01a50",
  "supernova-e72ee0": "supernova-9556da",
};
