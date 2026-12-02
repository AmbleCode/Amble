import { z } from "zod";

/**
 * Split-display emulation for a preview browser: tells Chromium that the page is shown on a
 * folded or dual-screen device, so `@media (horizontal-viewport-segments: 2)`,
 * `env(viewport-segment-*)` and `visualViewport.segments` report real values to the app under
 * test. The renderer sends geometry only; the browser id is resolved against the calling window.
 */
export const SET_DISPLAY_FEATURE_CHANNEL = "paseo:browser:set-display-feature";

const Dimension = z.number().int().min(160).max(3840);

export const SetDisplayFeatureRequestSchema = z.strictObject({
  browserId: z.string().min(1).max(200),
  feature: z
    .strictObject({
      width: Dimension,
      height: Dimension,
      orientation: z.enum(["vertical", "horizontal"]),
      offset: z.number().int().min(0).max(3840),
      maskLength: z.number().int().min(0).max(3840),
    })
    .nullable(),
});
export type SetDisplayFeatureRequest = z.infer<typeof SetDisplayFeatureRequestSchema>;

export interface DisplayFeatureContents {
  readonly id: number;
  isDestroyed(): boolean;
}

export interface DisplayFeatureIpc {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

export interface DisplayFeatureDeps {
  ipc: DisplayFeatureIpc;
  resolveContents(browserId: string, hostWebContentsId: number): DisplayFeatureContents | null;
  send(
    contents: DisplayFeatureContents,
    command: string,
    params?: Record<string, unknown>,
  ): Promise<unknown>;
}

type Result =
  | { ok: true }
  | { ok: false; code: "invalid_request" | "browser_not_found" | "failed" };

export function registerBrowserDisplayFeatureIpc(deps: DisplayFeatureDeps): void {
  // Only contents this module changed are cleared, so another emulation owner is never reset.
  const active = new Set<number>();
  deps.ipc.handle(SET_DISPLAY_FEATURE_CHANNEL, async (event, raw): Promise<Result> => {
    const parsed = SetDisplayFeatureRequestSchema.safeParse(raw);
    const hostId = (event as { sender?: { id?: unknown } } | undefined)?.sender?.id;
    if (!parsed.success || typeof hostId !== "number")
      return { ok: false, code: "invalid_request" };
    const { browserId, feature } = parsed.data;
    if (
      feature &&
      feature.offset + feature.maskLength >=
        (feature.orientation === "vertical" ? feature.width : feature.height)
    ) {
      return { ok: false, code: "invalid_request" };
    }
    const contents = deps.resolveContents(browserId, hostId);
    if (!contents || contents.isDestroyed()) return { ok: false, code: "browser_not_found" };
    try {
      if (feature) {
        await deps.send(contents, "Emulation.setDeviceMetricsOverride", {
          width: feature.width,
          height: feature.height,
          deviceScaleFactor: 0,
          mobile: false,
          displayFeature: {
            orientation: feature.orientation,
            offset: feature.offset,
            maskLength: feature.maskLength,
          },
        });
        active.add(contents.id);
      } else if (active.delete(contents.id)) {
        await deps.send(contents, "Emulation.clearDeviceMetricsOverride");
      }
      return { ok: true };
    } catch {
      return { ok: false, code: "failed" };
    }
  });
}
