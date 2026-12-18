// The picture behind the computer-use live preview: one still of the screen while an agent controls
// an application, for the person watching. It takes it with Remote Desktop's still capture, so the
// operating system's screen permission and capture-excluded windows apply as they do there. Nothing
// is stored: only the request in flight is shared between people asking at the same moment.
//
// Behaviour follows the browser preview (ADR-0362), after OpenBot's live screen (CopilotKit, MIT).
import { COMPUTER_CONTROL_DIAGNOSTIC_CODES as CODES } from "@getpaseo/protocol/errors";
import type { NativeSnapshotResult } from "@getpaseo/protocol/whole-desktop";
import type { StreamEngineRegistry } from "../../remote-desktop/stream-relay/index.js";

/** Small on purpose: enough to see what is happening, and the full picture is Remote Desktop's. */
const PREVIEW_SIZE = { maxWidth: 768, maxHeight: 480, quality: 55 };
const MAX_BASE64 = 1_500_000;

export interface DesktopPreviewSource {
  engine: Pick<StreamEngineRegistry, "nativeSnapshotAvailable" | "listDesktopScreens" | "snapshot">;
  /** Whether this connection may view this computer's desktop now. */
  allowed(source: object | undefined): boolean;
  /** Whether this computer's screen is locked. No picture of it is given. */
  locked(): boolean;
}

export interface DesktopPreview {
  app: string | null;
  screenId: string | null;
  frame: { dataBase64: string; mimeType: string; width: number; height: number } | null;
  paused: "locked" | "unavailable" | null;
  error: string | null;
}

const NOTHING: DesktopPreview = {
  app: null,
  screenId: null,
  frame: null,
  paused: null,
  error: null,
};

const inFlight = new WeakMap<object, Promise<NativeSnapshotResult | null>>();

function capture(source: DesktopPreviewSource, screenId: string) {
  const running = inFlight.get(source.engine);
  if (running) return running;
  const next = source.engine
    .snapshot(screenId, PREVIEW_SIZE)
    .catch(() => null)
    .finally(() => inFlight.delete(source.engine));
  inFlight.set(source.engine, next);
  return next;
}

export async function readDesktopPreview(input: {
  agentId: string;
  source: object | undefined;
  screen: DesktopPreviewSource | undefined;
  /** The application the agent is controlling now, or null. */
  controlling(): string | null;
}): Promise<DesktopPreview> {
  const { screen, source } = input;
  const app = input.controlling();
  if (!app) return NOTHING;
  if (!screen) return { ...NOTHING, app, paused: "unavailable" };
  if (!screen.allowed(source)) return { ...NOTHING, error: CODES.DENIED };
  if (screen.locked()) return { ...NOTHING, app, paused: "locked" };
  const screenId = screen.engine.nativeSnapshotAvailable()
    ? screen.engine.listDesktopScreens()[0]?.id
    : undefined;
  if (!screenId) return { ...NOTHING, app, paused: "unavailable" };
  const result = await capture(screen, screenId);
  // Access, the lock and the agent's control may all have ended while the still was taken.
  if (input.controlling() !== app) return NOTHING;
  if (!screen.allowed(source)) return { ...NOTHING, error: CODES.DENIED };
  if (screen.locked()) return { ...NOTHING, app, paused: "locked" };
  if (result?.status === "image" && result.base64.length <= MAX_BASE64) {
    return {
      app,
      screenId,
      frame: {
        dataBase64: result.base64,
        mimeType: "image/jpeg",
        width: result.width,
        height: result.height,
      },
      paused: null,
      error: null,
    };
  }
  const locked = result?.status === "unavailable" && result.reason === "locked";
  return { ...NOTHING, app, screenId, paused: locked ? "locked" : "unavailable" };
}
