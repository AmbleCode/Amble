import { describe, expect, it, vi } from "vitest";
import { createAgentArchiveRequest } from "./request";

const target = { serverId: "computer-a", agentId: "agent-a" };
const confirmation = { title: "Archive agent?", message: "Stops shared work", destructive: true };

function setup() {
  const deps = {
    canArchive: vi.fn(() => true),
    confirm: vi.fn(async () => true),
    confirmation,
    archive: vi.fn(async () => {}),
  };
  return { deps, request: createAgentArchiveRequest(deps), beforeArchive: vi.fn() };
}

describe("confirmed agent archive", () => {
  it("cancels without archiving, closing the tab or replacing its draft", async () => {
    const { deps, request, beforeArchive } = setup();
    deps.confirm.mockResolvedValue(false);
    expect(await request(target, beforeArchive)).toBe(false);
    expect(deps.confirm).toHaveBeenCalledExactlyOnceWith(confirmation);
    expect(deps.archive).not.toHaveBeenCalled();
    expect(beforeArchive).not.toHaveBeenCalled();
  });

  it("confirms before local changes and archives only the selected computer's agent", async () => {
    const { deps, request, beforeArchive } = setup();
    expect(await request(target, beforeArchive)).toBe(true);
    expect(deps.archive).toHaveBeenCalledExactlyOnceWith(target);
    expect(deps.confirm.mock.invocationCallOrder[0]).toBeLessThan(
      beforeArchive.mock.invocationCallOrder[0],
    );
    expect(beforeArchive.mock.invocationCallOrder[0]).toBeLessThan(
      deps.archive.mock.invocationCallOrder[0],
    );
  });

  it("rechecks availability after confirmation without changing local work", async () => {
    const { deps, request, beforeArchive } = setup();
    deps.canArchive.mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(await request(target, beforeArchive)).toBe(false);
    expect(beforeArchive).not.toHaveBeenCalled();
    expect(deps.archive).not.toHaveBeenCalled();
  });

  it("does not prompt for an unavailable or already archived agent", async () => {
    const { deps, request } = setup();
    deps.canArchive.mockReturnValue(false);
    expect(await request(target)).toBe(false);
    expect(deps.confirm).not.toHaveBeenCalled();
    expect(deps.archive).not.toHaveBeenCalled();
  });

  it("ignores repeated selections while confirmation or archiving is pending", async () => {
    const { deps, request } = setup();
    let approve!: (value: boolean) => void;
    deps.confirm.mockImplementation(
      () =>
        new Promise((resolve) => {
          approve = resolve;
        }),
    );
    const first = request(target);
    expect(await request(target)).toBe(false);
    expect(deps.confirm).toHaveBeenCalledOnce();
    approve(true);
    expect(await first).toBe(true);
    expect(deps.archive).toHaveBeenCalledOnce();
  });

  it("allows retry after an archive failure", async () => {
    const { deps, request } = setup();
    deps.archive.mockRejectedValueOnce(new Error("Disconnected"));
    await expect(request(target)).rejects.toThrow("Disconnected");
    expect(await request(target)).toBe(true);
    expect(deps.confirm).toHaveBeenCalledTimes(2);
  });
});
