import type { ManagedVoiceCapability } from "@getpaseo/protocol/managed-voice";
import type { ManagedVoiceDaily } from "@getpaseo/protocol/managed-voice-daily";
import type { Logger } from "pino";
import { createGuestVoiceRuntime, type GuestVoiceInput } from "./guest-runtime.js";

export interface ManagedVoiceRuntime {
  status(): ManagedVoiceCapability;
  allowed(): boolean;
  daily(): ManagedVoiceDaily | null;
  prepare?(): Promise<boolean>;
  trackDemand?(): () => void;
  onChange(listener: () => void): () => void;
  onRetire(listener: () => void): () => void;
  transcribe(
    wav: Buffer,
    options: { language?: string; prompt?: string },
    signal: AbortSignal,
  ): Promise<{ text: string; publishUsage: () => void }>;
  close(): void;
}

/**
 * Voice input is transcribed by this computer's own speech model. The status keeps the published
 * `ambleVoice` shape with the `guest` tier, which is what older apps read before they record.
 */
export function createVoiceInputRuntime(deps: {
  home: string;
  local: GuestVoiceInput;
  logger?: Logger;
}): ManagedVoiceRuntime {
  const guest = createGuestVoiceRuntime({
    home: deps.home,
    input: deps.local,
    logger: deps.logger,
  });
  const retireListeners = new Set<() => void>();
  return {
    status: guest.status,
    allowed: () => guest.status().usage?.allowed === true,
    daily: () => null,
    onChange: guest.onChange,
    onRetire(listener) {
      retireListeners.add(listener);
      return () => {
        retireListeners.delete(listener);
      };
    },
    transcribe: guest.transcribe,
    close() {
      guest.retire();
      for (const listener of retireListeners) listener();
      guest.close();
      retireListeners.clear();
    },
  };
}
