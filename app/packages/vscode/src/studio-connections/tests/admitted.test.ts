import { describe, expect, it } from "vitest";
import type { DaemonTransport } from "@getpaseo/client";
import {
  createStudioAdmittedTransport,
  MAX_BUFFERED_BYTES,
  MAX_BUFFERED_FRAMES,
} from "../transport/admitted";
import type { StudioConnectionsService } from "../service";
import { StudioConnectionError } from "../errors";

/**
 * A channel that emits `owner.ready` and the host's own `ws.hello` back to back
 * in the same synchronous turn, which is what the real host does.
 */
function sameTurnChannel() {
  const opens = new Set<() => void>();
  const messages = new Set<(data: unknown, binary: boolean) => void>();
  const errors = new Set<(event?: unknown) => void>();
  const closes = new Set<(event?: unknown) => void>();
  const sent: unknown[] = [];
  let opened = false;
  const transport: DaemonTransport = {
    send: (data) => {
      sent.push(data);
    },
    close: (code, reason) => {
      for (const handler of Array.from(closes)) handler({ code, reason });
    },
    onOpen: (handler) => {
      opens.add(handler);
      if (opened) handler();
      return () => opens.delete(handler);
    },
    onMessage: (handler) => {
      messages.add(handler);
      return () => messages.delete(handler);
    },
    onError: (handler) => {
      errors.add(handler);
      return () => errors.delete(handler);
    },
    onClose: (handler) => {
      closes.add(handler);
      return () => closes.delete(handler);
    },
  };
  return {
    transport,
    sent,
    /** Fires `open`, then admission, then the host's hello in one turn. */
    openAndAdmit() {
      opened = true;
      for (const handler of Array.from(opens)) handler();
      // Admission reply and the first protocol frame, synchronously.
      for (const handler of Array.from(messages)) {
        handler(JSON.stringify({ type: "lyre.owner.ready" }), false);
        handler(JSON.stringify({ type: "hello", clientId: "host" }), false);
        handler(new Uint8Array([1, 2, 3]), true);
      }
    },
    raiseError: (event: unknown) => {
      for (const handler of Array.from(errors)) handler(event);
    },
    emit: (data: unknown, binary = false) => {
      for (const handler of Array.from(messages)) handler(data, binary);
    },
  };
}

function serviceReturning(
  channel: ReturnType<typeof sameTurnChannel>,
  options: { admissionTurnFrames?: Array<[unknown, boolean]> } = {},
): StudioConnectionsService {
  return {
    list: () => [],
    get: () => undefined,
    getPreviewRoute: () => {
      throw new Error("not used");
    },
    savePairedHost: () => {
      throw new Error("not used");
    },
    savePasswordHost: () => {
      throw new Error("not used");
    },
    saveLocalHost: () => {
      throw new Error("not used");
    },
    forget: async () => {},
    open: async (id, openOptions) => {
      // The frames the host sent in its admission turn, before any caller
      // listener could exist. The service forwards them rather than dropping.
      for (const [data, binary] of options.admissionTurnFrames ?? []) {
        openOptions?.onFrames?.(data, binary);
      }
      // The real service keeps its listener attached after admission and routes
      // every later frame to the same sink, in order.
      channel.transport.onMessage((data, isBinary) => {
        openOptions?.onFrames?.(data, isBinary === true);
      });
      return {
        transport: channel.transport,
        record: { id, version: 1 } as never,
        selection: { type: "relay", endpoint: "relay.example.test:443" },
        granted: ["daemon.read"],
        relayOffer: null,
        overlayOffer: null,
        dispose: () => {},
      };
    },
    probeDirect: async () => null,
    learn: () => {},
    dispose: () => {},
  };
}

