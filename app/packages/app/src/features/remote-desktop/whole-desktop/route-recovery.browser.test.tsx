/**
 * Chromium integration, not installed-network acceptance. Hosted LAN uses the
 * browser public adapter; overlay uses the native public adapter with an
 * injected SecureStore/discovery boundary. Both use real encrypted channels,
 * admission, DaemonClient, controller snapshots and the shipped route label.
 * No real LAN/relay server, Electron IPC or OS input injection is exercised.
 */
import React, { act, createElement, useSyncExternalStore, type ElementType } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import {
  createClientChannel,
  createDaemonChannel,
  exportPublicKey,
  generateKeyPair,
  type Transport,
} from "@getpaseo/relay/e2ee";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DaemonTransportFactory } from "@getpaseo/client/internal/daemon-client-transport-types";
import type { OwnerConnectionOffer, OwnerLanOffer } from "@getpaseo/protocol/owner-lan";
import type { OwnerOverlayOffer, RemoteOffer } from "@getpaseo/protocol/remote-access";
import type {
  SessionInboundMessage,
  SessionOutboundMessage,
  WSInboundMessage,
} from "@getpaseo/protocol/messages";
import type { StreamInputEvent, StreamSignal } from "@getpaseo/protocol/remote-desktop";
import type { EnrollmentRecord } from "@/features/remote-routes/remote-access/client/enrollment-client";
import { createNativeOwnerTransportFactory as browserFactory } from "@/features/remote-routes/remote-access/client";
import { createNativeOwnerTransportFactory as nativeFactory } from "@/features/remote-routes/remote-access/client/index.native";
import {
  HostRuntimeController,
  isHostRuntimeConnected,
  useHosts,
  useHostRuntimeSnapshot,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { MobileHostCard } from "@/features/navigation/product-navigation/mobile-host-card";
import { createWebRtcPeer, type RemotePeer } from "@/features/remote-desktop/remote-app";
import { defaultHostAppearance } from "@/hosts/appearance";
import type { HostProfile } from "@/types/host-connection";
import { i18n } from "@/i18n/i18next";
import { DesktopViewer } from "./viewer.web";

const bridge = vi.hoisted(() => ({ current: null as RouteFixture | null }));
// Shortcut storage is independent of this encrypted-route recovery fixture.
// The voice microphone has its own tests; it needs the app's settings and query providers.
vi.mock("@/features/remote-desktop/agent-voice", () => ({
  AgentVoiceOverlay: () => null,
  AgentVoiceSettingRow: () => null,
  useViewerAgentContext: () => null,
}));
// The viewer's device switches are covered by their own tests; this one keeps the app row off so its fixture host sees no extra requests.
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({
    settings: {
      remoteDesktopAppRow: false,
      remoteDesktopOneSurfaceKeyboard: false,
      remoteDesktopPointerAcceleration: false,
    },
    isLoading: false,
    error: null,
    updateSettings: async () => undefined,
  }),
}));
vi.mock("@/hooks/use-keyboard-shortcut-overrides", () => ({
  useKeyboardShortcutOverrides: () => ({ overrides: {} }),
}));
const current = () => {
  if (!bridge.current) throw new Error("No route fixture");
  return bridge.current;
};

// Retain the production exchange and all route/admission decisions. Only the
// network opener is replaced with a real encrypted, pinned in-memory wire pair.
vi.mock("@/utils/native-encrypted-relay", async (original) => ({
  ...(await original<typeof import("@/utils/native-encrypted-relay")>()),
  openRelayChannel: (offer: OwnerConnectionOffer, _socket: unknown, signal?: AbortSignal) =>
    current().open(offer, signal),
  openNativeChannel: (offer: OwnerConnectionOffer, signal?: AbortSignal) =>
    current().open(offer, signal),
  openPinnedEncryptedChannel: (offer: OwnerConnectionOffer, _url: string, signal?: AbortSignal) =>
    current().open(offer, signal),
}));
vi.mock("expo/fetch", () => ({ fetch: globalThis.fetch }));
vi.mock(
  "@/features/remote-routes/remote-access/client/native-discovery",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/features/remote-routes/remote-access/client/native-discovery")
    >()),
    discoverNearbyOwnerHosts: async () => [],
  }),
);
vi.mock("@/features/remote-routes/remote-access/client/store.native", () => ({
  readOwnerRecord: async () => ({ ...current().nativeRecord }),
  allOwnerRecords: async () => [current().nativeRecord],
  checkOwnerCapacity: async () => {},
  saveOwnerRecord: async (record: EnrollmentRecord) => {
    current().nativeRecord = record;
  },
  forgetOwnerRecord: async () => {},
  saveOwnerAccountRelayRoute: async () => false,
  saveOwnerLanOffer: async (record: EnrollmentRecord, offer: OwnerLanOffer | null) => {
    expect(record.credential).toBe(current().credential);
    current().nativeRecord = { ...current().nativeRecord, lanOffer: offer ?? undefined };
  },
  saveOwnerRelayOffer: async (record: EnrollmentRecord, offer: RemoteOffer | null) => {
    expect(record.credential).toBe(current().credential);
    current().nativeRecord = { ...current().nativeRecord, relayOffer: offer ?? undefined };
  },
  saveOwnerOverlayOffer: async (record: EnrollmentRecord, offer: OwnerOverlayOffer | null) => {
    expect(record.credential).toBe(current().credential);
    current().nativeRecord = { ...current().nativeRecord, overlayOffer: offer ?? undefined };
  },
}));

