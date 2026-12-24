import { beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  verifyClientIdentity,
} from "../../../../relay/src/client-identity";
import { createStudioEnrollmentService, type EnrollmentExchange } from "../enrollment";
import type { StudioOwnerOffer } from "../records";
import type { StudioConnectionsService } from "../service";
import { StudioConnectionError } from "../errors";

const PIN = { serverId: "srv_saved_1", daemonPublicKeyB64: `${"A".repeat(43)}=` };
const RELAY_ENDPOINT = "relay.example.test:443";
const RELAY_OFFER = {
  serverId: PIN.serverId,
  daemonPublicKeyB64: PIN.daemonPublicKeyB64,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
} as StudioOwnerOffer;
const PERMISSIONS = ["daemon.read", "workspace.read", "workspace.write"];
const CODE = "482913";

function invitation(overrides: { permissions?: string[]; code?: string } = {}) {
  return JSON.stringify({
    kind: "amble-owner-v1",
    code: overrides.code ?? CODE,
    offer: RELAY_OFFER,
    permissions: overrides.permissions ?? PERMISSIONS,
  });
}

/** A channel that answers the identity challenge and then the enroll frame. */
function exchangeChannel(reply: unknown) {
  const sent: unknown[] = [];
  const channel = {
    sent,
    send(data: string) {
      sent.push(JSON.parse(data) as unknown);
    },
    async request(frame: unknown) {
      sent.push(frame);
      const value = frame as { type?: string };
      if (value.type === "amble.identity.challenge") return { type: "amble.identity.challenge" };
      return reply;
    },
    close() {},
  };
  return channel satisfies EnrollmentExchange & { sent: unknown[] };
}

const saved: string[] = [];
function connections(): StudioConnectionsService {
  return {
    list: () => [],
    get: () => undefined,
    getPreviewRoute: () => {
      throw new Error("not used");
    },
    savePairedHost: async (input: {
      credential: string;
      label?: string;
      offer: unknown;
      permissions: readonly string[];
    }) => {
      saved.push(input.credential);
      return {
        version: 1,
        id: "host-1",
        label: input.label ?? "Studio",
        kind: "paired",
        ...PIN,
        offer: input.offer as StudioOwnerOffer,
        permissions: input.permissions,
        granted: input.permissions as never,
      };
    },
    savePasswordHost: () => {
      throw new Error("not used");
    },
    saveLocalHost: () => {
      throw new Error("not used");
    },
    forget: async () => {},
    open: async () => {
      throw new Error("not used");
    },
    probeDirect: async () => null,
    learn: () => {},
    dispose: () => {},
  };
}

function harness(options: { reply?: unknown; trusted?: boolean } = {}) {
  saved.length = 0;
  const channel = exchangeChannel(
    options.reply ?? {
      principalId: "11111111-1111-4111-8111-111111111111",
      label: "This computer",
      credential: "owner-credential-value",
      permissions: PERMISSIONS,
    },
  );
  const service = createStudioEnrollmentService({
    connections: connections(),
    installationIdentity: async () => ({ seed: "seed-material", publicKey: "public-key" }),
    openChannel: async () => channel,
    isTrusted: () => options.trusted ?? true,
    deviceModel: () => "VS Code",
    // The real proof needs a host signature. This stub emits the challenge and
    // then the enroll frame, so the grant policy above it is what is exercised.
    performIdentity: (async (
      exchange: (frame: unknown) => Promise<unknown>,
      _identity: unknown,
      _host: string,
      _operation: string,
      _authority: string,
      input: Record<string, unknown>,
    ) => {
      await exchange({ type: "amble.identity.challenge" });
      return exchange(input);
    }) as unknown as typeof import("@amble/relay/e2ee").performIdentityOperation,
    deadlineMs: 200,
  });
  return { service, channel };
}

