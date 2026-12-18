import { expect, test } from "vitest";
import { desktopAppCandidates } from "./desktop-app-paths.js";

test("Windows discovery targets Amble.exe, then the earlier Lyre executables", () => {
  expect(
    desktopAppCandidates({
      platform: "win32",
      home: "C:\\Users\\test",
      localAppData: "C:\\Local",
      arch: "x64",
    }),
  ).toEqual([
    "C:\\Local\\Programs\\Amble\\Amble.exe",
    "C:\\Local\\Programs\\Lyre\\Amble.exe",
    "C:\\Local\\Programs\\Lyre Foundation\\Amble.exe",
    "C:\\Local\\Programs\\Lyre\\Lyre.exe",
    "C:\\Local\\Programs\\Lyre Foundation\\Lyre.exe",
    "C:\\Local\\Programs\\Lyre Foundation\\Lyre Foundation.exe",
  ]);
});
test("Windows does not guess another installation when LocalAppData is absent", () => {
  expect(desktopAppCandidates({ platform: "win32", home: "C:\\Users\\test", arch: "x64" })).toEqual(
    [],
  );
});
test("macOS discovery checks system and user applications without upstream fallback", () => {
  expect(desktopAppCandidates({ platform: "darwin", home: "/Users/test", arch: "arm64" })).toEqual([
    "/Applications/Amble.app",
    "/Users/test/Applications/Amble.app",
    "/Applications/Lyre Foundation.app",
    "/Users/test/Applications/Lyre Foundation.app",
  ]);
});
test("Linux discovery matches the architecture-qualified staged AppImage", () => {
  expect(desktopAppCandidates({ platform: "linux", home: "/home/test", arch: "arm64" })).toEqual([
    "/usr/bin/lyre",
    "/opt/Amble/lyre",
    "/opt/Lyre/lyre",
    "/usr/bin/Lyre Foundation",
    "/opt/Lyre Foundation/Lyre Foundation",
    "/home/test/Applications/Lyre-Foundation-arm64.AppImage",
  ]);
});