// Hook bindings subscribe to the real controller; they never synthesize route,
// status, client identity or a successful connection snapshot.
// A manual importOriginal factory holds the browser module route while this
// runtime's dependent modules import it again. Spy mode retains the real
// controller without that asynchronous module-loading cycle.
vi.mock("@/runtime/host-runtime", { spy: true });
const useSnapshot = () => {
  const controller = current().controller;
  return useSyncExternalStore(
    (listener) => controller.subscribe(listener),
    () => controller.getSnapshot(),
  );
};
vi.mock("@/stores/mobile-host-selection-store", () => ({
  useMobileHostSelection: (select: (state: { serverIds: string[] }) => unknown) =>
    select({ serverIds: ["route-host"] }),
}));
vi.mock("expo-router", () => ({
  router: { replace: vi.fn(), push: vi.fn(), back: vi.fn() },
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  useSegments: () => [],
  useNavigation: () => ({ addListener: () => () => undefined, isFocused: () => true }),
  useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
  usePathname: () => "/remote-desktop",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));
vi.mock("react-native-unistyles", async (original) => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    ...(await original<typeof import("react-native-unistyles")>()),
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles:
      (component: ElementType, map?: (theme: typeof darkTheme) => object) =>
      (props: Record<string, unknown>) =>
        createElement(component, {
          ...map?.(darkTheme),
          ...(typeof props.uniProps === "function" ? props.uniProps(darkTheme) : {}),
          ...props,
        }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});

const HOST = "route-host";
const OWNER_STORAGE = "lyre.owner.browser-hosts.v1";
const LAN_STORAGE = "lyre.owner.browser-lan-routes.v1";
const waitFor = (assertion: () => void, timeout = 5_000) =>
  vi.waitFor(assertion, { timeout, interval: 25 });
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}
type Gate = ReturnType<typeof gate>;
interface WireChannel {
  direct: boolean;
  closed: boolean;
  admitted: boolean;
  closeCalls: number;
  received: string[];
  messages: Set<(data: string | ArrayBuffer) => void>;
  closes: Set<(code: number) => void>;
  sendHost: (message: unknown) => Promise<void>;
  close: () => void;
}
interface DesktopLease {
  id: string;
  channel: WireChannel;
  peer: RTCPeerConnection;
  stream: MediaStream;
  oscillator: OscillatorNode;
  audio: AudioContext;
  paint: ReturnType<typeof setInterval>;
  stopped: boolean;
  attached: boolean;
  request: Extract<SessionInboundMessage, { type: "stream.desktop.open.request" }>;
  inputs: StreamInputEvent[];
  candidates: RTCIceCandidateInit[];
}
const desktopSource = { kind: "screen", id: "screen-1" } as const;
const noop = () => {};
const unexpectedEnrollment = () => {
  throw new Error("Unexpected enrollment");
};

class RouteFixture {
  readonly keys = generateKeyPair();
  readonly credential = "route-acceptance-fixture-only-credential";
  readonly relay: RemoteOffer = {
    serverId: HOST,
    daemonPublicKeyB64: exportPublicKey(this.keys.publicKey),
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  };
  readonly lan: OwnerLanOffer = {
    kind: "amble-owner-lan-v1",
    serverId: HOST,
    daemonPublicKeyB64: this.relay.daemonPublicKeyB64,
    endpoint: { address: "192.168.1.44", port: 6792 },
  };
  readonly overlay: OwnerOverlayOffer = {
    kind: "amble-owner-overlay-v1",
    serverId: HOST,
    daemonPublicKeyB64: this.relay.daemonPublicKeyB64,
    endpoint: { address: "100.101.102.103", port: 6792 },
  };
  nativeRecord: EnrollmentRecord = {
    principalId: "fixture-owner",
    label: "Browser fixture",
    credential: this.credential,
    permissions: ["workspace.read", "workspace.write"],
    offer: this.relay,
  };
  readonly host: HostProfile = {
    serverId: HOST,
    label: "Route acceptance computer",
    appearance: defaultHostAppearance(),
    lifecycle: {},
    createdAt: "2026-10-03T00:00:00Z",
    updatedAt: "2026-10-03T00:00:00Z",
    preferredConnectionId: "saved-relay",
    connections: ["saved-relay", "newer-selection"].map((id) => ({
      id,
      type: "relay",
      relayEndpoint: this.relay.relayEndpoint,
      useTls: true,
      daemonPublicKeyB64: this.relay.daemonPublicKeyB64,
    })),
  };
  readonly controller: HostRuntimeController;
  readonly channels: WireChannel[] = [];
  readonly leases: DesktopLease[] = [];
  readonly work = new Set<Promise<void>>();
  readonly errors: unknown[] = [];
  readonly hellos: string[] = [];
  readonly routeHistory: Array<{ online: boolean; route: string | undefined }> = [];
  readonly timers = new Map<Parameters<typeof clearInterval>[0], { started: number }>();
  readonly allTimers: Array<{ started: number }> = [];
  readonly routeDeadlines = new Map<Parameters<typeof clearTimeout>[0], number>();
  readonly openAttempts: Array<{ direct: boolean; at: number; signal?: AbortSignal }> = [];
  readonly gates: Gate[] = [];
  readonly viewerPeers: Array<{ peer: RemotePeer; close: ReturnType<typeof vi.fn> }> = [];
  readonly createViewerPeer: typeof createWebRtcPeer = (servers) => {
    const peer = createWebRtcPeer(servers);
    if (!peer) throw new Error("Real WebRTC unavailable");
    const close = vi.fn(peer.close);
    this.viewerPeers.push({ peer, close });
    peer.close = close;
    return peer;
  };
  directFailure: string | null = "PREVIEW_DISCONNECTED";
  probeGate: Gate | null = null;
  admissionGate: Gate | null = null;
  mediaGate: Gate | null = null;
  pendingOpens = 0;
  denyAdmission = false;
  revoked = false;
  admissionWaiting = false;
  mediaEnabled = false;
  root: Root | null = null;
  container: HTMLDivElement | null = null;
  readonly clientFactory: DaemonTransportFactory;
  private readonly unsubscribe: () => void;

