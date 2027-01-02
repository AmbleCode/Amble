// What every kind of person on the other end of a share may ask this computer for and be sent.
// Every message type is checked against every actor, so a new or remapped message fails here until
// someone decides who may have it.
import { describe, expect, test } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  WSInboundMessageSchema,
  type SessionInboundMessage,
  type SessionOutboundMessage,
} from "../messages.js";
import { OWNER_PERMISSIONS, SessionAuthorization, type DaemonPermission } from "./index.js";
import { checkedToggles, effectiveToggles } from "./device-toggles.js";
import {
  APPROVED_INBOUND,
  APPROVED_OUTBOUND,
  INBOUND_INVENTORY,
  OUTBOUND_INVENTORY,
} from "./sharing-matrix.pinned.js";

type In = SessionInboundMessage["type"];
type Out = SessionOutboundMessage["type"];
type Actor = keyof typeof APPROVED_INBOUND;

function leafTypes(options: readonly unknown[]): string[] {
  return options.flatMap((option) => {
    const found = option as { shape?: { type: { value: string } }; options?: readonly unknown[] };
    return found.shape ? [found.shape.type.value] : leafTypes(found.options ?? []);
  });
}
const INBOUND = leafTypes(SessionInboundMessageSchema.options) as In[];
const OUTBOUND = leafTypes(SessionOutboundMessageSchema.options) as Out[];

const inbound = (type: string, extra: object = {}) => ({ type, ...extra }) as SessionInboundMessage;
const outbound = (type: string) =>
  (type === "status"
    ? { type, payload: { status: "server_info" } }
    : { type }) as SessionOutboundMessage;

const limited = (stored: readonly string[]) =>
  new SessionAuthorization([], false, undefined, () => effectiveToggles(stored));

/** The built-in "Viewer" access template (#583): an Owner-kind record with read permissions. */
const TEMPLATE: DaemonPermission[] = ["daemon.read", "workspace.read"];

const ACTORS: Record<Actor, () => SessionAuthorization> = {
  viewer: () => new SessionAuthorization([]),
  template: () => new SessionAuthorization(TEMPLATE),
  "chats.read": () => limited(["chats.read"]),
  "chats.send": () => limited(["chats.read", "chats.send"]),
  "files.read": () => limited(["files.read"]),
  "files.write": () => limited(["files.read", "files.write"]),
  terminal: () => limited(["terminal"]),
};
const RESTRICTED = Object.keys(ACTORS) as Actor[];

// Known violations. Each has a test.fails below; they are deliberately not in the approved lists.
const ROUTED_HOSTS_IN: In[] = [
  "hosts.link.open.request",
  "hosts.link.ack.request",
  "hosts.route.open.request",
  "hosts.route.frame.request",
  "hosts.route.close.request",
];
const ROUTED_HOSTS_OUT: Out[] = [
  "hosts.link.open.response",
  "hosts.route.open.response",
  "hosts.route.frame",
  "hosts.route.closed",
];
const PEER_CLAIM_WRITES: In[] = [
  "peer.claim.acquire.request",
  "peer.claim.renew.request",
  "peer.claim.release.request",
];
const KNOWN_IN: Partial<Record<Actor, In[]>> = {
  viewer: ROUTED_HOSTS_IN,
  template: PEER_CLAIM_WRITES,
};
const KNOWN_OUT: Partial<Record<Actor, Out[]>> = { viewer: ROUTED_HOSTS_OUT };

const allowedIn = (who: SessionAuthorization) =>
  INBOUND.filter((type) => who.allowsInbound(inbound(type)));
const allowedOut = (who: SessionAuthorization) =>
  OUTBOUND.filter((type) => who.allowsOutbound(outbound(type)));
const sorted = (values: readonly string[]) => [...values].sort();
const without = (values: readonly string[], drop: readonly string[] = []) =>
  values.filter((value) => !drop.includes(value));

