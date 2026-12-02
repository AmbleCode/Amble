import { beforeEach, describe, expect, it, vi } from "vitest";
import { contentIdentity, type ProjectReviewSourceAccess } from "./source.js";

const owner = vi.hoisted(() => ({ read: vi.fn(), git: vi.fn() }));
vi.mock("../../../server/file-explorer/service.js", () => ({
  readExplorerFile: owner.read,
  getExplorerFileVersion: vi.fn(),
  writeExplorerFile: vi.fn(),
  createExplorerEntry: vi.fn(),
  assertRegularExplorerHistoricalAccess: vi.fn(),
}));
vi.mock("../../../utils/run-git-command.js", () => ({ runGitCommand: owner.git }));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const value = { size: 12, encoding: "utf8", content: "source bytes" };
beforeEach(() => {
  owner.read.mockReset().mockResolvedValue(value);
  owner.git
    .mockReset()
    .mockImplementation(async (args: string[], options: { beforeSpawn?(): void }) => {
      options.beforeSpawn?.();
      return {
        stdout: args[0] === "rev-parse" ? "a".repeat(40) : "first.ts\0second.ts\0",
        truncated: false,
      };
    });
});

describe("bounded source scanner authorization at each file read", () => {
  it("uses the actual scanner and existing gateway for the admitted bounded file set", async () => {
    const access: ProjectReviewSourceAccess = {
      root: process.cwd(),
      authorize: async () => true,
      current: () => true,
      writeCurrent: () => false,
    };
    const result = await contentIdentity(access);
    expect(result).toMatchObject({
      revision: "a".repeat(40),
      content: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(owner.read.mock.calls.map(([input]) => input.relativePath)).toEqual([
      "first.ts",
      "second.ts",
    ]);
  });
  it.each(["grant revoked", "placement retired", "cancelled"] as const)(
    "stops before file two when %s during the first gateway read",
    async (change) => {
      let allowed = true,
        current = true;
      const entered = deferred(),
        release = deferred(),
        controller = new AbortController();
      const access: ProjectReviewSourceAccess = {
        root: process.cwd(),
        authorize: async () => allowed,
        current: () => current,
        writeCurrent: () => false,
      };
      owner.read.mockImplementationOnce(async () => {
        entered.resolve();
        await release.promise;
        return value;
      });
      const pending = contentIdentity(access, controller.signal);
      const refused = expect(pending).rejects.toThrow(
        change === "cancelled" ? "PROJECT_REVIEW_CANCELLED" : "PROJECT_REVIEW_DENIED",
      );
      await entered.promise;
      if (change === "grant revoked") allowed = false;
      else if (change === "placement retired") current = false;
      else controller.abort();
      release.resolve();
      await refused;
      expect(owner.read).toHaveBeenCalledOnce();
      expect(owner.read.mock.calls[0]?.[0]).toMatchObject({
        root: access.root,
        relativePath: "first.ts",
      });
    },
  );
});
