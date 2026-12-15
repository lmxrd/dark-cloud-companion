import { useProfile } from "@/lib/state/use-app-store";
import { useRef, useState } from "react";
import { downloadJson } from "@/lib/app/download";
import { useTranslations } from "@/i18n";
import type { Guide } from "@/lib/guide/types";
import type { ContentFile } from "@/lib/content/schemas";
import { allContent, collectionContent, viewContent } from "@/lib/state/content/export";
import { $profile, applyContent } from "@/lib/state/store";

export const fileSafe = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "export";

const download = (name: string, file: ContentFile) =>
  downloadJson(`georama-${fileSafe(name)}.json`, file);

/** Downloads a guide or plan as a content file (a built-in plan as the app has it). */
export async function exportGuide(g: Guide) {
  const { builtinPlanById } = await import("@/lib/plans/builtin");
  download(
    g.title,
    viewContent($profile.get(), g, (id) => builtinPlanById.get(id)),
  );
}

/** Downloads a collection with its guides and plans as a content file. */
export function exportCollection(collectionId: string, name: string) {
  const file = collectionContent($profile.get(), collectionId);
  if (file) download(name, file);
}

/**
 * Export-all and import for the user's own guides, plans and collections (content only, no
 * progress). The caller places the actions (a menu) and renders `input` and `message` somewhere on
 * the page.
 */
export function useContentTransfer() {
  const t = useTranslations();
  const profile = useProfile();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    // The validator pulls in weapon/item data, so load it only when importing.
    const { parseContentImport } = await import("@/lib/state/content/transfer");
    const parsed = parseContentImport(await file.text());
    if (!parsed.ok) setMessage(t("transfer.failed", { error: parsed.error }));
    else setMessage(t("transfer.done", { ...(await applyContent(parsed.file)) }));
    if (fileRef.current) fileRef.current.value = "";
  };

  return {
    canExport: profile.guides.length + profile.plans.length > 0,
    exportAll: () => downloadJson("georama-content.json", allContent(profile)),
    openImport: () => fileRef.current?.click(),
    input: (
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        hidden
        onChange={(e) => onImport(e.target.files?.[0])}
      />
    ),
    message: message && (
      <p className="text-sm whitespace-pre-line" role="status">
        {message}
      </p>
    ),
  };
}
