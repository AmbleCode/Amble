import { expect, test } from "vitest";
import {
  androidJavaHome,
  androidSdkCandidates,
  nativeToolEnvironment,
  withAndroidJavaHome,
} from "./environment.js";

test("SDK candidates use the selected platform's path rules on every host", () => {
  expect(androidSdkCandidates({ HOME: "/home/person", ANDROID_HOME: "C:\\sdk" }, "linux")).toEqual([
    "/home/person/Android/Sdk",
  ]);
  expect(androidSdkCandidates({ HOME: "/Users/person" }, "darwin")).toEqual([
    "/Users/person/Library/Android/sdk",
  ]);
  expect(
    androidSdkCandidates({ LOCALAPPDATA: "C:\\Users\\person\\AppData\\Local" }, "win32"),
  ).toEqual(["C:\\Users\\person\\AppData\\Local\\Android\\Sdk"]);
});

test("explicit POSIX JDK selection and PATH enrichment preserve POSIX paths on every host", async () => {
  const seen: string[] = [];
  await expect(
    androidJavaHome({ JAVA_HOME: "/opt/jdk" }, "linux", async (candidate) => {
      seen.push(candidate);
      return candidate === "/opt/jdk/bin/java" || candidate === "/opt/jdk/bin/javac";
    }),
  ).resolves.toBe("/opt/jdk");
  expect(seen).toEqual(["/opt/jdk/bin/java", "/opt/jdk/bin/javac"]);
  expect(withAndroidJavaHome({ PATH: "/usr/bin:/bin" }, "/opt/jdk", "linux")).toEqual({
    JAVA_HOME: "/opt/jdk",
    PATH: "/opt/jdk/bin:/usr/bin:/bin",
  });
});

test("native tool environment excludes credentials and injected compiler/node options", () => {
  expect(
    nativeToolEnvironment({
      PATH: "tools",
      JAVA_HOME: "jdk",
      OPENAI_API_KEY: "secret",
      NODE_OPTIONS: "--require attacker",
      CPATH: "unexpected",
      JAVA_TOOL_OPTIONS: "-javaagent:attacker",
      GRADLE_OPTS: "attacker",
    }),
  ).toEqual({ PATH: "tools", JAVA_HOME: "jdk" });
});

test("prefers a complete explicit JAVA_HOME before Android Studio JBR", async () => {
  const seen: string[] = [];
  const exists = async (candidate: string) => {
    seen.push(candidate);
    return (
      candidate.startsWith("C:\\jdk\\") || candidate.endsWith("Android Studio\\jbr\\bin\\java.exe")
    );
  };
  await expect(androidJavaHome({ JAVA_HOME: "C:\\jdk" }, "win32", exists)).resolves.toBe("C:\\jdk");
  expect(seen.slice(0, 2)).toEqual(["C:\\jdk\\bin\\java.exe", "C:\\jdk\\bin\\javac.exe"]);
});

test("falls back to the platform Android Studio JBR only when java and javac exist", async () => {
  const exists = async (candidate: string) =>
    candidate.endsWith("Android Studio\\jbr\\bin\\java.exe") ||
    candidate.endsWith("Android Studio\\jbr\\bin\\javac.exe");
  await expect(
    androidJavaHome({ ProgramFiles: "C:\\Program Files" }, "win32", exists),
  ).resolves.toBe("C:\\Program Files\\Android\\Android Studio\\jbr");
  expect(withAndroidJavaHome({ PATH: "sdk", JAVA_HOME: "bad" }, "C:\\jdk", "win32")).toMatchObject({
    JAVA_HOME: "C:\\jdk",
    PATH: "C:\\jdk\\bin;sdk",
  });
});

test("does not retain an invalid JAVA_HOME", async () => {
  await expect(
    androidJavaHome({ JAVA_HOME: "C:\\missing" }, "win32", async () => false),
  ).resolves.toBeUndefined();
  expect(
    withAndroidJavaHome({ JAVA_HOME: "C:\\missing", PATH: "sdk" }, undefined, "win32"),
  ).toEqual({ PATH: "sdk" });
});

test("retains safe Windows install roots through the production environment filter", async () => {
  const filtered = nativeToolEnvironment({
    ProgramFiles: "C:\\Program Files",
    ProgramW6432: "C:\\Program Files",
    OPENAI_API_KEY: "secret",
  });
  expect(filtered).toEqual({
    ProgramFiles: "C:\\Program Files",
    ProgramW6432: "C:\\Program Files",
  });
  await expect(
    androidJavaHome(
      filtered,
      "win32",
      async (candidate) =>
        candidate.endsWith("Android Studio\\jbr\\bin\\java.exe") ||
        candidate.endsWith("Android Studio\\jbr\\bin\\javac.exe"),
    ),
  ).resolves.toBe("C:\\Program Files\\Android\\Android Studio\\jbr");
});
