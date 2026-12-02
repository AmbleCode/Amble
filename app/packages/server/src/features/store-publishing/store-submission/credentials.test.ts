import { expect, test, vi } from "vitest";
import {
  saveSigningCredential,
  saveStoreCredential,
  type StoreCredentialEnvironment,
} from "./credentials.js";

function fakeEnv() {
  const files = new Map<string, string>();
  const dirs: string[] = [];
  const env: StoreCredentialEnvironment = {
    writeStoreCredential: (cwd, fileName, content) => {
      dirs.push(`${cwd}/.amble/store`);
      if (!files.has(`${cwd}/.amble/.gitignore`)) files.set(`${cwd}/.amble/.gitignore`, "*\n");
      files.set(`${cwd}/.amble/store/${fileName}`, content);
    },
  };
  return { env, files, dirs };
}

const androidKey = JSON.stringify({
  type: "service_account",
  client_email: "publish@example.iam.gserviceaccount.com",
  private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
});

const appleKey = JSON.stringify({
  key_id: "D383SF739",
  issuer_id: "6053b7fe-68a8-4acb-89be-165aa6465141",
  key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
});

test("writes an Android key under the project's .amble/store folder", () => {
  const { env, files, dirs } = fakeEnv();
  const result = saveStoreCredential(env, {
    cwd: "/proj",
    platform: "android",
    credential: androidKey,
  });
  expect(result.status).toBe("saved");
  expect(dirs).toContain("/proj/.amble/store");
  expect(files.has("/proj/.amble/store/play-service-account.json")).toBe(true);
  // The key content is re-serialized, not echoed back in the result.
  expect(JSON.stringify(result)).not.toContain("private_key");
});

test("writes an Apple key under the project's .amble/store folder", () => {
  const { env, files } = fakeEnv();
  const result = saveStoreCredential(env, { cwd: "/proj", platform: "ios", credential: appleKey });
  expect(result.status).toBe("saved");
  expect(files.has("/proj/.amble/store/asc-api-key.json")).toBe(true);
});

test("keeps the credential folder out of the user's own commits", () => {
  const { env, files } = fakeEnv();
  saveStoreCredential(env, { cwd: "/proj", platform: "android", credential: androidKey });
  expect(files.get("/proj/.amble/.gitignore")).toBe("*\n");
});

test("does not overwrite an existing .amble/.gitignore", () => {
  const { env, files } = fakeEnv();
  files.set("/proj/.amble/.gitignore", "custom\n");
  saveStoreCredential(env, { cwd: "/proj", platform: "android", credential: androidKey });
  expect(files.get("/proj/.amble/.gitignore")).toBe("custom\n");
});

test("rejects text that is not JSON without writing anything", () => {
  const { env, files } = fakeEnv();
  const result = saveStoreCredential(env, {
    cwd: "/proj",
    platform: "android",
    credential: "nope",
  });
  expect(result.status).toBe("invalid");
  expect(files.size).toBe(0);
});

test("names the missing fields when the wrong file was pasted", () => {
  const { env, files } = fakeEnv();
  const result = saveStoreCredential(env, {
    cwd: "/proj",
    platform: "ios",
    credential: JSON.stringify({ key_id: "x" }),
  });
  expect(result.status).toBe("invalid");
  if (result.status === "invalid") expect(result.message).toContain("issuer_id");
  expect(files.size).toBe(0);
});

test("saves a signing repository with its url and branch", () => {
  const { env, files } = fakeEnv();
  const result = saveSigningCredential(env, {
    cwd: "/proj",
    kind: "signing-repo",
    credential: JSON.stringify({ url: "git@example.com:certs.git", branch: "main" }),
  });
  expect(result.status).toBe("saved");
  expect(files.has("/proj/.amble/store/signing-repo.json")).toBe(true);
});

test("rejects a signing repository without a branch", () => {
  const { env, files } = fakeEnv();
  const result = saveSigningCredential(env, {
    cwd: "/proj",
    kind: "signing-repo",
    credential: JSON.stringify({ url: "git@example.com:certs.git" }),
  });
  expect(result.status).toBe("invalid");
  expect(files.size).toBe(0);
});

test("saves a match password without echoing it", () => {
  const { env, files } = fakeEnv();
  const result = saveSigningCredential(env, {
    cwd: "/proj",
    kind: "match-password",
    credential: "super-secret",
  });
  expect(result.status).toBe("saved");
  expect(files.has("/proj/.amble/store/match-password")).toBe(true);
  expect(JSON.stringify(result)).not.toContain("super-secret");
});

test("rejects an empty match password", () => {
  const { env, files } = fakeEnv();
  const result = saveSigningCredential(env, {
    cwd: "/proj",
    kind: "match-password",
    credential: "   ",
  });
  expect(result.status).toBe("invalid");
  expect(files.size).toBe(0);
});

test("invalid credentials never reach the private storage adapter", () => {
  const writeStoreCredential = vi.fn(() => {
    throw new Error("storage unavailable");
  });
  const env = { writeStoreCredential };
  expect(
    saveStoreCredential(env, { cwd: "/proj", platform: "android", credential: "invalid" }).status,
  ).toBe("invalid");
  expect(
    saveSigningCredential(env, { cwd: "/proj", kind: "match-password", credential: " " }).status,
  ).toBe("invalid");
  expect(writeStoreCredential).not.toHaveBeenCalled();
});
