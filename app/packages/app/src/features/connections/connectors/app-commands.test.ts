import { describe, expect, it } from "vitest";
import type { ConnectorAgentApp } from "@getpaseo/protocol/connectors";
import {
  appCommandPrompt,
  appCommandRefusal,
  buildAppCommands,
  builtInCommandNames,
  matchAppCommand,
} from "./app-commands";

const app = (connectorId: string, launch: ConnectorAgentApp["launch"] = "ready") => ({
  connectorId,
  name: connectorId === "gmail" ? "Gmail" : connectorId,
  launch,
});

describe("app command names", () => {
  it("names each usable app after its id and skips apps the agent can never receive", () => {
    const commands = buildAppCommands({
      apps: [app("gmail"), app("linear", "reload"), app("notion", "unsupported")],
      reserved: [],
    });
    expect(commands.map((command) => [command.name, command.launch])).toEqual([
      ["gmail", "ready"],
      ["linear", "reload"],
    ]);
  });

  it("never shadows a built-in, plugin or provider command and falls back to a longer name", () => {
    const commands = buildAppCommands({
      apps: [app("gmail"), app("exit"), app("compact")],
      reserved: [...builtInCommandNames(), "gmail"],
    });
    expect(commands.map((command) => command.name)).toEqual([
      "compact-app",
      "exit-app",
      "gmail-app",
    ]);
  });

  it("gets no command when the longer name is taken too", () => {
    const commands = buildAppCommands({
      apps: [app("gmail")],
      reserved: ["gmail", "gmail-app"],
    });
    expect(commands).toEqual([]);
  });

  it("does not take another app's own name as a fallback", () => {
    const commands = buildAppCommands({
      apps: [app("box"), app("box-app")],
      reserved: ["box"],
    });
    expect(commands.map((command) => [command.connectorId, command.name])).toEqual([
      ["box-app", "box-app"],
    ]);
  });
});

describe("sending an app command", () => {
  const [gmail] = buildAppCommands({ apps: [app("gmail")], reserved: [] });

  it("matches only at the start of the message and keeps the person's request", () => {
    expect(matchAppCommand("/gmail summarize unread", [gmail!])).toEqual({
      command: gmail,
      request: "summarize unread",
    });
    expect(matchAppCommand("please /gmail", [gmail!])).toBeNull();
    expect(matchAppCommand("/gmailx", [gmail!])).toBeNull();
  });

  it("is an ordinary prompt that names the app's own server and refuses a stand-in", () => {
    const prompt = appCommandPrompt(gmail!, "summarize unread");
    expect(prompt).toContain("`amble-connector-gmail` MCP server");
    expect(prompt).toContain("tell me so instead of using another service");
    expect(prompt.endsWith("summarize unread")).toBe(true);
    expect(prompt).not.toMatch(/composio/i);
    expect(appCommandPrompt(gmail!, "")).toContain("Show me what you can do with my Gmail.");
  });

  it("refuses with a code until the conversation has the app", () => {
    const [reload, idle] = buildAppCommands({
      apps: [app("a-app", "reload"), app("b-app", "not-running")],
      reserved: [],
    });
    expect(appCommandRefusal(gmail!)).toBeNull();
    expect(appCommandRefusal(reload!)).toBe("CONNECTOR_APP_RELOAD_REQUIRED");
    expect(appCommandRefusal(idle!)).toBe("CONNECTOR_APP_NOT_RUNNING");
  });
});