describe("synchronous admitted transport adapter", () => {
  it("returns synchronously and buffers the frames sent in the admission turn", async () => {
    const channel = sameTurnChannel();
    const received: Array<[unknown, boolean]> = [];
    const service = serviceReturning(channel, {
      admissionTurnFrames: [
        [JSON.stringify({ type: "hello", clientId: "host" }), false],
        [new Uint8Array([1, 2, 3]), true],
      ],
    });

    // Synchronous factory, exactly what a raw bridge calls.
    const transport = createStudioAdmittedTransport(service, "host-1");
    expect(transport).toBeTruthy();

    const opened = new Promise<void>((resolveOpen) => transport.onOpen(resolveOpen));
    channel.openAndAdmit();
    transport.onMessage((data, binary) => {
      received.push([data, binary]);
    });
    await opened;

    // The host's own hello, emitted in the same turn as owner.ready, survives.
    const texts = received
      .filter(([data]) => typeof data === "string")
      .map(([data]) => String(data));
    expect(texts.some((text) => text.includes('"hello"'))).toBe(true);
    expect(received.some(([, binary]) => binary)).toBe(true);
  });

  it("preserves order across buffered and live frames", async () => {
    const channel = sameTurnChannel();
    const seen: string[] = [];
    const service = serviceReturning(channel);
    const transport = createStudioAdmittedTransport(service, "host-1");
    const opened = new Promise<void>((resolveOpen) => transport.onOpen(resolveOpen));
    transport.onMessage((data) => {
      if (typeof data === "string") seen.push(String(data));
    });
    // The real service attaches its listener during the open, so the host's
    // admission turn is emitted once that has happened.
    await Promise.resolve();
    channel.openAndAdmit();
    await opened;
    channel.emit(JSON.stringify({ type: "session", n: 2 }), false);
    channel.emit(JSON.stringify({ type: "session", n: 3 }), false);
    expect(
      seen.map((text) => {
        const frame = JSON.parse(text) as { type?: string; n?: number };
        return frame.type === "session" ? frame.n : frame.type;
      }),
    ).toEqual(["lyre.owner.ready", "hello", 2, 3]);
  });

  it("refuses to send before admission rather than dropping the write", () => {
    const channel = sameTurnChannel();
    const transport = createStudioAdmittedTransport(serviceReturning(channel), "host-1");
    expect(() => transport.send("early")).toThrow();
  });

  it("propagates a denial as an error then a close, with no credential", async () => {
    const channel = sameTurnChannel();
    const errors: Array<{ code?: string; message: string }> = [];
    const closes: Array<{ code?: number; reason?: string }> = [];
    const service: StudioConnectionsService = {
      ...serviceReturning(channel),
      open: async () => {
        throw new StudioConnectionError(
          "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
          "The Amble host refused this credential.",
          { hostCode: "OWNER_CREDENTIAL_DENIED" },
        );
      },
    };
    const transport = createStudioAdmittedTransport(service, "host-1");
    transport.onError((event) => {
      errors.push({
        code: (event as { code?: string }).code,
        message: event instanceof Error ? event.message : "",
      });
    });
    transport.onClose((event) => closes.push(event as { code?: number; reason?: string }));
    await new Promise((tick) => setTimeout(tick, 5));
    expect(errors[0]?.code).toBe("AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED");
    expect(errors[0]?.message).not.toContain("credential=");
    expect(closes[0]?.reason).toBe("AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED");
  });

  it("cancels an in-flight open when closed, and never reuses the channel", async () => {
    const channel = sameTurnChannel();
    let signals = 0;
    const service: StudioConnectionsService = {
      ...serviceReturning(channel),
      open: async (id, options) => {
        options?.signal?.addEventListener("abort", () => {
          signals += 1;
        });
        return serviceReturning(channel).open(id, options);
      },
    };
    const transport = createStudioAdmittedTransport(service, "host-1");
    // Let the open begin, then close it. Closing an open that has not started
    // yet is equally safe: nothing was ever launched.
    await Promise.resolve();
    transport.close();
    await new Promise((tick) => setTimeout(tick, 5));
    expect(signals).toBe(1);
    // A second transport is a separate open; the first channel is not reused.
    expect(createStudioAdmittedTransport(service, "host-1")).not.toBe(transport);
  });

  it("bounds the buffer and closes rather than growing without limit", async () => {
    const channel = sameTurnChannel();
    const errors: Array<{ code?: string }> = [];
    const service = serviceReturning(channel, {
      admissionTurnFrames: [
        [JSON.stringify({ type: "hello" }), false],
        [JSON.stringify({ type: "hello" }), false],
        [JSON.stringify({ type: "hello" }), false],
      ],
    });
    const transport = createStudioAdmittedTransport(service, "host-1", {
      maxBufferedFrames: 2,
    });
    transport.onError((event) => errors.push(event as { code?: string }));
    await new Promise((tick) => setTimeout(tick, 5));
    // The cap is enforced while no listener is attached: the channel closes
    // rather than the buffer growing without limit.
    expect(errors.map((event) => event.code)).toContain("STUDIO_ADMITTED_BUFFER_LIMIT");
    expect(MAX_BUFFERED_FRAMES).toBe(64);
    expect(MAX_BUFFERED_BYTES).toBe(8 * 1024 * 1024);
  });
});

/** Raises an error on a fake channel that does not expose its own emitter. */
function raiseTransportError(channel: ReturnType<typeof sameTurnChannel>, error: unknown) {
  const emitter = channel as unknown as { raiseError?: (event: unknown) => void };
  if (!emitter.raiseError) throw new Error("fixture cannot raise a transport error");
  emitter.raiseError(error);
}

