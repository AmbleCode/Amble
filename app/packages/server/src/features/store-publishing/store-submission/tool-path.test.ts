import { expect, test } from "vitest";
import { win32 } from "node:path";
import {
  discoverToolPathEntries,
  enrichToolEnvironment,
  enrichToolPath,
  type ToolPathFileSystem,
} from "./tool-path.js";

function fakeFs(tree: Record<string, string[]>): ToolPathFileSystem {
  return {
    exists: (path) => path in tree,
    readDir: (path) => tree[path] ?? [],
  };
}

test("finds Ruby, a JDK and the Android SDK on Windows", () => {
  const fs = fakeFs({
    "C:\\": ["Ruby33-x64", "Windows", "Users"],
    "C:\\Ruby33-x64\\bin": [],
    "C:\\Program Files\\Eclipse Adoptium": ["jdk-17.0.20.101-hotspot"],
    "C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.20.101-hotspot\\bin": [],
    "C:\\Users\\user\\AppData\\Local\\Android\\Sdk": [],
    "C:\\Users\\user\\AppData\\Local\\Android\\Sdk\\platform-tools": [],
    "C:\\Users\\user\\AppData\\Local\\Android\\Sdk\\cmdline-tools": ["21.0"],
    "C:\\Users\\user\\AppData\\Local\\Android\\Sdk\\cmdline-tools\\21.0\\bin": [],
  });
  const entries = discoverToolPathEntries(
    fs,
    { LOCALAPPDATA: "C:\\Users\\user\\AppData\\Local", USERPROFILE: "C:\\Users\\user" },
    "win32",
  );
  expect(entries).toContain("C:\\Ruby33-x64\\bin");
  expect(entries).toContain("C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.20.101-hotspot\\bin");
  expect(entries).toContain("C:\\Users\\user\\AppData\\Local\\Android\\Sdk\\platform-tools");
  expect(entries).toContain(
    "C:\\Users\\user\\AppData\\Local\\Android\\Sdk\\cmdline-tools\\21.0\\bin",
  );
});

test("finds Homebrew, rbenv and gem bins on POSIX", () => {
  const fs = fakeFs({
    "/opt/homebrew/bin": [],
    "/Users/user/.rbenv/shims": [],
    "/Users/user/.gem/ruby": ["3.3.0"],
    "/Users/user/.gem/ruby/3.3.0/bin": [],
  });
  const entries = discoverToolPathEntries(fs, { HOME: "/Users/user" }, "darwin");
  expect(entries).toContain("/opt/homebrew/bin");
  expect(entries).toContain("/Users/user/.rbenv/shims");
  expect(entries).toContain("/Users/user/.gem/ruby/3.3.0/bin");
});

test("keeps the existing PATH first and appends only new entries", () => {
  const fs = fakeFs({
    "C:\\": ["Ruby33-x64"],
    "C:\\Ruby33-x64\\bin": [],
  });
  const enriched = enrichToolPath(
    fs,
    { PATH: ["C:\\Windows", "C:\\Ruby33-x64\\bin"].join(win32.delimiter) },
    "win32",
  );
  expect(enriched.split(win32.delimiter)).toEqual(["C:\\Windows", "C:\\Ruby33-x64\\bin"]);
});

test("fills ANDROID_HOME and JAVA_HOME when the launch environment omitted them", () => {
  const fs = fakeFs({
    "C:\\Program Files\\Eclipse Adoptium": ["jdk-17.0.20.101-hotspot"],
    "C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.20.101-hotspot\\bin": [],
    "C:\\Users\\user\\AppData\\Local\\Android\\Sdk": [],
    "C:\\Users\\user\\AppData\\Local\\Android\\Sdk\\platform-tools": [],
  });
  const env = enrichToolEnvironment(
    fs,
    { LOCALAPPDATA: "C:\\Users\\user\\AppData\\Local", USERPROFILE: "C:\\Users\\user" },
    "win32",
  );
  expect(env.ANDROID_HOME).toBe("C:\\Users\\user\\AppData\\Local\\Android\\Sdk");
  expect(env.ANDROID_SDK_ROOT).toBe("C:\\Users\\user\\AppData\\Local\\Android\\Sdk");
  expect(env.JAVA_HOME).toBe("C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.20.101-hotspot");
});

test("keeps an explicitly set JAVA_HOME untouched", () => {
  const fs = fakeFs({
    "C:\\jdk\\bin": [],
  });
  const env = enrichToolEnvironment(fs, { JAVA_HOME: "C:\\custom-jdk" }, "win32");
  expect(env.JAVA_HOME).toBe("C:\\custom-jdk");
});

test("adds a discovered entry when it is missing from PATH", () => {
  const fs = fakeFs({
    "C:\\": ["Ruby33-x64"],
    "C:\\Ruby33-x64\\bin": [],
  });
  const enriched = enrichToolPath(fs, { PATH: "C:\\Windows" }, "win32");
  expect(enriched.split(win32.delimiter)).toEqual(["C:\\Windows", "C:\\Ruby33-x64\\bin"]);
});

test("POSIX PATH precedence and deduplication use colons on every host", () => {
  const fs = fakeFs({ "/opt/homebrew/bin": [], "/usr/local/bin": [] });
  expect(enrichToolPath(fs, { PATH: "/usr/bin:/opt/homebrew/bin" }, "darwin")).toBe(
    "/usr/bin:/opt/homebrew/bin:/usr/local/bin",
  );
});
