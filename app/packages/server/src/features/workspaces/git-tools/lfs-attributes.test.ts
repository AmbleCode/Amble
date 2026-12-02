import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { parseLfsFilterAttributes } from "./lfs-attributes.js";
import { classifyLfsContent, parseLfsPointer } from "./lfs-pointer.js";

const bytes = (text: string) => new TextEncoder().encode(text);
const record = (path: string, value: string, attribute = "filter") =>
  `${path}\0${attribute}\0${value}\0`;

test("complete filter observations preserve exact paths and caller order without value normalization", () => {
  const paths = ["café+asset.bin", "folder/space name", "-flag", "__proto__"];
  const output =
    record("__proto__", "lfs") +
    record("-flag", "") +
    record("folder/space name", "LFS") +
    record("café+asset.bin", "lfs");
  expect(parseLfsFilterAttributes(bytes(output), paths, true)).toEqual([
    { path: paths[0], attribute: "lfs", reported: "lfs" },
    { path: paths[1], attribute: "other", reported: "other" },
    { path: paths[2], attribute: "other", reported: "other" },
    { path: paths[3], attribute: "lfs", reported: "lfs" },
  ]);
});

test("set unset and unspecified remain distinct reported tokens and never imply lfs", () => {
  for (const value of ["set", "unset", "unspecified", "lfs ", " lfs", "custom-filter"]) {
    expect(parseLfsFilterAttributes(bytes(record("asset", value)), ["asset"], true)).toEqual([
      {
        path: "asset",
        attribute: "other",
        reported: ["set", "unset", "unspecified"].includes(value) ? value : "other",
      },
    ]);
  }
});

test("missing whole rows and partial or failed observations cannot fabricate an unspecified result", () => {
  for (const output of ["", "asset\0filter\0lfs", "asset\0filter\0", record("first", "lfs")]) {
    expect(() => parseLfsFilterAttributes(bytes(output), ["first", "second"], true)).toThrow(
      "GIT_TOOLS_LFS_ATTRIBUTES_",
    );
  }
  expect(() => parseLfsFilterAttributes(bytes(record("asset", "lfs")), ["asset"], false)).toThrow(
    "INCOMPLETE",
  );
  expect(() => parseLfsFilterAttributes(new Uint8Array(), [], false)).toThrow("INCOMPLETE");
  expect(parseLfsFilterAttributes(new Uint8Array(), [], true)).toEqual([]);
});

test("duplicate unrequested and substituted attribute rows refuse the complete batch", () => {
  for (const output of [
    record("first", "lfs") + record("first", "unset"),
    record("first", "lfs") + record("outside", "lfs"),
    record("first", "lfs") + record("second", "lfs", "diff"),
  ])
    expect(() => parseLfsFilterAttributes(bytes(output), ["first", "second"], true)).toThrow(
      "INVALID_OBSERVATION",
    );
  expect(() => parseLfsFilterAttributes(bytes(record("asset", "lfs")), [], true)).toThrow(
    "INVALID_OBSERVATION",
  );
});

test("invalid encoding and selected-path ambiguity refuse without lossy path substitution", () => {
  const suffix = bytes("\0filter\0lfs\0");
  expect(() =>
    parseLfsFilterAttributes(new Uint8Array([0xff, ...suffix]), ["asset"], true),
  ).toThrow("ENCODING");
  expect(() =>
    parseLfsFilterAttributes(bytes(record("asset", "lfs")), ["asset", "asset"], true),
  ).toThrow("AMBIGUOUS_PATH");
  for (const path of [
    "../../outside",
    "/absolute",
    "C:/outside",
    "a/.git/file",
    "a\\b",
    "line\nbreak",
  ])
    expect(() => parseLfsFilterAttributes(bytes(record(path, "lfs")), [path], true)).toThrow(
      "INVALID_PATH",
    );
  expect(() => parseLfsFilterAttributes(bytes(record("é", "lfs")), ["e\u0301"], true)).toThrow(
    "INVALID_OBSERVATION",
  );
  const actual = "\uFEFFasset";
  expect(parseLfsFilterAttributes(bytes(record(actual, "lfs")), [actual], true)[0].path).toBe(
    actual,
  );
  expect(() => parseLfsFilterAttributes(bytes(record(actual, "lfs")), ["asset"], true)).toThrow(
    "INVALID_OBSERVATION",
  );
});

test("byte path and value ceilings refuse oversized observations before classification", () => {
  expect(() => parseLfsFilterAttributes(new Uint8Array(1048577), ["asset"], true)).toThrow(
    "OUTPUT_LIMIT",
  );
  expect(() =>
    parseLfsFilterAttributes(
      new Uint8Array(),
      Array.from({ length: 10001 }, (_, index) => `p${index}`),
      true,
    ),
  ).toThrow("OUTPUT_LIMIT");
  expect(() =>
    parseLfsFilterAttributes(bytes(record("asset", "x".repeat(4097))), ["asset"], true),
  ).toThrow("INVALID_OBSERVATION");
});

test("an lfs attribute alone cannot promote pointer bytes or an incomplete content hash to hydrated", () => {
  const content = bytes("data");
  const hash = createHash("sha256").update(content).digest("hex");
  const pointerBytes = bytes(
    `version https://git-lfs.github.com/spec/v1\noid sha256:${hash}\nsize 4\n`,
  );
  const pointer = parseLfsPointer(pointerBytes);
  const attribute = parseLfsFilterAttributes(bytes(record("asset", "lfs")), ["asset"], true)[0]
    .attribute;
  expect(
    classifyLfsContent(attribute, pointer, {
      pointer,
      byteLength: String(pointerBytes.length),
      completeSha256: null,
    }),
  ).toBe("pointer");
  expect(
    classifyLfsContent(attribute, pointer, {
      pointer: parseLfsPointer(content),
      byteLength: "4",
      completeSha256: null,
    }),
  ).toBe("unverified");
  expect(
    classifyLfsContent(attribute, pointer, {
      pointer: parseLfsPointer(content),
      byteLength: "4",
      completeSha256: hash,
    }),
  ).toBe("hydrated");
  expect(
    classifyLfsContent("unknown", pointer, {
      pointer,
      byteLength: String(pointerBytes.length),
      completeSha256: null,
    }),
  ).toBe("pointer-like");
});