describe("the protocol inventory", () => {
  test("every inbound message type is classified", () => {
    expect(sorted(INBOUND)).toEqual([...INBOUND_INVENTORY]);
  });
  test("every outbound message type is classified", () => {
    expect(sorted(OUTBOUND)).toEqual([...OUTBOUND_INVENTORY]);
  });
});

describe.each(RESTRICTED)("%s", (actor) => {
  test("may send exactly the approved requests", () => {
    expect(sorted(without(allowedIn(ACTORS[actor]()), KNOWN_IN[actor]))).toEqual(
      sorted(APPROVED_INBOUND[actor]),
    );
  });
  test("is sent exactly the approved messages", () => {
    expect(sorted(without(allowedOut(ACTORS[actor]()), KNOWN_OUT[actor]))).toEqual(
      sorted(APPROVED_OUTBOUND[actor]),
    );
  });
});

test("a paired Full Access device may send and be sent everything", () => {
  const owner = new SessionAuthorization(OWNER_PERMISSIONS);
  expect(sorted(allowedIn(owner))).toEqual(sorted(INBOUND));
  expect(sorted(allowedOut(owner))).toEqual(sorted(OUTBOUND));
});

/** Changing, running, approving, stopping or queueing anything, and managing who has access. */
const NEVER_FOR_A_VIEWER: In[] = [
  "send_agent_message_request",
  "agent_permission_response",
  "cancel_agent_request",
  "abort_request",
  "create_agent_request",
  "agent.create.request",
  "import_agent_request",
  "resume_agent_request",
  "delete_agent_request",
  "archive_agent_request",
  "archive_workspace_request",
  "set_agent_mode_request",
  "set_agent_model_request",
  "agent.rewind.request",
  "agent.queue.withdraw.request",
  "agent.queue.move.request",
  "agent.queue.promote.request",
  "shared.queue.send.request",
  "shared_queue_publish_request",
  "shared_queue_stage_request",
  "shared_queue_edit_request",
  "shared_queue_cancel_request",
  "agent.form_draft.set.request",
  "create_terminal_request",
  "terminal_input",
  "kill_terminal_request",
  "agent.shell.run.request",
  "start_workspace_script_request",
  "workspace.script.start.request",
  "fs.file.write.request",
  "fs.file.import.request",
  "fs.report.export.request",
  "fs.entry.delete.request",
  "fs.entry.create.request",
  "file.upload.request",
  "checkout_commit_request",
  "checkout_push_request",
  "checkout.discard_changes.request",
  "stash_save_request",
  "write_project_config_request",
  "set_daemon_config_request",
  "restart_server_request",
  "shutdown_server_request",
  "daemon.update.request",
  "daemon.auth.password.set.request",
  "daemon.get_pairing_offer.request",
  "paired.devices.request",
  "preview.access.approve.request",
  "preview.access.revoke.request",
  "team.member_access.request",
  "workspace.share.inspect.request",
  "workspace.share.create.request",
  "workspace.share.list_shares.request",
  "workspace.share.revoke.request",
  "workspace.share.renew.request",
  "chat.share.create.request",
  "schedule/create",
  "schedule/run-once",
  "bot.chords-memory.request",
  "bot.bot-memory-source.request",
  "agent_memory.get_state.request",
  "agent_memory.apply_change.request",
  "provider.keys.request",
  "api_keys.manage.request",
  "connections.list.request",
  "connections.oauth.token.save.request",
  "site_logins.list.request",
  "password_managers.manage.request",
  "checkout_vault.list.request",
  "dangerous.commands.set_policy.request",
  "agent.protections.set.request",
  "stream.desktop.native-input.request",
  "stream.desktop.clipboard.read.request",
  "stream.desktop.clipboard.write.request",
  "network.tunnel.create_ticket.request",
];

describe.each(["viewer", "template"] as const)("%s can never act", (actor) => {
  test.each(NEVER_FOR_A_VIEWER)("%s is refused", (type) => {
    expect(ACTORS[actor]().allowsInbound(inbound(type))).toBe(false);
  });
});

