import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { writeStoreCredential } from "./credential-files.js";
import { saveSigningCredential, saveStoreCredential } from "./credentials.js";
import { resolveActionContext, type StoreReleaseEnvironment } from "./inspect.js";
import { runWebRelease, saveWebToken } from "./web-release.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const temporaryRoot = realpathSync(tmpdir());
// The writer hardens the DACL of `.amble` and `.amble/store` before saving. On Windows that needs
// WRITE_DAC on the directory; an account that only has Modify on a custom temp root cannot set it,
// and the writer then refuses (`STORE_CREDENTIAL_STORAGE_UNSAFE`) instead of saving an unprotected
// file. A normal user temp directory and CI grant FullControl. If this suite fails only on a
// custom TMP root, grant the account FullControl there; do not weaken the writer or the test.
const roots: string[] = [];
function fixture() {
  const root = realpathSync(createTempDirSync("amble-store-security-", { cleanup: "manual" }));
  roots.push(root);
  const project = path.join(root, "project $ ` ' punctuation");
  const outside = path.join(root, "outside");
  mkdirSync(project);
  mkdirSync(outside);
  return { root, project, outside, store: path.join(project, ".amble", "store") };
}
afterEach(() => {
  for (const root of roots.splice(0)) {
    if (
      path.dirname(root) !== temporaryRoot ||
      !path.basename(root).startsWith("amble-store-security-")
    )
      throw new Error("Unexpected temporary fixture path");
    removeTempDirSync(root);
  }
});

const credential = JSON.stringify({
  client_email: "synthetic@example.test",
  private_key: "synthetic-key",
});

test("save once and re-save retain private files, ignore rules and automatic credential lookup", async () => {
  const { project, store } = fixture();
  mkdirSync(path.dirname(store));
  writeFileSync(path.join(project, ".amble", ".gitignore"), "custom rules\n");
  saveStoreCredential({ writeStoreCredential }, { cwd: project, platform: "android", credential });
  saveSigningCredential(
    { writeStoreCredential },
    { cwd: project, kind: "match-password", credential: "synthetic-match" },
  );
  saveSigningCredential(
    { writeStoreCredential },
    {
      cwd: project,
      kind: "signing-repo",
      credential: '{"url":"https://example.test/certs.git","branch":"main"}',
    },
  );
  const env: StoreReleaseEnvironment = {
    writeStoreCredential,
    join: path.join,
    exists: existsSync,
    readTextFile: (file) => (existsSync(file) ? readFileSync(file, "utf8") : null),
    run: async () => ({ ok: true, stdout: "ok", stderr: "" }),
    env: {},
  };
  const context = await resolveActionContext(env, project, "android", "net.example.synthetic");
  expect(context.credentialsPaths["play-service-account"]).toBe(
    path.join(store, "play-service-account.json"),
  );
  expect(context.secretValues["match-password"]).toBe("synthetic-match");
  expect(context.signingRepo).toEqual({ url: "https://example.test/certs.git", branch: "main" });
  expect(readFileSync(path.join(project, ".amble", ".gitignore"), "utf8")).toBe("custom rules\n");
  writeStoreCredential(project, "play-service-account.json", "replacement\n");
  expect(readFileSync(path.join(store, "play-service-account.json"), "utf8")).toBe("replacement\n");
  expect(readdirSync(store).some((file) => file.startsWith(".credential-"))).toBe(false);
}, 30_000);

test("a saved web token is reused automatically without a new login", async () => {
  const { project, store } = fixture();
  const calls: (Record<string, string | undefined> | undefined)[] = [];
  const env: StoreReleaseEnvironment = {
    writeStoreCredential,
    join: path.join,
    exists: existsSync,
    env: {},
    readTextFile: (file) => (existsSync(file) ? readFileSync(file, "utf8") : null),
    run: async (_command, _args, _cwd, overlay) => {
      calls.push(overlay);
      return { ok: true, stdout: "https://synthetic.example.test", stderr: "" };
    },
  };
  expect(
    saveWebToken(env, { cwd: project, provider: "vercel", token: "synthetic-token" }).status,
  ).toBe("saved");
  expect(readFileSync(path.join(store, "web-vercel-token"), "utf8")).toBe("synthetic-token\n");
  await runWebRelease(env, { cwd: project, provider: "vercel" });
  expect(calls.at(-1)).toEqual({ VERCEL_TOKEN: "synthetic-token" });
}, 15_000);

test("each new web provider's token is accepted by the private credential writer", () => {
  const { project, store } = fixture();
  const env: StoreReleaseEnvironment = {
    writeStoreCredential,
    join: path.join,
    exists: existsSync,
    env: {},
    readTextFile: (file) => (existsSync(file) ? readFileSync(file, "utf8") : null),
    run: async () => ({ ok: true, stdout: "", stderr: "" }),
  };
  for (const provider of ["cloudflare", "fly", "surge"] as const) {
    const token = `synthetic-${provider}-token`;
    expect(saveWebToken(env, { cwd: project, provider, token }).status).toBe("saved");
    expect(readFileSync(path.join(store, `web-${provider}-token`), "utf8")).toBe(`${token}\n`);
  }
});

test.each([".amble", path.join(".amble", "store")])(
  "refuses a directory junction/symlink at %s without writing outside the project",
  (relative) => {
    const { project, outside } = fixture();
    if (relative !== ".amble") mkdirSync(path.join(project, ".amble"));
    symlinkSync(
      outside,
      path.join(project, relative),
      process.platform === "win32" ? "junction" : "dir",
    );
    expect(() =>
      writeStoreCredential(project, "play-service-account.json", "synthetic-key"),
    ).toThrow(/could not safely save/);
    expect(readdirSync(outside)).toEqual([]);
  },
);

