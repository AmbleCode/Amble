import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRestartLoopGuard } from "./restart-loop-guard.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dirs: string[] = [];
function make() {
  const dir = createTempDirSync("restart-loop-", { cleanup: "manual" });
  dirs.push(dir);
  const clock = { t: 1_000_000 };
  const file = path.join(dir, "loop.json");
  return { clock, file, guard: createRestartLoopGuard({ file, now: () => clock.t }) };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

describe("restart-loop guard", () => {
  it("lets a normal restart or two through and trips on the third chained boot", async () => {
    const { guard, clock } = make();
    expect(await guard.checkAndRecord()).toBe(false);
    clock.t += 10_000;
    expect(await guard.checkAndRecord()).toBe(false);
    clock.t += 10_000;
    expect(await guard.checkAndRecord()).toBe(true);
  });
  it("catches a slow loop as well as a fast one", async () => {
    const { guard, clock } = make();
    await guard.checkAndRecord();
    clock.t += 150_000;
    await guard.checkAndRecord();
    clock.t += 150_000;
    expect(await guard.checkAndRecord()).toBe(true);
  });
  it("forgets a resolved episode after real quiet", async () => {
    const { guard, clock } = make();
    await guard.checkAndRecord();
    clock.t += 10_000;
    await guard.checkAndRecord();
    clock.t += 301_000;
    expect(await guard.checkAndRecord()).toBe(false);
    clock.t += 10_000;
    expect(await guard.checkAndRecord()).toBe(false);
  });
  it("fails open on an unreadable file", async () => {
    const { guard, file } = make();
    writeFileSync(file, "{not json");
    expect(await guard.checkAndRecord()).toBe(false);
  });
  it("clear starts over", async () => {
    const { guard, clock } = make();
    await guard.checkAndRecord();
    clock.t += 1_000;
    await guard.checkAndRecord();
    await guard.clear();
    clock.t += 1_000;
    expect(await guard.checkAndRecord()).toBe(false);
  });
});
