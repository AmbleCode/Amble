import { describe, expect, it } from "vitest";
import { dispatchLegacyMessage } from "./legacy-message.js";
import { parseLegacyResponse } from "./legacy-response-schemas.js";

const access = { permissions: ["daemon.manage"], allowDeveloper: false } as const;
const request = { type: "legacy.example.request", requestId: "r1" };

describe("a plugin's answer to a previous-release request", () => {
  it("is refused when the response type has no retained schema", async () => {
    const emitted: unknown[] = [];
    await dispatchLegacyMessage(
      {
        route: () => ({
          kind: "delegate",
          responseType: "unknown.response",
          invoke: async () => ({ status: "started" }),
          access,
        }),
        authorized: () => true,
        emit: (message) => emitted.push(message),
        parseResponse: parseLegacyResponse,
      },
      request,
    );
    expect(emitted).toEqual([
      {
        type: "rpc_error",
        payload: expect.objectContaining({ code: "FEATURE_PLUGIN_FAILED", requestId: "r1" }),
      },
    ]);
  });

  it("keeps no retained schema for the removed OmniRoute responses", () => {
    expect(parseLegacyResponse("omniroute.manage.response", { requestId: "r" })).toBeUndefined();
  });
});
