import { expect, test, vi } from "vitest";
import { ownedMemoryFile, type ProjectMemoryClient } from "./storage";

const schema = { parse: (value: unknown) => value as { n: number } };

function fakeClient(files: Record<string, string>) {
  const writes: Array<{ path: string; content: string }> = [];
  const created: string[] = [];
  const client = {
    listDirectory: vi.fn(async (_cwd: string, path: string) => {
      if (path === ".") {
        const names = new Set(Object.keys(files).map((file) => file.split("/")[0]!));
        return { entries: [...names].map((name) => ({ name, kind: "directory" })) };
      }
      return {
        entries: Object.keys(files)
          .filter((file) => file.startsWith(`${path}/`))
          .map((file) => ({ name: file.slice(path.length + 1), kind: "file" })),
      };
    }),
    readFile: vi.fn(async (_cwd: string, path: string) => ({
      kind: "text",
      size: files[path]!.length,
      bytes: new TextEncoder().encode(files[path]),
      revision: `r-${path}`,
      modifiedAt: "2026-01-01T00:00:00.000Z",
    })),
    writeFile: vi.fn(async (input: { path: string; content: string }) => {
      writes.push({ path: input.path, content: input.content });
      files[input.path] = input.content;
      return { status: "written" };
    }),
    createFileEntry: vi.fn(async (input: { parentPath: string; name: string; kind: string }) => {
      created.push(`${input.parentPath}/${input.name}`);
      if (input.kind === "file") files[`${input.parentPath}/${input.name}`] = "";
      return { success: true };
    }),
  } as unknown as ProjectMemoryClient;
  return { client, writes, created };
}

test("reads and saves a file an earlier build left under .amble in place", async () => {
  const { client, writes } = fakeClient({ ".amble/brief.json": '{"n":1}' });
  const file = ownedMemoryFile(client, "/p", "brief.json", schema, () => ({ n: 0 }), 4096);
  const base = await file.load();
  expect(base.brief).toEqual({ n: 1 });
  await file.save({ n: 2 }, base);
  expect(writes.map((write) => write.path)).toEqual([".amble/brief.json"]);
});

test("prefers .amble when both folders hold the file", async () => {
  const { client } = fakeClient({ ".amble/brief.json": '{"n":1}', ".amble/brief.json": '{"n":2}' });
  const file = ownedMemoryFile(client, "/p", "brief.json", schema, () => ({ n: 0 }), 4096);
  expect((await file.load()).brief).toEqual({ n: 2 });
});

test("creates a new file under .amble", async () => {
  const { client, writes, created } = fakeClient({ ".amble/other.json": "{}" });
  const file = ownedMemoryFile(client, "/p", "brief.json", schema, () => ({ n: 0 }), 4096);
  const base = await file.load();
  expect(base.revision).toBeNull();
  await file.save({ n: 3 }, base);
  expect(created).toEqual([`./.amble`, ".amble/brief.json"]);
  expect(writes.map((write) => write.path)).toEqual([".amble/brief.json"]);
});
