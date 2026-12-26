import pino from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSpeechSettingsService } from "./speech-settings-service.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

let paseoHome: string;

beforeEach(async () => {
  paseoHome = await createTempDir("amble-watch-runtime-rpc-", { cleanup: "manual" });
});
afterEach(() => removeTempDir(paseoHome));

function service() {
  return createSpeechSettingsService({
    store: {
      get: () => ({}) as never,
      patch: async () => ({}) as never,
    },
    speech: null,
    paseoHome,
    logger: pino({ enabled: false }),
  });
}

describe("watch live runtime RPC", () => {
  it("reports absent without installing anything", async () => {
    const response = await service().handle({
      type: "speech.watch_runtime.status.request",
      requestId: "r1",
    });
    expect(response).toMatchObject({
      type: "speech.watch_runtime.status.response",
      payload: { requestId: "r1", status: "absent", version: null, error: null },
    });
  });

  it("refuses an install until a pinned release is published", async () => {
    const response = await service().handle({
      type: "speech.watch_runtime.install.request",
      requestId: "r2",
      ownerOptIn: true,
    });
    expect(response).toMatchObject({
      type: "speech.watch_runtime.install.response",
      payload: { requestId: "r2", status: "absent" },
    });
    if (response.type !== "speech.watch_runtime.install.response") throw new Error("wrong type");
    expect(response.payload.error).toContain("not available");
  });

  it("removes an absent runtime safely", async () => {
    const response = await service().handle({
      type: "speech.watch_runtime.remove.request",
      requestId: "r3",
    });
    expect(response).toMatchObject({
      type: "speech.watch_runtime.remove.response",
      payload: { requestId: "r3", status: "absent", error: null },
    });
  });
});
