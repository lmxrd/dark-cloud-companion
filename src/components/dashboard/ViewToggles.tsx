import { useProfile } from "@/lib/useAppStore";
import { cn } from "cn";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { setView } from "@/lib/store";

/** The view settings shared by the dashboard's filter sheet and Settings. */
export function useViewToggles() {
  const t = useTranslations();
  const { view } = useProfile();
  const toggles = [
    { key: "showFacts", label: t("view.facts") },
    { key: "buyableOnly", label: t("view.buyableOnly"), hint: t("view.buyableOnlyHint") },
    { key: "hideDone", label: t("view.hideDone") },
    // Works only with "Hide completed" on: shown under it, switched off while it is off.
    {
      key: "hideMedalOnly",
      label: t("view.hideMedalOnly"),
      hint: t("view.hideMedalOnlyHint"),
      parent: "hideDone",
    },
    { key: "hidePostgame", label: t("view.hidePostgame") },
  ] as const satisfies {
    key: keyof typeof view;
    label: string;
    hint?: string;
    parent?: keyof typeof view;
  }[];
  const on = (x: (typeof toggles)[number]) =>
    !!view[x.key] && (!("parent" in x) || !!view[x.parent]);
  return { toggles, view, on, activeCount: toggles.filter(on).length };
}

/** One switch row per view setting. */
export function ViewToggles({ className }: { className?: string }) {
  const { toggles, view, on } = useViewToggles();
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