  constructor(
    readonly kind: "lan" | "overlay",
    cached = true,
  ) {
    localStorage.setItem(OWNER_STORAGE, JSON.stringify([this.nativeRecord]));
    localStorage.setItem(
      LAN_STORAGE,
      JSON.stringify(cached && kind === "lan" ? [{ serverId: HOST, offer: this.lan }] : []),
    );
    if (kind === "overlay")
      this.nativeRecord = { ...this.nativeRecord, overlayOffer: this.overlay };
    const factory = kind === "overlay" ? nativeFactory(HOST) : browserFactory(HOST);
    if (!factory) throw new Error("Public owner adapter unavailable");
    this.clientFactory = factory;
    this.controller = new HostRuntimeController({
      host: this.host,
      deps: {
        getClientId: async () => "stable-route-fixture-client",
        createClient: ({ clientId }) =>
          new DaemonClient({
            url: `paseo-owner://${HOST}`,
            clientId,
            transportFactory: this.clientFactory,
            reconnect: { baseDelayMs: 50, maxDelayMs: 100 },
          }),
        // There is no host-profile alternative probe in this scenario: the
        // admitted adapter owns the 15-second recovery, not a scripted switch.
        connectToDaemon: async () => {
          throw new Error("Unexpected profile probe");
        },
      },
    });
    this.unsubscribe = this.controller.subscribe(() => {
      const snapshot = this.controller.getSnapshot();
      this.routeHistory.push({
        online: isHostRuntimeConnected(snapshot),
        route: snapshot.activeConnection?.type,
      });
    });
    const set = globalThis.setInterval.bind(globalThis);
    const clear = globalThis.clearInterval.bind(globalThis);
    vi.spyOn(globalThis, "setInterval").mockImplementation(((
      ...args: Parameters<typeof setInterval>
    ) => {
      const handle = set(...args);
      const ms = args[1];
      if (ms === 15_000) {
        const observed = { started: performance.now() };
        // Tracking only. The native real-time interval is never accelerated.
        this.timers.set(handle, observed);
        this.allTimers.push(observed);
      }
      return handle;
    }) as typeof setInterval);
    vi.spyOn(globalThis, "clearInterval").mockImplementation((handle) => {
      this.timers.delete(handle);
      return clear(handle);
    });
    const schedule = globalThis.setTimeout.bind(globalThis);
    const cancel = globalThis.clearTimeout.bind(globalThis);
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      ...args: Parameters<typeof setTimeout>
    ) => {
      const handle = schedule(...args);
      // Current direct selection, discovery and hosted-browser probe budgets.
      // Observe real deadlines; do not replace callbacks or advance their clock.
      const delay = args[1];
      if (delay === 1500 || delay === 6500 || delay === 10000)
        this.routeDeadlines.set(handle, performance.now() + delay);
      return handle;
    }) as typeof setTimeout);
    vi.spyOn(globalThis, "clearTimeout").mockImplementation((handle) => {
      this.routeDeadlines.delete(handle);
      return cancel(handle);
    });
  }

  hold(which: "probe" | "admission" | "media") {
    const held = gate();
    this.gates.push(held);
    if (which === "probe") this.probeGate = held;
    else if (which === "admission") this.admissionGate = held;
    else this.mediaGate = held;
    return held;
  }

  track(promise: Promise<void>) {
    const tracked = promise.catch((error: unknown) => {
      this.errors.push(error);
    });
    this.work.add(tracked);
    void tracked.finally(() => this.work.delete(tracked));
  }

  async open(offer: OwnerConnectionOffer, signal?: AbortSignal) {
    this.pendingOpens++;
    try {
      const direct = "kind" in offer;
      this.openAttempts.push({ direct, at: performance.now(), signal });
      expect(offer.serverId).toBe(HOST);
      expect(offer.daemonPublicKeyB64).toBe(this.relay.daemonPublicKeyB64);
      if (direct && this.directFailure) throw new Error(this.directFailure);
      if (direct && this.probeGate) {
        const held = this.probeGate;
        this.probeGate = null;
        // Intentionally ignores cancellation to exercise production late-open cleanup.
        await held.promise;
      }
      return await this.encryptedPair(offer, direct);
    } finally {
      this.pendingOpens--;
    }
  }

  private async encryptedPair(offer: OwnerConnectionOffer, direct: boolean) {
    const wire = (): Transport => ({
      send: () => {},
      close: () => {},
      onmessage: null,
      onclose: null,
      onerror: null,
    });
    const clientWire = wire(),
      hostWire = wire();
    const channel: WireChannel = {
      direct,
      closed: false,
      admitted: false,
      closeCalls: 0,
      received: [],
      messages: new Set(),
      closes: new Set(),
      sendHost: async () => {},
      close: () => {},
    };
    this.channels.push(channel);
    const closeWire = (code = 1000, reason = "fixture closed") => {
      if (channel.closed) return;
      channel.closed = true;
      clientWire.onclose?.(code, reason);
      hostWire.onclose?.(code, reason);
      for (const lease of this.leases.filter((item) => item.channel === channel))
        this.stopLease(lease);
    };
    clientWire.close = closeWire;
    hostWire.close = closeWire;
    clientWire.send = (data) => {
      queueMicrotask(() => {
        if (!channel.closed) hostWire.onmessage?.({ data, isBinary: typeof data !== "string" });
      });
    };
    hostWire.send = (data) => {
      queueMicrotask(() => {
        if (!channel.closed) clientWire.onmessage?.({ data, isBinary: typeof data !== "string" });
      });
    };
    const hostPending = createDaemonChannel(hostWire, this.keys, {
      onmessage: (data) => this.track(this.receive(channel, data)),
    });
    const client = await createClientChannel(clientWire, offer.daemonPublicKeyB64, {
      onmessage: (data) => {
        for (const handler of channel.messages) handler(data);
      },
      onclose: (code) => {
        for (const handler of channel.closes) handler(code);
      },
    });
    const host = await hostPending;
    channel.sendHost = async (message) => {
      if (!channel.closed) await host.send(JSON.stringify(message));
    };
    channel.close = () => {
      channel.closeCalls++;
      client.close();
      host.close();
    };
    await waitFor(() => expect(client.isOpen()).toBe(true));
    return {
      send: (data: string | ArrayBuffer) => client.send(data),
      close: channel.close,
      message: (handler: (data: string | ArrayBuffer) => void) => {
        channel.messages.add(handler);
        return () => {
          channel.messages.delete(handler);
        };
      },
      closed: (handler: (code: number) => void) => {
        channel.closes.add(handler);
        return () => {
          channel.closes.delete(handler);
        };
      },
    };
  }

  private async receive(channel: WireChannel, data: string | ArrayBuffer) {
    expect(typeof data).toBe("string");
    const raw = JSON.parse(data as string) as { type: string; credential?: string };
    channel.received.push(raw.type);
    if (raw.type === "lyre.owner.admit") {
      expect(raw.credential).toBe(this.credential);
      if (channel.direct && this.admissionGate) {
        this.admissionWaiting = true;
        await this.admissionGate.promise;
      }
      if (this.denyAdmission) {
        await channel.sendHost({ type: "lyre.identity.denied", code: "OWNER_ADMISSION_DENIED" });
        return;
      }
      channel.admitted = true;
      await channel.sendHost({ type: "lyre.owner.ready", relayOffer: this.relay });
      return;
    }
    expect(channel.admitted, "no application message before admission").toBe(true);
    const frame = raw as WSInboundMessage;
    if (frame.type === "hello") {
      this.hellos.push(frame.clientId);
      await this.announce(channel);
    } else if (frame.type === "ping") {
      await channel.sendHost({ type: "pong" });
    } else if (frame.type === "session") {
      await this.rpc(channel, frame.message);
    }
  }

  announce(channel = this.activeChannel(), lan?: OwnerLanOffer) {
    return this.send(channel, {
      type: "status",
      payload: {
        status: "server_info",
        serverId: HOST,
        hostname: "Route acceptance computer",
        permissions: this.nativeRecord.permissions,
        features: { streamWholeDesktop: true },
        ...(lan ? { authenticatedLanOffer: lan } : {}),
      },
    });
  }
  send(channel: WireChannel, message: SessionOutboundMessage) {
    return channel.sendHost({ type: "session", message });
  }
  activeChannel() {
    const active = this.channels.findLast((channel) => channel.admitted && !channel.closed);
    if (!active) throw new Error("No admitted fixture channel");
    return active;
  }

  private async rpc(channel: WireChannel, message: SessionInboundMessage) {
    switch (message.type) {
      case "ping":
        await this.send(channel, {
          type: "pong",
          payload: {
            requestId: message.requestId,
            clientSentAt: message.clientSentAt,
            serverReceivedAt: Date.now(),
            serverSentAt: Date.now(),
          },
        });
        break;
      case "stream.desktop.status.request":
        await this.send(channel, {
          type: "stream.desktop.status.response",
          payload: {
            requestId: message.requestId,
            availability: {
              available: !this.revoked,
              protocol: "native",
              reason: this.revoked ? "access-denied" : null,
              grant: "desktop-control",
              systemAudio: true,
              screens: [{ id: "screen-1", label: "Fixture screen", width: 320, height: 180 }],
            },
          },
        });
        break;
      case "stream.desktop.open.request": {
        if (this.revoked) {
          await this.send(channel, {
            type: "stream.desktop.open.response",
            payload: {
              requestId: message.requestId,
              result: { status: "denied", code: "STREAM_REVOKED" },
            },
          });
          break;
        }
        expect(message.grant).toBe("desktop-control");
        expect(message.screenId).toBe("screen-1");
        expect(message.systemAudio).toBe(true);
        const lease = this.createLease(channel, message);
        await this.send(channel, {
          type: "stream.desktop.open.response",
          payload: {
            requestId: message.requestId,
            result: {
              status: "opened",
              session: {
                sessionId: lease.id,
                protocol: "native",
                transport: `fixture-attach-${lease.id}`,
                grant: message.grant,
                screenId: message.screenId,
              },
            },
          },
        });
        break;
      }
      case "stream.desktop.connect.request": {
        const lease = this.leases.find((item) => item.id === message.sessionId);
        if (!lease) throw new Error("Unknown fixture desktop session");
        expect(lease.channel).toBe(channel);
        expect(message.transport).toBe(`fixture-attach-${lease.id}`);
        expect(lease.stopped).toBe(false);
        expect(lease.attached).toBe(false);
        lease.attached = true;
        // As on the host, signaling starts only after the viewer attaches with
        // the returned transport token on the admitted connection.
        if (this.mediaGate && this.leases.length > 1) await this.mediaGate.promise;
        if (lease.stopped) break;
        await lease.peer.setLocalDescription(await lease.peer.createOffer());
        await this.send(channel, {
          type: "stream.desktop.signal",
          payload: {
            sessionId: lease.id,
            signal: { kind: "offer", sdp: lease.peer.localDescription!.sdp },
          },
        });
        break;
      }
      case "stream.desktop.signal.request": {
        const lease = this.leases.find((item) => item.id === message.sessionId);
        if (!lease || lease.stopped) break;
        expect(lease.channel).toBe(channel);
        await this.receiveSignal(lease, message.signal);
        break;
      }
      case "stream.desktop.native-input.request": {
        const lease = this.leases.find((item) => item.id === message.sessionId);
        expect(this.revoked, "revoked input must never be sent").toBe(false);
        expect(lease?.stopped, "retired session input must never be sent").toBe(false);
        expect(lease?.channel).toBe(channel);
        expect(lease?.attached).toBe(true);
        lease!.inputs.push(message.event);
        break;
      }
      case "stream.desktop.stop.request": {
        const lease = this.leases.find((item) => item.id === message.sessionId);
        if (lease) this.stopLease(lease);
        await this.send(channel, {
          type: "stream.desktop.stop.response",
          payload: {
            requestId: message.requestId,
            result: { status: "stopped" },
          },
        });
        break;
      }
      default:
        throw new Error(`Unexpected fixture RPC: ${message.type}`);
    }
  }

  private async receiveSignal(lease: DesktopLease, signal: StreamSignal) {
    if (signal.kind === "answer") {
      await lease.peer.setRemoteDescription({ type: "answer", sdp: signal.sdp });
      for (const candidate of lease.candidates.splice(0))
        await lease.peer.addIceCandidate(candidate);
    }
    if (signal.kind === "candidate") {
      if (lease.peer.remoteDescription) await lease.peer.addIceCandidate(signal);
      else lease.candidates.push(signal);
    }
  }

  private createLease(channel: WireChannel, request: DesktopLease["request"]): DesktopLease {
    expect(this.mediaEnabled).toBe(true);
    expect(this.leases.filter((item) => !item.stopped)).toHaveLength(0);
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext("2d")!;
    const stream = canvas.captureStream(10);
    const audio = new AudioContext();
    const oscillator = audio.createOscillator();
    const destination = audio.createMediaStreamDestination();
    oscillator.connect(destination);
    oscillator.start();
    stream.addTrack(destination.stream.getAudioTracks()[0]!);
    const peer = new RTCPeerConnection();
    let color = 0;
    const paint = setInterval(() => {
      context.fillStyle = `rgb(${color++ % 255},70,120)`;
      context.fillRect(0, 0, 320, 180);
    }, 100);
    const lease: DesktopLease = {
      id: `desktop-${this.leases.length + 1}`,
      channel,
      peer,
      stream,
      audio,
      oscillator,
      paint,
      stopped: false,
      attached: false,
      request,
      inputs: [],
      candidates: [],
    };
    this.leases.push(lease);
    peer.addEventListener("icecandidate", ({ candidate }) => {
      if (!candidate?.candidate || lease.stopped) return;
      this.track(
        this.send(channel, {
          type: "stream.desktop.signal",
          payload: {
            sessionId: lease.id,
            signal: {
              kind: "candidate",
              candidate: candidate.candidate,
              sdpMid: candidate.sdpMid ?? undefined,
              sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
            },
          },
        }),
      );
    });
    for (const track of stream.getTracks()) peer.addTrack(track, stream);
    return lease;
  }
  stopLease(lease: DesktopLease) {
    if (lease.stopped) return;
    lease.stopped = true;
    clearInterval(lease.paint);
    lease.peer.close();
    for (const track of lease.stream.getTracks()) track.stop();
    lease.oscillator.stop();
    this.track(lease.audio.close());
  }

  async start(media = false) {
    bridge.current = this;
    this.mediaEnabled = media;
    await this.controller.activateConnection({ connectionId: "saved-relay" });
    this.container = document.createElement("div");
    this.container.style.cssText = "height:650px;width:100%;display:flex;flex-direction:column";
    document.body.appendChild(this.container);
    this.root = createRegistriesRoot(this.container);
    await act(async () =>
      this.root!.render(
        <>
          <MobileHostCard onAddHost={unexpectedEnrollment} />
          {media && (
            <DesktopViewer
              serverId={HOST}
              title="Route acceptance computer"
              onStop={noop}
              source={desktopSource}
              createNativePeer={this.createViewerPeer}
            />
          )}
        </>,
      ),
    );
    await this.expectRoute("Remote");
    expect(this.controller.getClient()?.getConnectionRoute()?.type).toBe("relay");
    expect(this.timers.size).toBe(1);
  }

  label() {
    return this.container?.querySelector('[data-testid="sidebar-host-connection-status"]')
      ?.textContent;
  }
  async expectRoute(scope: "Local" | "Remote") {
    await waitFor(() => expect(this.label()).toBe(`${scope} · Connected`));
  }
  async liveVideo() {
    await expect.element(page.getByText("Live · Control")).toBeVisible();
    const video = this.container!.querySelector("video")!;
    await waitFor(() => {
      expect(video.videoWidth).toBe(320);
      expect(video.getVideoPlaybackQuality().totalVideoFrames).toBeGreaterThan(0);
    });
    const before = video.getVideoPlaybackQuality().totalVideoFrames;
    await waitFor(() =>
      expect(video.getVideoPlaybackQuality().totalVideoFrames).toBeGreaterThan(before),
    );
    expect((video.srcObject as MediaStream).getVideoTracks()).toHaveLength(1);
    expect((video.srcObject as MediaStream).getAudioTracks()).toHaveLength(1);
    return video;
  }
  input(video: HTMLVideoElement) {
    video.focus();
    const rect = video.getBoundingClientRect();
    for (const type of ["pointerdown", "pointerup"])
      video.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: "mouse",
          pointerId: 1,
          button: 0,
          buttons: type === "pointerdown" ? 1 : 0,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      );
  }
  async assertInput(video: HTMLVideoElement, lease: DesktopLease) {
    const before = lease.inputs.length;
    this.input(video);
    await waitFor(() => {
      const delivered = lease.inputs.slice(before);
      expect(delivered.some((event) => event.kind === "pointer" && event.down === true)).toBe(true);
      expect(delivered.some((event) => event.kind === "pointer" && event.down === false)).toBe(
        true,
      );
    });
    for (const event of lease.inputs)
      if (event.kind === "pointer") {
        expect(event.x).toBeGreaterThanOrEqual(0);
        expect(event.x).toBeLessThanOrEqual(16384);
        expect(event.y).toBeGreaterThanOrEqual(0);
        expect(event.y).toBeLessThanOrEqual(16384);
      }
  }

  async dispose() {
    for (const held of this.gates) held.release();
    await act(async () => this.root?.unmount());
    this.root = null;
    await this.controller.stop();
    this.unsubscribe();
    for (const lease of this.leases) this.stopLease(lease);
    await waitFor(() => {
      expect(this.pendingOpens).toBe(0);
      expect(this.work.size).toBe(0);
      expect(this.channels.every((channel) => channel.closed)).toBe(true);
    });
    expect(this.timers.size).toBe(0);
    expect(
      [...this.routeDeadlines.values()].filter((deadline) => deadline > performance.now()),
    ).toEqual([]);
    for (const channel of this.channels) {
      expect(channel.closed).toBe(true);
      expect(channel.messages.size).toBe(0);
      expect(channel.closes.size).toBe(0);
    }
    for (const lease of this.leases) {
      expect(lease.peer.connectionState).toBe("closed");
      expect(lease.stream.getTracks().every((track) => track.readyState === "ended")).toBe(true);
      expect(lease.audio.state).toBe("closed");
    }
    for (const { close } of this.viewerPeers) expect(close).toHaveBeenCalledOnce();
    this.container?.remove();
    expect(this.errors).toEqual([]);
  }
}

