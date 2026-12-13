// The data a person's own phone can offer to Amble's phone data add-on. The Amble app keeps the
// person's choices, draws every prompt and reads the phone; the add-on only carries requests.
import type { ComponentType } from "react";

export interface PluginDeviceDataOffer {
  kind: string;
  /** The person also lets agents ask for changes of this kind. */
  write: boolean;
}

export interface PluginDeviceDataRequest {
  requestId: string;
  agentId: string;
  agentTitle?: string;
  op: string;
  args: Record<string, unknown>;
  /** The computer stops waiting after this many milliseconds. */
  timeoutMs: number;
}

export interface PluginDeviceDataResult {
  requestId: string;
  ok: boolean;
  data?: unknown;
  image?: { data: string; mimeType: "image/png" | "image/jpeg" };
  error?: { code: string; message: string };
}

export interface PluginDeviceData {
  /** The name this phone goes by. */
  deviceName: string;
  /**
   * Calls `listener` with what the person shares with this computer, now and after each change.
   * Empty until the person turns a type on. Returns a function that stops listening.
   */
  watchOffers(listener: (offers: PluginDeviceDataOffer[]) => void): () => void;
  /** Runs one request. The app checks the person's choice and asks them where needed. */
  execute(request: PluginDeviceDataRequest): Promise<PluginDeviceDataResult>;
  /** The app's controls for what this phone shares with this computer. */
  Settings: ComponentType;
}
