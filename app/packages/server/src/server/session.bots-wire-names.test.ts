import { expect, test, vi } from "vitest";
import { Session } from "./session.js";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { LEGACY_BOTS_WIRE_TABLES } from "@getpaseo/protocol/bots-compat-aliases";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";

// COMPAT(botsWireNames): a 0.2.3 client does not advertise `botsWireNames`, so everything the host
// sends it carries the former names; a current client gets the current names.
function fixture() {
  return Object.assign(Object.create(Session.prototype) as Session, {
    isCleanedUp: false,
    delivery: { currentSource: undefined, carryProof: () => {} },
    emit: vi.fn(),
  });
}

const FORMER_TYPE = Object.entries(LEGACY_BOTS_WIRE_TABLES.types).find(
  ([, current]) => current === "bot.pets.response",
)![0];
const [FORMER_CODE, CURRENT_CODE] = Object.entries(LEGACY_BOTS_WIRE_TABLES.codes).find(
  ([, current]) => current.startsWith("BOT_PETS_"),
)!;
const FORMER_FEATURE = Object.entries(LEGACY_BOTS_WIRE_TABLES.featureKeys).find(
  ([, current]) => current === "botSync",
)![0];

const petsResponse = {
  type: "bot.pets.response",
  payload: { requestId: "r", error: CURRENT_CODE },
} as unknown as SessionOutboundMessage;
const serverInfo = {
  type: "status",
  payload: {
    status: "server_info",
    serverId: "h",
    features: { botSync: true, botsWireNames: true },
  },
} as unknown as SessionOutboundMessage;

test("a client that does not advertise botsWireNames receives the former names", () => {
  const session = fixture();
  Object.assign(session, { clientCapabilities: new Set() });
  expect(session["messageForClient"](petsResponse)).toMatchObject({
    type: FORMER_TYPE,
    payload: { error: FORMER_CODE },
  });
  const info = session["messageForClient"](serverInfo) as unknown as {
    payload: { features: Record<string, boolean> };
  };
  expect(info.payload.features[FORMER_FEATURE]).toBe(true);
  expect(info.payload.features.botSync).toBeUndefined();
});

test("a client that advertises botsWireNames receives the current names", () => {
  const session = fixture();
  Object.assign(session, { clientCapabilities: new Set([CLIENT_CAPS.botsWireNames]) });
  expect(session["messageForClient"](petsResponse)).toBe(petsResponse);
  expect(session["messageForClient"](serverInfo)).toBe(serverInfo);
});
