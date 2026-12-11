import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/PageHeader";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/site/base";
import { downloadJson } from "@/lib/site/download";
import {
  asMoveMessage,
  isOldCopy,
  NEW_MOVING_URL,
  NEW_ORIGIN,
  OLD_MOVING_URL,
  OLD_ORIGIN,
  type MoveMessage,
} from "@/lib/site/moved";
import {
  applyArrival,
  buildExport,
  readProfileImport,
  type ProfileImport,
} from "@/lib/state/store";
import { useAppState, useReady } from "@/lib/state/use-app-store";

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
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <h2 className="font-semibold">{title}</h2>
        {children}
      </div>
    </li>
  );
}

type SendStatus = "idle" | "waiting" | "sent" | "done" | "blocked";

/**
 * The old address's side: the profiles to bring, and handing them to the moving page at the new
 * address. That page is opened from here, says when it is ready and gets the export in answer; both
 * sides name the other's origin, so no other site can read or send it.
 */
function Send() {
  const t = useTranslations();
  const state = useAppState();
  const ready = useReady();
  const profiles = Object.values(state.profiles);
  // Every profile comes along unless it is unticked.
  const [left, setLeft] = useState<string[]>([]);
  const chosen = profiles.filter((p) => !left.includes(p.id)).map((p) => p.id);
  const [status, setStatus] = useState<SendStatus>("idle");
  const [saved, setSaved] = useState(false);
  const target = useRef<Window | null>(null);
  const sending = useRef<string[]>([]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== NEW_ORIGIN || !target.current || e.source !== target.current) return;
      const message = asMoveMessage(e.data);
      if (message?.type === "gw:ready") {
        const answer: MoveMessage = { type: "gw:progress", file: buildExport(sending.current) };
        target.current.postMessage(answer, NEW_ORIGIN);
        setStatus("sent");
      } else if (message?.type === "gw:received") setStatus("done");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const send = () => {
    sending.current = chosen;
    // Not "noopener": the page that opens has to be able to answer this one.
    target.current = window.open(NEW_MOVING_URL, "_blank");
    setStatus(target.current ? "waiting" : "blocked");
  };

  return (
    <>
      <Step n={1} title={t("moving.choose.title")}>
        <p>{t("moving.choose.text")}</p>
        {ready && (
          <ul className="flex w-full flex-col gap-2">
            {profiles.map((p) => (
              <li key={p.id}>
                <label className="flex items-start gap-3">
                  <Checkbox
                    className="mt-0.5"
                    checked={!left.includes(p.id)}
                    onCheckedChange={(on) =>
                      setLeft((ids) => (on ? ids.filter((id) => id !== p.id) : [...ids, p.id]))
                    }
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted-foreground text-xs">
                      {t("moving.choose.profile", {
                        ticks: Object.keys(p.checks).length,
                        guides: p.guides.length,
                      })}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {ready && !chosen.length && <p role="status">{t("moving.choose.none")}</p>}
      </Step>
      <Step n={2} title={t("moving.send.title")}>
        <p>{t("moving.send.text")}</p>
        <Button disabled={!ready || !chosen.length} onClick={send}>
          {t("moving.send.button")}
        </Button>
        {status !== "idle" && <p role="status">{t(`moving.send.${status}` as const)}</p>}
        <h3 className="pt-2 font-semibold">{t("moving.file.title")}</h3>
        <p>{t("moving.file.old")}</p>
        <Button
          variant="outline"
          disabled={!ready || !chosen.length}
          onClick={() => {
            downloadJson(EXPORT_FILE, buildExport(chosen));
            setSaved(true);
          }}
        >
          {t("moving.file.save")}
        </Button>
        {saved && <p role="status">{t("moving.file.saved", { file: EXPORT_FILE })}</p>}
      </Step>
    </>
  );
}

/**
 * The new address's side: profiles arrive from the old address's moving page when that page opened
 * this one, or from a file. Either way they are checked like any profile import, and nothing is
 * added before the person here says so.
 */
function Receive() {
  const t = useTranslations();
  const ready = useReady();
  const fileRef = useRef<HTMLInputElement>(null);
  const opener = useRef<Window | null>(null);
  const [arrival, setArrival] = useState<ProfileImport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const offer = (read: string | ProfileImport) => {
    setDone(false);
    if (typeof read === "string") {
      setArrival(null);
      setMessage(read);
    } else {
      setMessage(null);
      setArrival(read);
    }
  };

  // The saved profiles have to be known first: an arrival is compared with them.
  useEffect(() => {
    if (!ready) return;
    const from = window.opener as Window | null;
    if (!from) return;
    opener.current = from;
    const onMessage = async (e: MessageEvent) => {
      if (e.origin !== OLD_ORIGIN || e.source !== from) return;
      const got = asMoveMessage(e.data);
      if (got?.type === "gw:progress") offer(await readProfileImport(JSON.stringify(got.file)));
    };
    window.addEventListener("message", onMessage);
    const hello: MoveMessage = { type: "gw:ready" };
    // Only a page at the old address gets this; anyone else who opened this page hears nothing.
    from.postMessage(hello, OLD_ORIGIN);
    return () => window.removeEventListener("message", onMessage);
  }, [ready]);

  const take = (imp: ProfileImport, mode: "replace" | "copy") => {
    applyArrival(imp, mode, (name) => t("settings.importedName", { name }));
    setArrival(null);
    setMessage(t("profiles.importOk"));
    setDone(true);
    const thanks: MoveMessage = { type: "gw:received" };
    opener.current?.postMessage(thanks, OLD_ORIGIN);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const read = await readProfileImport(await file.text());
    if (fileRef.current) fileRef.current.value = "";
    offer(read);
  };

  return (
    <>
      {(arrival || done) && (
        <section
          aria-labelledby="arrived"
          className="bg-card border-primary flex flex-col items-start gap-2 rounded-lg border-2 p-4"
        >
          <h2 id="arrived" className="font-semibold">
            {t("moving.arrived.title")}
          </h2>
          {arrival && (
            <>
              <p>
                {t("moving.arrived.profiles", {
                  names: arrival.file.profiles.map((p) => p.name).join(", "),
                })}
              </p>
              {arrival.replaces.length === 0 ? (
                <Button onClick={() => take(arrival, "replace")}>{t("moving.arrived.add")}</Button>
              ) : (
                <div role="alertdialog" aria-label={t("settings.importConfirmTitle")}>
                  <p>{t("settings.importConfirm", { names: arrival.replaces.join(", ") })}</p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button size="sm" onClick={() => take(arrival, "copy")}>
                      {t("settings.importAsCopies")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => take(arrival, "replace")}
                    >
                      {t("settings.importReplace")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setArrival(null)}>
                      {t("settings.cancel")}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
          {done && (
            <>
              <p role="status">{message}</p>
              <a className={linkClass} href={withBase("/")}>
                {t("moving.arrived.dashboard")}
              </a>
            </>
          )}
        </section>
      )}
      <ol className="flex flex-col gap-3">
        <Step n={1} title={t("moving.from.title")}>
          <p>{t("moving.from.text")}</p>
          <a className={linkClass} href={OLD_MOVING_URL}>
            {t("moving.from.link")}
          </a>
        </Step>
        <Step n={2} title={t("moving.confirm.title")}>
          <p>{t("moving.confirm.text")}</p>
          <h3 className="pt-2 font-semibold">{t("moving.file.title")}</h3>
          <p>{t("moving.file.new")}</p>
          <Button variant="outline" disabled={!ready} onClick={() => fileRef.current?.click()}>
            {t("moving.file.load")}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            aria-label={t("moving.file.load")}
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          {!done && message && (
            <p className="whitespace-pre-line" role="status">
              {message}
            </p>
          )}
        </Step>
        <Step n={3} title={t("moving.installed.title")}>
          <p>{t("moving.installed.text")}</p>
        </Step>
      </ol>
    </>
  );
}

/**
 * How to bring saved progress from the old address to the new one. The copy at the old address
 * shows the sending side, the new address the receiving side.
 */
export function MovingPage() {
  const t = useTranslations();
  return (
    <div className="flex max-w-2xl flex-col gap-4 text-sm">
      <PageHeader className="mb-2" title={t("moving.title")} />
      <p>{t(isOldCopy ? "moving.old.intro" : "moving.new.intro")}</p>
      <p>{t("moving.why")}</p>
      {isOldCopy ? (
        <>
          <ol className="flex flex-col gap-3">
            <Send />
            <Step n={3} title={t("moving.installed.title")}>
              <p>{t("moving.installed.text")}</p>
            </Step>
          </ol>
          <p className="text-muted-foreground">{t("moving.old.keep")}</p>
        </>
      ) : (
        <Receive />
      )}
    </div>
  );
}
