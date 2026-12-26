import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  RecipientConsentRegistry,
  openRecipientConsentScope,
  createRecipientConsentRuntime,
} from "./index.js";
import { createRemoteGatewayWorkspace } from "../../../server/agent/providers/remote/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(async () => {
  for (const home of homes.splice(0)) await removeTempDir(home);
});
const input = {
  purpose: "completion" as const,
  provider: "direct-key-test",
  model: "model-a",
  baseUrl: "https://model.example/v1",
};
async function fixture() {
  const home = await createTempDir("amble-consent-", { cleanup: "manual" });
  homes.push(home);
  return { home, registry: new RecipientConsentRegistry(home) };
}

test("missing permission registers a disclosure without allowing a request; decisions survive restart", async () => {
  const { home, registry } = await fixture();
  await expect(openRecipientConsentScope({ home, ...input })).rejects.toThrow("CONSENT_REQUIRED");
  const [item] = await registry.list();
  expect(item).toMatchObject({ origin: "https://model.example", model: "model-a", granted: false });
  await registry.decide(item!.id, true);
  const scope = await openRecipientConsentScope({ home, ...input });
  try {
    await scope.assertActive();
    expect(scope.signal.aborted).toBe(false);
  } finally {
    scope.close();
  }
  expect((await new RecipientConsentRegistry(home).list())[0]?.granted).toBe(true);
});

test("a catalogue, different model, provider or changed endpoint never inherits a grant", async () => {
  const { home, registry } = await fixture();
  const id = await registry.register({ ...input, model: "*", purpose: "catalog" });
  await registry.decide(id, true);
  for (const target of [
    { ...input, model: "*" },
    input,
    { ...input, provider: "other" },
    { ...input, baseUrl: "https://other.example/v1" },
  ])
    await expect(openRecipientConsentScope({ home, ...target })).rejects.toThrow(
      "CONSENT_REQUIRED",
    );
  expect((await registry.list()).find((row) => row.id === id)?.dataLabel).not.toMatch(
    /file contents/,
  );
});

test("withdrawal aborts an in-flight scope and the next boundary refuses it", async () => {
  const { home, registry } = await fixture();
  const id = await registry.register(input);
  await registry.decide(id, true);
  const scope = await openRecipientConsentScope({ home, ...input });
  try {
    await registry.decide(id, false);
    await expect(scope.assertActive()).rejects.toThrow("CONSENT_REQUIRED");
    expect(scope.signal.aborted).toBe(true);
  } finally {
    scope.close();
  }
});

test("polling revocation aborts a request that has no further transport callback", async () => {
  const { home, registry } = await fixture();
  const id = await registry.register(input);
  await registry.decide(id, true);
  const scope = await openRecipientConsentScope({ home, ...input });
  try {
    await registry.decide(id, false);
    await expect.poll(() => scope.signal.aborted, { timeout: 1500 }).toBe(true);
  } finally {
    scope.close();
  }
});

test("turning permission off and back on cannot revive earlier in-flight work", async () => {
  const { home, registry } = await fixture();
  const id = await registry.register(input);
  await registry.decide(id, true);
  const first = await openRecipientConsentScope({ home, ...input });
  const second = await openRecipientConsentScope({ home, ...input });
  try {
    await registry.decide(id, false);
    await registry.decide(id, true);
    await expect(first.assertActive()).rejects.toThrow("CONSENT_REQUIRED");
    await expect(second.assertActive()).rejects.toThrow("CONSENT_REQUIRED");
    expect(first.signal.aborted && second.signal.aborted).toBe(true);
    const fresh = await openRecipientConsentScope({ home, ...input });
    try {
      await fresh.assertActive();
    } finally {
      fresh.close();
    }
  } finally {
    first.close();
    second.close();
  }
});

