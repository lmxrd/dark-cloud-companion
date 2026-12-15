import { useStore } from "@nanostores/react";
import { useOwnViews } from "@/lib/state/use-own";
import { guidePath, withBase } from "@/lib/app/base";
import { useEffect, useState } from "react";
import { GuideEditor } from "@/components/guide/GuideEditor";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { builtinGuideById } from "@/lib/plans/builtin";
import { $draft, takeHandedOverDraft } from "@/lib/guide/edit/draft";
import { editableCopy, isBlankGuide } from "@/lib/guide/edit/editable";
import { emptyGuide } from "@/lib/guide/edit/ops";
import { emptyPlan } from "@/lib/guide/edit/new-plan";
import { saveGuide } from "@/lib/state/store";

/**
 * Creates or edits a guide or plan: the editor opens at once, on a new one unless the address names
 * one. `kind` is the page's (Create guide, Create plan): what a new one is, with no choice. Drafts
 * handed over by the generator open (on Create plan) without being saved.
 */
export function EditorSection({ kind }: { kind?: "guide" | "plan" }) {
  const fresh = () => (kind === "plan" ? emptyPlan() : emptyGuide(""));
  const t = useTranslations();
  const ownGuides = useOwnViews();
  const draft = useStore($draft);
  const [savedMessage, setSavedMessage] = useState(false);

  // ?id=<id> (or the old ?edit=<id>) opens one of the user's guides; ?draft a guide handed over (a
  // generated plan); anything else a new, empty guide.
  const [opened] = useState(() =>
    typeof location === "undefined"
      ? null
      : (new URLSearchParams(location.search).get("id") ??
        new URLSearchParams(location.search).get("edit")),
  );
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const handed = params.has("draft") ? takeHandedOverDraft() : undefined;
    const id = opened;
    const own = id ? ownGuides.find((g) => g.id === id) : undefined;
    if (handed) $draft.set({ guide: handed, persisted: false });
    else if (own) $draft.set({ guide: own, persisted: true });
    // Built-in guides are read-only: open an editable copy instead.
    else if (id && builtinGuideById.has(id))
      $draft.set({
        guide: editableCopy(builtinGuideById.get(id)!, ownGuides),
        persisted: false,
      });
    else $draft.set({ guide: fresh(), persisted: false });
    // Only on first load of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!draft) return null;

  return (
    <div className="flex flex-col gap-4">
      <GuideEditor
        // One that is opened stays what it is: a plan or a guide, with no choice.
        kind={kind ?? (opened ? (draft.guide.source === "plan" ? "plan" : "guide") : undefined)}
        initial={draft.guide}
        persisted={draft.persisted}
        onSave={(g) => {
          saveGuide(g);
          $draft.set({ guide: { ...g, kind: "custom" }, persisted: true });
          setSavedMessage(true);
        }}
      />
      {savedMessage && (
        <p className="text-sm" role="status">
          {t("editor.saved")}{" "}
          <a className="underline" href={withBase(guidePath(draft.guide.id))}>
            {t("guides.open")}
          </a>
        </p>
      )}
      {!(isBlankGuide(draft.guide) && !draft.persisted) && (
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => {
            setSavedMessage(false);
            $draft.set({ guide: fresh(), persisted: false });
          }}
        >
          {t(kind === "plan" ? "editor.newPlan" : "editor.new")}
        </Button>
      )}
    </div>
  );
}
