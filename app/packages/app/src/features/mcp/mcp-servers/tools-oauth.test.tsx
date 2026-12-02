import { describe, expect, it } from "vitest";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { oauthMenuItems, oauthNote, type McpOauthRowControls } from "./tools-oauth";

const t = ((key: string, values?: Record<string, string>) =>
  `${key}${values?.computer ? `|${values.computer}` : ""}${values?.code ? `|${values.code}` : ""}`) as never;

const server = (transport: "stdio" | "http"): McpServerSummary => ({
  name: "docs",
  transport,
  command: transport === "stdio" ? "node" : null,
  host: transport === "http" ? "mcp.example.com" : null,
  url: transport === "http" ? "https://mcp.example.com" : null,
  alwaysLoad: false,
  envNames: [],
  headerNames: [],
});

const controls = (state: string, errorCode?: string): McpOauthRowControls => ({
  states: { docs: { state, ...(errorCode ? { errorCode } : {}) } },
  computerName: "Studio",
  onSignIn: () => undefined,
  onSignOut: () => undefined,
});

const run = (srv: McpServerSummary, oauth: McpOauthRowControls | undefined) =>
  oauthMenuItems({ t, server: srv, oauth, signIn: () => undefined, signOut: () => undefined });

describe("oauthNote", () => {
  it("is empty for a local server and when the host has no sign-in", () => {
    expect(oauthNote(t, server("stdio"), controls("connected"))).toBeNull();
    expect(oauthNote(t, server("http"), undefined)).toBeNull();
    expect(oauthNote(t, server("http"), controls("disconnected"))).toBeNull();
  });

  it("names the computer while pending and the code on failure", () => {
    expect(oauthNote(t, server("http"), controls("pending"))).toContain("Studio");
    expect(oauthNote(t, server("http"), controls("failed", "MCP_OAUTH_TOKEN_FAILED"))).toContain(
      "MCP_OAUTH_TOKEN_FAILED",
    );
  });
});

describe("oauthMenuItems", () => {
  it("offers nothing for a local server or an unsupported host", () => {
    expect(run(server("stdio"), controls("connected"))).toHaveLength(0);
    expect(run(server("http"), undefined)).toHaveLength(0);
  });

  it("offers sign in when signed out and both when signed in", () => {
    expect(run(server("http"), controls("disconnected"))).toHaveLength(1);
    expect(run(server("http"), controls("connected"))).toHaveLength(2);
  });

  it("offers only sign out while pending", () => {
    expect(run(server("http"), controls("pending"))).toHaveLength(1);
  });
});
