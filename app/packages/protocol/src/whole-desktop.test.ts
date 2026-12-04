import { describe, expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";
import { StreamSourceKindSchema } from "./remote-desktop.js";
import {
  STREAM_WHOLE_DESKTOP_FEATURE,
  StreamDesktopAvailabilitySchema,
  StreamDesktopGrantSchema,
  StreamDesktopOpenRequestSchema,
  StreamDesktopOpenResponseSchema,
  StreamDesktopNoticeSchema,
  StreamDesktopProtocolSchema,
  StreamDesktopStatusResponseSchema,
  StreamDesktopStopResponseSchema,
  StreamDesktopVirtualCreateRequestSchema,
  StreamDesktopVirtualCreateResponseSchema,
  StreamDesktopVirtualRemoveRequestSchema,
  StreamVirtualDisplayModeSchema,
} from "./whole-desktop.js";

describe("whole-desktop control plane", () => {
  test("motion negotiation and measured display cadence are optional and bounded", () => {
    const old = { type: "stream.desktop.open.request", requestId: "old", grant: "desktop-view" };
    expect(StreamDesktopOpenRequestSchema.parse(old)).not.toHaveProperty("videoPreference");
    expect(
      StreamDesktopOpenRequestSchema.parse({ ...old, videoPreference: "motion" }).videoPreference,
    ).toBe("motion");
    expect(
      StreamDesktopOpenRequestSchema.safeParse({ ...old, videoPreference: "unbounded" }).success,
    ).toBe(false);
    const status = {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "screen", label: "Display", width: 1920, height: 1080, refreshHz: 59.94 }],
      quality: { maxBitrateKbps: 50_000, dynamic: false, videoPreferences: ["detail", "motion"] },
    };
    expect(StreamDesktopAvailabilitySchema.parse(status).screens?.[0]?.refreshHz).toBe(59.94);
    const previousAvailability = StreamDesktopAvailabilitySchema.omit({
      quality: true,
      screens: true,
    }).extend({
      quality: StreamDesktopAvailabilitySchema.shape.quality
        .unwrap()
        .omit({ videoPreferences: true })
        .optional(),
      screens: StreamDesktopAvailabilitySchema.shape.screens
        .unwrap()
        .element.omit({ refreshHz: true })
        .array()
        .optional(),
    });
    const parsed = previousAvailability.parse(status);
    expect(parsed.quality).not.toHaveProperty("videoPreferences");
    expect(parsed.screens?.[0]).not.toHaveProperty("refreshHz");
    expect(
      StreamDesktopAvailabilitySchema.safeParse({
        ...status,
        screens: [{ ...status.screens[0], refreshHz: 0 }],
      }).success,
    ).toBe(false);
  });
  test("audio negotiation is optional for previous-release viewers and strictly boolean", () => {
    const legacy = { type: "stream.desktop.open.request", requestId: "old", grant: "desktop-view" };
    expect(StreamDesktopOpenRequestSchema.parse(legacy).systemAudio).toBeUndefined();
    expect(StreamDesktopOpenRequestSchema.parse({ ...legacy, systemAudio: true }).systemAudio).toBe(
      true,
    );
    expect(
      StreamDesktopOpenRequestSchema.safeParse({ ...legacy, systemAudio: "true" }).success,
    ).toBe(false);
    expect(
      StreamDesktopAvailabilitySchema.parse({ available: true, protocol: "native", reason: null })
        .systemAudio,
    ).toBeUndefined();
  });
  test("virtual display messages are additive, bounded, and separate from app sources", () => {
    const old = StreamDesktopAvailabilitySchema.parse({
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "physical", label: "Display 1", width: 1920, height: 1080 }],
    });
    expect(old.virtualDisplay).toBeUndefined();
    expect(old.screens?.[0]?.kind).toBeUndefined();
    expect(
      StreamDesktopAvailabilitySchema.parse({
        ...old,
        screens: [
          ...(old.screens ?? []),
          {
            id: "owned",
            label: "Virtual display",
            width: 1920,
            height: 1080,
            kind: "virtual",
          },
        ],
        virtualDisplay: {
          state: "ready",
          modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
          maxDisplays: 1,
          activeScreenId: "owned",
        },
      }).virtualDisplay?.activeScreenId,
    ).toBe("owned");
    const create = {
      type: "stream.desktop.virtual.create.request",
      requestId: "v1",
      mode: { width: 1920, height: 1080, refreshHz: 60 },
    };
    expect(SessionInboundMessageSchema.safeParse(create).success).toBe(true);
    expect(
      StreamDesktopVirtualCreateRequestSchema.safeParse({
        ...create,
        mode: { ...create.mode, width: 9000 },
      }).success,
    ).toBe(false);
    expect(
      StreamDesktopVirtualCreateRequestSchema.safeParse({
        ...create,
        mode: { ...create.mode, rawDisplayId: 123 },
      }).success,
    ).toBe(false);
    expect(
      StreamDesktopVirtualRemoveRequestSchema.safeParse({
        type: "stream.desktop.virtual.remove.request",
        requestId: "v2",
        screenId: "owned",
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "stream.desktop.virtual.create.response",
        payload: { requestId: "v1", result: { status: "created", screenId: "owned" } },
      }).success,
    ).toBe(true);
    expect(
      StreamDesktopVirtualCreateResponseSchema.safeParse({
        type: "stream.desktop.virtual.create.response",
        payload: { requestId: "v1", result: { status: "denied", code: "STREAM_ACCESS_DENIED" } },
      }).success,
    ).toBe(true);
    expect(StreamSourceKindSchema.options).not.toContain("virtual");
  });
  test("automatic mode is advertised separately from legacy fixed modes", () => {
    const status = StreamDesktopAvailabilitySchema.parse({
      available: true,
      protocol: "native",
      reason: null,
      virtualDisplay: { state: "ready", modes: [], automaticMode: true, maxDisplays: 1 },
    });
    expect(status.virtualDisplay?.automaticMode).toBe(true);
    expect(status.virtualDisplay?.modes).toEqual([]);
    const automatic = {
      type: "stream.desktop.virtual.create.request",
      requestId: "automatic-1",
      mode: { kind: "automatic" },
    };
    expect(StreamDesktopVirtualCreateRequestSchema.safeParse(automatic).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse(automatic).success).toBe(true);
    expect(StreamVirtualDisplayModeSchema.safeParse(automatic.mode).success).toBe(false);
    expect(
      StreamDesktopVirtualCreateRequestSchema.safeParse({
        ...automatic,
        mode: { kind: "automatic", command: "x" },
      }).success,
    ).toBe(false);
  });
  test("native screen messages are bounded and do not extend app source kinds", () => {
    const open = SessionInboundMessageSchema.parse({
      type: "stream.desktop.open.request",
      requestId: "r",
      grant: "desktop-control",
      screenId: "desktop-screen-1",
      mode: "native",
    });
    expect(open.type).toBe("stream.desktop.open.request");
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "stream.desktop.native-input.request",
        sessionId: "s",
        event: { kind: "pointer", x: 16385, y: 0, space: "normalized" },
      }).success,
    ).toBe(false);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "stream.desktop.native-input.request",
        sessionId: "s",
        event: { kind: "pointer", x: 16384, y: 0, space: "normalized" },
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "stream.desktop.signal",
        payload: { sessionId: "s", signal: { kind: "offer", sdp: "sdp" } },
      }).success,
    ).toBe(true);
    expect(
      StreamDesktopAvailabilitySchema.parse({
        available: true,
        protocol: "native",
        reason: null,
        screens: [{ id: "desktop-screen-1", label: "Display 1", width: 1920, height: 1080 }],
      }).screens,
    ).toHaveLength(1);
  });
  test("bounds optional native quality and keeps old availability valid", () => {
    expect(
      StreamDesktopOpenRequestSchema.safeParse({
        type: "stream.desktop.open.request",
        requestId: "quality",
        grant: "desktop-view",
        maxBitrateKbps: 20_000,
        maxFrameRate: 120,
      }).success,
    ).toBe(true);
    expect(
      StreamDesktopOpenRequestSchema.safeParse({
        type: "stream.desktop.open.request",
        requestId: "quality",
        grant: "desktop-view",
        maxBitrateKbps: 50_001,
      }).success,
    ).toBe(false);
    expect(
      StreamDesktopOpenRequestSchema.safeParse({
        type: "stream.desktop.open.request",
        requestId: "quality",
        grant: "desktop-view",
        maxFrameRate: 121,
      }).success,
    ).toBe(false);
    expect(
      StreamDesktopAvailabilitySchema.parse({ available: true, protocol: "native", reason: null })
        .quality,
    ).toBeUndefined();
    expect(
      StreamDesktopAvailabilitySchema.parse({
        available: true,
        protocol: "native",
        reason: null,
        quality: { maxBitrateKbps: 50_000, maxFrameRate: 120, dynamic: false },
      }).quality?.dynamic,
    ).toBe(false);
  });
  test("gates on server_info.features and stays additive", () => {
    expect(STREAM_WHOLE_DESKTOP_FEATURE).toBe("streamWholeDesktop");
    // An old daemon payload without the flag still parses.
    const legacy = ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "old" });
    expect(legacy.features?.streamWholeDesktop).toBeUndefined();
    const capable = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "new",
      features: { streamWholeDesktop: true },
    });
    expect(capable.features?.streamWholeDesktop).toBe(true);
  });

  test("does not extend the per-app source-kind enum", () => {
    expect(StreamSourceKindSchema.options).toEqual(["unity-project", "file", "command"]);
  });

  test("carries native desktop plus legacy gateway protocols", () => {
    expect(StreamDesktopProtocolSchema.options).toEqual(["native", "rdp", "vnc"]);
    for (const protocol of StreamDesktopProtocolSchema.options) {
      expect(
        StreamDesktopAvailabilitySchema.parse({ available: true, protocol, reason: null }),
      ).toEqual({ available: true, protocol, reason: null });
    }
    // Honest not-enabled / not-reachable states cover Linux and macOS detection.
    for (const reason of [
      "server-disabled",
      "target-unreachable",
      "credentials-missing",
    ] as const) {
      expect(
        StreamDesktopAvailabilitySchema.parse({ available: false, protocol: null, reason }),
      ).toEqual({ available: false, protocol: null, reason });
    }
  });

  test("keeps the desktop grant separate from the per-app grant", () => {
    expect(StreamDesktopGrantSchema.options).toEqual(["desktop-view", "desktop-control"]);
    for (const grant of StreamDesktopGrantSchema.options) {
      expect(grant).not.toBe("view");
      expect(grant).not.toBe("control");
    }
  });

  test("reports an absent operator-managed guacd truthfully", () => {
    expect(
      StreamDesktopAvailabilitySchema.parse({
        available: false,
        protocol: null,
        reason: "guacd-missing",
      }),
    ).toEqual({ available: false, protocol: null, reason: "guacd-missing" });
    expect(
      StreamDesktopAvailabilitySchema.safeParse({
        available: false,
        protocol: null,
        reason: "guacd-failed",
      }).success,
    ).toBe(false);
    expect(
      StreamDesktopAvailabilitySchema.parse({ available: true, protocol: "rdp", reason: null }),
    ).toEqual({ available: true, protocol: "rdp", reason: null });
  });

  test("rides the session envelope both directions", () => {
    const status = { type: "stream.desktop.status.request", requestId: "r1" } as const;
    expect(SessionInboundMessageSchema.parse(status)).toEqual(status);
    const open = {
      type: "stream.desktop.open.request",
      requestId: "r2",
      grant: "desktop-control",
    } as const;
    expect(SessionInboundMessageSchema.parse(open)).toEqual(open);
    const stop = {
      type: "stream.desktop.stop.request",
      requestId: "r3",
      sessionId: "desktop-1",
    } as const;
    expect(SessionInboundMessageSchema.parse(stop)).toEqual(stop);

    const statusResponse = {
      type: "stream.desktop.status.response",
      payload: {
        requestId: "r1",
        availability: { available: false, protocol: null, reason: "guacd-missing" },
      },
    } as const;
    expect(SessionOutboundMessageSchema.parse(statusResponse)).toEqual(statusResponse);
    const opened = {
      type: "stream.desktop.open.response",
      payload: {
        requestId: "r2",
        result: {
          status: "opened",
          session: {
            sessionId: "desktop-1",
            protocol: "rdp",
            grant: "desktop-control",
            transport: "opaque-join-token",
          },
        },
      },
    } as const;
    expect(SessionOutboundMessageSchema.parse(opened)).toEqual(opened);
    const denied = {
      type: "stream.desktop.open.response",
      payload: { requestId: "r2", result: { status: "denied", code: "STREAM_ACCESS_DENIED" } },
    } as const;
    expect(SessionOutboundMessageSchema.parse(denied)).toEqual(denied);
    const stopped = {
      type: "stream.desktop.stop.response",
      payload: { requestId: "r3", result: { status: "stopped" } },
    } as const;
    expect(SessionOutboundMessageSchema.parse(stopped)).toEqual(stopped);
    const revoked = {
      type: "stream.desktop.stop.response",
      payload: { requestId: "r3", result: { status: "denied", code: "STREAM_REVOKED" } },
    } as const;
    expect(SessionOutboundMessageSchema.parse(revoked)).toEqual(revoked);
  });

  test("keeps desktop payloads opaque, path-free and grant-checked", () => {
    const parsed = StreamDesktopOpenRequestSchema.parse({
      type: "stream.desktop.open.request",
      requestId: "r1",
      grant: "desktop-view",
    });
    expect(parsed).not.toHaveProperty("sourceId");
    expect(JSON.stringify(parsed)).not.toMatch(/[/\\]/);
    // A per-app grant label is not a desktop grant.
    expect(
      StreamDesktopOpenRequestSchema.safeParse({
        type: "stream.desktop.open.request",
        requestId: "r1",
        grant: "control",
      }).success,
    ).toBe(false);
    // The availability response carries no path either.
    const availability = StreamDesktopStatusResponseSchema.parse({
      type: "stream.desktop.status.response",
      payload: {
        requestId: "r1",
        availability: { available: true, protocol: "rdp", reason: null },
      },
    });
    expect(JSON.stringify(availability)).not.toMatch(/[/\\]/);
    // An opened session never echoes a source path.
    const session = StreamDesktopOpenResponseSchema.parse({
      type: "stream.desktop.open.response",
      payload: {
        requestId: "r2",
        result: {
          status: "opened",
          session: { sessionId: "desktop-1", protocol: "rdp", grant: "desktop-view" },
        },
      },
    });
    expect(JSON.stringify(session)).not.toMatch(/[/\\]/);
    expect(
      StreamDesktopStopResponseSchema.parse({
        type: "stream.desktop.stop.response",
        payload: { requestId: "r3", result: { status: "stopped" } },
      }),
    ).toMatchObject({ payload: { result: { status: "stopped" } } });
  });

  test("input notices are bounded and accept only the two Windows states or resume", () => {
    for (const notice of ["secure-desktop", "administrator-window", null] as const) {
      expect(
        StreamDesktopNoticeSchema.parse({
          type: "stream.desktop.notice",
          payload: { sessionId: "desktop-1", notice },
        }).payload.notice,
      ).toBe(notice);
    }
    expect(
      StreamDesktopNoticeSchema.safeParse({
        type: "stream.desktop.notice",
        payload: { sessionId: "desktop-1", notice: "uac" },
      }).success,
    ).toBe(false);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "stream.desktop.notice",
        payload: { sessionId: "desktop-1", notice: "secure-desktop" },
      }).success,
    ).toBe(true);
  });
});