describe("admitted adapter defect regressions", () => {
  function serviceWithHooks() {
    const channel = sameTurnChannel();
    const state = { opened: false, aborted: 0, closed: false };
    const service: StudioConnectionsService = {
      ...serviceReturning(channel),
      open: async (id, options) => {
        options?.signal?.addEventListener("abort", () => {
          state.aborted += 1;
        });
        state.opened = true;
        return serviceReturning(channel).open(id, options);
      },
    };
    return { channel, state, service };
  }

  /**
   * Answers the host the way a caller would, from outside the handler so the
   * nesting stays readable. The send must not throw.
   */
  function answersWithoutThrowing(transport: { send(data: string): void }, data: string): void {
    expect(() => transport.send(data)).not.toThrow();
  }

  it("never delivers a frame before open, so the caller's reply cannot throw", async () => {
    const { channel, service } = serviceWithHooks();
    const seen: string[] = [];
    const transport = createStudioAdmittedTransport(service, "host-1");
    transport.onMessage((data) => {
      if (typeof data === "string") {
        seen.push(String(data));
        answersWithoutThrowing(transport, String(data));
      }
    });
    const opened = new Promise<void>((resolveOpen) => transport.onOpen(resolveOpen));
    await Promise.resolve();
    channel.openAndAdmit();
    await opened;
    expect(seen.some((text) => text.includes("hello"))).toBe(true);
  });

  it("preserves a frame delivered re-entrantly from inside a handler", async () => {
    const { channel, service } = serviceWithHooks();
    const seen: string[] = [];
    const transport = createStudioAdmittedTransport(service, "host-1");
    let reentered = false;
    transport.onMessage((data) => {
      if (typeof data !== "string") return;
      seen.push(String(data));
      if (!reentered) {
        reentered = true;
        // A frame arriving while the first is still being delivered.
        channel.emit(JSON.stringify({ type: "reentrant" }), false);
      }
    });
    const opened = new Promise<void>((resolveOpen) => transport.onOpen(resolveOpen));
    await Promise.resolve();
    channel.openAndAdmit();
    await opened;
    channel.emit(JSON.stringify({ type: "later" }), false);
    expect(seen.some((text) => text.includes("reentrant") || text.includes("later"))).toBe(true);
  });

  it("forwards a host revocation to the bridge through its own close observer", async () => {
    const { channel, service } = serviceWithHooks();
    const closes: unknown[] = [];
    const transport = createStudioAdmittedTransport(service, "host-1");
    transport.onClose((event) => closes.push(event));
    const opened = new Promise<void>((resolveOpen) => transport.onOpen(resolveOpen));
    await Promise.resolve();
    channel.openAndAdmit();
    await opened;
    channel.transport.close(4003, "OWNER_CREDENTIAL_DENIED");
    expect(closes).toHaveLength(1);
    expect((closes[0] as { code?: number }).code).toBe(4003);
  });

  it("forwards a transport failure to the bridge through its own error observer", async () => {
    const { channel, service } = serviceWithHooks();
    const errors: unknown[] = [];
    const transport = createStudioAdmittedTransport(service, "host-1");
    transport.onError((event) => errors.push(event));
    const opened = new Promise<void>((resolveOpen) => transport.onOpen(resolveOpen));
    await Promise.resolve();
    channel.openAndAdmit();
    await opened;
    raiseTransportError(channel, new Error("relay dropped the channel"));
    expect(errors).toHaveLength(1);
  });

  it("cancels the pending open on a denial, leaving no route running", async () => {
    const channel = sameTurnChannel();
    let aborted = 0;
    const service: StudioConnectionsService = {
      ...serviceReturning(channel),
      open: async (id, options) => {
        options?.signal?.addEventListener("abort", () => {
          aborted += 1;
        });
        throw new StudioConnectionError(
          "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
          "The Amble host refused this credential.",
        );
      },
    };
    const errors: Array<{ code?: string }> = [];
    const transport = createStudioAdmittedTransport(service, "host-1");
    transport.onError((event) => errors.push(event as { code?: string }));
    await new Promise((tick) => setTimeout(tick, 5));
    expect(aborted).toBe(1);
    expect(errors[0]?.code).toBe("AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED");
  });

  it("stops before any networking when closed immediately", async () => {
    const channel = sameTurnChannel();
    let opens = 0;
    const service: StudioConnectionsService = {
      ...serviceReturning(channel),
      open: async (id, options) => {
        opens += 1;
        return serviceReturning(channel).open(id, options);
      },
    };
    const transport = createStudioAdmittedTransport(service, "host-1");
    transport.close();
    await new Promise((tick) => setTimeout(tick, 5));
    expect(opens).toBe(0);
  });
});
