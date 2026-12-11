import { InfoIcon } from "lucide-react";
import { useTranslations } from "@/i18n";
import { chapterById } from "@/lib/gamedata/checklist/data";

/** What is good to know before playing a chapter (glitches, chances that come once), if anything. */
export function ChapterNotes({ chapterId }: { chapterId: string }) {
  const t = useTranslations();
  const notes = chapterById.get(chapterId)?.notes;
  if (!notes?.length) return null;
  return (
    <section
      aria-label={t("chapter.goodToKnow")}
      className="bg-muted/40 flex gap-2.5 rounded-md border-2 border-dashed px-3 py-2 text-sm"
    >
      <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="text-xs font-bold tracking-wider uppercase">{t("chapter.goodToKnow")}</h3>
        <ul className="flex list-disc flex-col gap-1 pl-4">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
