import { withBase } from "@/lib/app/base";
import { useTranslations } from "@/i18n";
import { Segments } from "@/components/db/kit";

/** The weapon pages' views: the list and table (`/compendium/weapons`), the build-up chart and the abilities. */
export type WeaponView = "list" | "table" | "map" | "abilities";

const PATHS: Record<WeaponView, string> = {
  list: "/compendium/weapons",
  table: "/compendium/weapons",
  map: "/compendium/weapons/build-up-chart",
  abilities: "/compendium/abilities",
};

/** Goes to the page that shows a view, keeping the weapon pages' query (not the abilities page's). */
export function openView(view: WeaponView) {
  const query = new URLSearchParams(location.search);
  if (view === "table") query.set("view", view);
  else query.delete("view");
  const rest = view !== "abilities" && query.size ? `?${query}` : "";
  location.assign(withBase(PATHS[view]) + rest);
}

/** The switch between the weapon pages' views; `onChange` handles a view on the same page. */
export function WeaponViews({
  value,
  onChange = openView,
}: {
  value: WeaponView;
  onChange?: (v: WeaponView) => void;
}) {
  const t = useTranslations();
  return (
    <Segments
      label={t("db.compare")}
      value={value}
      onChange={onChange}
      options={[
        { value: "list", label: t("db.view.list") },
        { value: "table", label: t("db.view.table") },
        { value: "map", label: t("db.view.map") },
        { value: "abilities", label: t("nav.abilities") },
      ]}
    />
  );
}
