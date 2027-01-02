import { expect, test, vi } from "vitest";
import { Session } from "./session.js";
import { SessionAuthorization } from "./authorization/index.js";
import { SessionDelivery } from "./session/owned-subscriptions/index.js";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import type { HostRemoteAccess } from "@getpaseo/protocol/messages";
import type {
  DesktopCaller,
  WholeDesktopService,
} from "../features/remote-desktop/whole-desktop/index.js";

// The Developer access level is not part of Amble: the session below is an Owner, so a
// control rule that needs the Owner role is satisfied and only the remote OFF switches deny it.
test.each([false, true])(
  "actual Session ignores retired desktop host rules for an Owner connection (remote=%s)",
  async (remote) => {
    let policy: HostRemoteAccess = {
      desktop: { enabled: true, minimumRole: "developer" },
      desktopControl: { enabled: true, minimumRole: "owner" },
    };
    const source = {};
    const delivery = new SessionDelivery(() => undefined);
    delivery.attach(source, true);
    let caller!: DesktopCaller;
    const service = {
      open: vi.fn(async (value: DesktopCaller) => {
        caller = value;
        return { status: "denied", code: "STREAM_ACCESS_DENIED" };
      }),
    } as unknown as WholeDesktopService;
    const session = Object.assign(Object.create(Session.prototype) as Session, {
      delivery,
      isRemote: remote,
      isCleanedUp: false,
      viewerDesktop: false,
      authorization: new SessionAuthorization(
        ["workspace.read", "daemon.manage", "desktop.use", "desktop.control"],
        false,
      ),
      daemonConfigStore: { get: () => ({ features: { remoteAccess: policy } }) },
      // A refused open is logged.
      sessionLogger: { info: vi.fn() },
      emit: vi.fn(),
    });
    try {
      const controller = session["createWholeDesktopSession"](service);
      const request = {
        type: "stream.desktop.open.request",
        requestId: "control",
        grant: "desktop-control",
      } as const;
      await delivery.request(source, request, async () => {
        await controller.dispatch(request);
      });
      expect(caller.allowed()).toBe(true);
      expect(caller.controlAllowed?.()).toBe(true);
      policy = { ...policy, desktopControl: { enabled: true, minimumRole: "developer" } };
      expect(caller.controlAllowed?.()).toBe(true);
      policy = { ...policy, desktopControl: { enabled: false, minimumRole: "developer" } };
      // Retired host rules: a saved OFF switch no longer blocks an Owner connection.
      expect(caller.controlAllowed?.()).toBe(true);
      expect(caller.allowed()).toBe(true);
      policy = { ...policy, desktop: { enabled: false, minimumRole: "developer" } };
      expect(caller.allowed()).toBe(true);
    } finally {
      await delivery.close();
    }
  },
);

test("actual Session config pushes project control permission for each physical recipient", () => {
  const old = {},
    current = {};
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    delivery: { currentSource: undefined, carryProof: () => {} },
    authorization: { allowsPermission: () => true },
    // Shared profiles are not under test here; project the config through unchanged.
    sharedConfiguration: { publicConfig: (config: unknown) => config },
    clientCapabilities: new Set(),
    clientSources: new Map([
      [old, { capabilities: new Set() }],
      [current, { capabilities: new Set([CLIENT_CAPS.desktopControlPolicy]) }],
    ]),
  });
  const message = {
    type: "status",
    payload: {
      status: "daemon_config_changed",
      config: {
        mcp: { injectIntoAgents: false },
        providers: {},
        features: {
          remoteAccess: {
            desktop: { enabled: true, minimumRole: "developer" },
            desktopControl: { enabled: false, minimumRole: "owner" },
          },
        },
      },
    },
  } as const;
  const previous = session["messageForClient"](message, old);
  expect(previous).toMatchObject({
    payload: {
      config: {
        features: {
          remoteAccess: { desktop: message.payload.config.features.remoteAccess.desktop },
        },
      },
    },
  });
  expect(previous).not.toHaveProperty("payload.config.features.remoteAccess.desktopControl");
  expect(session["messageForClient"](message, current)).toHaveProperty(
    "payload.config.features.remoteAccess.desktopControl",
    { enabled: false, minimumRole: "owner" },
  );
});
