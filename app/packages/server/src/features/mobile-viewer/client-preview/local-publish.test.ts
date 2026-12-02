import { expect, test, vi } from "vitest";
import { createLocalPublishPreviewAdapters } from "./local-publish.js";

test("every reserved target bypasses development and its per-client idle/lease cleanup", async () => {
  const configured = { workspaceId: "workspace", scriptName: "amble-local-publish:app" };
  const runtime = { port: 1234, runtimeId: "generation", releaseId: "release" };
  const publication = {
    isConfiguredTarget: vi.fn(async (target) => target.scriptName === configured.scriptName),
    resolvePreviewRuntime: vi.fn((target) =>
      target.scriptName === configured.scriptName ? runtime : null,
    ),
    ensureServing: vi.fn(async () => {}),
  };
  const development = {
    isConfiguredService: vi.fn(async () => true),
    resolve: vi.fn(() => runtime),
    launch: vi.fn(async () => {}),
    onInteraction: vi.fn(() => 100),
    idleDeadline: vi.fn(() => 100),
    idleState: vi.fn(() => ({ appRunning: true, idleDeadlineAt: 100 })),
    onLeaseRevoked: vi.fn(),
  };
  const sources = createLocalPublishPreviewAdapters(publication, development);
  for (const scriptName of [
    configured.scriptName,
    "amble-local-publish:unknown",
    "amble-local-publish:",
  ]) {
    const target = { ...configured, scriptName };
    expect(await sources.isConfiguredService(target)).toBe(scriptName === configured.scriptName);
    expect(sources.resolve("viewer", target)).toBe(
      scriptName === configured.scriptName ? runtime : null,
    );
    expect(await sources.idleDeadline?.("viewer", target)).toBeNull();
    expect(await sources.onInteraction?.("viewer", target)).toBeNull();
    expect(await sources.idleState?.("viewer", target)).toEqual({
      appRunning: scriptName === configured.scriptName,
    });
    sources.onLeaseRevoked?.("viewer", target, 0);
  }
  await sources.launch("viewer", configured);
  expect(publication.ensureServing).toHaveBeenCalledWith(configured);
  for (const callback of Object.values(development)) expect(callback).not.toHaveBeenCalled();
  const dev = { ...configured, scriptName: "web" };
  await sources.isConfiguredService(dev);
  sources.resolve("viewer", dev);
  await sources.launch("viewer", dev);
  await sources.idleState?.("viewer", dev);
  await sources.idleDeadline?.("viewer", dev);
  await sources.onInteraction?.("viewer", dev);
  sources.onLeaseRevoked?.("viewer", dev, 0);
  for (const callback of Object.values(development)) expect(callback).toHaveBeenCalledOnce();
});
