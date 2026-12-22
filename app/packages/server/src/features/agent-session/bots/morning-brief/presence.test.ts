import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PersonPresence } from "./presence.js";

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60_000;

describe("the away break", () => {
  it("starts after 14 days without a person and ends when one returns", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "amble-presence-"));
    directories.push(directory);
    const file = path.join(directory, "presence.json");
    let time = Date.parse("2026-12-01T00:00:00.000Z");
    const now = () => new Date(time);

    expect(await new PersonPresence(file, now).away()).toBe(false);
    time += 13 * DAY;
    expect(await new PersonPresence(file, now).away()).toBe(false);
    time += DAY;
    const presence = new PersonPresence(file, now);
    expect(await presence.away()).toBe(true);
    await presence.note();
    expect(await presence.away()).toBe(false);
    expect(await new PersonPresence(file, now).away()).toBe(false);
  });
});