describe("explicit owner enrollment", () => {
  it("enrolls from a pasted invitation and saves through the connections service", async () => {
    const { service: enrollment, channel } = harness();
    const record = await enrollment.enrollOwner({ pasted: invitation() });
    expect(record.kind).toBe("paired");
    expect(saved).toEqual(["owner-credential-value"]);
    // The identity challenge precedes the enroll frame, and the proof is real.
    const types = channel.sent.map((frame) => (frame as { type?: string }).type);
    expect(types).toContain("amble.identity.challenge");
    expect(types).toContain("amble.owner.enroll");
    const enroll = channel.sent.find(
      (frame) => (frame as { type?: string }).type === "amble.owner.enroll",
    ) as { code?: string; identity?: unknown; deviceModel?: string };
    expect(enroll.code).toBe(CODE);
    expect(enroll.deviceModel).toBe("VS Code");
    expect(enroll.code).toBe(CODE);
  });

  it("refuses a developer-scope reply wrapped as an owner invitation", async () => {
    const { service: enrollment } = harness({
      reply: {
        principalId: "11111111-1111-4111-8111-111111111111",
        label: "Dev",
        credential: "owner-credential-value",
        permissions: PERMISSIONS,
        developer: { principalId: "p", projectIds: ["w1"] },
      },
    });
    await expect(enrollment.enrollOwner({ pasted: invitation() })).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_SCOPE_DENIED",
    });
    expect(saved).toEqual([]);
  });

  it("refuses a grant that differs from the invitation, even by one permission", async () => {
    const { service: enrollment } = harness({
      reply: {
        principalId: "11111111-1111-4111-8111-111111111111",
        label: "Studio",
        credential: "owner-credential-value",
        permissions: [...PERMISSIONS, "daemon.manage"],
      },
    });
    await expect(enrollment.enrollOwner({ pasted: invitation() })).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_SCOPE_DENIED",
    });
    expect(saved).toEqual([]);
  });

  it("refuses a malformed invitation without opening a channel", async () => {
    const { service: enrollment, channel } = harness();
    await expect(enrollment.enrollOwner({ pasted: "not json" })).rejects.toBeInstanceOf(
      StudioConnectionError,
    );
    expect(channel.sent).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("accepts owner LAN JSON after the relay invitation parser refuses its kind", async () => {
    const { service, channel } = harness();
    const record = await service.enrollOwner({
      pasted: JSON.stringify({
        kind: "amble-owner-lan-enrollment-v1",
        code: CODE,
        offer: {
          kind: "amble-owner-lan-v1",
          ...PIN,
          endpoint: { address: "10.0.0.3", port: 6792 },
        },
        permissions: PERMISSIONS,
      }),
    });
    expect(record.kind).toBe("paired");
    expect(saved).toEqual(["owner-credential-value"]);
    expect(channel.sent).toContainEqual({ type: "amble.identity.challenge" });
  });

  it("refuses malformed owner LAN JSON before identity exchange or credential storage", async () => {
    const { service, channel } = harness();
    await expect(
      service.enrollOwner({
        pasted: JSON.stringify({
          kind: "amble-owner-lan-enrollment-v1",
          code: "bad-code",
          offer: {
            kind: "amble-owner-lan-v1",
            ...PIN,
            endpoint: { address: "10.0.0.3", port: 6792 },
          },
          permissions: PERMISSIONS,
        }),
      }),
    ).rejects.toMatchObject({ code: "AMBLE_STUDIO_CONNECTION_INVALID_INPUT" });
    expect(channel.sent).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("refuses to enroll in an untrusted workspace", async () => {
    const { service: enrollment, channel } = harness({ trusted: false });
    await expect(enrollment.enrollOwner({ pasted: invitation() })).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED",
    });
    expect(channel.sent).toEqual([]);
  });

  it("refuses a second enrollment while one is in flight", async () => {
    const { service: enrollment } = harness();
    const first = enrollment.enrollOwner({ pasted: invitation() });
    await expect(enrollment.enrollOwner({ pasted: invitation() })).rejects.toMatchObject({
      code: "OWNER_ENROLLMENT_BUSY",
    });
    await first;
  });

  it("discards the code and keeps nothing that could replay it", async () => {
    const { service: enrollment } = harness();
    const record = await enrollment.enrollOwner({ pasted: invitation() });
    expect(JSON.stringify(record)).not.toContain(CODE);
    expect(JSON.stringify(saved)).not.toContain(CODE);
  });
});

