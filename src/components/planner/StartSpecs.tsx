import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { getWeapon } from "@/lib/planner/sources";
import { freshState, type WeaponState } from "@/lib/weapons/mechanics";
import { AbilityTiles } from "./AbilityPicker";
import { NumberTile, StatTiles } from "./StatTiles";

/**
 * Editable current specs of the start weapon (level, durability, SP, stats, abilities), in the same tiles
 * as the target weapon's.
 */
export function StartSpecs({
  state,
  onChange,
}: {
  state: WeaponState;
  onChange: (s: WeaponState) => void;
}) {
  const t = useTranslations();
  const weapon = getWeapon(state.weaponId);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-1.5">
        <NumberTile
          label={t("planner.level")}
          value={state.level}
          onChange={(n) => onChange({ ...state, level: Math.min(n, 99) })}
        />
        <NumberTile
          label={t("planner.durability")}
          value={state.du}
          max={weapon.maxDu}
          onChange={(n) => onChange({ ...state, du: Math.min(n, weapon.maxDu) })}
        />
        <NumberTile
          label={t("planner.sp")}
          value={state.sp}
          onChange={(n) => onChange({ ...state, sp: Math.min(n, 999) })}
        />
      </div>
      <StatTiles
        stats={state.stats}
        max={weapon.maxStats}
        onChange={(stats) => onChange({ ...state, stats })}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{t("planner.abilities")}</legend>
        <AbilityTiles
          id="start"
          abilities={state.abilities}
          onChange={(abilities) => onChange({ ...state, abilities })}
        />
      </fieldset>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(freshState(weapon))}
        >
          {t("planner.specs.reset")}
        </Button>
      </div>
    </div>
  );
}
