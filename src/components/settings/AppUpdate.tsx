import { RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { takeUpdateOutcome, updateAndReload, type UpdateOutcome } from "@/lib/app/pwa/sw";

/**
 * "Update and reload": fetches the newest version of the app, switches to it and reloads the page,
 * without waiting for the update prompt. After the reload it says whether there was a new version.
 */
export function AppUpdate() {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<UpdateOutcome | null>(null);
  // What the update that reloaded this page found.
  useEffect(() => setOutcome(takeUpdateOutcome()), []);

  const run = async () => {
    setBusy(true);
    setOutcome(null);
    const result = await updateAndReload();
    // Anything else reloads the page.
    if (result === "unreachable") {
      setOutcome(result);
      setBusy(false);
    }
  };

  return (
    <div className="bg-card flex flex-col gap-3 rounded-lg border-2 p-3">
      <p className="text-muted-foreground text-sm">{t("update.hint")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={run} disabled={busy}>
          <RefreshCwIcon className={busy ? "animate-spin" : undefined} />
          {t(busy ? "update.checking" : "update.now")}
        </Button>
        {outcome && (
          <p role="status" className="text-sm font-medium">
            {t(`update.outcome.${outcome}` as const)}
          </p>
        )}
      </div>
    </div>
  );
}