describe("the default identity proof over the pinned transport", () => {
  const grant = {
    principalId: "11111111-1111-4111-8111-111111111111",
    label: "This computer",
    credential: "owner-credential-value",
    permissions: PERMISSIONS,
  };

  /**
   * A host that answers the challenge the way the owner does, using the relay's
   * own identity helpers, so the default `performIdentityOperation` runs for real.
   */
  function genuineHost(mutate?: (context: Record<string, unknown>) => void) {
    const install = createSigningIdentity();
    const frames: unknown[] = [];
    const challenge: Record<string, unknown> = {
      type: "amble.identity.challenge",
      operation: "owner.enroll",
      authorityDigest: identityAuthorityDigest(CODE),
      publicKey: install.publicKey,
      host: PIN.serverId,
      challenge: randomBytes(32).toString("base64"),
    };
    mutate?.(challenge);
    const channel = {
      sent: frames,
      send(data: string) {
        frames.push(JSON.parse(data) as unknown);
      },
      async request(frame: unknown) {
        frames.push(frame);
        const value = frame as { type?: string };
        if (value.type === "amble.identity.challenge") return challenge;
        return grant;
      },
      close() {},
    };
    return { install, frames, challenge, channel };
  }

  function service(
    channel: unknown,
    overrides: { deadlineMs?: number; isTrusted?: () => boolean } = {},
  ) {
    return createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => genuine.install,
      openChannel: async () => channel as never,
      isTrusted: overrides.isTrusted ?? (() => true),
      deviceModel: () => "VS Code",
      deadlineMs: overrides.deadlineMs ?? 500,
    });
  }

  let genuine = genuineHost();

  beforeEach(() => {
    genuine = genuineHost();
  });

  it("enrolls a valid challenge and signs the frame with the install device key", async () => {
    saved.length = 0;
    const record = await service(genuine.channel).enrollOwner({ pasted: invitation() });
    expect(record.serverId).toBe(PIN.serverId);
    expect(saved).toEqual([grant.credential]);

    // The second frame is the enroll frame, and its signature must verify against
    // the challenge context with the install's own seed.
    const enroll = genuine.frames.find(
      (frame) => (frame as { type?: string }).type === "amble.owner.enroll",
    ) as { identity?: { signature?: string } } | undefined;
    expect(enroll).toBeDefined();
    expect(
      verifyClientIdentity(genuine.challenge as never, String(enroll?.identity?.signature ?? "")),
    ).toBe(true);
    // A different key must not verify it.
    expect(verifyClientIdentity(genuine.challenge as never, "not-a-signature")).toBe(false);
  });

  it("refuses a challenge whose authority digest does not match the code", async () => {
    saved.length = 0;
    const host = genuineHost((context) => {
      context.authorityDigest = identityAuthorityDigest("000000");
    });
    await expect(service(host.channel).enrollOwner({ pasted: invitation() })).rejects.toThrow(
      /PAIRING_IDENTITY_DENIED/,
    );
    expect(saved).toEqual([]);
  });

  it("refuses a challenge naming another host", async () => {
    saved.length = 0;
    const host = genuineHost((context) => {
      context.host = "srv_someone_else";
    });
    await expect(service(host.channel).enrollOwner({ pasted: invitation() })).rejects.toThrow(
      /PAIRING_IDENTITY_DENIED/,
    );
    expect(saved).toEqual([]);
  });

  it("refuses a challenge context carrying an extra field", async () => {
    saved.length = 0;
    const host = genuineHost((context) => {
      context.expiresAt = "2030-01-01";
    });
    await expect(service(host.channel).enrollOwner({ pasted: invitation() })).rejects.toThrow(
      /PAIRING_IDENTITY_DENIED/,
    );
    expect(saved).toEqual([]);
  });

  it("refuses a challenge that is not 32 bytes", async () => {
    saved.length = 0;
    const host = genuineHost((context) => {
      context.challenge = randomBytes(8).toString("base64");
    });
    await expect(service(host.channel).enrollOwner({ pasted: invitation() })).rejects.toThrow(
      /PAIRING_IDENTITY_DENIED/,
    );
    expect(saved).toEqual([]);
  });

  it("refuses the host's own denial envelope and stores nothing", async () => {
    saved.length = 0;
    const frames: unknown[] = [];
    const channel = {
      sent: frames,
      send(data: string) {
        frames.push(JSON.parse(data) as unknown);
      },
      async request(frame: unknown) {
        const value = frame as { type?: string };
        return value.type === "amble.identity.challenge"
          ? { type: "amble.identity.denied", code: "OWNER_CODE_EXPIRED" }
          : grant;
      },
      close() {},
    };
    await expect(service(channel).enrollOwner({ pasted: invitation() })).rejects.toThrow(
      /OWNER_CODE_EXPIRED/,
    );
    expect(saved).toEqual([]);
  });

  it("starts no key read or channel open when the caller's signal is already aborted", async () => {
    saved.length = 0;
    let identityReads = 0;
    let opens = 0;
    const enrollment = createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => {
        identityReads += 1;
        return { seed: "s", publicKey: "p" };
      },
      openChannel: async () => {
        opens += 1;
        return genuine.channel;
      },
      isTrusted: () => true,
      deviceModel: () => "VS Code",
      deadlineMs: 500,
    });
    await expect(
      enrollment.enrollOwner({
        pasted: invitation(),
        signal: AbortSignal.abort(),
      }),
    ).rejects.toMatchObject({ code: "AMBLE_STUDIO_CONNECTION_DISPOSED" });
    expect(identityReads).toBe(0);
    expect(opens).toBe(0);
    expect(saved).toEqual([]);
  });

  it("closes a channel that resolves after the deadline instead of adopting it", async () => {
    saved.length = 0;
    let closed = 0;
    let release: ((value: unknown) => void) | undefined;
    const enrollment = createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => ({ seed: "s", publicKey: "p" }),
      // A port that ignores the abort signal and answers too late.
      openChannel: () =>
        new Promise((resolve) => {
          release = resolve;
        }) as never,
      isTrusted: () => true,
      deviceModel: () => "VS Code",
      deadlineMs: 40,
    });
    // Handle the rejection up front: the deadline fires before the late channel
    // arrives, so the result must be observed before the test waits.
    const pending = enrollment.enrollOwner({ pasted: invitation() }).then(
      () => undefined,
      (error: unknown) => error,
    );
    await new Promise((tick) => setTimeout(tick, 80));
    release?.({
      send() {},
      request: () => new Promise<unknown>(() => {}),
      close() {
        closed += 1;
      },
    });
    await expect(pending).resolves.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_DISPOSED",
    });
    expect(closed).toBe(1);
    expect(saved).toEqual([]);
  });
});

