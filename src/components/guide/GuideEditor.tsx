import { useEffect, useMemo, useRef, useState } from "react";
import { isWorkStep } from "@/lib/content/plan-view";
import { useOwnViews } from "@/lib/state/use-own";
import { planView } from "@/lib/content/plan-view";
import { guideView } from "@/lib/content/guide-view";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { exportGuide } from "@/components/ContentTransfer";
import { BuildStepBody } from "@/components/guide/BuildStepBody";
import { StartSpecs } from "@/components/planner/StartSpecs";
import { WeaponSelect } from "@/components/planner/WeaponSelect";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { Segments } from "@/components/db/kit";
import { GuideRail } from "@/components/guides/GuideRail";
import type { StepFilters } from "@/lib/guide/view/shown";
import { useProfile } from "@/lib/state/use-app-store";
import { allGuides } from "@/lib/plans/builtin";
import { editableCopy, isBlankGuide } from "@/lib/guide/edit/editable";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTranslations, type Translate } from "@/i18n";
import {
  chapters,
  checklist,
  sectionsOf,
  chapterLabel,
  type Section,
} from "@/lib/gamedata/checklist/data";
import { deriveBuild, startToState } from "@/lib/guide/derive";
import { stateToBuildStart } from "@/lib/planner/to-guide/from-stages";
import { emptyStep } from "@/lib/guide/edit/ops";
import { freshPlanStart } from "@/lib/guide/edit/new-plan";
import { resolveEntry } from "@/lib/guide/refs";
import {
  newId,
  type Entry,
  type Guide,
  type NoteBlock,
  type Step,
  type Substep,
} from "@/lib/guide/types";
import { getWeapon, itemAvailability, synthSources } from "@/lib/planner/inputs/sources";
import type { Stage } from "@/lib/planner/types";
import { ITEM_SETS } from "@/lib/planner/inputs/candidates";
import { loadTemplates } from "@/lib/planner/worker/client";
import type { Template } from "@/lib/planner/inputs/templates";
import { freshState } from "@/lib/weapons/mechanics";
import { num } from "@/lib/app/format";

const itemSources = synthSources.filter(
  (s) => s.ability || Object.keys(s.gains).some((k) => k !== "du"),
);

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

// ---------------- entries ----------------

