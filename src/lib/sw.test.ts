import { beforeEach, describe, expect, test } from "vitest";
import {
  $updateWaiting,
  applyUpdate,
  updateAndReload,
  watchForUpdates,
  type UpdateOutcome,
} from "./sw";

type Listener = () => void;

/** A minimal ServiceWorker / registration pair that tests can move through states. */
function fakeWorker() {
  const listeners: Listener[] = [];
  const messages: unknown[] = [];
  return {
    state: "installing",
    messages,
    addEventListener: (_: string, fn: Listener) => listeners.push(fn),
    postMessage: (m: unknown) => messages.push(m),
    install() {
      this.state = "installed";
      for (const fn of listeners) fn();
    },
  };
}

function fakeRegistration(waiting: ReturnType<typeof fakeWorker> | null = null) {
  const listeners: Listener[] = [];
  return {
    waiting,
    installing: null as ReturnType<typeof fakeWorker> | null,
    addEventListener: (_: string, fn: Listener) => listeners.push(fn),
    found(w: ReturnType<typeof fakeWorker>) {
      this.installing = w;
      for (const fn of listeners) fn();
    },
  };
}

const asReg = (r: unknown) => r as ServiceWorkerRegistration;
const container = (controlled: boolean) =>
  ({ controller: controlled ? {} : null }) as unknown as ServiceWorkerContainer;

describe("service worker updates", () => {
  beforeEach(() => $updateWaiting.set(null));

  test("a version found installing is offered once it has installed", () => {
    const reg = fakeRegistration();
    watchForUpdates(asReg(reg), container(true));
    const next = fakeWorker();
    reg.found(next);
    expect($updateWaiting.get()).toBeNull();
    next.install();
    expect($updateWaiting.get()).toBe(next);
  });

  test("a version already waiting is offered right away", () => {
    const next = fakeWorker();
    next.state = "installed";
    watchForUpdates(asReg(fakeRegistration(next)), container(true));
    expect($updateWaiting.get()).toBe(next);
  });

  test("the first install is not an update", () => {
    const reg = fakeRegistration();
    watchForUpdates(asReg(reg), container(false));
    const first = fakeWorker();
    reg.found(first);
    first.install();
    expect($updateWaiting.get()).toBeNull();
  });

  test("applying asks the waiting version to take over", () => {
    const next = fakeWorker();
    $updateWaiting.set(next as unknown as ServiceWorker);
    applyUpdate();
    expect(next.messages).toEqual([{ type: "SKIP_WAITING" }]);
  });
});

/** A container whose registration finds `next` when asked to update (or fails to ask). */
function updating(opts: {
  next?: ReturnType<typeof updatable>;
  registered?: boolean;
  controlled?: boolean;
  offline?: boolean;
}) {
  const changed: Listener[] = [];
  const reg = {
    installing: null as ReturnType<typeof updatable> | null,
    waiting: null as ReturnType<typeof updatable> | null,
    async update() {
      if (opts.offline) throw new TypeError("Failed to fetch");
      if (!opts.next) return;
      if (opts.next.state === "installing") this.installing = opts.next;
      else this.waiting = opts.next;
    },
  };
  const container = {
    controller: opts.controlled === false ? null : {},
    getRegistration: async () => (opts.registered === false ? undefined : reg),
    addEventListener: (_: string, fn: Listener) => changed.push(fn),
    /** The new version takes over. */
    takeOver: () => changed.forEach((fn) => fn()),
  };
  const log = { reloads: 0, remembered: [] as UpdateOutcome[] };
  const run = () =>
    updateAndReload(
      container as unknown as ServiceWorkerContainer,
      () => log.reloads++,
      (o) => log.remembered.push(o),
    );
  return { container, log, run };
}

/** A worker that can finish installing, or fail to. */
function updatable(state: "installing" | "installed") {
  const listeners = new Set<Listener>();
  const messages: unknown[] = [];
  return {
    state: state as string,
    messages,
    addEventListener: (_: string, fn: Listener) => listeners.add(fn),
    removeEventListener: (_: string, fn: Listener) => listeners.delete(fn),
    postMessage: (m: unknown) => messages.push(m),
    become(next: "installed" | "redundant") {
      this.state = next;
      for (const fn of listeners) fn();
    },
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("update and reload", () => {
  test("with no new version the page is just reloaded", async () => {
    const { log, run } = updating({});
    expect(await run()).toBe("current");
    expect(log).toEqual({ reloads: 1, remembered: ["current"] });
  });

  test("without a service worker the page is just reloaded", async () => {
    const { log, run } = updating({ registered: false });
    expect(await run()).toBe("current");
    expect(log.reloads).toBe(1);
  });

  test("a check that fails reloads nothing", async () => {
    const { log, run } = updating({ offline: true });
    expect(await run()).toBe("unreachable");
    expect(log).toEqual({ reloads: 0, remembered: [] });
  });

  test("a waiting version is told to take over, and the page reloads when it has", async () => {
    const next = updatable("installed");
    const { container, log, run } = updating({ next });
    const result = run();
    await tick();
    expect(next.messages).toEqual([{ type: "SKIP_WAITING" }]);
    // The outcome is kept before the take-over, which reloads the page from elsewhere too.
    expect(log).toEqual({ reloads: 0, remembered: ["updated"] });
    container.takeOver();
    expect(await result).toBe("updated");
    expect(log.reloads).toBe(1);
  });

  test("a version still installing is waited for", async () => {
    const next = updatable("installing");
    const { container, log, run } = updating({ next });
    const result = run();
    await tick();
    expect(next.messages).toEqual([]);
    next.become("installed");
    await tick();
    expect(next.messages).toEqual([{ type: "SKIP_WAITING" }]);
    container.takeOver();
    expect(await result).toBe("updated");
    expect(log.reloads).toBe(1);
  });

  test("a version that fails to install reloads nothing", async () => {
    const next = updatable("installing");
    const { log, run } = updating({ next });
    const result = run();
    await tick();
    next.become("redundant");
    expect(await result).toBe("unreachable");
    expect(log).toEqual({ reloads: 0, remembered: [] });
  });

  test("with nothing in charge yet the new version takes over by itself", async () => {
    const next = updatable("installed");
    const { log, run } = updating({ next, controlled: false });
    expect(await run()).toBe("updated");
    expect(next.messages).toEqual([]);
    expect(log).toEqual({ reloads: 1, remembered: ["updated"] });
  });
});