test("refuses hard-linked destination and ignore files without modifying their other names", () => {
  for (const name of ["play-service-account.json", ".gitignore"]) {
    const { project, outside, store } = fixture();
    mkdirSync(store, { recursive: true });
    const external = path.join(outside, "untouched");
    writeFileSync(external, "unchanged\n");
    linkSync(
      external,
      name === ".gitignore" ? path.join(project, ".amble", name) : path.join(store, name),
    );
    expect(() =>
      writeStoreCredential(project, "play-service-account.json", "synthetic-key"),
    ).toThrow(/could not safely save/);
    expect(readFileSync(external, "utf8")).toBe("unchanged\n");
    expect(readdirSync(store).some((file) => file.startsWith(".credential-"))).toBe(false);
  }
}, 15_000);

test.skipIf(process.platform === "win32")(
  "refuses linked credential and ignore files, including dangling links",
  () => {
    for (const name of ["play-service-account.json", ".gitignore"]) {
      const { project, outside, store } = fixture();
      mkdirSync(store, { recursive: true });
      const external = path.join(outside, "missing");
      const file =
        name === ".gitignore" ? path.join(project, ".amble", name) : path.join(store, name);
      symlinkSync(external, file);
      expect(() =>
        writeStoreCredential(project, "play-service-account.json", "synthetic-key"),
      ).toThrow(/could not safely save/);
      expect(existsSync(external)).toBe(false);
      expect(lstatSync(file).isSymbolicLink()).toBe(true);
    }
  },
);

test("refuses directory destinations and invalid file names", () => {
  const { project, store } = fixture();
  mkdirSync(path.join(store, "play-service-account.json"), { recursive: true });
  expect(() => writeStoreCredential(project, "play-service-account.json", "synthetic-key")).toThrow(
    /could not safely save/,
  );
  for (const name of [
    "../../escape",
    "a/b",
    "a\\b",
    "token:stream",
    "con",
    "nul",
    "unknown.json",
    "",
  ]) {
    expect(() => writeStoreCredential(project, name, "synthetic-key")).toThrow(
      /could not safely save/,
    );
  }
}, 10_000);

test.skipIf(process.platform === "win32")(
  "tightens existing directory permissions and replaces broad files with 0600 files",
  () => {
    const { project, store } = fixture();
    mkdirSync(store, { recursive: true, mode: 0o755 });
    const file = path.join(store, "match-password");
    writeFileSync(file, "old-synthetic", { mode: 0o644 });
    chmodSync(file, 0o644);
    writeStoreCredential(project, "match-password", "new-synthetic");
    expect(statSync(path.dirname(store)).mode & 0o777).toBe(0o700);
    expect(statSync(store).mode & 0o777).toBe(0o700);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  },
);

test.runIf(process.platform === "win32")(
  "removes broad inherited/explicit Windows access before saving and verifies private ACLs",
  () => {
    const { project, store } = fixture();
    mkdirSync(store, { recursive: true });
    const file = path.join(store, "match-password");
    writeFileSync(file, "old-synthetic");
    execFileSync(
      path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "icacls.exe"),
      [store, "/grant", "*S-1-1-0:(OI)(CI)F"],
      { windowsHide: true, stdio: "pipe" },
    );
    execFileSync(
      path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "icacls.exe"),
      [file, "/grant", "*S-1-1-0:F"],
      { windowsHide: true, stdio: "pipe" },
    );
    writeStoreCredential(project, "match-password", "new-synthetic");
    const paths = [path.dirname(store), store, file]
      .map((target) => `'${target.replaceAll("'", "''")}'`)
      .join(",");
    const script = `$ErrorActionPreference = 'Stop'; $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value; foreach ($file in @(${paths})) { $acl = Get-Acl -LiteralPath $file; if (-not $acl.AreAccessRulesProtected) { exit 2 }; foreach ($rule in $acl.Access) { if ($rule.AccessControlType -eq 'Allow') { $sid = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value; if ($sid -ne $user -and $sid -ne 'S-1-5-18') { exit 3 } } } }; 'private'`;
    const output = execFileSync(
      path.join(
        process.env.SystemRoot ?? "C:\\Windows",
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      ),
      [
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        Buffer.from(script, "utf16le").toString("base64"),
      ],
      { encoding: "utf8", windowsHide: true },
    );
    expect(output.trim()).toBe("private");
    expect(readFileSync(file, "utf8")).toBe("new-synthetic");
  },
  15_000,
);

test.runIf(process.platform === "darwin")(
  "removes macOS extended/inheritable ACL grants before credential writes",
  () => {
    const { project, store } = fixture();
    mkdirSync(store, { recursive: true });
    for (const directory of [path.dirname(store), store])
      execFileSync("/bin/chmod", [
        "+a",
        "everyone allow read,write,execute,file_inherit,directory_inherit",
        directory,
      ]);
    expect(execFileSync("/bin/ls", ["-lde", store], { encoding: "utf8" })).toContain("everyone");
    writeStoreCredential(project, "match-password", "synthetic-mac");
    for (const target of [path.dirname(store), store, path.join(store, "match-password")]) {
      expect(execFileSync("/bin/ls", ["-lde", target], { encoding: "utf8" })).not.toContain(
        "everyone",
      );
    }
    expect(statSync(path.join(store, "match-password")).mode & 0o777).toBe(0o600);
  },
);
