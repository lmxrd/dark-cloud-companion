import { useStore } from "@nanostores/react";
import { useProfile } from "@/lib/state/use-app-store";
import { guidePath, withBase } from "@/lib/app/base";
import { useEffect, useState } from "react";
import { GuideEditor } from "@/components/guide/GuideEditor";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { builtinGuideById } from "@/lib/plans/builtin";
import { $draft, takeHandedOverDraft } from "@/lib/guide/edit/draft";
import { editableCopy, isBlankGuide } from "@/lib/guide/edit/editable";
import { emptyGuide } from "@/lib/guide/edit/ops";
import { saveGuide } from "@/lib/state/store";

/**
 * Creates or edits a guide: the editor opens at once, on a new guide unless the address names one.
 * Drafts handed over by the generator open here without being saved.
 */
export function EditorSection() {
  const t = useTranslations();
  const profile = useProfile();
  const draft = useStore($draft);
  const [savedMessage, setSavedMessage] = useState(false);

  // ?edit=<id> opens one of the user's guides; ?draft a guide handed over (a generated plan);
  // anything else a new, empty guide.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const handed = params.has("draft") ? takeHandedOverDraft() : undefined;
    const id = params.get("edit");
    const own = id ? profile.guides.find((g) => g.id === id) : undefined;
    if (handed) $draft.set({ guide: handed, persisted: false });
    else if (own) $draft.set({ guide: own, persisted: true });
    // Built-in guides are read-only: open an editable copy instead.
    else if (id && builtinGuideById.has(id))
      $draft.set({
        guide: editableCopy(builtinGuideById.get(id)!, profile.guides),
        persisted: false,
      });
    else $draft.set({ guide: emptyGuide(""), persisted: false });
    // Only on first load of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!draft) return null;

  return (
    <div className="flex flex-col gap-4">
      <GuideEditor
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
            $draft.set({ guide: emptyGuide(""), persisted: false });
          }}
        >
          {t("editor.new")}
        </Button>
      )}
    </div>
  );
}
