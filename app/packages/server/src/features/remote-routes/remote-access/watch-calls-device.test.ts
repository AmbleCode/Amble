import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import {
  SessionAuthorization,
  effectiveToggles,
  type DeviceToggle,
} from "../../../server/authorization/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { RemoteAccess } from "./access.js";

let home: string;
let access: RemoteAccess;

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "amble-watch-device-"));
  access = new RemoteAccess(new PairingSnapshot(home), () => {});
});
afterEach(async () => {
  closeTestSnapshots();
  await rm(home, { recursive: true, force: true });
});

const request = (type: string) => ({ type, requestId: "r" }) as unknown as SessionInboundMessage;
const response = (type: string) => ({ type }) as unknown as SessionOutboundMessage;

function authorization(toggles: DeviceToggle[]) {
  const set = effectiveToggles(toggles);
  return new SessionAuthorization([], false, undefined, () => set);
}

describe("an Apple Watch as a limited device (watch.calls)", () => {
  test("needs See chats; the toggle alone is off", () => {
    expect(effectiveToggles(["watch.calls"]).has("watch.calls")).toBe(false);
    expect(effectiveToggles(["chats.read", "watch.calls"]).has("watch.calls")).toBe(true);
  });

  test("the call message is listed only under watch.calls", () => {
    const calls = authorization(["chats.read", "watch.calls"]);
    expect(calls.allowsInbound(request("watch.call.request"))).toBe(true);
    expect(calls.allowsOutbound(response("watch.call.response"))).toBe(true);
    const withoutIt = authorization(["chats.read", "chats.send"]);
    expect(withoutIt.allowsInbound(request("watch.call.request"))).toBe(false);
    expect(withoutIt.allowsOutbound(response("watch.call.response"))).toBe(false);
  });

  test("the toggle adds no chat, file, terminal or settings reach of its own", () => {
    const calls = authorization(["chats.read", "watch.calls"]);
    for (const type of [
      "send_agent_message_request",
      "cancel_agent_request",
      "agent_permission_response",
      "create_terminal_request",
      "fs.file.write.request",
      "set_daemon_config_request",
    ])
      expect(calls.allowsInbound(request(type)), type).toBe(false);
    expect(calls.allowsPermission("workspace.write")).toBe(false);
  });

  test("a Watch with Send to chats can start, add to and stop a job through the existing messages", () => {
    const watch = authorization(["chats.read", "chats.send", "watch.calls"]);
    for (const type of [
      "fetch_agents_request",
      "send_agent_message_request",
      "cancel_agent_request",
    ])
      expect(watch.allowsInbound(request(type)), type).toBe(true);
  });

  test("the owner can pair it, change it and take it away", () => {
    const { code } = access.approveLimited({
      label: "Apple Watch",
      toggles: ["chats.read", "chats.send", "watch.calls"],
    });
    const paired = enrollTest(access, code);
    expect(access.requirePrincipal(paired.principalId)).toMatchObject({
      permissions: [],
      viewer: true,
      toggles: ["chats.read", "chats.send", "watch.calls"],
    });
    access.setToggles(paired.principalId, ["chats.read"]);
    expect(access.requirePrincipal(paired.principalId).toggles).toEqual(["chats.read"]);
  });
});
