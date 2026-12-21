import { useProfile } from "@/lib/state/use-app-store";
import { cn } from "cn";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { setView } from "@/lib/state/store";

/**
 * The view settings shared by a guide's page and Settings. The Tracking page asks for fewer: its
 * section facts are always folded, the post-game is a chapter of its own, and hiding floors with
 * only medals works without hiding what is done. The two that only a guide's page reads say so.
 */
export function useViewToggles(set: "all" | "timeline" = "all") {
  const t = useTranslations();
  const { view } = useProfile();
  if (set === "timeline") {
    const toggles = [
      { key: "hideDone", label: t("view.hideDone") },
      { key: "hideMedalOnly", label: t("view.hideMedalOnly"), hint: t("view.hideMedalOnlyHint") },
      {
        key: "hideLateMissables",
        label: t("view.hideLateMissables"),
        hint: t("view.hideLateMissablesHint"),
      },
    ] as const satisfies { key: keyof typeof view; label: string; hint?: string }[];
    const on = (x: { key: keyof typeof view }) => !!view[x.key];
    return { toggles, view, on, activeCount: toggles.filter(on).length };
  }
  const toggles = [
    { key: "showFacts", label: t("view.facts"), hint: t("view.factsHint") },
    { key: "hideDone", label: t("view.hideDone") },
    // Works only with "Hide completed" on: shown under it, switched off while it is off.
    {
      key: "hideMedalOnly",
      label: t("view.hideMedalOnly"),
      hint: t("view.hideMedalOnlyHint"),
      parent: "hideDone",
    },
    { key: "hidePostgame", label: t("view.hidePostgame"), hint: t("view.hidePostgameHint") },
  ] as const satisfies {
    key: keyof typeof view;
    label: string;
    hint?: string;
    parent?: keyof typeof view;
  }[];
  const on = (x: { key: keyof typeof view; parent?: keyof typeof view }) =>
    !!view[x.key] && (!x.parent || !!view[x.parent]);
  return { toggles, view, on, activeCount: toggles.filter(on).length };
}

/** One switch row per view setting. */
export function ViewToggles({ className, set }: { className?: string; set?: "all" | "timeline" }) {
  const { toggles, view, on } = useViewToggles(set);
  return (
    <div className={cn("flex flex-col", className)}>
      {toggles.map((x) => {
        const disabled = "parent" in x && !view[x.parent];
        return (
          <label
            key={x.key}
            className={cn(
              "flex min-h-12 cursor-pointer items-center justify-between gap-4 border-b py-2 last:border-b-0",
              "parent" in x && "-mt-px ml-4 border-l-2 pl-3",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <span className="flex flex-col">
              <span className="text-sm font-medium">{x.label}</span>
              {"hint" in x && <span className="text-muted-foreground text-xs">{x.hint}</span>}
            </span>
            <Switch
              checked={on(x)}
              disabled={disabled}
              onCheckedChange={(v) => setView({ [x.key]: v })}
            />
          </label>
        );
      })}
    </div>
  );
}