// A net for messages nobody has listed yet: names that sound like a change, or like a secret.
const CHANGES =
  /(^|[._/])(write|create|delete|remove|set|save|update|apply|run|start|stop|send|post|approve|kill|cancel|abort|archive|commit|push|pull|merge|install|uninstall|move|promote|withdraw|publish|edit|rename|acquire|release|renew|revoke|add|respond|response|reply|input|consume|enable|disable|trust|reload)([._/]|$)/;
const PRIVATE =
  /^(bot\.|agent_memory\.|provider\.keys|api_keys|connections\.|connectors\.|site_logins|password_managers|checkout_vault|mcp\.oauth|publish\.store\.credential)/;

test("the only change-sounding or private requests a Viewer template passes are reviewed ones", () => {
  const found = allowedIn(ACTORS.template()).filter(
    (type) => CHANGES.test(type) || PRIVATE.test(type),
  );
  expect(sorted(without(found, [...PEER_CLAIM_WRITES, ...ROUTED_HOSTS_IN]))).toEqual(
    sorted([
      // Reads whose names contain one of the words.
      "agent.archive.sync.request",
      "daemon.get_reply_costs.request",
      "pull_request_timeline_request",
      "workspace.archive.inspect.request",
      "workspace.archive.list.request",
      "workspace.archive.sync.request",
      "workspace.label.delete.inspect.request",
      // Its own subscriptions and its own push token.
      "agent.timeline.set_subscription.request",
      "session.events.set_subscription.request",
      "subscription.release.request",
      "provider.installation.update.subscribe.request",
      "register_push_token",
      "push.unregister.request",
      // The gate lets these through, and the handler behind it asks for more: daemon.manage for
      // the desktop and Bot requests (the desktop one is proved in sharing-devices.e2e.test.ts),
      // a registered engine or computer for the two replies.
      "bot.specialists.request",
      "stream.engine.open.response",
      "cross.host.computer.reply",
    ]),
  );
});

test("a plain Viewer passes no change-sounding or private request beyond the known finding", () => {
  const found = allowedIn(ACTORS.viewer()).filter(
    (type) => CHANGES.test(type) || PRIVATE.test(type),
  );
  expect(sorted(without(found, ROUTED_HOSTS_IN))).toEqual(["subscription.release.request"]);
});

