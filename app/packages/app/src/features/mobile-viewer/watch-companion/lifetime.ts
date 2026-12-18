import type { WatchBridge } from "./bridge";
import type { WatchSnapshot } from "./contract";
import { createWatchController, type WatchPorts } from "./controller";

export function mountWatchCompanion(
  bridge: WatchBridge,
  ports: WatchPorts & {
    /** `immediate` skips the throttle: the app may be about to lose its time to run. */
    subscribe(listener: (authorityChanged?: boolean, immediate?: boolean) => void): () => void;
    /** Runs before each snapshot build, so the phone's ring control sees current targets. */
    onPublish?: () => void;
    /** Access was refused: remove what the watch already holds. */
    blocked?(): boolean;
    /** A watch sent something: there is one, and it is in use. */
    heard?(): void;
    /** Whether a background read has a current agent list to replace the watch's with. */
    publishable?(): boolean;
  },
) {
  const controller = createWatchController({
    ...ports,
    queueChanged: (pending) => {
      void bridge.holdForPending?.(pending).catch(() => {});
    },
  });
  let active = true;
  /** Which rows exist and which chat each reaches. A change is published at once. */
  const roster = (snapshot: WatchSnapshot) =>
    JSON.stringify([
      snapshot.agents.map((agent) => agent.id),
      snapshot.bots?.map((bot) => [bot.id, bot.chat?.targetId]),
    ]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastData = "";
  let lastRoster = "";
  let wiped = false;
  let inFront = true;
  const inBackground = () => ports.phoneActive?.() === false;
  const transfer = (snapshot: WatchSnapshot) => {
    void bridge.publish(snapshot).catch(() => {
      lastData = "";
      wiped = false;
    });
  };
  const wipe = () => {
    if (wiped) return;
    wiped = true;
    lastData = "";
    lastRoster = "";
    transfer(controller.wipe());
  };
  const send = () => {
    ports.onPublish?.();
    controller.flush();
    const snapshot = controller.snapshot();
    const data = JSON.stringify([
      snapshot.accent,
      snapshot.capabilities,
      snapshot.phoneActive,
      snapshot.quickAsks,
      snapshot.bots,
      snapshot.botsTotal,
      snapshot.requests,
      snapshot.requestsTotal,
      snapshot.agents,
    ]);
    // Source updates can arrive for every token. Do not transfer every token to a watch.
    if (data === lastData) return;
    wiped = false;
    lastData = data;
    lastRoster = roster(snapshot);
    transfer(snapshot);
  };
  const publish = () => {
    if (!active) return;
    if (ports.blocked?.()) {
      wipe();
      return;
    }
    if (!ports.admit || !inBackground()) {
      send();
      return;
    }
    void ports
      .admit()
      .then((allowed) => {
        if (!active) return undefined;
        if (ports.blocked?.()) wipe();
        else if (allowed && (!inBackground() || ports.publishable?.() !== false)) send();
        return undefined;
      })
      .catch(() => {});
  };
  // A recording or call goes on from the background only while Apple's check still allows it.
  const leftFront = () => {
    if (!ports.admit) {
      controller.retire();
      return;
    }
    void ports
      .admit(true)
      .then((allowed) => {
        if (active && !allowed && inBackground()) controller.retire();
        return undefined;
      })
      .catch(() => controller.retire());
  };
  const later = () => {
    if (!timer)
      timer = setTimeout(() => {
        timer = undefined;
        publish();
      }, 1500);
  };
  const changed = (authorityChanged = true, immediate = false) => {
    if (!active) return;
    const front = !inBackground();
    if (inFront && !front) leftFront();
    inFront = front;
    if (immediate) {
      if (timer) clearTimeout(timer);
      timer = undefined;
      publish();
      return;
    }
    if (!authorityChanged || !front) {
      later();
      return;
    }
    // Refresh bindings synchronously: revoked/removed targets cannot survive the throttle.
    const snapshot = controller.snapshot();
    if (roster(snapshot) !== lastRoster) {
      lastData = "";
      publish();
      return;
    }
    later();
  };
  const unsubscribe = ports.subscribe(changed);
  void bridge
    .start((raw) => {
      ports.heard?.();
      return controller.handle(raw);
    })
    .then(publish)
    .catch(() => {});
  return () => {
    active = false;
    unsubscribe();
    if (timer) clearTimeout(timer);
    controller.dispose();
    bridge.stop();
  };
}
