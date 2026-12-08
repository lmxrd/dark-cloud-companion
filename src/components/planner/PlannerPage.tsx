import { useTranslations } from "@/i18n";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { clearPlannerInputs } from "@/lib/store";
import { stripBase, withBase } from "@/lib/base";
import { navigate, useHref, usePageTitle } from "@/lib/url";
import { pageTitle } from "@/lib/pageTitle";
import { CombineSection } from "./CombineSection";
import { GeneratorSection } from "./GeneratorSection";

type Tab = "generate" | "combine";

const PATHS: Record<Tab, string> = {
  generate: "/tools/planner",
  combine: "/tools/planner/combine",
};

/**
 * The planner: one tab generates a weapon build (opened in the guide editor, under Guides, to be
 * changed by hand), the other fits several weapon plans together into a collection.
 */
export function PlannerPage() {
  const t = useTranslations();
  // The tab is the path: /planner generates, /planner/combine combines.
  const href = useHref();
  const path = stripBase(href.split("?")[0]);
  const tab: Tab = path.startsWith(PATHS.combine) ? "combine" : "generate";
  const setTab = (next: Tab) => navigate(withBase(PATHS[next]));
  usePageTitle(pageTitle(t, t(tab === "combine" ? "seo.title.combine" : "seo.title.planner")));

  const tabs: { id: Tab; label: string }[] = [
    { id: "generate", label: t("planner.tab.generate") },
    { id: "combine", label: t("planner.tab.combine") },
  ];
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" className="flex flex-wrap gap-1 border-b">
        {tabs.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === x.id ? "border-primary font-medium" : "text-muted-foreground border-transparent"}`}
          >
            {x.label}
          </button>
        ))}
      </div>
      {/* The generator stays mounted so a generated result survives switching tabs. */}
      <div hidden={tab !== "generate"}>
        <ErrorBoundary
          label={t("error.planner")}
          recover={{ label: t("error.resetPlanner"), run: clearPlannerInputs }}
        >
          <GeneratorSection />
        </ErrorBoundary>
      </div>
      {tab === "combine" && (
        <ErrorBoundary label={t("error.planner")}>
          <CombineSection />
        </ErrorBoundary>
      )}
    </div>
  );
}
