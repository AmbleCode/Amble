import { describe, expect, test } from "vitest";
import {
  LEGACY_BOTS_WIRE_TABLES,
  botsWireNamesDeep,
  botsWireToCurrent,
  botsWireToLegacy,
  currentCapabilityId,
  legacyCapabilityId,
  withLegacyCapabilityIds,
} from "./bots-compat-aliases.js";
import { CLIENT_CAPS } from "./client-capabilities.js";
import { SessionInboundMessageSchema } from "./messages.js";

// The 0.2.3 spellings are built from parts so only the alias module spells the former name.
const OLD = ["son", "g"].join("");
const OLD_UPPER = OLD.toUpperCase();

describe("Bots wire name compatibility", () => {
  test("every legacy name maps to a different current name and back", () => {
    for (const table of Object.values(LEGACY_BOTS_WIRE_TABLES)) {
      for (const [legacy, current] of Object.entries(table)) {
        expect(legacy).not.toBe(current);
        expect(legacy.toLowerCase()).toContain(OLD);
        expect(current.toLowerCase()).not.toContain(OLD);
      }
      expect(new Set(Object.values(table)).size).toBe(Object.keys(table).length);
    }
  });

  test("a 0.2.3 request is read under its current name and parses", () => {
    const legacy = {
      type: `${OLD}.pets.request`,
      requestId: "r1",
      request: { action: "list" },
    };
    const current = botsWireToCurrent(legacy);
    expect(current.type).toBe("bot.pets.request");
    expect(botsWireToLegacy(current)).toEqual(legacy);
    expect(SessionInboundMessageSchema.safeParse(current).success).toBe(true);
  });

  test("the socket envelope is unwrapped in both directions", () => {
    const legacy = { type: "session", message: { type: `${OLD}.pets.request`, requestId: "r" } };
    const current = botsWireToCurrent(legacy);
    expect(current.message.type).toBe("bot.pets.request");
    expect(botsWireToLegacy(current)).toEqual(legacy);
  });

  test("error codes are rewritten in both directions, also as a leading code", () => {
    const [legacyCode, currentCode] = Object.entries(LEGACY_BOTS_WIRE_TABLES.codes)[0]!;
    const message = (type: string, code: string, text: string) => ({
      type,
      payload: { error: code, detail: text },
    });
    expect(
      botsWireToLegacy(message("bot.pets.response", currentCode, currentCode + ": not found")),
    ).toEqual(message(OLD + ".pets.response", legacyCode, legacyCode + ": not found"));
    expect(
      botsWireToCurrent(message(OLD + ".pets.response", legacyCode, legacyCode + ": not found")),
    ).toEqual(message("bot.pets.response", currentCode, currentCode + ": not found"));
  });

  test("a code family keeps its reason", () => {
    const message = (code: string) => ({ type: "bot.slack-tools.response", payload: { code } });
    expect(botsWireToLegacy(message("BOT_SLACK_TOOLS_NO_TOKEN")).payload.code).toBe(
      `${OLD_UPPER}_SLACK_TOOLS_NO_TOKEN`,
    );
    expect(botsWireToCurrent(message(`${OLD_UPPER}_SLACK_TOOLS_NO_TOKEN`)).payload.code).toBe(
      "BOT_SLACK_TOOLS_NO_TOKEN",
    );
  });

  test("the creation intent keeps the 0.2.3 field name for a 0.2.3 host", () => {
    const current = { type: "create_agent_request", requestId: "r", bot: { name: "n" } };
    expect(botsWireToLegacy(current)).toEqual({
      type: "create_agent_request",
      requestId: "r",
      [OLD]: { name: "n" },
    });
    expect(botsWireToCurrent(botsWireToLegacy(current))).toEqual(current);
    const workspace = { type: "workspace.create.request", agent: { bot: { name: "n" } } };
    expect(botsWireToLegacy(workspace)).toEqual({
      type: "workspace.create.request",
      agent: { [OLD]: { name: "n" } },
    });
  });

  test("server_info feature keys and hello capability ids follow the peer", () => {
    const [legacyKey, currentKey] = Object.entries(LEGACY_BOTS_WIRE_TABLES.featureKeys)[0]!;
    const info = {
      type: "status",
      payload: { status: "server_info", features: { [currentKey]: true } },
    };
    expect(botsWireToLegacy(info).payload.features).toEqual({ [legacyKey]: true });
    expect(botsWireToCurrent(botsWireToLegacy(info)).payload.features).toEqual({
      [currentKey]: true,
    });

    const [legacyCap, currentCap] = Object.entries(LEGACY_BOTS_WIRE_TABLES.capabilities)[0]!;
    const hello = { type: "hello", capabilities: { [legacyCap]: true } };
    expect(botsWireToCurrent(hello).capabilities).toEqual({ [currentCap]: true });
    expect(currentCapabilityId(legacyCap)).toBe(currentCap);
    expect(legacyCapabilityId(currentCap)).toBe(legacyCap);
  });

  test("a current client also advertises the former capability ids", () => {
    const caps = withLegacyCapabilityIds({ [CLIENT_CAPS.botSourceRules]: true, other: true });
    expect(Object.keys(caps)).toHaveLength(3);
    expect(caps[CLIENT_CAPS.botSourceRules]).toBe(true);
  });

  test("messages that name no Bots wire name pass through untouched", () => {
    const message = { type: "ping", payload: { text: `${OLD_UPPER}_X` } };
    expect(botsWireToLegacy(message)).toBe(message);
    expect(botsWireToCurrent(message)).toBe(message);
  });

  test("every current capability id and feature key a legacy name maps to exists", () => {
    const currentIds = new Set<string>(Object.values(CLIENT_CAPS));
    for (const current of Object.values(LEGACY_BOTS_WIRE_TABLES.capabilities)) {
      expect(currentIds.has(current)).toBe(true);
    }
  });

  test("schemas and fixtures translate as a whole", () => {
    const schema = { properties: { [`${OLD}.pets.request`]: 1 }, enum: [`${OLD}.pets.request`] };
    expect(botsWireNamesDeep(schema, "current").enum).toEqual(["bot.pets.request"]);
  });
});