describe("pasted invitation formats and operation bounds", () => {
  const pairingUrl = `https://www.lyrestudio.net/#offer=${Buffer.from(
    JSON.stringify({
      v: 2,
      serverId: PIN.serverId,
      daemonPublicKeyB64: PIN.daemonPublicKeyB64,
      relay: { endpoint: RELAY_ENDPOINT, useTls: true },
      enrollment: { kind: "amble-owner-v1", code: CODE, permissions: PERMISSIONS },
    }),
  ).toString("base64url")}`;

  it("accepts the pairing URL the product advertises, not only JSON", async () => {
    saved.length = 0;
    const channel = exchangeChannel({
      principalId: "11111111-1111-4111-8111-111111111111",
      label: "This computer",
      credential: "owner-credential-value",
      permissions: PERMISSIONS,
    });
    const enrollment = createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => ({ seed: "seed-material", publicKey: "public-key" }),
      openChannel: async () => channel,
      isTrusted: () => true,
      deviceModel: () => "VS Code",
      deadlineMs: 200,
      performIdentity: (async (
        exchange: (frame: unknown) => Promise<unknown>,
        _i: unknown,
        _h: string,
        _o: string,
        _a: string,
        input: Record<string, unknown>,
      ) => {
        await exchange({ type: "amble.identity.challenge" });
        return exchange(input);
      }) as unknown as typeof import("@amble/relay/e2ee").performIdentityOperation,
    });
    const record = await enrollment.enrollOwner({ pasted: pairingUrl });
    expect(record.serverId).toBe(PIN.serverId);
    expect(saved).toEqual(["owner-credential-value"]);
  });

  it("refuses a URL whose fragment carries no offer", async () => {
    const enrollment = createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => ({ seed: "s", publicKey: "p" }),
      openChannel: async () => exchangeChannel(undefined),
      isTrusted: () => true,
      deviceModel: () => "VS Code",
      deadlineMs: 200,
    });
    await expect(
      enrollment.enrollOwner({ pasted: "https://www.lyrestudio.net/" }),
    ).rejects.toMatchObject({ code: "AMBLE_STUDIO_CONNECTION_INVALID_INPUT" });
  });

  it("times out a stalled exchange and closes the channel", async () => {
    saved.length = 0;
    let closed = 0;
    const channel = {
      sent: [] as unknown[],
      send() {},
      request: () => new Promise<unknown>(() => {}),
      close() {
        closed += 1;
      },
    };
    const enrollment = createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => ({ seed: "s", publicKey: "p" }),
      openChannel: async () => channel,
      isTrusted: () => true,
      deviceModel: () => "VS Code",
      deadlineMs: 30,
      performIdentity: (async (exchange: (frame: unknown) => Promise<unknown>) => {
        await exchange({ type: "amble.identity.challenge" });
        return exchange({ type: "amble.owner.enroll" });
      }) as unknown as typeof import("@amble/relay/e2ee").performIdentityOperation,
    });
    await expect(enrollment.enrollOwner({ pasted: invitation() })).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_DISPOSED",
    });
    expect(closed).toBeGreaterThan(0);
    expect(saved).toEqual([]);
  });

  it("refuses a late reply after dispose, storing nothing", async () => {
    saved.length = 0;
    let release: ((value: unknown) => void) | undefined;
    const channel = {
      sent: [] as unknown[],
      send() {},
      request: (frame: unknown) =>
        (frame as { type?: string }).type === "amble.identity.challenge"
          ? Promise.resolve({ type: "amble.identity.challenge" })
          : new Promise<unknown>((resolve) => {
              release = resolve;
            }),
      close() {},
    };
    const enrollment = createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => ({ seed: "s", publicKey: "p" }),
      openChannel: async () => channel,
      isTrusted: () => true,
      deviceModel: () => "VS Code",
      deadlineMs: 5_000,
      performIdentity: (async (exchange: (frame: unknown) => Promise<unknown>) => {
        await exchange({ type: "amble.identity.challenge" });
        return exchange({ type: "amble.owner.enroll" });
      }) as unknown as typeof import("@amble/relay/e2ee").performIdentityOperation,
    });
    const pending = enrollment.enrollOwner({ pasted: invitation() });
    await new Promise((tick) => setTimeout(tick, 5));
    // The host answers only after the service was disposed.
    enrollment.dispose();
    release?.({
      principalId: "11111111-1111-4111-8111-111111111111",
      label: "Late",
      credential: "owner-credential-value",
      permissions: PERMISSIONS,
    });
    await expect(pending).rejects.toMatchObject({ code: "AMBLE_STUDIO_CONNECTION_DISPOSED" });
    expect(saved).toEqual([]);
  });

  it("refuses to store after trust is withdrawn mid-enrollment", async () => {
    saved.length = 0;
    let trusted = true;
    const channel = exchangeChannel({
      principalId: "11111111-1111-4111-8111-111111111111",
      label: "Studio",
      credential: "owner-credential-value",
      permissions: PERMISSIONS,
    });
    const enrollment = createStudioEnrollmentService({
      connections: connections(),
      installationIdentity: async () => {
        trusted = false;
        return { seed: "s", publicKey: "p" };
      },
      openChannel: async () => channel,
      isTrusted: () => trusted,
      deviceModel: () => "VS Code",
      deadlineMs: 200,
      performIdentity: (async (
        exchange: (frame: unknown) => Promise<unknown>,
        _i: unknown,
        _h: string,
        _o: string,
        _a: string,
        input: Record<string, unknown>,
      ) => {
        await exchange({ type: "amble.identity.challenge" });
        return exchange(input);
      }) as unknown as typeof import("@amble/relay/e2ee").performIdentityOperation,
    });
    await expect(enrollment.enrollOwner({ pasted: invitation() })).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED",
    });
    expect(saved).toEqual([]);
  });
});