let fixture: RouteFixture | null = null;
let priorStorage: Array<[string, string | null]>;
beforeEach(async () => {
  vi.mocked(useHosts).mockImplementation(() => [current().host]);
  vi.mocked(useHostRuntimeSnapshot).mockImplementation(useSnapshot);
  vi.mocked(useHostRuntimeClient).mockImplementation(() => useSnapshot().client);
  vi.mocked(useHostRuntimeIsConnected).mockImplementation(() =>
    isHostRuntimeConnected(useSnapshot()),
  );
  priorStorage = [OWNER_STORAGE, LAN_STORAGE].map((key) => [key, localStorage.getItem(key)]);
  await i18n.changeLanguage("en");
  await page.viewport(1024, 768);
});
afterEach(async () => {
  try {
    await fixture?.dispose();
  } finally {
    fixture?.container?.remove();
    fixture = null;
    bridge.current = null;
    vi.restoreAllMocks();
    for (const [key, value] of priorStorage) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  }
});
function setup(kind: "lan" | "overlay" = "lan", cached = true) {
  fixture = new RouteFixture(kind, cached);
  return fixture;
}

test.each(["lan", "overlay"] as const)(
  "automatic %s recovery after 15 seconds changes the actual route only after direct admission",
  async (kind) => {
    const f = setup(kind);
    const diagnostics = vi.spyOn(console, "info");
    await f.start(kind === "lan");
    const oldVideo = kind === "lan" ? await f.liveVideo() : null;
    if (oldVideo) await f.assertInput(oldVideo, f.leases[0]!);
    const initialClient = f.controller.getClient();
    const relay = f.activeChannel();
    const priorAttempts = f.openAttempts.length;
    const probe = f.hold("probe"),
      admission = f.hold("admission");
    const media = oldVideo ? f.hold("media") : null;
    f.directFailure = null;
    await waitFor(() => expect(f.openAttempts.length).toBeGreaterThan(priorAttempts), 18_000);
    expect(f.openAttempts.at(-1)!.at - f.allTimers[0]!.started).toBeGreaterThanOrEqual(14_990);
    expect(f.activeChannel()).toBe(relay);
    await f.expectRoute("Remote");
    await expect(f.controller.getClient()!.ping()).resolves.toHaveProperty("rttMs");
    probe.release();
    await waitFor(() => expect(f.admissionWaiting).toBe(true));
    expect(f.label()).not.toContain("Local");
    expect(f.routeHistory.some((state) => state.online && state.route === "directTcp")).toBe(false);
    const probeChannel = f.channels.find((channel) => channel.direct && !channel.admitted)!;
    expect(probeChannel.closed).toBe(true);
    expect(probeChannel.closeCalls).toBe(1);
    expect(probeChannel.received).toEqual([]);
    if (oldVideo) {
      const inputCount = f.leases[0]!.inputs.length;
      f.input(oldVideo);
      await pause(100);
      expect(f.leases[0]!.inputs).toHaveLength(inputCount);
    }
    admission.release();
    await f.expectRoute("Local");
    expect(f.controller.getClient()).toBe(initialClient);
    expect(initialClient!.getConnectionRoute()).toEqual({
      type: "directTcp",
      endpoint: kind === "lan" ? "192.168.1.44:6792" : "100.101.102.103:6792",
    });
    expect(f.hellos).toEqual(["stable-route-fixture-client", "stable-route-fixture-client"]);
    expect(f.channels.filter((channel) => channel.admitted)).toHaveLength(2);
    expect(relay.closed).toBe(true);
    expect(f.timers.size).toBe(0);
    if (oldVideo) {
      await waitFor(() => expect(f.leases).toHaveLength(2));
      await waitFor(() => {
        expect(f.container!.querySelector("video")).not.toBeNull();
        expect(f.container!.querySelector("video")).not.toBe(oldVideo);
      });
      const pendingVideo = f.container!.querySelector("video")!;
      expect(pendingVideo.videoWidth).toBe(0);
      f.input(pendingVideo);
      await pause(100);
      expect(f.leases[1]!.inputs).toEqual([]);
      media!.release();
      const nextVideo = await f.liveVideo();
      expect(nextVideo).not.toBe(oldVideo);
      expect(f.leases).toHaveLength(2);
      const [oldLease, nextLease] = f.leases as [DesktopLease, DesktopLease];
      expect(oldLease.stopped).toBe(true);
      expect(oldLease.peer.connectionState).toBe("closed");
      expect(oldLease.stream.getTracks().every((track) => track.readyState === "ended")).toBe(true);
      expect(nextLease.request.grant).toBe(oldLease.request.grant);
      expect(nextLease.request.screenId).toBe(oldLease.request.screenId);
      await f.assertInput(nextVideo, nextLease);
      f.revoked = true;
      await f.send(nextLease.channel, {
        type: "stream.desktop.ended",
        payload: { sessionId: nextLease.id, code: "STREAM_REVOKED" },
      });
      await expect
        .element(
          page.getByText("Desktop access ended. Check your connection and access, then reconnect."),
        )
        .toBeVisible();
      const count = nextLease.inputs.length;
      f.input(nextVideo);
      f.input(oldVideo);
      await pause(100);
      expect(nextLease.inputs).toHaveLength(count);
      await expect(
        initialClient!.openDesktopSession({ grant: "desktop-control", screenId: "screen-1" }),
      ).resolves.toMatchObject({ result: { status: "denied", code: "STREAM_REVOKED" } });
      expect(f.channels.filter((channel) => !channel.direct)).toHaveLength(1);
      const phases = diagnostics.mock.calls
        .filter(([tag]) => tag === "[lyre.desktop.media]")
        .map(([, raw]) => JSON.parse(String(raw)) as { phase: string });
      expect(phases.filter(({ phase }) => phase === "track-received")).toHaveLength(4);
      expect(phases.some(({ phase }) => phase === "play-rejected")).toBe(false);
      expect(f.leases.filter((lease) => !lease.stopped)).toHaveLength(0);
    }
  },
  45_000,
);