describe("toggles and crafted input cannot widen anything", () => {
  test.each([
    [["chats.send"]],
    [["files.write"]],
    [["chats.send", "files.write"]],
    [["daemon.manage"]],
    [["owner", "*", "__proto__", "constructor", "access.manage"]],
    [[]],
  ])("stored toggles %j give nothing at all", (stored) => {
    const who = limited(stored);
    expect(allowedIn(who)).toEqual([]);
    expect(allowedOut(who)).toEqual([]);
    expect(who.listPermissions()).toEqual([]);
    expect(() => checkedToggles(stored)).toThrow("OWNER_PERMISSION_REVIEW_REQUIRED");
  });

  test("unknown names beside a real toggle add nothing to it", () => {
    const who = limited(["chats.read", "daemon.manage", "terminals"]);
    expect(sorted(allowedIn(who))).toEqual(sorted(APPROVED_INBOUND["chats.read"]));
  });

  test("a limited device's own session permissions do not count while it is limited", () => {
    const who = new SessionAuthorization([...OWNER_PERMISSIONS], false, undefined, () =>
      effectiveToggles(["chats.read"]),
    );
    expect(sorted(allowedIn(who))).toEqual(sorted(APPROVED_INBOUND["chats.read"]));
  });

  test("an unknown message type is refused for every actor, a Full Access device included", () => {
    for (const who of [
      ...RESTRICTED.map((actor) => ACTORS[actor]()),
      new SessionAuthorization(OWNER_PERMISSIONS),
    ]) {
      expect(who.allowsInbound(inbound("owner.everything.request"))).toBe(false);
      expect(who.allowsOutbound(outbound("owner.everything.response"))).toBe(false);
    }
  });

  test.each(["__proto__", "constructor", "toString", "owner.everything.request"])(
    "the wire schema rejects a message of type %s",
    (type) => {
      expect(SessionInboundMessageSchema.safeParse({ type, requestId: "1" }).success).toBe(false);
      expect(WSInboundMessageSchema.safeParse({ type: "session", message: { type } }).success).toBe(
        false,
      );
    },
  );

  test("extra fields claiming authority change nothing", () => {
    const claim = { permissions: OWNER_PERMISSIONS, grant: "owner", role: "owner", isOwner: true };
    for (const actor of RESTRICTED) {
      const who = ACTORS[actor]();
      expect(INBOUND.filter((type) => who.allowsInbound(inbound(type, claim)))).toEqual(
        allowedIn(who),
      );
    }
  });

  test("a view grant cannot open a control session", () => {
    const view = new SessionAuthorization(["workspace.read", "desktop.use"]);
    expect(view.allowsInbound(inbound("stream.session.open.request", { grant: "control" }))).toBe(
      false,
    );
    // Watching a screen never opens a control session; that is the separate desktop.control grant.
    expect(
      view.allowsInbound(inbound("stream.desktop.open.request", { grant: "desktop-control" })),
    ).toBe(false);
    expect(
      view.allowsInbound(inbound("stream.desktop.open.request", { grant: "desktop-view" })),
    ).toBe(true);
    const controller = new SessionAuthorization([
      "workspace.read",
      "desktop.use",
      "desktop.control",
    ]);
    expect(
      controller.allowsInbound(
        inbound("stream.desktop.open.request", { grant: "desktop-control" }),
      ),
    ).toBe(true);
    const readOnly = new SessionAuthorization(TEMPLATE);
    expect(
      readOnly.allowsInbound(inbound("stream.desktop.open.request", { grant: "desktop-control" })),
    ).toBe(false);
  });

  test("the legacy status envelope cannot carry a created-agent result to a read-only device", () => {
    for (const status of ["agent_created", "agent_create_failed"]) {
      const message = { type: "status", payload: { status } } as SessionOutboundMessage;
      expect(new SessionAuthorization(TEMPLATE).allowsOutbound(message)).toBe(false);
    }
  });

  test("the app-only desktop viewer gets the desktop stream and nothing else", () => {
    const who = new SessionAuthorization(["desktop.use"], true);
    expect(sorted(allowedIn(who))).toEqual(
      sorted([
        "stream.desktop.connect.request",
        "stream.desktop.input.request",
        "stream.desktop.native-input.request",
        "stream.desktop.signal.request",
        "stream.desktop.status.request",
        "stream.desktop.open.request",
        "stream.desktop.stop.request",
      ]),
    );
    expect(sorted(allowedOut(who))).toEqual(
      sorted([
        "stream.desktop.data",
        "stream.desktop.ended",
        "stream.desktop.signal",
        "stream.desktop.status.response",
        "stream.desktop.open.response",
        "stream.desktop.stop.response",
        "rpc_error",
      ]),
    );
  });

  test("removing every permission closes everything except the unguarded requests", () => {
    const who = new SessionAuthorization(OWNER_PERMISSIONS);
    who.replacePermissions([]);
    expect(allowedIn(who)).toEqual(allowedIn(ACTORS.viewer()));
    expect(allowedOut(who)).toEqual(allowedOut(ACTORS.viewer()));
  });
});

describe("known violations (remove the .fails when fixed)", () => {
  test.fails("B: a Viewer with no permissions cannot use this computer's saved connections", () => {
    expect(ACTORS.viewer().allowsInbound(inbound("hosts.route.open.request"))).toBe(false);
  });

  test.fails("D: a read-only device cannot take, extend or remove a peer's file claim", () => {
    const who = ACTORS.template();
    expect(PEER_CLAIM_WRITES.filter((type) => who.allowsInbound(inbound(type)))).toEqual([]);
  });
});
