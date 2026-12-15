import { useMemo, useState } from "react";
import { cn } from "cn";
import { PlusIcon, SearchIcon, UserIcon } from "lucide-react";
import { TYPE_ICON } from "@/components/planner/WeaponTypeTabs";
import { useTranslations } from "@/i18n";
import { buildTarget, byVariant, planVariant, variantName } from "@/lib/plans/builtin";
import type { Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/inputs/sources";

/** The weapon types in the weapon list's order. */
const TYPE_ORDER = ["wrench", "gun", "club", "sword", "armband"];
/** Built-in plans by variant: Balanced, Gilda max, then the others. */
const variantOrder = (a: Guide, b: Guide) =>
  byVariant(planVariant(a.id) ?? "~", planVariant(b.id) ?? "~");

/**
 * Weapon plans to pick from, in two tabs: the built-in ones and the user's own. A weapon at a time
 * (by type, then name) with its plans as pills under its name, and a search over weapons and plans.
 * For Collections and Compare plans.
 */
export function PlanPicker({
  own,
  builtin,
  onPick,
  label,
}: {
  own: Guide[];
  builtin: Guide[];
  onPick: (g: Guide) => void;
  /** The list's accessible name. */
  label: string;
}) {
  const t = useTranslations();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"builtin" | "own">("builtin");
  const rows = useMemo(() => {
    const byWeapon = new Map<string, { own: Guide[]; builtin: Guide[] }>();
    const at = (g: Guide) => {
      const id = buildTarget(g) ?? g.id;
      if (!byWeapon.has(id)) byWeapon.set(id, { own: [], builtin: [] });
      return byWeapon.get(id)!;
    };
    if (tab === "own") for (const g of own) at(g).own.push(g);
    else for (const g of builtin) at(g).builtin.push(g);
    for (const r of byWeapon.values()) r.builtin.sort(variantOrder);
    const type = (id: string) => TYPE_ORDER.indexOf(getWeapon(id).type);
    return [...byWeapon]
      .map(([id, plans]) => ({ weapon: getWeapon(id), ...plans }))
      .sort(
        (a, b) =>
          type(a.weapon.id) - type(b.weapon.id) || a.weapon.name.localeCompare(b.weapon.name),
      );
  }, [own, builtin, tab]);
  const needle = search.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      !needle ||
      r.weapon.name.toLowerCase().includes(needle) ||
      [...r.own, ...r.builtin].some((g) => g.title.toLowerCase().includes(needle)),
  );

  const tabs = [
    ["builtin", t("combined.tabBuiltin")],
    ["own", t("combined.tabYours", { n: own.length })],
  ] as const;

  return (
    <>
      <div role="tablist" aria-label={label} className="flex gap-1.5">
        {tabs.map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-xs font-semibold whitespace-nowrap",
              tab === id
                ? "border-border bg-accent text-accent-foreground shadow-sticker-sm"
                : "border-border/40 text-muted-foreground hover:border-border",
            )}
          >
            {id === "own" && <UserIcon className="size-3.5" aria-hidden />}
            {name}
          </button>
        ))}
      </div>
      <label className="bg-card focus-within:ring-ring flex h-10 items-center gap-2 rounded-md border-2 px-3 focus-within:ring-2">
        <SearchIcon className="text-muted-foreground size-4" aria-hidden />
        <input
          type="search"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          placeholder={t("combined.search")}
          aria-label={t("combined.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <ul
        aria-label={label}
        className="bg-card divide-border/30 max-h-56 divide-y overflow-y-auto rounded-lg border-2"
      >
        {shown.length === 0 && (
          <li className="text-muted-foreground px-3 py-2 text-sm">
            {t(tab === "own" && own.length === 0 ? "combined.noOwn" : "combined.noMatch")}
          </li>
        )}
        {shown.map(({ weapon, own: mine, builtin: kinds }) => {
          const Icon = TYPE_ICON[weapon.type];
          return (
            <li
              key={weapon.id}
              role="group"
              aria-label={weapon.name}
              className="flex flex-col gap-1.5 px-3 py-2"
            >
              <span className="flex items-center gap-2">
                {Icon && <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />}
                <span className="truncate text-sm font-semibold">{weapon.name}</span>
              </span>
              <span className="flex flex-wrap gap-1.5 pl-6">
                {[...mine, ...kinds].map((g) => {
                  const variant = planVariant(g.id);
                  const yours = g.kind === "custom";
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-label={t("combined.add", { title: g.title })}
                      title={yours ? t("combined.yours", { title: g.title }) : g.title}
                      onClick={() => onPick(g)}
                      className="border-border/40 text-muted-foreground hover:border-border hover:text-foreground flex max-w-full items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-xs font-semibold"
                    >
                      {yours ? (
                        <UserIcon className="size-3 shrink-0" aria-hidden />
                      ) : (
                        <PlusIcon className="size-3 shrink-0" aria-hidden />
                      )}
                      <span className="truncate">
                        {!yours && variant ? variantName(t, variant) : g.title}
                      </span>
                    </button>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
