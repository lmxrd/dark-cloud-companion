import { TriangleAlertIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { downloadText } from "@/lib/app/download";
import { dismissStorageProblem, readBackup } from "@/lib/state/store";
import { useStorageProblem } from "@/lib/state/use-app-store";

/** Explains a problem with the data stored in this browser, and how to keep it safe. */
export function StorageBanner() {
  const t = useTranslations();
  const problem = useStorageProblem();
  if (!problem) return null;

  const unreadable = problem.kind === "corrupt" || problem.kind === "partial";
  const message = unreadable && problem.backupKey === null ? "notBackedUp" : problem.kind;
  return (
    <div
      role="alert"
      className="border-destructive bg-destructive/10 mb-4 flex items-start gap-3 rounded-lg border-2 px-3 py-2.5 text-sm"
    >
      <TriangleAlertIcon className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p>{t(`storage.${message}` as const)}</p>
        <div className="flex flex-wrap gap-2">
          {problem.kind === "newer" && (
            <Button size="sm" onClick={() => location.reload()}>
              {t("storage.reload")}
            </Button>
          )}
          {unreadable && (
            <Button
              size="sm"
              onClick={() => {
                const text = readBackup(problem.backupKey);
                if (text) downloadText("georama-workshop-unreadable-backup.json", text);
              }}
            >
              {t("storage.downloadBackup")}
            </Button>
          )}
          {problem.kind === "save-failed" && (
            <Button size="sm" nativeButton={false} render={<a href={withBase("/settings")} />}>
              {t("storage.export")}
            </Button>
          )}
        </div>
      </div>
      {problem.kind !== "newer" && (
        <button
          type="button"
          aria-label={t("storage.dismiss")}
          onClick={dismissStorageProblem}
          className="text-muted-foreground hover:text-foreground shrink-0"
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}
