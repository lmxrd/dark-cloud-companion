import { useState } from "react";
import { ChevronDownIcon, InfoIcon } from "lucide-react";
import { cn } from "cn";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTranslations } from "@/i18n";
import { chapterById } from "@/lib/gamedata/checklist/data";

/**
 * What is good to know before playing a chapter (glitches, chances that come once), if anything:
 * open on a wide screen, folded to its heading on a phone until opened.
 */
export function ChapterNotes({ chapterId }: { chapterId: string }) {
  const t = useTranslations();
  const isMobile = useIsMobile();
  const [toggled, setOpen] = useState<boolean | null>(null);
  const open = toggled ?? !isMobile;
  const notes = chapterById.get(chapterId)?.notes;
  if (!notes?.length) return null;
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      render={<section aria-label={t("chapter.goodToKnow")} />}
      className="bg-muted/40 flex flex-col gap-1 rounded-md border-2 border-dashed px-3 py-2 text-sm"
    >
      <h3 className="text-xs font-bold tracking-wider uppercase">
        <CollapsibleTrigger className="flex w-full items-center gap-2.5 text-left">
          <InfoIcon className="size-4 shrink-0" aria-hidden />
          {t("chapter.goodToKnow")} · {notes.length}
          <ChevronDownIcon
            aria-hidden
            className={cn("ml-auto size-4 shrink-0 transition-transform", open && "rotate-180")}
          />
        </CollapsibleTrigger>
      </h3>
      <CollapsibleContent>
        <ul className="flex list-disc flex-col gap-1 pl-10.5">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