test("a valid authenticated LAN announcement reconnects without refresh or waiting for the periodic check", async () => {
  const f = setup("lan", false);
  await f.start();
  const relay = f.activeChannel(),
    probe = f.hold("probe");
  f.directFailure = null;
  const announced = performance.now();
  await f.announce(relay, f.lan);
  await waitFor(() => expect(f.openAttempts.some((attempt) => attempt.direct)).toBe(true));
  expect(performance.now() - announced).toBeLessThan(15_000);
  await f.expectRoute("Remote");
  probe.release();
  await f.expectRoute("Local");
  expect(f.channels.find((channel) => channel.direct && !channel.admitted)!.received).toEqual([]);
  expect(f.hellos).toEqual(["stable-route-fixture-client", "stable-route-fixture-client"]);
  expect(f.timers.size).toBe(0);
});

test.each(["unreachable", "browser-permission-denied"] as const)(
  "a %s direct probe preserves the admitted relay and Remote status",
  async (failure) => {
    const f = setup("lan", false);
    await f.start(true);
    const video = await f.liveVideo(),
      relay = f.activeChannel(),
      client = f.controller.getClient()!;
    f.directFailure = failure === "unreachable" ? "PREVIEW_DISCONNECTED" : "NotAllowedError";
    await f.announce(relay, f.lan);
    await waitFor(() => expect(f.openAttempts.filter((attempt) => attempt.direct)).toHaveLength(1));
    await f.expectRoute("Remote");
    await expect(client.ping()).resolves.toHaveProperty("rttMs");
    await f.assertInput(video, f.leases[0]!);
    expect(f.activeChannel()).toBe(relay);
    expect(relay.closed).toBe(false);
    expect(f.hellos).toHaveLength(1);
    expect(f.routeHistory.some((state) => state.online && state.route === "directTcp")).toBe(false);

    // A separate connection-establishment assertion distinguishes authority
    // refusal from an ordinary optional probe failure. No adapter fallback is
    // permitted after mandatory encryption or selected-channel admission denial.
    await act(async () => f.root!.unmount());
    f.root = null;
    await f.controller.stop();
    const relayOpens = f.openAttempts.filter((attempt) => !attempt.direct).length;
    f.directFailure = failure === "unreachable" ? "E2EE_UPDATE_REQUIRED" : null;
    f.denyAdmission = failure === "browser-permission-denied";
    const transport = f.clientFactory({ url: `paseo-owner://${HOST}` });
    const errors: unknown[] = [],
      off = transport.onError((error) => errors.push(error));
    const opened = vi.fn(),
      offOpen = transport.onOpen(opened);
    try {
      await waitFor(() => expect(errors).toHaveLength(1));
      expect((errors[0] as Error).message).toBe(
        f.denyAdmission ? "OWNER_ADMISSION_DENIED" : "E2EE_UPDATE_REQUIRED",
      );
      expect(opened).not.toHaveBeenCalled();
      expect(transport.getConnectionRoute?.()).toBeUndefined();
      expect(f.openAttempts.filter((attempt) => !attempt.direct)).toHaveLength(relayOpens);
    } finally {
      off();
      offOpen();
      transport.close();
    }
  },
  30_000,
);

