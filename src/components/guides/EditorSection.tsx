import { useStore } from "@nanostores/react";
import { useOwnViews } from "@/lib/state/use-own";
import { guideAt, guidePath, isPlanLike, stripBase, withBase } from "@/lib/app/base";
import { CREATE_GUIDE_PATH, CREATE_PLAN_PATH, editHref } from "@/lib/guide/edit/paths";
import type { Guide } from "@/lib/guide/types";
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
export function EditorSection({ kind: pageKind }: { kind?: "guide" | "plan" }) {
  const t = useTranslations();
  const ownGuides = useOwnViews();
  const draft = useStore($draft);
  const [savedMessage, setSavedMessage] = useState(false);

  // Its address with /edit (/guides/p/<id>/edit, /guides/g/<id>/edit; the old ?id=<id> and
  // ?edit=<id> too) opens one of the user's guides; ?draft a guide handed over (a generated plan);
  // anything else a new, empty one.
  const [opened] = useState(() => {
    const at = guideAt(stripBase(location.pathname));
    const query = new URLSearchParams(location.search);
    return at?.edit ? at.id : (query.get("id") ?? query.get("edit"));
  });
  // What is written: the page's kind (Write a plan, Write a guide), or that of the one opened; on the
  // editor's own page with ?new, chosen while nothing is written.
  const [kind, setKind] = useState(pageKind);
  const fresh = (k = kind) => (k === "plan" ? emptyPlan() : emptyGuide(""));
  // The address follows the one being edited, so that a reload opens it again.
  const showAt = (g: Guide) => {
    const to = withBase(editHref(g));
    if (location.pathname.replace(/\/+$/, "") !== to)
      history.replaceState(history.state, "", to + location.hash);
  };
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const handed = params.has("draft") ? takeHandedOverDraft() : undefined;
    const id = opened;
    const own = id ? ownGuides.find((g) => g.id === id) : undefined;
    if (handed) $draft.set({ guide: handed, persisted: false });
    else if (own) {
      $draft.set({ guide: own, persisted: true });
      setKind(isPlanLike(own) ? "plan" : "guide");
      showAt(own);
    }
    // Built-in guides are read-only: open an editable copy instead, at this address until saved.
    else if (id && builtinGuideById.has(id)) {
      $draft.set({
        guide: editableCopy(builtinGuideById.get(id)!, ownGuides),
        persisted: false,
      });
      setKind("plan");
    } else $draft.set({ guide: fresh(), persisted: false });
    // Only on first load of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!draft) return null;

  return (
    <div className="flex flex-col gap-4">
      <GuideEditor
        // One that is opened stays what it is: a plan or a guide, with no choice.
        kind={kind}
        initial={draft.guide}
        persisted={draft.persisted}
        onSave={(g) => {
          saveGuide(g);
          $draft.set({ guide: { ...g, kind: "custom" }, persisted: true });
          showAt(g);
          setSavedMessage(true);
        }}
      />
      {savedMessage && (
        <p className="text-sm" role="status">
          {t("editor.saved")}{" "}
          <a className="underline" href={withBase(guidePath(draft.guide))}>
            {t("guides.open")}
          </a>
        </p>
      )}
      {!(isBlankGuide(draft.guide) && !draft.persisted) && (
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => {
            // A new one of the same kind, at the page for writing one.
            const next = kind ?? (isPlanLike(draft.guide) ? "plan" : "guide");
            setSavedMessage(false);
            setKind(next);
            $draft.set({ guide: fresh(next), persisted: false });
            history.replaceState(
              history.state,
              "",
              withBase(next === "plan" ? CREATE_PLAN_PATH : CREATE_GUIDE_PATH),
            );
          }}
        >
          {t(
            (kind ?? (isPlanLike(draft.guide) ? "plan" : "guide")) === "plan"
              ? "editor.newPlan"
              : "editor.new",
          )}
        </Button>
      )}
    </div>
  );
}
