import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { getWeapon } from "@/lib/planner/sources";
import { freshState, type WeaponState } from "@/lib/weapons/mechanics";
import { AbilityTiles } from "./AbilityPicker";
import { NumberRow, statRows, TwoColumns } from "./StatRows";

/**
 * Editable current specs of the start weapon (level, durability, SP, stats, abilities), in the same
 * rows as the target weapon's.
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
      <TwoColumns>
        <NumberRow
          label={t("planner.level")}
          value={state.level}
          cap={99}
          onChange={(n) => onChange({ ...state, level: n })}
        />
        <NumberRow
          label={t("planner.durability")}
          value={state.du}
          max={weapon.maxDu}
          onChange={(n) => onChange({ ...state, du: n })}
        />
        <NumberRow
          label={t("planner.sp")}
          value={state.sp}
          cap={999}
          onChange={(n) => onChange({ ...state, sp: n })}
        />
        {statRows({
          stats: state.stats,
          max: weapon.maxStats,
          onChange: (stats) => onChange({ ...state, stats }),
          t,
        })}
      </TwoColumns>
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