function EntryRow({
  entry,
  onChange,
  onRemove,
  onMove,
  first,
  last,
}: {
  entry: Entry;
  onChange: (e: Entry) => void;
  onRemove: () => void;
  onMove: (to: number) => void;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations();
  let body;
  if (entry.kind === "text") {
    body = (
      <Input
        value={entry.text}
        maxLength={500}
        aria-label={t("editor.entries")}
        onChange={(e) => onChange({ ...entry, text: e.target.value })}
      />
    );
  } else {
    const r = resolveEntry(entry);
    const label =
      r.kind === "item"
        ? [r.item.name, ...(r.item.notes ?? []), t(`cat.${r.item.category}` as const)].join(" · ")
        : r.kind === "section"
          ? `${r.section.title} · ${t("section.moreFacts")}`
          : `${t("editor.missing")}: ${entry.ref}`;
    body = (
      <span className="flex h-9 flex-1 items-center rounded-md border px-3 text-sm">{label}</span>
    );
  }
  return (
    <div className="flex gap-1">
      {body}
      <Button
        size="sm"
        variant="outline"
        disabled={first}
        onClick={() => onMove(-1)}
        aria-label={t("editor.moveUp")}
      >
        ↑
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={last}
        onClick={() => onMove(1)}
        aria-label={t("editor.moveDown")}
      >
        ↓
      </Button>
      <Button size="sm" variant="outline" onClick={onRemove} aria-label={t("editor.remove")}>
        ×
      </Button>
    </div>
  );
}

/** A section as the editor's lists name it: a dungeon floor with its number. */
const sectionName = (s: Section, t: Translate) =>
  s.floor ? t("editor.floorName", { n: s.floor, title: s.title }) : s.title;

function AddEntries({
  chapterId,
  onAdd,
  allowText = true,
}: {
  chapterId?: string;
  onAdd: (e: Entry[]) => void;
  allowText?: boolean;
}) {
  const t = useTranslations();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const matches = useMemo(
    () =>
      needle.length < 2
        ? []
        : checklist
            .filter((i) => i.name.toLowerCase().includes(needle))
            // Items of the step's chapter first.
            .sort((a, b) => Number(b.chapterId === chapterId) - Number(a.chapterId === chapterId))
            .slice(0, 8),
    [needle, chapterId],
  );
  const lines = (s: string) =>
    s
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  return (
    <div className="flex flex-col gap-2">
      <form
        hidden={!allowText}
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const l = lines(text);
          if (l.length) onAdd(l.map((x) => ({ kind: "text", id: newId(), text: x.slice(0, 500) })));
          setText("");
        }}
      >
        <Input
          value={text}
          placeholder={t("editor.addText")}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (/\r?\n/.test(pasted)) {
              e.preventDefault();
              onAdd(
                lines(pasted).map((x) => ({ kind: "text", id: newId(), text: x.slice(0, 500) })),
              );
            }
          }}
        />
        <Button type="submit" variant="outline">
          {t("editor.add")}
        </Button>
      </form>
      <div className="flex flex-col gap-1">
        <Input
          type="search"
          value={q}
          placeholder={t("editor.searchCollectable")}
          aria-label={t("editor.addCollectable")}
          onChange={(e) => setQ(e.target.value)}
        />
        {matches.map((i) => (
          <Button
            key={i.id}
            variant="ghost"
            size="sm"
            className="justify-start"
            onClick={() => {
              onAdd([{ kind: "item", ref: i.id }]);
              setQ("");
            }}
          >
            <span className="truncate">
              {[
                i.name,
                ...(i.notes ?? []),
                t(`cat.${i.category}` as const),
                chapters.find((c) => c.id === i.chapterId)?.title,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}

/** A checklist: its entries, each editable and movable, and the ways to add more. */
function ChecklistEditor({
  entries,
  chapterId,
  legend,
  onChange,
  allowText = true,
}: {
  entries: Entry[];
  chapterId?: string;
  legend: string;
  onChange: (entries: Entry[]) => void;
  /** Checklist lines (a plan step's); a guide's note lists game things only. */
  allowText?: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-muted-foreground mb-1 text-xs">{legend}</legend>
      {entries.map((e, n) => (
        <EntryRow
          key={e.kind === "text" ? e.id : `${e.kind}:${e.ref}:${n}`}
          entry={e}
          first={n === 0}
          last={n === entries.length - 1}
          onChange={(next) => onChange(entries.map((x, m) => (m === n ? next : x)))}
          onRemove={() => onChange(entries.filter((_, m) => m !== n))}
          onMove={(d) => onChange(move(entries, n, n + d))}
        />
      ))}
      <AddEntries
        chapterId={chapterId}
        allowText={allowText}
        onAdd={(add) => onChange([...entries, ...add].slice(0, 300))}
      />
    </fieldset>
  );
}

/** A step's sub-steps: a title, notes and a checklist each, movable within the step. */
function SubstepsEditor({
  substeps,
  chapterId,
  onChange,
}: {
  substeps: Substep[];
  chapterId?: string;
  onChange: (substeps: Substep[]) => void;
}) {
  const t = useTranslations();
  const set = (n: number, sub: Substep) => onChange(substeps.map((x, m) => (m === n ? sub : x)));
  return (
    <div className="flex flex-col gap-3">
      {substeps.map((sub, n) => (
        <section
          key={sub.id}
          aria-label={t("editor.substep", { n: n + 1 })}
          className="flex flex-col gap-2 border-l-2 pl-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">{t("editor.substep", { n: n + 1 })}</span>
            <span className="flex gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={n === 0}
                onClick={() => onChange(move(substeps, n, n - 1))}
                aria-label={t("editor.moveUp")}
              >
                ↑
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={n === substeps.length - 1}
                onClick={() => onChange(move(substeps, n, n + 1))}
                aria-label={t("editor.moveDown")}
              >
                ↓
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onChange(substeps.filter((_, m) => m !== n))}
              >
                {t("editor.remove")}
              </Button>
            </span>
          </div>
          <Label className="flex flex-col items-start gap-1 text-xs">
            {t("editor.substepTitle")}
            <Input
              value={sub.title}
              maxLength={200}
              onChange={(e) => set(n, { ...sub, title: e.target.value })}
            />
          </Label>
          <Label className="flex flex-col items-start gap-1 text-xs">
            {t("editor.notes")}
            <textarea
              className="bg-background min-h-16 w-full rounded-md border px-3 py-2 text-sm"
              maxLength={20000}
              value={sub.notes}
              onChange={(e) => set(n, { ...sub, notes: e.target.value })}
            />
          </Label>
          <ChecklistEditor
            entries={sub.entries}
            chapterId={chapterId}
            legend={t("editor.entries")}
            onChange={(entries) => set(n, { ...sub, entries })}
          />
        </section>
      ))}
      <Button
        size="sm"
        variant="outline"
        className="w-fit"
        disabled={substeps.length >= 100}
        onClick={() => onChange([...substeps, { id: newId(), title: "", notes: "", entries: [] }])}
      >
        {t("editor.addSubstep")}
      </Button>
    </div>
  );
}

// ---------------- build stage ----------------

/** Adds a sphere weapon (a side weapon prepared and spectrumized onto this one) from the planner's templates. */
function SphereAdder({ spBonus, onAdd }: { spBonus: number; onAdd: (t: Template) => void }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [maxChapter, setMaxChapter] = useState(8);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setTemplates(null);
    // Writing a guide by hand: spheres from any item that can be bought.
    loadTemplates({ maxChapter, spBonus, sets: ITEM_SETS })
      .then((list) => !cancelled && setTemplates(list))
      .catch(() => !cancelled && setTemplates([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, maxChapter, spBonus]);

  const needle = q.trim().toLowerCase();
  const shown = (templates ?? [])
    .filter((x) => !needle || getWeapon(x.weaponId).name.toLowerCase().includes(needle))
    .sort((a, b) => a.abs - b.abs || a.gilda - b.gilda)
    .slice(0, 30);

  if (!open)
    return (
      <Button size="sm" variant="outline" className="w-fit" onClick={() => setOpen(true)}>
        {t("editor.addSphere")}
      </Button>
    );
  return (
    <div className="flex flex-col gap-2 rounded-md border p-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-48"
          type="search"
          placeholder={t("editor.sphereSearch")}
          aria-label={t("editor.sphereSearch")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <NativeSelect
          className="w-auto"
          value={maxChapter}
          onChange={(e) => setMaxChapter(Number(e.target.value))}
          aria-label={t("planner.chapter")}
        >
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <option key={n} value={n}>
              {t("planner.chapterOption", { n })}
            </option>
          ))}
        </NativeSelect>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {t("editor.close")}
        </Button>
      </div>
      {loading && <p className="text-muted-foreground text-xs">{t("editor.loadingSpheres")}</p>}
      <ul className="flex max-h-64 flex-col overflow-y-auto">
        {shown.map((x) => (
          <li key={x.id}>
            <Button
              variant="ghost"
              size="sm"
              className="h-auto w-full justify-start py-1 text-left whitespace-normal"
              onClick={() => onAdd(x)}
            >
              {t("editor.sphereChoice", {
                weapon: getWeapon(x.weaponId).name,
                level: x.level,
                abs: num(x.abs),
                gilda: num(x.gilda),
                chapter: t("guides.stepChapter", { n: x.chapter }),
              })}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StageEditor({
  stage,
  allowed,
  spBonus,
  onChange,
}: {
  stage: Stage;
  allowed: Set<string>;
  spBonus: number;
  onChange: (s: Stage) => void;
}) {
  const t = useTranslations();
  const items = stage.synths.map((s, i) => ({ s, i })).filter((x) => x.s.kind === "item");
  const spheres = stage.synths.filter((s) => s.kind === "sphere").length;
  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="flex flex-col items-start gap-1 text-xs">
          {t("editor.stageWeapon")}
          <WeaponSelect
            value={stage.weaponId}
            ids={allowed}
            onChange={(id) => onChange({ ...stage, weaponId: id })}
          />
        </Label>
        <Label className="flex flex-col items-start gap-1 text-xs">
          {t("editor.stageLevel")}
          <Input
            type="number"
            min={0}
            max={99}
            value={stage.levelTo}
            onChange={(e) =>
              onChange({
                ...stage,
                levelTo: Math.min(99, Math.max(0, Math.floor(Number(e.target.value) || 0))),
              })
            }
          />
        </Label>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{t("editor.stageItems")}</span>
        {items.map(({ s, i }) =>
          s.kind === "item" ? (
            <div key={i} className="flex gap-1">
              <NativeSelect
                value={s.name}
                aria-label={t("editor.itemName")}
                onChange={(e) =>
                  onChange({
                    ...stage,
                    synths: stage.synths.map((x, n) =>
                      n === i ? { ...s, name: e.target.value } : x,
                    ),
                  })
                }
              >
                {itemSources.map((it) => (
                  <option key={it.name} value={it.name}>
                    {it.name}
                    {itemAvailability(it.name).kind === "found" ? ` (${t("items.foundOnly")})` : ""}
                  </option>
                ))}
              </NativeSelect>
              <Input
                className="w-24"
                type="number"
                min={1}
                value={s.count}
                aria-label={t("editor.itemCount")}
                onChange={(e) =>
                  onChange({
                    ...stage,
                    synths: stage.synths.map((x, n) =>
                      n === i
                        ? { ...s, count: Math.max(1, Math.floor(Number(e.target.value) || 1)) }
                        : x,
                    ),
                  })
                }
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange({ ...stage, synths: stage.synths.filter((_, n) => n !== i) })
                }
                aria-label={t("editor.remove")}
              >
                ×
              </Button>
            </div>
          ) : null,
        )}
        <Button
          size="sm"
          variant="outline"
          className="w-fit"
          onClick={() =>
            onChange({
              ...stage,
              synths: [...stage.synths, { kind: "item", name: itemSources[0].name, count: 1 }],
            })
          }
        >
          {t("editor.addItem")}
        </Button>
      </div>
      {spheres > 0 && (
        <p className="text-muted-foreground flex items-center gap-2 text-xs">
          {t("editor.spheres", { n: spheres })}
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              onChange({ ...stage, synths: stage.synths.filter((s) => s.kind !== "sphere") })
            }
          >
            {t("editor.removeSpheres")}
          </Button>
        </p>
      )}
      <SphereAdder
        spBonus={spBonus}
        onAdd={(tpl) =>
          onChange({ ...stage, synths: [...stage.synths, { kind: "sphere", recipe: tpl.recipe }] })
        }
      />
    </div>
  );
}

// ---------------- the editor ----------------

interface Props {
  initial: Guide;
  /** What is written, when the page says (Create guide, Create plan): no choice between them. */
  kind?: "guide" | "plan";
  /** True when the guide already exists in the profile (affects the "unsaved" hint only). */
  persisted: boolean;
  onSave: (g: Guide) => void;
}

/**
 * A note's blocks after its text, each removable, and a "+" that adds one of a kind: more text,
 * or a code block in a fixed-width font.
 */
function BlocksEditor({
  blocks,
  onChange,
}: {
  blocks: NoteBlock[];
  onChange: (blocks: NoteBlock[]) => void;
}) {
  const t = useTranslations();
  const set = (i: number, b: NoteBlock) => onChange(blocks.map((x, n) => (n === i ? b : x)));
  return (
    <div className="flex flex-col gap-2">
      {blocks.map((b, i) => (
        <div key={i} className="flex items-start gap-2">
          <Label className="flex min-w-0 flex-1 flex-col items-start gap-1 text-xs">
            {t(b.kind === "code" ? "editor.block.code" : "editor.block.text")}
            <textarea
              className={cn(
                "bg-background min-h-20 w-full rounded-md border px-3 py-2",
                b.kind === "code" ? "font-mono text-xs whitespace-pre [tab-size:8]" : "text-sm",
              )}
              spellCheck={b.kind !== "code"}
              wrap={b.kind === "code" ? "off" : "soft"}
              maxLength={20000}
              value={b.text}
              onChange={(e) => set(i, { ...b, text: e.target.value })}
            />
          </Label>
          <Button
            variant="ghost"
            size="icon-sm"
            className="mt-5"
            aria-label={t("editor.block.remove")}
            onClick={() => onChange(blocks.filter((_, n) => n !== i))}
          >
            <XIcon />
          </Button>
        </div>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="sm" className="w-fit" />}
          aria-label={t("editor.block.add")}
        >
          <PlusIcon />
          {t("editor.block.add")}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={() => onChange([...blocks, { kind: "text", text: "" }])}>
            {t("editor.block.text")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onChange([...blocks, { kind: "code", text: "" }])}>
            {t("editor.block.code")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** The draft on the guide page's rail, with the story by default: how Tracking will show it. */
function EditorPreview({ guide }: { guide: Guide }) {
  const profile = useProfile();
  const [needle, setNeedle] = useState("");
  const [story, setStory] = useState(true);
  const filters: StepFilters = {
    hideDone: false,
    hidePostgame: profile.view.hidePostgame,
    hideMedalOnly: false,
    showFacts: profile.view.showFacts,
    needle: needle.trim().toLowerCase(),
  };
  return (
    <GuideRail
      guide={guide}
      filters={filters}
      needle={needle}
      onNeedle={setNeedle}
      story={story}
      onStory={setStory}
      current={guide.steps[0]?.chapterId}
    />
  );
}

export function GuideEditor({ initial, persisted, onSave, kind: fixedKind }: Props) {
  const t = useTranslations();
  const [draft, setDraft] = useState<Guide>(initial);
  const [saved, setSaved] = useState(persisted);
  // A guide's notes as they will read once followed, beside the story (`EditorPreview`).
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    setDraft(initial);
    setSaved(persisted);
  }, [initial, persisted]);
  const update = (patch: Partial<Guide>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSaved(false);
  };
  const setStep = (i: number, s: Step) =>
    update({ steps: draft.steps.map((x, n) => (n === i ? s : x)) });
  // Only the build and the steps matter: typing a title or notes doesn't re-derive the build.
  const { id, kind, build, steps } = draft;
  const derived = useMemo(
    () => deriveBuild({ id, kind, title: "", build, steps }),
    [id, kind, build, steps],
  );

  // A plan (a start weapon and its work) or a guide (notes on the story): one editor, two modes.
  const isPlan = draft.source === "plan" || !!draft.build || draft.steps.some(isWorkStep);
  // A plan starts on a fresh Battle Wrench; while that start is untouched and nothing else is
  // written, the draft is still blank and can turn back into a guide.
  const freshStart = freshPlanStart;
  const blank = isBlankGuide(
    draft.build && JSON.stringify(draft.build) === JSON.stringify(freshStart())
      ? { ...draft, build: undefined }
      : draft,
  );
  const chooseMode = (plan: boolean) => {
    if (plan) {
      update({
        source: "plan",
        build: freshStart(),
        steps: draft.steps.filter(isWorkStep),
      });
    } else {
      const { build: _b, ...rest } = draft;
      setDraft({ ...rest, source: "guide", steps: draft.steps.filter((x) => !isWorkStep(x)) });
      setSaved(false);
    }
  };

  // The weapon the build is on after a step: its own weapon, or a build-up step's target.
  const weaponAfter = (s: Step) => s.buildUp?.weaponId ?? s.build?.weaponId;
  const lastBuildWeapon =
    draft.steps.map(weaponAfter).filter(Boolean).at(-1) ?? draft.build?.weaponId;
  // Which weapons a work step may use: the weapon in hand (after a build-up step, its target), or,
  // as in guides from before build-up steps, a build-up target of it (an implied build-up).
  const allowedFor = (stepIndex: number): Set<string> => {
    const prev = draft.steps.slice(0, stepIndex).findLast((s) => s.build || s.buildUp);
    if (!prev) return new Set(draft.build ? [draft.build.weaponId] : []);
    if (prev.buildUp) return new Set([prev.buildUp.weaponId]);
    const w = prev.build!.weaponId;
    return new Set([w, ...getWeapon(w).buildsUpTo]);
  };
  /** Which weapons a build-up step may build into: the targets of the weapon in hand before it. */
  const targetsFor = (stepIndex: number): Set<string> => {
    const prev = draft.steps.slice(0, stepIndex).findLast((s) => s.build || s.buildUp);
    const w = prev ? weaponAfter(prev) : draft.build?.weaponId;
    return new Set(w ? getWeapon(w).buildsUpTo : []);
  };

  // Import replaces what is in the editor with a copy of an existing guide or a guide file (as
  // Download or a guide's Export writes it): its title, description, build and steps. The guide being
  // edited stays this one. Anything already written is only replaced once confirmed.
  const own = useOwnViews();
  const fileRef = useRef<HTMLInputElement>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickedId, setPickedId] = useState("");
  const replaceWith = (g: Guide): boolean => {
    if (!isBlankGuide(draft) && !confirm(t("editor.replaceConfirm", { title: g.title })))
      return false;
    setDraft({
      ...draft,
      title: g.title,
      description: g.description,
      build: g.build,
      steps: g.steps,
    });
    setSaved(false);
    return true;
  };
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    // The validator pulls in weapon/item data, so load it only when importing.
    const { parseContentImport } = await import("@/lib/state/content/transfer");
    const parsed = parseContentImport(await file.text());
    if (fileRef.current) fileRef.current.value = "";
    if (!parsed.ok) return setImportMessage(t("transfer.failed", { error: parsed.error }));
    // The first plan in the file, else its first guide.
    const all = [
      ...(parsed.file.plans ?? []).map((p) => planView(p)),
      ...(parsed.file.guides ?? []).map((x) => guideView(x)),
    ];
    const [g, ...more] = all;
    if (!g) return setImportMessage(t("editor.importEmpty"));
    if (!replaceWith(g)) return;
    setImportMessage(
      t(more.length ? "editor.importedFirst" : "editor.imported", {
        title: g.title,
        n: more.length + 1,
      }),
    );
  };
  const importGuide = () => {
    const g = allGuides(own).find((x) => x.id === pickedId);
    if (!g || !replaceWith(editableCopy(g, own))) return;
    setPicking(false);
    setPickedId("");
    setImportMessage(t("editor.imported", { title: g.title }));
  };

  const addBuild = () => {
    const w = getWeapon("battle-wrench");
    update({ build: stateToBuildStart(freshState(w), 1) });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3">
        <div className="flex items-end gap-2">
          <Label className="flex flex-1 flex-col items-start gap-1">
            {t(isPlan ? "editor.planTitle" : "editor.title")}
            <Input
              value={draft.title}
              maxLength={200}
              placeholder={t(isPlan ? "editor.planTitlePlaceholder" : "editor.titlePlaceholder")}
              className="text-base font-medium"
              onChange={(e) => update({ title: e.target.value })}
            />
          </Label>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              {t("editor.import")}
              <ChevronDownIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => setPicking(true)}>
                {t("editor.importGuide")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => fileRef.current?.click()}>
                {t("editor.importFile")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            aria-label={t("editor.importFile")}
            onChange={(e) => importFile(e.target.files?.[0])}
          />
        </div>
        {picking && (
          <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
            <Label className="flex min-w-0 flex-1 flex-col items-start gap-1 text-sm">
              {t("editor.importGuide")}
              <NativeSelect value={pickedId} onChange={(e) => setPickedId(e.target.value)}>
                <option value="">{t("editor.pickGuide")}</option>
                {allGuides(own).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </NativeSelect>
            </Label>
            <Button disabled={!pickedId} onClick={importGuide}>
              {t("editor.importAction")}
            </Button>
            <Button variant="ghost" onClick={() => setPicking(false)}>
              {t("editor.cancel")}
            </Button>
            <p className="text-muted-foreground w-full text-xs">{t("editor.importHint")}</p>
          </div>
        )}
        {importMessage && (
          <p className="text-sm whitespace-pre-line" role="status">
            {importMessage}
          </p>
        )}
        <Label className="flex flex-col items-start gap-1">
          {t("editor.description")}
          <Input
            value={draft.description ?? ""}
            maxLength={2000}
            onChange={(e) => update({ description: e.target.value || undefined })}
          />
        </Label>
        <Label className="flex flex-col items-start gap-1">
          {t("editor.author")}
          <Input
            value={draft.author ?? ""}
            maxLength={200}
            onChange={(e) => update({ author: e.target.value || undefined })}
          />
        </Label>
      </div>

      {!fixedKind && (
        <section
          className="flex flex-col gap-2 rounded-md border p-3"
          aria-label={t("editor.kind")}
        >
          <h3 className="font-medium">{t("editor.kind")}</h3>
          {blank ? (
            <div className="flex flex-wrap gap-2" role="group">
              <Button variant={isPlan ? "outline" : "default"} onClick={() => chooseMode(false)}>
                {t("editor.kind.guide")}
              </Button>
              <Button variant={isPlan ? "default" : "outline"} onClick={() => chooseMode(true)}>
                {t("editor.kind.plan")}
              </Button>
            </div>
          ) : (
            <p className="text-sm font-semibold">
              {t(isPlan ? "editor.kind.plan" : "editor.kind.guide")}
            </p>
          )}
          <p className="text-muted-foreground text-sm">
            {t(isPlan ? "editor.kind.planHint" : "editor.kind.guideHint")}
          </p>
        </section>
      )}

      {isPlan && (
        <section className="flex flex-col gap-3 rounded-md border p-3">
          <div className="flex flex-col gap-1">
            <h3 className="font-medium">{t("editor.build")}</h3>
            <p className="text-muted-foreground text-sm">{t("editor.buildHint")}</p>
          </div>
          {!draft.build ? (
            <Button variant="outline" className="w-fit" onClick={addBuild}>
              {t("editor.addBuild")}
            </Button>
          ) : (
            <>
              <Label className="flex flex-col items-start gap-1 text-sm">
                {t("editor.startWeapon")}
                <WeaponSelect
                  value={draft.build.weaponId}
                  onChange={(id) =>
                    update({
                      build: stateToBuildStart(
                        freshState(getWeapon(id)),
                        draft.build!.spBonus,
                        draft.build!.acquire,
                      ),
                    })
                  }
                />
              </Label>
              <StartSpecs
                state={startToState(draft.build)}
                onChange={(s) =>
                  update({
                    build: stateToBuildStart(s, draft.build!.spBonus, draft.build!.acquire),
                  })
                }
              />
              <Label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={draft.build.spBonus === 1}
                  onCheckedChange={(on) =>
                    update({ build: { ...draft.build!, spBonus: on ? 1 : 0 } })
                  }
                />
                {t("editor.spBonus")}
              </Label>
              <Button
                variant="outline"
                className="w-fit"
                onClick={() => {
                  if (!confirm(t("editor.removeBuildConfirm"))) return;
                  const { build: _b, ...rest } = draft;
                  setDraft({
                    ...rest,
                    source: "guide",
                    steps: draft.steps.filter((s) => !isWorkStep(s)),
                  });
                  setSaved(false);
                }}
              >
                {t("editor.removeBuild")}
              </Button>
            </>
          )}
        </section>
      )}

      {!isPlan && (
        <Segments
          label={t("editor.mode")}
          value={preview ? "preview" : "edit"}
          onChange={(v) => setPreview(v === "preview")}
          options={[
            { value: "edit", label: t("editor.mode.edit") },
            { value: "preview", label: t("editor.mode.preview") },
          ]}
        />
      )}

      {!isPlan && preview && <EditorPreview guide={draft} />}

      {!(preview && !isPlan) &&
        draft.steps.map((s, i) => {
          const sections = s.chapterId ? sectionsOf(s.chapterId) : [];
          return (
            <Card key={s.id} size="sm">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                  <span>{t(isPlan ? "editor.step" : "editor.note", { n: i + 1 })}</span>
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={i === 0}
                      onClick={() => update({ steps: move(draft.steps, i, i - 1) })}
                      aria-label={t("editor.moveUp")}
                    >
                      ↑
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={i === draft.steps.length - 1}
                      onClick={() => update({ steps: move(draft.steps, i, i + 1) })}
                      aria-label={t("editor.moveDown")}
                    >
                      ↓
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => update({ steps: draft.steps.filter((_, n) => n !== i) })}
                    >
                      {t("editor.remove")}
                    </Button>
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Label className="flex flex-col items-start gap-1 text-xs">
                    {t("editor.chapter")}
                    <NativeSelect
                      value={s.chapterId ?? ""}
                      onChange={(e) =>
                        setStep(i, {
                          ...s,
                          chapterId: e.target.value || undefined,
                          sectionId: undefined,
                        })
                      }
                    >
                      <option value="">{t("editor.anyChapter")}</option>
                      {chapters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {chapterLabel(c)}
                        </option>
                      ))}
                    </NativeSelect>
                  </Label>
                  <Label className="flex flex-col items-start gap-1 text-xs">
                    {t("editor.section")}
                    <NativeSelect
                      value={s.sectionId ?? ""}
                      disabled={!s.chapterId}
                      onChange={(e) => setStep(i, { ...s, sectionId: e.target.value || undefined })}
                    >
                      <option value="">{t("editor.noSection")}</option>
                      {sections.map((x) => (
                        <option key={x.id} value={x.id}>
                          {sectionName(x, t)}
                        </option>
                      ))}
                    </NativeSelect>
                  </Label>
                  {!isPlan && s.sectionId && (
                    <Label className="flex flex-col items-start gap-1 text-xs">
                      {t("editor.place")}
                      <NativeSelect
                        value={s.onSection ? "on" : s.beforeSection ? "before" : "after"}
                        onChange={(e) => {
                          const { onSection: _o, beforeSection: _b, ...rest } = s;
                          const v = e.target.value;
                          setStep(
                            i,
                            v === "on"
                              ? { ...rest, onSection: true }
                              : v === "before"
                                ? { ...rest, beforeSection: true }
                                : rest,
                          );
                        }}
                      >
                        <option value="before">{t("editor.place.before")}</option>
                        <option value="on">{t("editor.place.on")}</option>
                        <option value="after">{t("editor.place.after")}</option>
                      </NativeSelect>
                    </Label>
                  )}
                  {!isPlan && (
                    <Label className="flex items-center gap-2 text-xs">
                      <Checkbox
                        checked={s.ownTick ?? true}
                        onCheckedChange={(on) => setStep(i, { ...s, ownTick: !!on })}
                      />
                      {t("editor.tickable")}
                    </Label>
                  )}
                </div>
                <Label className="flex flex-col items-start gap-1 text-xs">
                  {t("editor.stepTitle")}
                  <Input
                    value={s.title}
                    maxLength={200}
                    onChange={(e) => setStep(i, { ...s, title: e.target.value })}
                  />
                </Label>
                <Label className="flex flex-col items-start gap-1 text-xs">
                  {t("editor.notes")}
                  <textarea
                    className="bg-background min-h-20 w-full rounded-md border px-3 py-2 text-sm"
                    maxLength={20000}
                    value={s.notes}
                    onChange={(e) => setStep(i, { ...s, notes: e.target.value })}
                  />
                </Label>
                {!isPlan && (
                  <BlocksEditor
                    blocks={s.blocks ?? []}
                    onChange={(blocks) => {
                      const { blocks: _b, ...rest } = s;
                      setStep(i, blocks.length ? { ...rest, blocks } : rest);
                    }}
                  />
                )}
                {s.build && (
                  <>
                    <StageEditor
                      stage={s.build}
                      allowed={allowedFor(i)}
                      spBonus={draft.build?.spBonus ?? 1}
                      onChange={(stage) => setStep(i, { ...s, build: stage })}
                    />
                    <BuildStepBody step={s} derived={derived.steps.get(s.id)} />
                  </>
                )}
                {s.buildUp && (
                  <>
                    <Label className="flex flex-col items-start gap-1 text-xs">
                      {t("editor.buildUpTo")}
                      <WeaponSelect
                        value={s.buildUp.weaponId}
                        ids={new Set([s.buildUp.weaponId, ...targetsFor(i)])}
                        onChange={(id) => setStep(i, { ...s, buildUp: { weaponId: id } })}
                      />
                    </Label>
                    <BuildStepBody step={s} derived={derived.steps.get(s.id)} />
                  </>
                )}
                <ChecklistEditor
                  entries={s.entries}
                  chapterId={s.chapterId}
                  legend={t(isPlan ? "editor.entries" : "editor.refs")}
                  allowText={isPlan || s.entries.some((e) => e.kind === "text")}
                  onChange={(entries) => setStep(i, { ...s, entries })}
                />
                {/* Older guides' sub-steps: shown while they have any (saved, each is a note). */}
                {!!s.substeps?.length && (
                  <SubstepsEditor
                    substeps={s.substeps}
                    chapterId={s.chapterId}
                    onChange={(substeps) =>
                      setStep(i, { ...s, substeps: substeps.length ? substeps : undefined })
                    }
                  />
                )}
              </CardContent>
            </Card>
          );
        })}

      {derived.errors.length > 0 && (
        <ul className="text-destructive list-disc pl-5 text-sm">
          {derived.errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isPlan && !preview && (
          <Button
            variant="outline"
            onClick={() =>
              update({ steps: [...draft.steps, emptyStep(draft.steps.at(-1)?.chapterId)] })
            }
          >
            {t("editor.addNote")}
          </Button>
        )}
        {draft.build && (
          <Button
            variant="outline"
            onClick={() => {
              // Work on the weapon in hand (after a build-up step, its target).
              const weaponId = lastBuildWeapon ?? draft.build!.weaponId;
              const stage: Stage = { weaponId, levelTo: 0, synths: [] };
              const step: Step = {
                ...emptyStep(draft.steps.at(-1)?.chapterId),
                title: getWeapon(weaponId).name,
                build: stage,
              };
              update({ steps: [...draft.steps, step] });
            }}
          >
            {t("editor.addBuildStep")}
          </Button>
        )}
        {draft.build && lastBuildWeapon && getWeapon(lastBuildWeapon).buildsUpTo.length > 0 && (
          <Button
            variant="outline"
            onClick={() => {
              const from = lastBuildWeapon;
              const to = getWeapon(from).buildsUpTo[0];
              const step: Step = {
                ...emptyStep(draft.steps.at(-1)?.chapterId),
                title: `${getWeapon(from).name} → ${getWeapon(to).name}`,
                buildUp: { weaponId: to },
              };
              update({ steps: [...draft.steps, step] });
            }}
          >
            {t("editor.addBuildUpStep")}
          </Button>
        )}
        <Button
          onClick={() => {
            // A new note can be ticked off unless it is unticked here.
            onSave(
              isPlan
                ? draft
                : {
                    ...draft,
                    steps: draft.steps.map((x) => ({ ...x, ownTick: x.ownTick ?? true })),
                  },
            );
            setSaved(true);
          }}
          disabled={!draft.title.trim() || (isPlan && !draft.steps.some(isWorkStep))}
        >
          {t(isPlan ? "editor.savePlan" : "editor.save")}
        </Button>
        <Button
          variant="outline"
          onClick={() => void exportGuide(draft)}
          disabled={!draft.title.trim()}
        >
          {t("editor.download")}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setDraft(initial);
            setSaved(persisted);
          }}
          disabled={saved}
        >
          {t("editor.discard")}
        </Button>
        {!saved && <span className="text-muted-foreground text-xs">{t("editor.unsaved")}</span>}
      </div>
    </div>
  );
}
