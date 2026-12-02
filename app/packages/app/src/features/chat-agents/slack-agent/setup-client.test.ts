import { afterEach, describe, it, expect, vi } from "vitest";
import { createSlackSetupClient, slackSetupEndpoint } from "./setup-client";
const endpoint = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack";
afterEach(() => vi.unstubAllEnvs());
describe("Slack setup exchange", () => {
  it("uses the public renderer setting that the desktop export embeds", () => {
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co");
    expect(slackSetupEndpoint()).toBe(endpoint);
  });
  it("keeps missing or invalid public settings unavailable", () => {
    for (const value of [
      undefined,
      "",
      "https://attacker.example",
      "http://abcdefghijklmnopqrst.supabase.co",
    ]) {
      vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", value);
      expect(slackSetupEndpoint()).toBeNull();
    }
  });
  it("refuses unconfigured endpoints before a code can leave the device", () => {
    const request = vi.fn();
    expect(() => createSlackSetupClient("https://attacker.example/slack", request)).toThrow(
      "SLACK_SERVICE_UNAVAILABLE",
    );
    expect(request).not.toHaveBeenCalled();
  });
  it("refuses partial codes without fetching", async () => {
    const request = vi.fn();
    await expect(createSlackSetupClient(endpoint, request).inspect("partial")).rejects.toThrow(
      "SLACK_SETUP_CODE_INVALID",
    );
    expect(request).not.toHaveBeenCalled();
  });
  it("bounds streamed responses and refuses redirects", async () => {
    const request = vi.fn().mockResolvedValue(new Response("x".repeat(64001)));
    await expect(createSlackSetupClient(endpoint, request).inspect("a".repeat(64))).rejects.toThrow(
      "SLACK_SETUP_RESPONSE_INVALID",
    );
    expect(request).toHaveBeenCalledWith(
      `${endpoint}/connections/inspect`,
      expect.objectContaining({ redirect: "error", credentials: "omit", method: "POST" }),
    );
  });
  it("returns only public setup identity on inspection", async () => {
    const safe = {
      connectionId: "connection-1",
      installationId: "installation-1",
      teamId: "T123",
      userId: "U123",
      accountId: "00000000-0000-4000-8000-000000000001",
      chatEnabled: false,
      channels: [],
      enabled: true,
      availableChannels: [],
    };
    const request = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ...safe, connectionToken: "secret" })));
    expect(await createSlackSetupClient(endpoint, request).inspect("a".repeat(64))).toEqual(safe);
  });
});
