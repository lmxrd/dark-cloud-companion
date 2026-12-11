import { useEffect, useState } from "react";
import { DownloadIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import {
  $installOffer,
  countView,
  dismissInstall,
  install,
  installDismissed,
  isInstalled,
  isIos,
} from "@/lib/app/pwa/install";
import { isOldCopy } from "@/lib/app/moved";
import { $updateWaiting } from "@/lib/app/pwa/sw";
import { useHydrationSafe } from "@/lib/state/use-app-store";

/**
 * On a phone or tablet, in a browser tab: a small card offering to install the app, from the second
 * page of a visit on (never on arrival). "Not now" puts it away for good. Chrome gets an Install
 * button; Safari on iPhone and iPad, which has no install offer, is told where Add to Home Screen is.
 */
export function InstallPrompt() {
  const t = useTranslations();
  const offer = useHydrationSafe($installOffer, null);
  const updating = useHydrationSafe($updateWaiting, null);
  // What only the browser knows: decided after the first render, which matches the server's.
  const [fits, setFits] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    if (isOldCopy || isInstalled() || installDismissed()) return;
    if (!matchMedia("(pointer: coarse)").matches || countView() < 2) return;
    setIos(isIos());
    setFits(true);
  }, []);

  if (!fits || updating || (!offer && !ios)) return null;
  const close = () => {
    dismissInstall();
    setFits(false);
  };
  return (
    <div
      role="region"
      aria-label={t("install.label")}
      className="bg-card shadow-sticker fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-xl border-2 px-3 py-2 md:bottom-4"
    >
      <DownloadIcon className="text-secondary size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 text-sm font-medium">
        {t(offer ? "install.prompt" : "install.promptIos")}
      </span>
      {offer ? (
        <Button size="sm" onClick={async () => (await install()) && setFits(false)}>
          {t("install.install")}
        </Button>
      ) : (
        <Button size="sm" nativeButton={false} render={<a href={withBase("/help#install")} />}>
          {t("install.how")}
        </Button>
      )}
      <button
        type="button"
        aria-label={t("install.dismiss")}
        onClick={close}
        className="text-muted-foreground hover:text-foreground shrink-0"
      >
        <XIcon className="size-4" />
      </button>
    </div>
  );
}
