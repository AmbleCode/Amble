import { createECDH } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Script, runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { checkAddress, publicAppAddress } from "./address.js";
import { CODE_PREFIX, PUSH_WORKER, phoneClientScript, staticWorker } from "./assets.js";
import { MAX_PHONES, createPhoneStore, parsePhoneCode } from "./phones.js";
import { applyPhonePlan, planPhoneApp, renderIcon } from "./project.js";
import { runPhoneApp } from "./service.js";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) removeTempDirSync(folder);
});

function project(files: Record<string, string>): string {
  const root = createTempDirSync("amble-phone-");
  folders.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const PAGE = "<html><head><title>Plant Diary</title></head><body></body></html>";
const PUBLIC_KEY = "B".repeat(87);
const vite = {
  "index.html": PAGE,
  "package.json": JSON.stringify({
    scripts: { build: "vite build" },
    devDependencies: { vite: "1" },
  }),
  "vite.config.ts":
    'import { defineConfig } from "vite";\nexport default defineConfig({\n  plugins: [],\n});\n',
};
const deps = () => ({
  install: vi.fn(async () => true),
  assertAllowed: () => undefined,
  icon: async () => Buffer.from("png"),
});

describe("planning and applying", () => {
  it("adds the plugin to a Vite app only after the install succeeds", async () => {
    const root = project(vite);
    const plan = await planPhoneApp(root, PUBLIC_KEY);
    expect(plan).toMatchObject({ kind: "vite", ready: false, install: "vite-plugin-pwa@^2.0.0" });

    await expect(
      applyPhonePlan(root, plan, { ...deps(), install: async () => false }),
    ).rejects.toThrow("No app files were changed");
    expect(existsSync(join(root, "public"))).toBe(false);

    await applyPhonePlan(root, plan, deps());
    const config = readFileSync(join(root, "vite.config.ts"), "utf8");
    expect(config).toContain('import { VitePWA } from "vite-plugin-pwa";');
    expect(config).toMatch(/plugins: \[\n {4}VitePWA\(/);
    expect(readFileSync(join(root, "index.html"), "utf8")).toContain("./amble-phone.js");
    expect(readFileSync(join(root, "public/amble-phone.js"), "utf8")).toContain(PUBLIC_KEY);
  });

  it("makes a plain HTML app offline and is ready afterwards", async () => {
    const root = project({ "index.html": PAGE, "app.js": "1" });
    const plan = await planPhoneApp(root, PUBLIC_KEY);
    expect(plan).toMatchObject({ kind: "static", appName: "Plant Diary" });
    await applyPhonePlan(root, plan, deps());
    expect(await planPhoneApp(root, PUBLIC_KEY)).toMatchObject({
      ready: true,
      writes: [],
      icons: [],
    });
    expect(readFileSync(join(root, "sw.js"), "utf8")).toContain('"app.js"');
    expect(readFileSync(join(root, ".vercelignore"), "utf8")).toBe(".amble\n");

    // A CRLF .vercelignore already listing .amble is left alone.
    writeFileSync(join(root, ".vercelignore"), "node_modules\r\n.amble\r\n");
    expect(await planPhoneApp(root, PUBLIC_KEY)).toMatchObject({
      ready: true,
      writes: [],
      icons: [],
    });
  });

  it("says why it will not change other projects", async () => {
    expect(await planPhoneApp(project({ "package.json": "{}" }), PUBLIC_KEY)).toMatchObject({
      kind: "unsupported",
      problem: expect.stringContaining("will not work offline"),
    });
    const saved = project({ "index.html": PAGE, ".amble/store/web-vercel-token": "x" });
    expect((await planPhoneApp(saved, PUBLIC_KEY)).problem).toContain("saved publishing keys");
    const own = project({ "index.html": PAGE, "sw.js": "// theirs" });
    expect((await planPhoneApp(own, PUBLIC_KEY)).problem).toContain("its own offline app setup");
  });

  it("generates scripts that parse and a real PNG icon", async () => {
    // Parse syntax only with vm.Script (never executed).
    for (const source of [phoneClientScript(PUBLIC_KEY, "sw.js"), staticWorker(["a.js"])])
      expect(() => new Script(source)).not.toThrow();
    expect(() => new Script(PUSH_WORKER)).not.toThrow();
    const icon = await renderIcon("Plant Diary", 180);
    expect(icon.subarray(1, 4).toString()).toBe("PNG");
  });

  it("shows notifications from the push worker", () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const showNotification = vi.fn();
    runInNewContext(PUSH_WORKER, {
      self: {
        addEventListener: (name: string, listener: (event: unknown) => void) => {
          listeners[name] = listener;
        },
        registration: { showNotification },
      },
    });
    listeners.push!({
      data: { json: () => ({ title: "Water", body: "Now" }) },
      waitUntil: () => undefined,
    });
    expect(showNotification).toHaveBeenCalledWith(
      "Water",
      expect.objectContaining({ body: "Now" }),
    );
  });
});

function code(publicKey: string, endpoint: string, extra: Record<string, unknown> = {}) {
  const device = createECDH("prime256v1");
  device.generateKeys();
  const value = {
    e: endpoint,
    p: device.getPublicKey().toString("base64url"),
    a: Buffer.alloc(16, 7).toString("base64url"),
    k: publicKey.slice(0, 16),
    ...extra,
  };
  return CODE_PREFIX + Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("phones", () => {
  const endpoint = "https://web.push.apple.com/abc";

  it("rejects codes that name another host, another app or too much data", () => {
    expect(parsePhoneCode(code(PUBLIC_KEY, endpoint), PUBLIC_KEY).endpoint).toBe(endpoint);
    for (const bad of [
      "nonsense",
      code(PUBLIC_KEY, "https://attacker.example/push"),
      code(PUBLIC_KEY, "http://web.push.apple.com/abc"),
      code(PUBLIC_KEY, endpoint, { a: "short" }),
      code(PUBLIC_KEY, `${endpoint}/${"a".repeat(3000)}`),
    ])
      expect(() => parsePhoneCode(bad, PUBLIC_KEY)).toThrow("not a phone code");
    expect(() => parsePhoneCode(code("C".repeat(87), endpoint), PUBLIC_KEY)).toThrow(
      "different app",
    );
  });

  it("keeps keys outside the project, caps phones and drops expired ones", async () => {
    const cwd = project({ "index.html": PAGE });
    const home = project({});
    const store = await createPhoneStore({ home, cwd });
    const key = await store.publicKey();
    for (let index = 0; index < MAX_PHONES; index++)
      await store.add(code(key, `${endpoint}${index}`), "Phone");
    await expect(store.add(code(key, `${endpoint}more`), "Phone")).rejects.toThrow("10 phones");
    expect(existsSync(join(cwd, ".amble"))).toBe(false);

    const results = ["gone", "delivered"];
    const sending = await createPhoneStore({
      home,
      cwd,
      sender: {
        publicKey: () => key,
        ready: async () => undefined,
        send: async () => (results.shift() ?? "failed") as "gone",
      },
    });
    expect(await sending.send("Hi", "")).toEqual({ total: 10, delivered: 1, removed: 1 });
    expect((await sending.load()).phones).toHaveLength(9);
  });
});

describe("address", () => {
  it("accepts only public https addresses", () => {
    expect(publicAppAddress("https://plants.vercel.app/x?y=1#z")).toBe(
      "https://plants.vercel.app/x/",
    );
    for (const bad of [
      "http://a.example.com",
      "https://127.0.0.1",
      "https://[::1]",
      "https://nas.local",
      "https://localhost",
    ])
      expect(publicAppAddress(bad)).toBeNull();
  });

  it("tells a sign-in wall from an open app", async () => {
    const answer = (status: number, body = "") =>
      (async () => new Response(body, { status })) as typeof fetch;
    const url = "https://plants.vercel.app/";
    expect(await checkAddress(url, answer(200, "// amble-phone"))).toBe("open");
    expect(await checkAddress(url, answer(401))).toBe("sign_in");
    expect(await checkAddress(url, answer(200, "<html>"))).toBe("not_ready");
  });
});

describe("service", () => {
  it("inspects, rejects stale plans, applies, checks address, adds phone and sends", async () => {
    const cwd = project({ "index.html": PAGE, "app.js": "1" });
    const home = project({});
    const store = await createPhoneStore({
      home,
      cwd,
      sender: {
        publicKey: () => PUBLIC_KEY,
        ready: async () => undefined,
        send: async () => "delivered",
      },
    });
    const serviceDeps = {
      home,
      install: vi.fn(async () => true),
      assertAllowed: () => undefined,
      icon: async () => Buffer.from("png"),
      request: (async () => new Response("// amble-phone", { status: 200 })) as typeof fetch,
      store: () => store,
    };

    const inspected = await runPhoneApp(serviceDeps, cwd, { action: "inspect" });
    expect(inspected.state.ready).toBe(false);
    await expect(
      runPhoneApp(serviceDeps, cwd, { action: "apply", planId: "stale", confirm: true }),
    ).rejects.toThrow("changed since you reviewed it");

    const applied = await runPhoneApp(serviceDeps, cwd, {
      action: "apply",
      planId: inspected.state.planId,
      confirm: true,
    });
    expect(applied.state.ready).toBe(true);
    expect(applied.state.changes).toEqual([]);

    const checked = await runPhoneApp(serviceDeps, cwd, {
      action: "check_address",
      url: "https://plants.vercel.app/",
    });
    expect(checked.state).toMatchObject({ check: "open", address: "https://plants.vercel.app/" });

    const added = await runPhoneApp(serviceDeps, cwd, {
      action: "add_phone",
      code: code(PUBLIC_KEY, "https://web.push.apple.com/abc"),
      label: "My phone",
    });
    expect(added.state.phones).toHaveLength(1);

    const sent = await runPhoneApp(serviceDeps, cwd, {
      action: "send",
      title: "Water",
      body: "Now",
    });
    expect(sent.message).toBe("Sent to 1 of 1 phones.");

    const removed = await runPhoneApp(serviceDeps, cwd, {
      action: "remove_phone",
      id: added.state.phones[0]!.id,
    });
    expect(removed.state.phones).toHaveLength(0);
  });
});
