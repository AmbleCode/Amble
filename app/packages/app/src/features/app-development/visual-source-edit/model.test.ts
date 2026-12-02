import { describe, expect, it, vi } from "vitest";
import {
  buildChangeSet,
  elementTarget,
  surfaceTarget,
  DEFAULT_VISUAL_TOKENS,
} from "@/features/app-development/visual-controls";
import { SourceEditModel, sourceErrorCode } from "./model";
import { proposeSource, stylesheetPath, type SourceClient } from "./source";

const changeSet = buildChangeSet(elementTarget("#target"), { padding: "4" }, DEFAULT_VISUAL_TOKENS);
function fixture() {
  let content = ":root { --space: 7px; }\r\n#target { padding: var(--space); }\r\n";
  let revision = 1;
  let current = true;
  let matched = true;
  let stale = false;
  const original = content;
  const readFile = vi.fn(async () => ({
    kind: "text",
    bytes: new TextEncoder().encode(content),
    size: content.length,
    revision: `r${revision}`,
    modifiedAt: "date",
    path: "src/style.css",
  }));
  const writeFile = vi.fn(async (input: { content: string; expectedRevision: string }) => {
    if (input.expectedRevision !== `r${revision}`) return { status: "conflict" };
    content = input.content;
    revision++;
    return {
      status: "written",
      revision: `r${revision}`,
      modifiedAt: "date",
      size: content.length,
    };
  });
  const fileCheckpoint = vi.fn(async () => ({ status: "created" }));
  const guest = {
    executeJavaScript: vi.fn(async () =>
      stale
        ? { code: "VISUAL_SOURCE_TARGET_STALE" }
        : { token: "node", url: "http://localhost:5173/", matched },
    ),
  };
  const client = { readFile, writeFile, fileCheckpoint } as unknown as SourceClient;
  const model = new SourceEditModel({
    client,
    cwd: "project",
    guest,
    changeSet,
    tokens: DEFAULT_VISUAL_TOKENS,
    isCurrent: () => current,
    checkpoints: true,
    selection: Promise.resolve({ token: "node", url: "http://localhost:5173/" }),
  });
  model.setPath("src/style.css");
  return {
    model,
    readFile,
    writeFile,
    fileCheckpoint,
    guest,
    original,
    content: () => content,
    edit: () => {
      content += "/* newer edit */";
      revision++;
    },
    scopeChanged: () => {
      current = false;
    },
    unmatched: () => {
      matched = false;
    },
    stale: () => {
      stale = true;
    },
  };
}
describe("reviewed source edit", () => {
  it("preserves original styles and tokens, writes once with revision, verifies and reverts guarded bytes", async () => {
    const f = fixture();
    await f.model.review();
    expect(f.writeFile).not.toHaveBeenCalled();
    const proposal = f.model.getSnapshot().proposal!;
    expect(proposal.content.startsWith(f.original)).toBe(true);
    expect(proposal.diff).toContain("+++ b/src/style.css");
    expect(proposal.diff).toContain("+  padding: 16px;");
    await f.model.apply();
    expect(f.fileCheckpoint).toHaveBeenCalledOnce();
    expect(f.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ expectedRevision: "r1", expectedModifiedAt: "date" }),
    );
    expect(f.model.getSnapshot().status).toBe("verified");
    await f.model.apply();
    expect(f.writeFile).toHaveBeenCalledOnce();
    await f.model.revert();
    expect(f.content()).toBe(f.original);
    expect(f.writeFile.mock.calls[1][0]).toMatchObject({
      expectedRevision: "r2",
      content: f.original,
    });
    expect(f.model.getSnapshot().status).toBe("reverted");
  });
  it("rejects newer edits between review and apply", async () => {
    const f = fixture();
    await f.model.review();
    f.edit();
    await f.model.apply();
    expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_CONFLICT");
    expect(f.writeFile).not.toHaveBeenCalled();
  });
  it("rejects newer edits before revert and retains saved receipt", async () => {
    const f = fixture();
    await f.model.review();
    await f.model.apply();
    f.edit();
    await f.model.revert();
    expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_CONFLICT");
    expect(f.content()).toContain("newer edit");
    expect(f.model.getSnapshot().saved).not.toBeNull();
  });
  it("does not claim unmatched rendering is verified, and checks again without writing", async () => {
    const f = fixture();
    f.unmatched();
    await f.model.review();
    await f.model.apply();
    expect(f.model.getSnapshot().status).toBe("unverified");
    await f.model.verify();
    expect(f.writeFile).toHaveBeenCalledOnce();
  });
  it("rejects replaced selected nodes before write", async () => {
    const f = fixture();
    await f.model.review();
    f.stale();
    await f.model.apply();
    expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_TARGET_STALE");
    expect(f.writeFile).not.toHaveBeenCalled();
  });
  it("blocks a scope change after the preflight read", async () => {
    const f = fixture();
    await f.model.review();
    f.readFile.mockImplementationOnce(async () => {
      f.scopeChanged();
      return {
        kind: "text",
        bytes: new TextEncoder().encode(f.original),
        size: f.original.length,
        revision: "r1",
        modifiedAt: "date",
        path: "src/style.css",
      };
    });
    await f.model.apply();
    expect(f.writeFile).not.toHaveBeenCalled();
    expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_SCOPE_CHANGED");
  });
  it("blocks disposed reviews and saves", async () => {
    const f = fixture();
    await f.model.review();
    f.model.dispose();
    await f.model.apply();
    expect(f.writeFile).not.toHaveBeenCalled();
  });
  it("does not publish a late save receipt into a newer project scope", async () => {
    const f = fixture();
    await f.model.review();
    const write = f.writeFile.getMockImplementation()!;
    f.writeFile.mockImplementationOnce(async (input) => {
      const result = await write(input);
      f.scopeChanged();
      return result;
    });
    await f.model.apply();
    expect(f.model.getSnapshot().saved).toBeNull();
    expect(f.model.getSnapshot().status).toBe("review");
    expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_SCOPE_CHANGED");
  });
  it("clears a reviewed proposal when the actual path edit changes", async () => {
    const f = fixture();
    await f.model.review();
    f.model.setPath("../../draft.css");
    await f.model.apply();
    expect(f.model.getSnapshot().proposal).toBeNull();
    expect(f.writeFile).not.toHaveBeenCalled();
  });
  it("redacts gateway denials and avoids writes", async () => {
    const f = fixture();
    f.readFile.mockRejectedValueOnce(new Error("secret path credential"));
    await f.model.review();
    expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_UNAVAILABLE");
    expect(f.writeFile).not.toHaveBeenCalled();
    expect(sourceErrorCode(new Error("secret"))).toBe("VISUAL_SOURCE_UNAVAILABLE");
  });
  it("blocks failed checkpoints before writing", async () => {
    const f = fixture();
    await f.model.review();
    f.fileCheckpoint.mockRejectedValueOnce(new Error("secret"));
    await f.model.apply();
    expect(f.writeFile).not.toHaveBeenCalled();
  });
});
describe("bounded proposal", () => {
  it.each([
    "../../style.css",
    "C:/style.css",
    "/style.css",
    "src/a.module.css",
    "node_modules/a.css",
    "src/../a.css",
    "a.scss",
    "a.css\n",
  ])("denies %s", (path) => {
    expect(() => stylesheetPath(path)).toThrow("VISUAL_SOURCE_PATH_UNSUPPORTED");
  });
  it("rejects forged values and non-element targets", () => {
    const base = { content: "", revision: "r1", modifiedAt: "date" };
    expect(() =>
      proposeSource(
        "a.css",
        base,
        { ...changeSet, cssText: "#target { padding: 9999px; }" },
        DEFAULT_VISUAL_TOKENS,
      ),
    ).toThrow("VISUAL_SOURCE_CHANGE_UNBOUNDED");
    expect(() =>
      proposeSource(
        "a.css",
        base,
        buildChangeSet(
          surfaceTarget("browser", "Browser"),
          { padding: "4" },
          DEFAULT_VISUAL_TOKENS,
        ),
        DEFAULT_VISUAL_TOKENS,
      ),
    ).toThrow("VISUAL_SOURCE_TARGET_UNSUPPORTED");
  });
});
