// The builder's catalogue: the items a plan may synth and the side weapons it may synth as spheres
// (levelled and left empty, filled by the builder for what the weapon needs), made once per SP
// bonus, wanted abilities and item sets.
import type { AbilityId } from "@/lib/game/weapons/schemas";
import type { WeaponState } from "@/lib/game/weapons/mechanics";
import { ITEM_SETS, type ItemSet } from "./candidates";
import { itemDates, killChapter, type ItemDate } from "./dates";
import { simulateRecipe } from "./simulate";
import { progressionTemplates, type Template } from "./templates";

/**
 * The side weapon whose sphere brings each wanted ability, and the coin that may stand in for it
 * (decided 2026-12-09, `.local/plan.md`): bought only, one ability per sphere.
 */
export const ABILITY_SOURCES: Partial<Record<AbilityId, { sphere: string; coin?: string }>> = {
  poison: { sphere: "bone-rapier" },
  steal: { sphere: "kuberas-hand" },
  absorb: { sphere: "dark-viper" },
  durable: { sphere: "cubic-hammer", coin: "Indestructible Coin" },
  wealth: { sphere: "pocklekul" },
  stop: { sphere: "antique-sword" },
  dark: { sphere: "soul-breaker", coin: "Dark Coin" },
  "abs-up": { sphere: "rulers-sword" },
};

/** The item for Attack alone, kept for the last weapon. */
export const ATTACK_ITEM = "Power Crystal";

/** A sphere the builder can use, with the side weapon as it is spectrumized. */
export interface SphereOption {
  template: Template;
  aux: WeaponState;
  made: number;
}

/** What the builder chooses from: the everyday items and the spheres, made once per SP bonus. */
export interface Catalogue {
  items: ItemDate[];
  spheres: SphereOption[];
}

/**
 * Catalogues made so far, by SP bonus, wanted abilities and item sets (the same for every run of a
 * plan).
 */
const catalogues = new Map<string, Promise<Catalogue>>();

/** The catalogue for `spBonus`, `wanted` and the item sets, made once (never changed after). */
export function catalogue(
  spBonus: number,
  wanted: readonly AbilityId[],
  items: readonly ItemSet[] = ["everyday"],
): Promise<Catalogue> {
  const sets = ITEM_SETS.filter((s) => items.includes(s));
  const key = `${spBonus}|${[...wanted].sort().join()}|${sets.join()}`;
  let made = catalogues.get(key);
  if (!made) catalogues.set(key, (made = makeCatalogue(spBonus, wanted, sets)));
  return made;
}

async function makeCatalogue(
  spBonus: number,
  wanted: readonly AbilityId[],
  sets: readonly ItemSet[],
): Promise<Catalogue> {
  const templates = await progressionTemplates({
    maxChapter: 8,
    spBonus,
    sets,
    maxAuxBuildUps: 2,
    // Side weapons levelled and left empty: the builder fills each for what the weapon needs.
    shells: true,
  });
  const abilityWeapons = new Set(Object.values(ABILITY_SOURCES).map((s) => s!.sphere));
  const spheres = templates
    .filter(
      (t) =>
        // Items for Attack alone are kept for the last weapon.
        !t.recipe.stages.some((s) =>
          s.synths.some((u) => u.kind === "item" && u.name === ATTACK_ITEM),
        ) &&
        // A stat sphere brings no ability; an ability comes only from its own side weapon. (Tried on
        // Island King, 2026-12-09: any side weapon with wanted abilities, such as Poison Wrench,
        // A 42,488 → 44,192 ABS. Battle Wrench, once left out, is in: C 44,104 → 43,808.)
        ((t.abilities ?? []).length === 0
          ? true
          : abilityWeapons.has(t.weaponId) && (t.abilities ?? []).every((a) => wanted.includes(a))),
    )
    .map((template) => {
      const chain = [...new Set(template.recipe.stages.map((s) => s.weaponId))];
      return {
        template,
        aux: simulateRecipe(template.recipe, { spBonus }).state,
        made: Math.max(template.chapter, ...chain.slice(1).map(killChapter)),
      };
    });
  return { items: itemDates(sets), spheres };
}
