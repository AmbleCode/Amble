import { describe, expect, it, vi } from "vitest";
import type { ProjectReviewSourceAccess } from "../../review/project-review/index.js";
import { createEngineeringRuntimeSource } from "./index.js";

function fixture() {
  let current = true,
    allowed = true;
  const access: ProjectReviewSourceAccess = {
    root: process.cwd(),
    current: () => current,
    authorize: async () => allowed,
    writeCurrent: () => false,
  };
  let finish!: (value: { revision: string; policyRevision: string }) => void;
  const promise = new Promise<{ revision: string; policyRevision: string }>((resolve) => {
    finish = resolve;
  });
  const owner = vi.fn(async (_access: ProjectReviewSourceAccess, _signal?: AbortSignal) => promise);
  const source = createEngineeringRuntimeSource(access, owner);
  return {
    source,
    owner,
    access,
    finish,
    revoke: () => {
      current = false;
    },
    deny: () => {
      allowed = false;
    },
  };
}
describe("existing source owner adapter", () => {
  it("coalesces concurrent scans only and reads again on a later explicit request", async () => {
    const f = fixture(),
      a = f.source.read(),
      b = f.source.read();
    await vi.waitFor(() => expect(f.owner).toHaveBeenCalledOnce());
    f.finish({ revision: "source", policyRevision: "policy" });
    const first = await a,
      second = await b;
    first.revision = "changed";
    expect(second.revision).toBe("source");
    await f.source.read();
    expect(f.owner).toHaveBeenCalledTimes(2);
    f.source.dispose();
  });
  it("denies source access before dispatch and late results after revocation", async () => {
    const f = fixture();
    f.deny();
    await expect(f.source.read()).rejects.toThrow("AGENT_ENGINEERING_SOURCE_DENIED");
    expect(f.owner).not.toHaveBeenCalled();
    f.source.dispose();
    const g = fixture(),
      read = g.source.read();
    await vi.waitFor(() => expect(g.owner).toHaveBeenCalledOnce());
    g.revoke();
    g.finish({ revision: "old", policyRevision: "old" });
    await expect(read).rejects.toThrow("AGENT_ENGINEERING_SOURCE_DENIED");
    g.source.dispose();
  });
  it("invalidates pending generations, avoids overlap, and aborts only its owned scan", async () => {
    const f = fixture(),
      old = f.source.read();
    await vi.waitFor(() => expect(f.owner).toHaveBeenCalledOnce());
    f.source.invalidate();
    expect(f.owner.mock.calls[0]?.[1]?.aborted).toBe(true);
    await expect(f.source.read()).rejects.toThrow("AGENT_ENGINEERING_SOURCE_CHANGED");
    expect(f.owner).toHaveBeenCalledOnce();
    f.finish({ revision: "old", policyRevision: "old" });
    await expect(old).rejects.toThrow("AGENT_ENGINEERING_SOURCE_CHANGED");
    f.source.dispose();
    await f.source.settled();
    await expect(f.source.read()).rejects.toThrow("AGENT_ENGINEERING_SOURCE_DENIED");
  });
});
