import { describe, expect, it } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { localWebUrlForHost, parseLocalWebUrl, resolveLocalWebService } from "./local-url";

const service: WorkspaceScriptPayload = {
  scriptName: "docs",
  type: "service",
  hostname: "docs.localhost",
  port: 3000,
  localProxyUrl: "http://docs.localhost:8080",
  proxyUrl: null,
  lifecycle: "running",
  health: "healthy",
  exitCode: null,
  terminalId: null,
};

describe("host-local web links", () => {
  it.each([
    "localhost",
    "LOCALHOST",
    "localhost.",
    "127.0.0.1",
    "127.0.0.2",
    "[::1]",
    "docs.localhost",
    "0.0.0.0",
    "[::]",
  ])("recognizes %s", (host) => {
    expect(parseLocalWebUrl(`http://${host}:3000/docs?q=one#setup`)).not.toBeNull();
  });
  it.each([
    "https://example.com/docs",
    "https://localhost.example.com",
    "https://127.0.0.1.example.com",
    "mailto:a@localhost",
    "file:///docs/index.html",
    "javascript:alert(1)",
    "not a URL",
  ])("keeps other links outside the local preview handler: %s", (url) => {
    expect(parseLocalWebUrl(url)).toBeNull();
  });
  it("matches a direct port or exact named proxy, preserving ambiguity", () => {
    expect(resolveLocalWebService(new URL("http://127.0.0.1:3000/docs"), [service])).toBe(service);
    expect(resolveLocalWebService(new URL("http://docs.localhost:8080/guide"), [service])).toBe(
      service,
    );
    expect(resolveLocalWebService(new URL("http://other.localhost:8080"), [service])).toBeNull();
    expect(resolveLocalWebService(new URL("http://other.localhost:3000"), [service])).toBeNull();
    expect(
      resolveLocalWebService(new URL("http://localhost:3000"), [
        service,
        { ...service, scriptName: "other" },
      ]),
    ).toBeNull();
    expect(resolveLocalWebService(new URL("http://localhost:9999"), [service])).toBeNull();
    expect(
      resolveLocalWebService(new URL("http://user:secret@localhost:3000"), [service]),
    ).toBeNull();
    expect(
      resolveLocalWebService(new URL("http://localhost:3000"), [{ ...service, type: "script" }]),
    ).toBeNull();
  });
  it("normalizes bind-all addresses without losing the requested page", () => {
    expect(localWebUrlForHost(new URL("http://0.0.0.0:3000/docs/guide?q=one#setup"))).toBe(
      "http://localhost:3000/docs/guide?q=one#setup",
    );
  });
});
