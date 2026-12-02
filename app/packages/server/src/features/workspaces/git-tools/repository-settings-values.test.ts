import { execFileSync, spawnSync } from "node:child_process";
import { expect, test } from "vitest";
import {
  parseRepositorySettingsValues,
  REPOSITORY_SETTINGS_KEY_PATTERN,
} from "./repository-settings-values.js";

const version = execFileSync("git", ["--version"], {
  encoding: "utf8",
  windowsHide: true,
  timeout: 5000,
}).match(/^git version (\d+)\.(\d+)/);
if (!version) throw new Error("TEST_GIT_VERSION_UNAVAILABLE");
const profile =
  Number(version[1]) > 2 || (Number(version[1]) === 2 && Number(version[2]) >= 50)
    ? "git-2.50-and-later"
    : "git-before-2.50";
const binaryProbe = spawnSync(
  "git",
  ["config", "--no-includes", "--file", "-", "--type=bool", "--get", "core.autocrlf"],
  { input: "[core]\nautocrlf=0b1\n", encoding: "utf8", windowsHide: true, timeout: 5000 },
);
if (binaryProbe.error) throw binaryProbe.error;
const binaryNumerals = binaryProbe.status === 0 && binaryProbe.stdout.trim() === "true";
const decode = (input: Uint8Array, complete: boolean) =>
  parseRepositorySettingsValues(input, complete, profile, binaryNumerals);
const bytes = (text: string) => new TextEncoder().encode(text);
const parse = (text: string) => decode(bytes(text), true);

test("actual fixed stdin Git framing preserves implicit versus empty boolean and Unicode settings", () => {
  const raw = execFileSync(
    "git",
    [
      "config",
      "--no-includes",
      "--null",
      "--file",
      "-",
      "--get-regexp",
      REPOSITORY_SETTINGS_KEY_PATTERN,
    ],
    {
      input:
        "[user]\nname = Zo\u00eb Example\nemail = author@example.invalid\n[core]\nautocrlf\nsafecrlf =\n[init]\ndefaultBranch = caf\u00e9+topic\n",
      windowsHide: true,
      timeout: 5000,
    },
  );
  expect(decode(raw, true)).toEqual({
    userName: { status: "value", value: "Zo\u00eb Example" },
    userEmail: { status: "value", value: "author@example.invalid" },
    autoCrlf: { status: "value", value: "true" },
    safeCrlf: { status: "value", value: "false" },
    defaultBranch: { status: "value", value: "caf\u00e9+topic" },
  });
});

test("absence stays unset and duplicate local values cannot choose a review value", () => {
  expect(parse("").userName).toEqual({ status: "unset" });
  for (const second of ["Other", "First"]) {
    const value = parse(`user.name\nFirst\0user.name\n${second}\0`);
    expect(value.userName).toEqual({ status: "unavailable", reason: "duplicate" });
    expect(JSON.stringify(value)).not.toContain("First");
  }
});

test("known Boolean spellings and input/warn modes retain their exact typed meanings", () => {
  for (const text of ["true", "YES", "on", "1"])
    expect(parse(`core.autocrlf\n${text}\0`).autoCrlf).toEqual({ status: "value", value: "true" });
  for (const text of ["false", "NO", "off", "0", ""])
    expect(parse(`core.safecrlf\n${text}\0`).safeCrlf).toEqual({ status: "value", value: "false" });
  expect(parse("core.autocrlf\ninput\0core.safecrlf\nwarn\0")).toMatchObject({
    autoCrlf: { status: "value", value: "input" },
    safeCrlf: { status: "value", value: "warn" },
  });
  expect(parse("core.autocrlf\nunknown-value\0").autoCrlf).toEqual({
    status: "unavailable",
    reason: "invalid",
  });
});

test("unsupported identity text is not projected or silently normalized", () => {
  for (const value of [
    "",
    "   ",
    "Name\nAnother",
    "Name\r",
    "\u0085",
    "<mail>",
    "https://private",
    "user:secret@host",
    "x".repeat(257),
  ])
    expect(parse(`user.name\n${value}\0`).userName).toEqual({
      status: "unavailable",
      reason: "invalid",
    });
  for (const value of [
    "user:secret@host",
    "https://private",
    "<mail>",
    "user name@host",
    "x".repeat(321),
  ])
    expect(parse(`user.email\n${value}\0`).userEmail).toEqual({
      status: "unavailable",
      reason: "invalid",
    });
  expect(parse("user.name\n Leading name \0").userName).toEqual({
    status: "value",
    value: " Leading name ",
  });
});

