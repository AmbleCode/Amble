import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, expect, test } from "vitest";
import { resolveSupervisorWorkerEntry } from "./supervisor-worker-entry.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), "amble-stable-worker-"));
  roots.push(root);
  const server = path.join(root, "app.asar", "node_modules", "@getpaseo", "server");
  const script = pathToFileURL(
    path.join(server, "dist", "scripts", "supervisor-entrypoint.js"),
  ).href;
  const ordinary = path.join(server, "dist", "server", "server", "daemon-worker.js");
  await mkdir(path.dirname(ordinary), { recursive: true });
  await writeFile(ordinary, "// inert ordinary entry fixture");
  return { root, server, script, ordinary };
}
test("packaged supervisor resolves ordinary daemon without any desktop replay feature", async () => {
  const f = await fixture();
  expect(resolveSupervisorWorkerEntry(f.script, false)).toBe(f.ordinary);
});
test("a retained unqualified desktop replay entry cannot replace the ordinary worker", async () => {
  const f = await fixture();
  const replay = path.join(
    f.root,
    "app.asar",
    "dist",
    "features",
    "workspaces",
    "git-replay-runtime",
    "daemon-worker-entry.js",
  );
  await mkdir(path.dirname(replay), { recursive: true });
  await writeFile(replay, 'throw new Error("must not evaluate");');
  expect(resolveSupervisorWorkerEntry(f.script, false)).toBe(f.ordinary);
});
test("development keeps its fixed source worker and refuses missing entry", async () => {
  const f = await fixture();
  const script = pathToFileURL(path.join(f.server, "scripts", "supervisor-entrypoint.ts")).href;
  expect(() => resolveSupervisorWorkerEntry(script, true)).toThrow("Dev worker entry not found");
  const source = path.join(f.server, "src", "server", "daemon-worker.ts");
  await mkdir(path.dirname(source), { recursive: true });
  await writeFile(source, "// inert source entry fixture");
  expect(resolveSupervisorWorkerEntry(script, true)).toBe(source);
});
