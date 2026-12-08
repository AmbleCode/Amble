import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createNotificationAvatarFiles, decodePngDataUrl, fileName, profileKey } from "./files.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "amble-notification-avatars-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("desktop notification avatar files", () => {
  it("names files as the app, the iOS extension and the Android receiver do", () => {
    expect(profileKey("  Dot-ABC ")).toBe("dot-abc");
    expect(fileName("dot-abc")).toBe("profile-ZG90LWFiYw.png");
    expect(fileName("?>?")).toBe("profile-Pz4_.png");
    expect(fileName("~~~?")).toBe("profile-fn5-Pw.png");
  });

  it("accepts only a bounded PNG data URL", () => {
    expect(decodePngDataUrl(`data:image/png;base64,${PNG.toString("base64")}`)).toEqual(PNG);
    expect(decodePngDataUrl("data:image/jpeg;base64,/9j/")).toBeNull();
    expect(
      decodePngDataUrl(`data:image/png;base64,${Buffer.from("GIF89a").toString("base64")}`),
    ).toBeNull();
    expect(decodePngDataUrl("https://example.com/bot.png")).toBeNull();
    expect(decodePngDataUrl(`data:image/png;base64,${"A".repeat(1024 * 1024)}`)).toBeNull();
    expect(decodePngDataUrl(42)).toBeNull();
  });

  it("stores, finds, removes and prunes copies by Bot", () => {
    const files = createNotificationAvatarFiles(root);
    expect(files.picturePath("dot-1")).toBeNull();
    expect(files.store("Dot-1", PNG)).toBe(true);
    expect(files.store("dot-2", PNG)).toBe(true);
    expect(files.picturePath(" DOT-1 ")).toBe(
      path.join(root, "notification-avatars", "unscoped", fileName("dot-1")),
    );
    files.remove("dot-1");
    expect(files.picturePath("dot-1")).toBeNull();
    files.store("dot-3", PNG);
    const bucket = path.join(root, "notification-avatars", "unscoped");
    writeFileSync(path.join(bucket, "unrelated.txt"), "x");
    files.prune(["dot-3"]);
    expect(readdirSync(bucket).sort()).toEqual([fileName("dot-3"), "unrelated.txt"].sort());
  });

  it("refuses a missing or oversized Bot id and a malformed keep list", () => {
    const files = createNotificationAvatarFiles(root);
    expect(files.store("", PNG)).toBe(false);
    expect(files.store("x".repeat(129), PNG)).toBe(false);
    expect(files.store({ profile: "dot-1" }, PNG)).toBe(false);
    files.store("dot-1", PNG);
    files.prune("dot-1");
    expect(files.picturePath("dot-1")).not.toBeNull();
  });
});
