import { expect, test, vi } from "vitest";
import { ManagedLocalModelAcquisition } from "./managed-model.js";
import type { PinnedOllamaModel } from "../../../integrations/local-models/managed-ollama-pull.js";

const model: PinnedOllamaModel = {
  id: "fixture-3b",
  name: "granite4.2:3b-q4_K_M",
  digest: `sha256:${"a".repeat(64)}`,
  downloadBytes: 2_200_000_000,
  license: "Apache-2.0",
};

async function settled(service: ManagedLocalModelAcquisition, owner = "owner") {
  for (let index = 0; index < 20; index++) {
    const job = service.get(owner);
    if (job && ["verified", "cancelled", "failed"].includes(job.phase)) return job;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("job did not settle");
}

test("only exact model, license, and download-size approval starts acquisition", async () => {
  const pull = vi.fn().mockResolvedValue(undefined);
  const service = new ManagedLocalModelAcquisition({
    models: [model],
    availableBytes: async () => 8_000_000_000,
    runnerEndpoint: async () => "http://127.0.0.1:11434",
    pull,
  });
  expect(service.get("owner")).toBeNull();
  expect(() =>
    service.start({
      owner: "owner",
      modelId: "other",
      confirmedLicense: model.license,
      confirmedDownloadBytes: model.downloadBytes,
    }),
  ).toThrow("LOCAL_MODEL_UNAPPROVED");
  expect(() =>
    service.start({
      owner: "owner",
      modelId: model.id,
      confirmedLicense: "MIT",
      confirmedDownloadBytes: model.downloadBytes,
    }),
  ).toThrow("LOCAL_MODEL_CONFIRMATION_CHANGED");
  expect(pull).not.toHaveBeenCalled();
  service.start({
    owner: "owner",
    modelId: model.id,
    confirmedLicense: model.license,
    confirmedDownloadBytes: model.downloadBytes,
  });
  expect((await settled(service)).phase).toBe("verified");
  expect(pull).toHaveBeenCalledTimes(1);
  await service.close();
});

test("checks disk and runner before pulling, then permits retry", async () => {
  let bytes = 1;
  const pull = vi.fn().mockResolvedValue(undefined);
  const service = new ManagedLocalModelAcquisition({
    models: [model],
    availableBytes: async () => bytes,
    runnerEndpoint: async () => "http://127.0.0.1:11434",
    pull,
  });
  const approval = {
    owner: "owner",
    modelId: model.id,
    confirmedLicense: model.license,
    confirmedDownloadBytes: model.downloadBytes,
  };
  service.start(approval);
  expect((await settled(service)).code).toBe("LOCAL_MODEL_DISK_SPACE");
  expect(pull).not.toHaveBeenCalled();
  bytes = 8_000_000_000;
  service.start(approval);
  expect((await settled(service)).phase).toBe("verified");
  await service.close();
});

test("only the job owner can cancel; close aborts unfinished work", async () => {
  let captured: AbortSignal | undefined;
  const service = new ManagedLocalModelAcquisition({
    models: [model],
    availableBytes: async () => 8_000_000_000,
    runnerEndpoint: async () => "http://127.0.0.1:11434",
    pull: async (_model, options) => {
      captured = options.signal;
      await new Promise<void>((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        });
      });
    },
  });
  service.start({
    owner: "owner",
    modelId: model.id,
    confirmedLicense: model.license,
    confirmedDownloadBytes: model.downloadBytes,
  });
  for (let index = 0; index < 20; index++) {
    if (captured) break;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  expect(captured).toBeDefined();
  expect(service.cancel("other")).toBeNull();
  expect(captured?.aborted).toBe(false);
  service.cancel("owner");
  expect((await settled(service)).phase).toBe("cancelled");
  await service.close();
});
