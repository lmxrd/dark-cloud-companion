import { useState, type FormEvent, type ReactNode } from "react";
import { Trash2Icon } from "lucide-react";
import { useTranslations } from "@/i18n";
import { downloadText } from "@/lib/app/download";
import { fishing } from "@/lib/gamedata/fishing";
import { newId } from "@/lib/guide/ids";
import { catchesToCsv } from "@/lib/minigames/catch-log";
import { fishOf, spotKey, spotOf } from "@/lib/minigames/fishing";
import { statsOf } from "@/lib/minigames/fishing-rods";
import { ROD_KINDS, type RodKind } from "@/lib/state/profiles";
import { addCatch, removeCatch } from "@/lib/state/store";
import { useProfile } from "@/lib/state/use-app-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Detail, nameOf, Row, Section } from "../kit";
import { FishRef, spotName } from "./parts";

const byName = [...fishing.fish].sort((a, b) => a.name.localeCompare(b.name));
/** The tackle each rod takes: baits on the Bait Rod, lures on the Lure Rod. */
const tackleFor = (rod: RodKind) =>
  fishing.tackle.filter((x) => x.type === rod).map((x) => x.itemId);

/** A form to log a catch as the catch screen shows it, the log, and the log as a CSV file. */
export function CatchLogTab() {
  const t = useTranslations();
  const profile = useProfile();
  const catches = profile.fishing?.catches ?? [];
  const [fishId, setFish] = useState("nonky");
  const [rod, setRod] = useState<RodKind>("bait");
  const [tackleId, setTackle] = useState("");
  const [spot, setSpot] = useState("");
  const [cm, setCm] = useState("");
  const [fp, setFp] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const spots = [...new Set((fishOf(fishId)?.habitats ?? []).map(spotKey))];

  const log = (e: FormEvent) => {
    e.preventDefault();
    const centimeters = Number(cm);
    const points = Number(fp);
    if (!cm || !(centimeters > 0)) return setError(t("fishing.log.badLength"));
    if (fp === "" || !Number.isInteger(points) || points < 0)
      return setError(t("fishing.log.badFp"));
    addCatch({
      id: newId(),
      at: Date.now(),
      fishId,
      centimeters,
      fp: points,
      rod,
      ...(tackleId ? { tackleId } : {}),
      ...(spot ? { spot } : {}),
      stats: statsOf(rod, profile.fishing?.rods[rod]),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
    // The fish, rod, bait and spot stay for the next catch.
    setCm("");
    setFp("");
    setNotes("");
    setError("");
  };

  return (
    <>
      <p className="text-muted-foreground text-sm">{t("fishing.log.intro")}</p>
      <form onSubmit={log} className="bg-card flex flex-col gap-3 rounded-lg border-2 p-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("fishing.log.fish")}>
            <NativeSelect
              value={fishId}
              onChange={(e) => {
                setFish(e.target.value);
                setSpot("");
              }}
            >
              {byName.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t("fishing.log.length")}>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={cm}
              onChange={(e) => {
                setCm(e.target.value);
                setError("");
              }}
            />
          </Field>
          <Field label={t("fishing.log.fp")}>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              value={fp}
              onChange={(e) => {
                setFp(e.target.value);
                setError("");
              }}
            />
          </Field>
          <Field label={t("fishing.log.rod")}>
            <NativeSelect
              value={rod}
              onChange={(e) => {
                setRod(e.target.value as RodKind);
                setTackle("");
              }}
            >
              {ROD_KINDS.map((r) => (
                <option key={r} value={r}>
                  {t(`fishing.rods.${r}` as const)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t(rod === "bait" ? "fishing.log.bait" : "fishing.log.lure")}>
            <NativeSelect value={tackleId} onChange={(e) => setTackle(e.target.value)}>
              <option value="">{t("fishing.log.notNoted")}</option>
              {tackleFor(rod).map((id) => (
                <option key={id} value={id}>
                  {nameOf("items", id)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t("fishing.log.spot")}>
            <NativeSelect value={spot} onChange={(e) => setSpot(e.target.value)}>
              <option value="">{t("fishing.log.notNoted")}</option>
              {spots.map((key) => (
                <option key={key} value={key}>
                  {spotName(spotOf(key)!)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label={t("fishing.log.notes")}>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">{t("fishing.log.add")}</Button>
          <Detail>{t("fishing.log.statsNote")}</Detail>
          {error && (
            <span role="alert" className="text-destructive text-sm">
              {error}
            </span>
          )}
        </div>
      </form>
      <Section
        title={t("fishing.log.title")}
        meta={
          catches.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadText(`fishing-${profile.name}.csv`, catchesToCsv(catches), "text/csv")
              }
            >
              {t("fishing.log.export")}
            </Button>
          )
        }
      >
        {catches.length ? (
          [...catches].reverse().map((c) => (
            <Row
              key={c.id}
              title={
                <span className="flex flex-wrap items-baseline gap-2">
                  <FishRef id={c.fishId} />
                  <span className="tabular-nums">
                    {t("fishing.log.caught", { cm: c.centimeters, fp: c.fp })}
                  </span>
                </span>
              }
              aside={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("fishing.log.remove", { fish: nameOf("fish", c.fishId) })}
                  onClick={() => removeCatch(c.id)}
                >
                  <Trash2Icon />
                </Button>
              }
            >
              <Detail>
                {[
                  t(`fishing.rods.${c.rod}` as const),
                  c.tackleId && nameOf("items", c.tackleId),
                  c.spot && spotOf(c.spot) && spotName(spotOf(c.spot)!),
                  new Date(c.at).toLocaleDateString("en"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Detail>
              {c.notes && <Detail>{c.notes}</Detail>}
            </Row>
          ))
        ) : (
          <li className="px-3 py-2">
            <Detail>{t("fishing.log.empty")}</Detail>
          </li>
        )}
      </Section>
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold">
      {label}
      {children}
    </label>
  );
}
