import { useTranslations } from "@/i18n";
import { useQueryChoice, useQueryText } from "@/lib/app/url";
import { Gate } from "@/components/Gate";
import { Segments, SortChips, StickyBar, type SortDir } from "../kit";
import { FishTab } from "./FishTab";
import { SpotsTab } from "./SpotsTab";
import { GoalsTab } from "./GoalsTab";
import { TackleTab } from "./TackleTab";
import { RodTab } from "./RodTab";
import { CatchLogTab } from "./CatchLogTab";
import { BreedingTab } from "./BreedingTab";
import { ContestsTab } from "./ContestsTab";

const TABS = ["fish", "spots", "goals", "tackle", "rod", "log", "breeding", "contests"] as const;
type Tab = (typeof TABS)[number];

/** Fishing from the game data: fish, spots and the bait matcher, goals, tackle, rods, the catch log, breeding and racing, contests. */
export function FishingPage() {
  const t = useTranslations();
  const [tab, setTab] = useQueryChoice<Tab>("tab", TABS, "fish");
  const [sort, setSort] = useQueryChoice("sort", ["chapter", "name"], "chapter");
  const [dir, setDir] = useQueryChoice<SortDir>("dir", ["asc", "desc"], "asc");
  const [q, setQ] = useQueryText("q");
  const needle = q.trim().toLowerCase();

  return (
    <Gate on={["url", "state"]} className="flex flex-col gap-5">
      <StickyBar label={t("fishing.search")} value={q} onChange={setQ}>
        <Segments
          label={t("nav.fishing")}
          value={tab}
          onChange={setTab}
          options={TABS.map((v) => ({ value: v, label: t(`fishing.tab.${v}` as const) }))}
        />
        {tab === "fish" && (
          <SortChips
            value={sort}
            onChange={setSort}
            dir={dir}
            onDir={setDir}
            options={(["chapter", "name"] as const).map((v) => ({
              value: v,
              label: t(`db.sort.${v}` as const),
            }))}
          />
        )}
      </StickyBar>
      {tab === "fish" && <FishTab needle={needle} sort={sort} dir={dir} />}
      {tab === "spots" && <SpotsTab needle={needle} />}
      {tab === "goals" && <GoalsTab needle={needle} />}
      {tab === "tackle" && <TackleTab needle={needle} />}
      {tab === "rod" && <RodTab needle={needle} />}
      {tab === "log" && <CatchLogTab />}
      {tab === "breeding" && <BreedingTab needle={needle} />}
      {tab === "contests" && <ContestsTab needle={needle} />}
    </Gate>
  );
}