test("corrupt permission state never reuses an earlier allowed read", async () => {
  const { home, registry } = await fixture();
  const id = await registry.register(input);
  await registry.decide(id, true);
  const scope = await openRecipientConsentScope({ home, ...input });
  try {
    const file = path.join(
      home,
      ".amble/mas-recipient-consent-v1/recipient-consent.credentials.json",
    );
    expect(await readFile(file, "utf8")).toContain(id);
    await writeFile(file, "{broken");
    await expect(scope.assertActive()).rejects.toThrow("CONSENT_REQUIRED");
    expect(scope.signal.aborted).toBe(true);
  } finally {
    scope.close();
  }
});

test("credential-bearing URLs and control characters are rejected before persistence", async () => {
  const { registry } = await fixture();
  for (const baseUrl of [
    "https://key:secret@model.example/v1",
    "https://model.example/v1?key=secret",
    "file:///secret",
  ])
    await expect(registry.register({ ...input, baseUrl })).rejects.toThrow("STATE_INVALID");
  await expect(registry.register({ ...input, model: "model\nsecret" })).rejects.toThrow(
    "STATE_INVALID",
  );
  expect(await registry.list()).toEqual([]);
});

test("custom hostnames cannot resolve inherited object properties into public disclosures", async () => {
  const { registry } = await fixture();
  for (const hostname of ["constructor", "__proto__", "toString"])
    await registry.register({ ...input, baseUrl: `http://${hostname}/v1` });
  const rows = await registry.list();
  expect(rows).toHaveLength(3);
  for (const row of rows) {
    expect(row.vendor).toBe("Configured model service");
    expect(typeof row.origin).toBe("string");
    expect(structuredClone(row)).toEqual(row);
  }
});

test("a runtime caller cannot override the host home bound by composition", async () => {
  const { home, registry } = await fixture();
  const other = await fixture();
  const id = await other.registry.register(input);
  await other.registry.decide(id, true);
  const runtime = createRecipientConsentRuntime(home);
  await expect(
    runtime.openRecipientScope({ ...input, home: other.home } as typeof input),
  ).rejects.toThrow("CONSENT_REQUIRED");
  expect((await registry.list())[0]?.granted).toBe(false);
});

test("actual project gateway cannot read or replace its own recipient decisions from broad or exact roots", async () => {
  const { home, registry } = await fixture();
  const id = await registry.register(input);
  await registry.decide(id, true);
  const directory = path.join(home, ".amble/mas-recipient-consent-v1");
  const file = path.join(directory, "recipient-consent.credentials.json");
  const before = await readFile(file, "utf8");
  const generation = (JSON.parse(before) as { decisions: Record<string, { generation: string }> })
    .decisions[id]!.generation;
  for (const root of [home, path.join(home, ".amble"), directory]) {
    const gateway = createRemoteGatewayWorkspace({ root, authorizeWrite: async () => true });
    const relative = path.relative(root, file).replaceAll("\\", "/");
    // Exercise working gateway actions so an unsupported tool cannot masquerade as denial.
    const control = await gateway.executeTool(root, "write_file", {
      path: "fixture-control.txt",
      content: "before",
    });
    expect(control.content).toContain("fixture-control.txt");
    await gateway.executeTool(root, "edit_file", {
      path: "fixture-control.txt",
      old_string: "before",
      new_string: "after",
    });
    expect(
      (await gateway.executeTool(root, "read_file", { path: "fixture-control.txt" })).content,
    ).toBe("after");
    for (const [name, args] of [
      ["read_file", { path: relative }],
      [
        "edit_file",
        { path: relative, old_string: '"granted":true', new_string: '"granted":false' },
      ],
      ["write_file", { path: relative, content: "{}" }],
    ] as const)
      await expect(gateway.executeTool(root, name, args)).rejects.toThrow();
    const listing = await gateway.executeTool(root, "list_files", { path: "." });
    expect(listing.content).not.toContain("recipient-consent.credentials.json");
    const search = await gateway.executeTool(root, "grep", { pattern: generation });
    expect(search.content).not.toContain(generation);
    expect(await readFile(file, "utf8")).toBe(before);
  }
  expect(await registry.isGranted(id)).toBe(true);
});
