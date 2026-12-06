import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/base";
import { downloadJson } from "@/lib/download";
import { isOldCopy, NEW_MOVING_URL, OLD_MOVING_URL } from "@/lib/moved";
import {
  applyProfileImport,
  buildExport,
  readProfileImport,
  type ProfileImport,
} from "@/lib/store";
import { useAppState, useReady } from "@/lib/useAppStore";

const EXPORT_FILE = "georama-workshop-progress.json";
const linkClass = "font-semibold underline underline-offset-4";

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="bg-card flex gap-3 rounded-lg border-2 p-4">
      <span
        aria-hidden
        className="bg-accent text-accent-foreground flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold"
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-col items-start gap-2">
        <h2 className="font-semibold">{title}</h2>
        {children}
      </div>
    </li>
  );
}

/** Step 1 at the old address: every profile into one file. */
function SaveProgress() {
  const t = useTranslations();
  const state = useAppState();
  const ready = useReady();
  const [saved, setSaved] = useState(false);
  const names = Object.values(state.profiles).map((p) => p.name);
  return (
    <>
      <p>{t("moving.save.text")}</p>
      {ready && (
        <p className="text-muted-foreground">
          {t("moving.save.profiles", { names: names.join(", ") })}
        </p>
      )}
      <Button
        disabled={!ready}
        onClick={() => {
          downloadJson(EXPORT_FILE, buildExport());
          setSaved(true);
        }}
      >
        {t("moving.save.button")}
      </Button>
      {saved && <p role="status">{t("moving.save.done", { file: EXPORT_FILE })}</p>}
    </>
  );
}

/** The last step at the new address: the file's profiles into this browser. */
function LoadProgress() {
  const t = useTranslations();
  const ready = useReady();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // An import that would replace profiles waits here until the user picks replace or copy.
  const [pending, setPending] = useState<ProfileImport | null>(null);
  const finish = (imp: ProfileImport, mode: "replace" | "copy") => {
    applyProfileImport(imp, mode, (name) => t("settings.importedName", { name }));
    setPending(null);
    setMessage(t("profiles.importOk"));
    setDone(true);
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    const read = await readProfileImport(await file.text());
    if (fileRef.current) fileRef.current.value = "";
    if (typeof read === "string") setMessage(read);
    else if (read.replaces.length === 0) finish(read, "replace");
    else setPending(read);
  };
  return (
    <>
      <p>{t("moving.load.text")}</p>
      <Button disabled={!ready} onClick={() => fileRef.current?.click()}>
        {t("moving.load.button")}
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        hidden
        aria-label={t("moving.load.button")}
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      {pending && (
        <div
          role="alertdialog"
          aria-label={t("settings.importConfirmTitle")}
          className="border-destructive bg-destructive/5 flex flex-col gap-2 rounded-lg border-2 p-3"
        >
          <p>{t("settings.importConfirm", { names: pending.replaces.join(", ") })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => finish(pending, "copy")}>
              {t("settings.importAsCopies")}
            </Button>
            <Button size="sm" variant="destructive" onClick={() => finish(pending, "replace")}>
              {t("settings.importReplace")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
              {t("settings.cancel")}
            </Button>
          </div>
        </div>
      )}
      {message && (
        <p className="whitespace-pre-line" role="status">
          {message}
        </p>
      )}
      {done && (
        <a className={linkClass} href={withBase("/")}>
          {t("moving.load.dashboard")}
        </a>
      )}
    </>
  );
}

/**
 * How to bring saved progress from the old address to the new one. The copy at the old address shows
 * the steps with the saving done right there; the new address shows them with the loading.
 */
export function MovingPage() {
  const t = useTranslations();
  return (
    <div className="flex max-w-2xl flex-col gap-4 text-sm">
      <PageHeader className="mb-2" title={t("moving.title")} />
      <p>{t(isOldCopy ? "moving.old.intro" : "moving.new.intro")}</p>
      <p>{t("moving.why")}</p>
      <ol className="flex flex-col gap-3">
        <Step n={1} title={t("moving.save.title")}>
          {isOldCopy ? (
            <SaveProgress />
          ) : (
            <>
              <p>{t("moving.save.elsewhere")}</p>
              <a className={linkClass} href={OLD_MOVING_URL}>
                {t("moving.save.link")}
              </a>
            </>
          )}
        </Step>
        <Step n={2} title={t("moving.open.title")}>
          {isOldCopy ? (
            <>
              <p>{t("moving.open.text")}</p>
              <a className={linkClass} href={NEW_MOVING_URL}>
                {t("moving.open.link")}
              </a>
            </>
          ) : (
            <p>{t("moving.open.here")}</p>
          )}
        </Step>
        <Step n={3} title={t("moving.load.title")}>
          {isOldCopy ? <p>{t("moving.load.elsewhere")}</p> : <LoadProgress />}
        </Step>
        <Step n={4} title={t("moving.installed.title")}>
          <p>{t("moving.installed.text")}</p>
        </Step>
      </ol>
      {isOldCopy && <p className="text-muted-foreground">{t("moving.old.keep")}</p>}
    </div>
  );
}
