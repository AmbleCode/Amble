import { describe, expect, it, vi } from "vitest";
import { PreviewSessions, PreviewAccessDenied } from "./sessions.js";
import { RenderedPreviewSessions } from "./rendered-sessions.js";

const target = { workspaceId: "work-a", scriptName: "web" };

function rig() {
  let allowed = true;
  let runtimeId = "run-a";
  const leases = new PreviewSessions({
    allows: () => allowed,
    resolve: () => ({ port: 4300, runtimeId }),
    now: () => 1,
    schedule: () => () => {},
  });
  const capture = vi.fn(async () => new Uint8Array([1, 2, 3]));
  const input = vi.fn(async () => undefined);
  const bindVideo = vi.fn(async () => undefined);
  const close = vi.fn(async () => undefined);
  const open = vi.fn(async () => ({ capture, bindVideo, input, close }));
  const rendered = new RenderedPreviewSessions(leases, { open });
  const token = leases.issue({ principalId: "dev-a", target }).token;
  return {
    leases,
    rendered,
    token,
    open,
    capture,
    input,
    bindVideo,
    close,
    revoke: () => {
      allowed = false;
    },
    replaceRuntime: () => {
      runtimeId = "run-b";
    },
  };
}

describe("rendered preview lease binding", () => {
  it("admits a page path only under the exact existing service lease", async () => {
    const r = rig();
    await r.rendered.open({
      principalId: "dev-a",
      token: r.token,
      target,
      width: 800,
      height: 600,
      initialPath: "/docs?q=one#setup",
    });
    expect(r.open).toHaveBeenCalledWith({
      port: 4300,
      signal: expect.any(AbortSignal),
      width: 800,
      height: 600,
      initialPath: "/docs?q=one#setup",
    });
    await expect(
      r.rendered.open({
        principalId: "dev-b",
        token: r.token,
        target,
        width: 800,
        height: 600,
        initialPath: "/docs",
      }),
    ).rejects.toThrow(PreviewAccessDenied);
    await expect(
      r.rendered.open({
        principalId: "dev-a",
        token: r.token,
        target,
        width: 800,
        height: 600,
        initialPath: "//localhost:9999/admin",
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(r.open).toHaveBeenCalledOnce();
    r.leases.revoke(r.token);
    await vi.waitFor(() => expect(r.close).toHaveBeenCalledOnce());
  });
  it("passes only the pinned host loopback port to the renderer and retires it on revocation", async () => {
    const r = rig();
    const { renderId } = await r.rendered.open({
      principalId: "dev-a",
      token: r.token,
      target,
      width: 800,
      height: 600,
    });
    expect(r.open).toHaveBeenCalledWith({
      port: 4300,
      signal: expect.any(AbortSignal),
      width: 800,
      height: 600,
    });
    expect(
      await r.rendered.frame({ principalId: "dev-a", token: r.token, target, renderId }),
    ).toEqual(new Uint8Array([1, 2, 3]));
    await expect(
      r.rendered.frame({ principalId: "dev-b", token: r.token, target, renderId }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    await expect(
      r.rendered.frame({
        principalId: "dev-a",
        token: r.token,
        target: { ...target, scriptName: "other" },
        renderId,
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    r.leases.revoke(r.token);
    await vi.waitFor(() => expect(r.close).toHaveBeenCalledOnce());
    await expect(
      r.rendered.frame({ principalId: "dev-a", token: r.token, target, renderId }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  });

  it("binds video only while the exact rendered lease remains live", async () => {
    const r = rig();
    const { renderId } = await r.rendered.open({
      principalId: "dev-a",
      token: r.token,
      target,
      width: 800,
      height: 600,
    });
    const request = {
      principalId: "dev-a",
      token: r.token,
      target,
      renderId,
      sessionId: "s".repeat(32),
    };
    await expect(r.rendered.video({ ...request, principalId: "dev-b" })).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    expect(r.bindVideo).not.toHaveBeenCalled();
    await r.rendered.video(request);
    expect(r.bindVideo).toHaveBeenCalledExactlyOnceWith(request.sessionId);
    r.leases.revoke(r.token);
    await vi.waitFor(() => expect(r.close).toHaveBeenCalledOnce());
    await expect(r.rendered.video(request)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  });

  it("closes an opening renderer if the runtime is replaced while it awaits", async () => {
    const r = rig();
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    r.open.mockImplementationOnce(async () => {
      await waiting;
      return { capture: r.capture, bindVideo: r.bindVideo, input: r.input, close: r.close };
    });
    const opening = r.rendered.open({
      principalId: "dev-a",
      token: r.token,
      target,
      width: 800,
      height: 600,
    });
    await vi.waitFor(() => expect(r.open).toHaveBeenCalledOnce());
    r.replaceRuntime();
    release();
    await expect(opening).rejects.toThrow();
    expect(r.close).toHaveBeenCalledOnce();
  });

  it("rejects oversized viewports before starting Electron", async () => {
    const r = rig();
    await expect(
      r.rendered.open({ principalId: "dev-a", token: r.token, target, width: 3840, height: 2160 }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(r.open).not.toHaveBeenCalled();
  });

  it("replaces a stale tab for the same principal and denies its old render id", async () => {
    const r = rig();
    const first = await r.rendered.open({
      principalId: "dev-a",
      token: r.token,
      target,
      width: 800,
      height: 600,
    });
    const second = await r.rendered.open({
      principalId: "dev-a",
      token: r.token,
      target,
      width: 800,
      height: 600,
    });
    expect(second.renderId).not.toBe(first.renderId);
    expect(r.close).toHaveBeenCalledOnce();
    await expect(
      r.rendered.frame({ principalId: "dev-a", token: r.token, target, renderId: first.renderId }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(
      await r.rendered.frame({
        principalId: "dev-a",
        token: r.token,
        target,
        renderId: second.renderId,
      }),
    ).toEqual(new Uint8Array([1, 2, 3]));
  });
});