test.each(["newer-selection", "disposal"] as const)(
  "a late successful probe after %s cannot replace the current connection and closes its resources",
  async (action) => {
    const f = setup("lan", false);
    await f.start();
    const oldClient = f.controller.getClient(),
      oldTimer = [...f.timers.keys()][0]!;
    const pending = f.hold("probe");
    f.directFailure = null;
    await f.announce(f.activeChannel(), f.lan);
    await waitFor(() => expect(f.openAttempts.filter((attempt) => attempt.direct)).toHaveLength(1));
    const oldSignal = f.openAttempts.at(-1)!.signal!;
    f.directFailure = "PREVIEW_DISCONNECTED";
    if (action === "newer-selection") {
      await f.controller.activateConnection({ connectionId: "newer-selection" });
      await f.expectRoute("Remote");
      expect(f.controller.getClient()).not.toBe(oldClient);
    } else await f.controller.stop();
    const newest = f.controller.getClient(),
      generation = f.controller.getSnapshot().clientGeneration;
    expect(oldSignal.aborted).toBe(true);
    expect(f.timers.has(oldTimer)).toBe(false);
    const before = f.channels.length;
    pending.release();
    await waitFor(() => expect(f.channels.length).toBe(before + 1));
    const late = f.channels.at(-1)!;
    await waitFor(() => expect(late.closed).toBe(true));
    expect(late.closeCalls).toBe(1);
    expect(late.received).toEqual([]);
    await pause(150);
    expect(f.controller.getClient()).toBe(newest);
    expect(f.controller.getSnapshot().clientGeneration).toBe(generation);
    if (action === "newer-selection") {
      await f.expectRoute("Remote");
      await expect(newest!.ping()).resolves.toHaveProperty("rttMs");
      expect(f.timers.size).toBe(1);
    } else {
      expect(newest).toBeNull();
      expect(f.timers.size).toBe(0);
      expect(f.label()).not.toContain("Local");
    }
  },
);
