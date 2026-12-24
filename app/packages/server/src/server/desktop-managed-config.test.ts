import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { loadConfig } from "./config.js";
import { desktopDaemonListen } from "./desktop-daemon-listen.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});
function fixture() {
  const home = createTempDirSync("amble-desktop-config-", { cleanup: "manual" });
  homes.push(home);
  return { home, file: path.join(home, "config.json") };
}
const desktop = { PASEO_DESKTOP_MANAGED: "1" };

test("a new desktop-managed home starts on its local owner pipe and keeps it", () => {
  const { home, file } = fixture();
  expect(existsSync(file)).toBe(false);
  const expected = desktopDaemonListen(home);
  expect(loadConfig(home, { env: desktop }).listen).toBe(expected);
  expect(loadConfig(home, { env: {} }).listen).toBe(expected);
  expect(JSON.parse(readFileSync(file, "utf8")).daemon.listen).toBe(expected);
});

test("a standalone home keeps its loopback TCP default", () => {
  const { home } = fixture();
  expect(loadConfig(home, { env: {} }).listen).toBe("127.0.0.1:6777");
});

test.each(["127.0.0.1:7999", "/custom/owner.sock", undefined])(
  "desktop startup leaves an existing config with listen %s alone",
  (listen) => {
    const { home, file } = fixture();
    const original = JSON.stringify({ version: 1, daemon: { listen } }) + "\n";
    writeFileSync(file, original);
    expect(loadConfig(home, { env: desktop }).listen).toBe(listen ?? "127.0.0.1:6777");
    expect(readFileSync(file, "utf8")).toBe(original);
  },
);
