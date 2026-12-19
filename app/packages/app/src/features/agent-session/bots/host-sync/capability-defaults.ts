import equal from "fast-deep-equal/es6";
import type { BotCapabilityPolicy, BotsRequest, BotsResult } from "@getpaseo/protocol/bots";
import type { DotsData } from "../model";

/** This device's Bots data, as the repository offers it. */
export interface CapabilityDefaultsSource {
  getSnapshot(): { ready: boolean; data: Pick<DotsData, "policy"> };
  subscribe(listener: () => void): () => void;
}

const RETRY_MS = 30_000;

/**
 * Tells one computer the Bots defaults chosen on this device, so it can apply a Bot's switches to
 * the chats it already has. A choice goes up when it is made, or on the next connection if the
 * computer was away. A computer that already has defaults keeps them until this device's own change:
 * linking a second device never replaces what the first one chose.
 */
export function sendCapabilityDefaults(ports: {
  source: CapabilityDefaultsSource;
  current(): boolean;
  request(input: BotsRequest): Promise<BotsResult>;
  /** What this device last settled with this computer; null before the first time. */
  loadSent(): Promise<BotCapabilityPolicy | null>;
  saveSent(policy: BotCapabilityPolicy): Promise<void>;
}): () => void {
  let closed = false;
  let running = false;
  let again = false;
  let settled: BotCapabilityPolicy | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const live = () => !closed && ports.current();
  const chosen = () => {
    const { ready, data } = ports.source.getSnapshot();
    return ready ? data.policy : undefined;
  };
  const ask = async (request: BotsRequest) => {
    const result = await ports.request(request);
    if (result.type !== "capability_defaults") throw new Error("BOTS_UNAVAILABLE");
    return result.policy;
  };
  const settle = async (mine: BotCapabilityPolicy) => {
    const sent = settled ?? (await ports.loadSent());
    if (sent && equal(sent, mine)) {
      settled = mine;
      return;
    }
    // First meeting: only a computer that has none takes this device's defaults.
    const theirs = sent ? null : await ask({ action: "capability_defaults" });
    if (!live()) return;
    if (!theirs) await ask({ action: "set_capability_defaults", policy: mine });
    await ports.saveSent(mine);
    settled = mine;
  };
  const run = async () => {
    const mine = chosen();
    if (!mine || !live() || equal(mine, settled)) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    clearTimeout(retry);
    try {
      await settle({ ...mine });
    } catch {
      if (live()) retry = setTimeout(() => void run(), RETRY_MS);
    } finally {
      running = false;
    }
    if (again) {
      again = false;
      void run();
    }
  };
  const stop = ports.source.subscribe(() => void run());
  void run();
  return () => {
    closed = true;
    clearTimeout(retry);
    stop();
  };
}