test("numeric Boolean grammar agrees with actual Git on signed bases, units, zero and overflow", () => {
  const values = [
    "2",
    "-1",
    "+2",
    "00",
    "-0",
    "+0",
    "0x0",
    "010",
    "-0x1",
    "1K",
    "-2g",
    "2147483647",
    "-2147483648",
    "2097151k",
    "00M",
    " 2",
    "2 ",
    "08",
    "1.0",
    "1e2",
    "2147483648",
    "-2147483649",
    "2g",
    "2097152k",
    "999999999999999999999999",
    "0x",
    "0b1",
    "0B0",
    "-0b10K",
    "+0b1",
    "0b2",
    "0b",
    "0b10000000000000000000000000000000",
  ];
  for (const value of values) {
    const result = spawnSync(
      "git",
      ["config", "--no-includes", "--file", "-", "--type=bool", "--get", "core.autocrlf"],
      {
        input: `[core]\nautocrlf = "${value}"\n`,
        encoding: "utf8",
        windowsHide: true,
        timeout: 5000,
      },
    );
    expect(result.error).toBeUndefined();
    const expected =
      result.status === 0
        ? { status: "value", value: result.stdout.trim() }
        : { status: "unavailable", reason: "invalid" };
    expect(parse(`core.autocrlf\n${value}\0`).autoCrlf, value).toEqual(expected);
    expect(parse(`core.safecrlf\n${value}\0`).safeCrlf, value).toEqual(expected);
  }
  for (const value of ["2\n", "2\r", "\u00a02", "--1", "1kgarbage"])
    expect(parse(`core.autocrlf\n${value}\0`).autoCrlf).toEqual({
      status: "unavailable",
      reason: "invalid",
    });
});

test("default branch uses canonical full branch grammar without legacy ASCII restriction", () => {
  for (const value of ["caf\u00e9", "feature+one", "topic/nested", "-flag"])
    expect(parse(`init.defaultbranch\n${value}\0`).defaultBranch).toEqual({
      status: "value",
      value,
    });
  for (const value of ["", "../../escape", "topic@{1}", "topic.lock", "a\\b"])
    expect(parse(`init.defaultbranch\n${value}\0`).defaultBranch).toEqual({
      status: "unavailable",
      reason: "invalid",
    });
});

test("unexpected keys, incomplete framing and malformed UTF8 fail the whole fixed observation", () => {
  for (const value of [
    "user.name\nvalue",
    "\0",
    "credential.helper\nprivate\0",
    "User.name\nvalue\0",
    "\uFEFFuser.name\nvalue\0",
  ])
    expect(() => parse(value)).toThrow("SETTINGS_INVALID_OBSERVATION");
  expect(() => decode(bytes(""), false)).toThrow("SETTINGS_INCOMPLETE");
  expect(() => decode(new Uint8Array([0xc0, 0xaf]), true)).toThrow("SETTINGS_ENCODING");
});

test("output, record and value bounds cannot be interpreted as an empty or partial settings page", () => {
  expect(() => decode(new Uint8Array(65537), true)).toThrow("SETTINGS_OUTPUT_LIMIT");
  expect(() => parse("core.safecrlf\0".repeat(257))).toThrow("SETTINGS_OUTPUT_LIMIT");
  expect(() => parse(`user.name\n${"x".repeat(1025)}\0`)).toThrow("SETTINGS_OUTPUT_LIMIT");
});

test("the observed Git numeric profile is explicit and distinguishes the historical INT_MIN boundary", () => {
  for (const value of ["-2147483648", "-2g", "-0x80000000"]) {
    const raw = bytes("core.autocrlf\n" + value + "\0");
    expect(parseRepositorySettingsValues(raw, true, "git-before-2.50").autoCrlf).toEqual({
      status: "unavailable",
      reason: "invalid",
    });
    expect(parseRepositorySettingsValues(raw, true, "git-2.50-and-later").autoCrlf).toEqual({
      status: "value",
      value: "true",
    });
  }
  expect(() => parseRepositorySettingsValues(bytes(""), true, undefined as never)).toThrow(
    "NUMERIC_PROFILE",
  );
});

test("binary numeric booleans require observed support and retain range and grammar denials", () => {
  for (const supported of [false, true]) {
    expect(
      parseRepositorySettingsValues(
        bytes("core.autocrlf\n0b1\0"),
        true,
        "git-2.50-and-later",
        supported,
      ).autoCrlf,
    ).toEqual(
      supported ? { status: "value", value: "true" } : { status: "unavailable", reason: "invalid" },
    );
    for (const value of ["0b2", "0b", "0b1garbage", "0b10000000000000000000000000000000"])
      expect(
        parseRepositorySettingsValues(
          bytes(`core.autocrlf\n${value}\0`),
          true,
          "git-2.50-and-later",
          supported,
        ).autoCrlf,
      ).toEqual({ status: "unavailable", reason: "invalid" });
  }
});
