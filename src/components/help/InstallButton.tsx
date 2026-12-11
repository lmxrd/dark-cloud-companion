import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { $installOffer, install, isInstalled } from "@/lib/app/pwa/install";
import { isOldCopy } from "@/lib/app/moved";
import { useHydrationSafe } from "@/lib/state/use-app-store";

/**
 * Under the Help page's install steps: an Install button where the browser offers one (Chrome and
 * Edge), or a line saying that this already is the installed app. Nothing elsewhere: the steps above
 * say how.
 */
export function InstallButton() {
  const t = useTranslations();
  const offer = useHydrationSafe($installOffer, null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => setInstalled(isInstalled()), []);
  if (isOldCopy) return null;
  if (installed) return <p className="text-muted-foreground">{t("help.install.installed")}</p>;
  if (!offer) return null;
  return (
    <Button className="w-fit" onClick={async () => setInstalled(await install())}>
      {t("help.install.button")}
    </Button>
  );
}
