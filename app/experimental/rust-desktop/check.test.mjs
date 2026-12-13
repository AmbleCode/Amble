import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import storage from "./packages/app/gpui/adapters/async-storage.js";
import * as files from "./packages/app/gpui/adapters/files.js";
import * as secure from "./packages/app/gpui/adapters/secure-store.js";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const project = "./packages/app/gpui/";

test("the experimental shell uses Amble identity and a distinct private package", () => {
  const app = JSON.parse(read(project + "app.experimental.json"));
  assert.equal(app.name, "Amble");
  assert.equal(
    JSON.parse(read(project + "desktop/desktop.json")).identifier,
    "org.amble.experimental.gpui",
  );
  assert.ok(read(project + "index.js").includes('registerComponent("Amble"'));
  const manifest = JSON.parse(read(project + "package.json"));
  assert.equal(manifest.private, true);
  assert.equal(JSON.parse(read(project + "package-lock.json")).name, manifest.name);
});

test("route discovery keeps Amble screens and excludes tests and native intent handlers", () => {
  const context = { exports: {}, require: { context: (root, recursive, filter) => filter } };
  vm.runInNewContext(
    read(project + "routes.js").replace("export const ctx", "exports.ctx"),
    context,
  );
  const filter = context.exports.ctx;
  for (const file of readdirSync(new URL("../../packages/app/src/app/", import.meta.url), {
    recursive: true,
  })) {
    if (!file.endsWith(".tsx")) continue;
    assert.equal(
      filter.test("./" + file.replaceAll("\\", "/")),
      !/\.(test|spec)\.|\+native-intent/.test(file),
      file,
    );
  }
});

test("files and secrets fail closed, ordinary settings remain session scoped", async () => {
  assert.equal(await secure.isAvailableAsync(), false);
  await assert.rejects(secure.setItemAsync("identity", "test"), /unavailable/);
  await assert.rejects(secure.getItemAsync("identity"), /unavailable/);
  assert.equal(await storage.getItem("identity"), null);
  assert.equal((await files.requestMediaLibraryPermissionsAsync()).granted, false);
  await assert.rejects(files.readAsStringAsync("file:///test"), /unavailable/);
  await assert.rejects(files.shareAsync("file:///test"), /unavailable/);
  await storage.multiSet([
    ["a", "1"],
    ["b", "2"],
  ]);
  await storage.multiRemove(["a"]);
  assert.deepEqual(await storage.multiGet(["a", "b"]), [
    ["a", null],
    ["b", "2"],
  ]);
  await storage.clear();
  assert.deepEqual(await storage.getAllKeys(), []);
});

test("remote desktop and app auto-open cannot mount native capture clients", () => {
  const root = project + "../src/features/remote-desktop/";
  for (const [path, component] of [
    ["whole-desktop/screen", "RemoteDesktopScreen"],
    ["whole-desktop/viewer", "DesktopViewer"],
    ["remote-app/viewer", "RemoteAppViewer"],
  ]) {
    assert.equal(
      read(root + path + ".gpui.tsx").trim(),
      "export { UnavailableViewer as " + component + ' } from "../unavailable";',
    );
  }
  assert.doesNotMatch(
    read(root + "unavailable.gpui.tsx"),
    /useEffect|useHost|WebView|requestStream/,
  );
});

test("desktop shortcuts retain modifiers, IME state and listener lifetime", async () => {
  const { forwardGpuiKeyEvent, subscribeHardwareKeyboard } =
    await import("./packages/app/src/keyboard/internal/sources/hardware.gpui.ts");
  const seen = [];
  const detach = subscribeHardwareKeyboard((input) => seen.push(input));
  const key = {
    key: "k",
    code: "KeyK",
    repeat: false,
    altKey: false,
    ctrlKey: true,
    metaKey: false,
    shiftKey: true,
  };
  forwardGpuiKeyEvent(key, "down");
  forwardGpuiKeyEvent(key, "up");
  forwardGpuiKeyEvent({ ...key, isComposing: true }, "down");
  forwardGpuiKeyEvent({ ...key, keyCode: 229 }, "down");
  forwardGpuiKeyEvent({ ...key, key: "Process" }, "down");
  detach();
  forwardGpuiKeyEvent(key, "down");
  assert.deepEqual(seen[0], { ...key, phase: "down", isComposing: false });
  assert.deepEqual(seen[1], { ...key, phase: "up", isComposing: false });
  assert.deepEqual(
    seen.slice(2).map((input) => input.isComposing),
    [true, true, true],
  );
});

test("POSIX language preferences resolve through the Amble language settings", async () => {
  const { systemLocale } = await import("./packages/app/gpui/adapters/system-locale.js");
  const { LANGUAGE_OPTIONS, resolveSupportedLocale } =
    await import("../../packages/app/src/i18n/locales.ts");
  const intl = read(project + "adapters/intl.js");
  for (const { value } of LANGUAGE_OPTIONS) {
    if (value === "system") continue;
    const tag = systemLocale(value.replace("-", "_") + ".UTF-8");
    assert.equal(resolveSupportedLocale("system", [tag]), value);
    const base = tag.split("-")[0];
    for (const kind of ["pluralrules", "numberformat", "datetimeformat", "displaynames"]) {
      assert.ok(intl.includes("@formatjs/intl-" + kind + "/locale-data/" + base + ".js"), value);
    }
  }
  assert.equal(systemLocale("uk_UA@calendar"), "uk-UA");
  assert.equal(systemLocale("zh_Hans_CN.UTF-8"), "zh-Hans-CN");
  for (const raw of ["C.UTF-8", "POSIX", "", "not a locale"]) {
    assert.equal(systemLocale(raw), "en-US");
  }
});
