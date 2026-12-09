import { z } from "zod";
import {
  findBrowserDevicePreset,
  type BrowserDevicePreset,
} from "@getpaseo/protocol/browser-automation/device-presets";

/**
 * Device emulation for a workspace browser tab: viewport, device pixel ratio, touch input and
 * user agent change together. The renderer names a preset and the content size; everything the
 * page sees (including the user agent) is built here from the shared preset catalog and the
 * Chromium that is actually running, so the renderer cannot inject an arbitrary identity and no
 * browser version is invented.
 */
export const SET_DEVICE_EMULATION_CHANNEL = "paseo:browser:set-device-emulation";

const Dimension = z.number().int().min(160).max(3840);

export const SetDeviceEmulationRequestSchema = z.strictObject({
  browserId: z.string().min(1).max(200),
  device: z.string().min(1).max(64).nullable(),
  width: Dimension,
  height: Dimension,
  /** Clear touch and user agent only: another owner (split-display emulation) holds the metrics. */
  keepMetrics: z.boolean().optional(),
});
export type SetDeviceEmulationRequest = z.infer<typeof SetDeviceEmulationRequestSchema>;

export interface DeviceEmulationContents {
  readonly id: number;
  isDestroyed(): boolean;
  getUserAgent(): string;
}

export interface DeviceEmulationIpc {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

export interface DeviceEmulationDeps {
  ipc: DeviceEmulationIpc;
  resolveContents(browserId: string, hostWebContentsId: number): DeviceEmulationContents | null;
  send(
    contents: DeviceEmulationContents,
    command: string,
    params?: Record<string, unknown>,
  ): Promise<unknown>;
}

type Result =
  | { ok: true }
  | { ok: false; code: "invalid_request" | "unknown_device" | "browser_not_found" | "failed" };

const CHROME_VERSION = /\bChrome\/(\d+(?:\.\d+){0,3})/;

/** A user agent for the preset built from the running Chromium; null when it cannot be derived. */
export function buildDeviceUserAgent(
  preset: BrowserDevicePreset,
  runningUserAgent: string,
): string | null {
  const chrome = CHROME_VERSION.exec(runningUserAgent)?.[1];
  if (!chrome) return null;
  if (preset.platform === "android") {
    const tablet = preset.formFactor === "tablet" ? "" : " Mobile";
    return `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome}${tablet} Safari/537.36`;
  }
  const device = preset.formFactor === "tablet" ? "iPad; CPU OS" : "iPhone; CPU iPhone OS";
  return `Mozilla/5.0 (${device} 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/${chrome} Mobile/15E148 Safari/604.1`;
}

export function registerBrowserDeviceEmulationIpc(deps: DeviceEmulationDeps): void {
  // Only contents this module changed are cleared, so another emulation owner is never reset.
  const active = new Set<number>();
  deps.ipc.handle(SET_DEVICE_EMULATION_CHANNEL, async (event, raw): Promise<Result> => {
    const parsed = SetDeviceEmulationRequestSchema.safeParse(raw);
    const hostId = (event as { sender?: { id?: unknown } } | undefined)?.sender?.id;
    if (!parsed.success || typeof hostId !== "number") {
      return { ok: false, code: "invalid_request" };
    }
    const { browserId, device, width, height, keepMetrics } = parsed.data;
    const preset = device === null ? null : findBrowserDevicePreset(device);
    if (device !== null && !preset) return { ok: false, code: "unknown_device" };
    const contents = deps.resolveContents(browserId, hostId);
    if (!contents || contents.isDestroyed()) return { ok: false, code: "browser_not_found" };
    try {
      if (preset) {
        await deps.send(contents, "Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: preset.deviceScaleFactor,
          mobile: preset.mobile,
        });
        await deps.send(contents, "Emulation.setTouchEmulationEnabled", {
          enabled: preset.touch,
          maxTouchPoints: preset.touch ? 5 : 1,
        });
        const userAgent = buildDeviceUserAgent(preset, contents.getUserAgent());
        if (userAgent) {
          await deps.send(contents, "Emulation.setUserAgentOverride", {
            userAgent,
            platform: preset.platform === "ios" ? "iPhone" : "Linux armv81",
          });
        }
        active.add(contents.id);
      } else if (active.delete(contents.id)) {
        if (!keepMetrics) await deps.send(contents, "Emulation.clearDeviceMetricsOverride");
        await deps.send(contents, "Emulation.setTouchEmulationEnabled", { enabled: false });
        await deps.send(contents, "Emulation.setUserAgentOverride", { userAgent: "" });
      }
      return { ok: true };
    } catch {
      return { ok: false, code: "failed" };
    }
  });
}
