import { expect, test } from "vitest";
import { saveAppIdentity, type AppIdentityEnvironment } from "./app-identity.js";

function environment(files: Record<string, string>): {
  env: AppIdentityEnvironment;
  written: Map<string, string>;
} {
  const written = new Map<string, string>();
  return {
    written,
    env: {
      join: (...parts) => parts.join("/"),
      readTextFile: (path) =>
        written.has(path) ? (written.get(path) as string) : (files[path] ?? null),
      writeTextFile: (path, content) => written.set(path, content),
    },
  };
}

const baseConfig = JSON.stringify({ expo: { name: "Demo", slug: "demo" } }, null, 2);

test("writes the Android package and keeps the rest of the config", () => {
  const { env, written } = environment({ "/proj/app.json": baseConfig });
  const result = saveAppIdentity(env, {
    cwd: "/proj",
    platform: "android",
    identifier: "com.example.demo",
  });
  expect(result.status).toBe("saved");
  const saved = JSON.parse(written.get("/proj/app.json") as string);
  expect(saved.expo.android.package).toBe("com.example.demo");
  expect(saved.expo.name).toBe("Demo");
});

test("writes the iOS bundle identifier without dropping the Android package", () => {
  const { env, written } = environment({
    "/proj/app.json": JSON.stringify({ expo: { android: { package: "com.example.demo" } } }),
  });
  const result = saveAppIdentity(env, {
    cwd: "/proj",
    platform: "ios",
    identifier: "com.example.demo",
  });
  expect(result.status).toBe("saved");
  const saved = JSON.parse(written.get("/proj/app.json") as string);
  expect(saved.expo.ios.bundleIdentifier).toBe("com.example.demo");
  expect(saved.expo.android.package).toBe("com.example.demo");
});

test("rejects an identifier that is not a reverse-DNS name", () => {
  const { env, written } = environment({ "/proj/app.json": baseConfig });
  const result = saveAppIdentity(env, {
    cwd: "/proj",
    platform: "android",
    identifier: "demo",
  });
  expect(result.status).toBe("invalid");
  expect(written.size).toBe(0);
});

test("rejects a hyphenated Android package but accepts it for iOS", () => {
  const android = environment({ "/proj/app.json": baseConfig });
  expect(
    saveAppIdentity(android.env, {
      cwd: "/proj",
      platform: "android",
      identifier: "com.example.my-app",
    }).status,
  ).toBe("invalid");
  const ios = environment({ "/proj/app.json": baseConfig });
  expect(
    saveAppIdentity(ios.env, {
      cwd: "/proj",
      platform: "ios",
      identifier: "com.example.my-app",
    }).status,
  ).toBe("saved");
});

test("reports a missing app.json instead of creating one", () => {
  const { env, written } = environment({});
  const result = saveAppIdentity(env, {
    cwd: "/proj",
    platform: "android",
    identifier: "com.example.demo",
  });
  expect(result.status).toBe("invalid");
  expect(written.size).toBe(0);
});
