import { describe, expect, it } from "vitest";
import { NODE_RELEASES, NODE_VERSION, nodeArchiveName } from "./index.js";

const SHA256 = /^[a-f0-9]{64}$/;

describe("nodeArchiveName", () => {
  it.each([
    [{ platform: "darwin", arch: "arm64" }, `node-v${NODE_VERSION}-darwin-arm64.tar.gz`],
    [{ platform: "darwin", arch: "x64" }, `node-v${NODE_VERSION}-darwin-x64.tar.gz`],
    [{ platform: "linux", arch: "x64", libc: "glibc" }, `node-v${NODE_VERSION}-linux-x64.tar.gz`],
    [
      { platform: "linux", arch: "arm64", libc: "glibc" },
      `node-v${NODE_VERSION}-linux-arm64.tar.gz`,
    ],
    [{ platform: "win32", arch: "x64" }, `node-v${NODE_VERSION}-win-x64.zip`],
    [{ platform: "win32", arch: "arm64" }, `node-v${NODE_VERSION}-win-arm64.zip`],
  ] as const)("resolves %j to the pinned %s", (target, archive) => {
    expect(nodeArchiveName(target)).toBe(archive);
    expect(NODE_RELEASES[archive]).toMatch(SHA256);
  });

  it("uses tar.gz (never the Windows zip) on every POSIX target", () => {
    for (const platform of ["darwin", "linux"] as const) {
      for (const arch of ["x64", "arm64"]) {
        expect(nodeArchiveName({ platform, arch, libc: "glibc" })).toMatch(/\.tar\.gz$/);
      }
    }
  });

  it("publishes no musl build, so Alpine-style hosts fail before any download", () => {
    expect(nodeArchiveName({ platform: "linux", arch: "x64", libc: "musl" })).toBeNull();
    expect(nodeArchiveName({ platform: "linux", arch: "arm64", libc: "musl" })).toBeNull();
  });

  it("returns null for targets with no pinned archive", () => {
    expect(nodeArchiveName({ platform: "freebsd", arch: "x64" })).toBeNull();
    expect(nodeArchiveName({ platform: "darwin", arch: "ia32" })).toBeNull();
    expect(nodeArchiveName({ platform: "win32", arch: "ia32" })).toBeNull();
  });
});
