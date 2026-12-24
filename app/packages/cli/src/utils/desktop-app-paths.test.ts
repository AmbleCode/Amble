import { expect, test } from "vitest";
import { desktopAppCandidates } from "./desktop-app-paths.js";

test("Windows discovery targets Amble.exe, then the earlier Amble executables", () => {
  expect(
    desktopAppCandidates({
      platform: "win32",
      home: "C:\\Users\\test",
      localAppData: "C:\\Local",
      arch: "x64",
    }),
  ).toEqual([
    "C:\\Local\\Programs\\Amble\\Amble.exe",
    "C:\\Local\\Programs\\Amble Foundation\\Amble.exe",
    "C:\\Local\\Programs\\Amble Foundation\\Amble Foundation.exe",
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
    "/Applications/Amble Foundation.app",
    "/Users/test/Applications/Amble Foundation.app",
  ]);
});
test("Linux discovery matches the architecture-qualified staged AppImage", () => {
  expect(desktopAppCandidates({ platform: "linux", home: "/home/test", arch: "arm64" })).toEqual([
    "/usr/bin/amble",
    "/opt/Amble/amble",
    "/usr/bin/Amble Foundation",
    "/opt/Amble Foundation/Amble Foundation",
    "/home/test/Applications/Amble-Foundation-arm64.AppImage",
  ]);
});
