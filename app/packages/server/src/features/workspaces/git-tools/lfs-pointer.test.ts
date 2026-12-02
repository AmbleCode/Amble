import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { classifyLfsContent, parseLfsPointer } from "./lfs-pointer.js";
const oid = "a".repeat(64);
const encode = (value: string) => new TextEncoder().encode(value);
const text = (size = "12", hash = oid) =>
  `version https://git-lfs.github.com/spec/v1\noid sha256:${hash}\nsize ${size}\n`;

test("canonical pointers preserve exact decimal sizes and do not normalize version URLs", () => {
  expect(parseLfsPointer(encode(text("9007199254740993")))).toEqual({
    kind: "pointer",
    oid,
    size: "9007199254740993",
    canonical: true,
    extensions: [],
  });
  expect(
    parseLfsPointer(encode(text().replace("https://git-lfs", "https://hawser"))),
  ).toMatchObject({ kind: "pointer", canonical: false });
  expect(
    parseLfsPointer(encode(text().replace("https://git-lfs", "https://GIT-LFS"))),
  ).toMatchObject({ kind: "unverified-pointer", reason: "version" });
  expect(parseLfsPointer(encode(text().replace("/spec/v1", "/spec/%761")))).toMatchObject({
    kind: "unverified-pointer",
    reason: "version",
  });
});

test("pointer-like malformed input is unverified, with no rounded sizes or invented object hash", () => {
  for (const input of [
    text("-1"),
    text("9223372036854775808"),
    text("1e3"),
    text("1.5"),
    text("12", "A".repeat(64)),
    text().replace("sha256:", "sha512:"),
    text() + "size 12\n",
    text().replace("size 12", "size 12\0"),
  ])
    expect(parseLfsPointer(encode(input)).kind).toBe("unverified-pointer");
  expect(parseLfsPointer(encode("ordinary content"))).toEqual({ kind: "not-pointer" });
  expect(parseLfsPointer(new Uint8Array())).toEqual({ kind: "empty" });
  expect(parseLfsPointer(new Uint8Array([0xff]))).toMatchObject({
    kind: "unverified-pointer",
    reason: "encoding",
  });
});

test("incomplete and oversized observations never become verified pointers", () => {
  expect(parseLfsPointer(encode(text()), false)).toMatchObject({
    kind: "unverified-pointer",
    reason: "incomplete",
  });
  expect(parseLfsPointer(encode(text().padEnd(1024, " ")))).toMatchObject({
    kind: "unverified-pointer",
    reason: "oversized",
  });
  expect(parseLfsPointer(encode(text().padEnd(1023, " ")))).toMatchObject({
    kind: "pointer",
    canonical: false,
  });
  expect(parseLfsPointer(encode(text().replaceAll("\n", "\r\n")))).toMatchObject({
    kind: "pointer",
    canonical: false,
  });
});

test("out-of-order core fields and metadata after size cannot establish hydration", () => {
  const bytes = encode("data");
  const hash = createHash("sha256").update(bytes).digest("hex");
  const working = {
    pointer: parseLfsPointer(bytes),
    byteLength: "4",
    completeSha256: hash,
  };
  for (const invalid of [
    `version https://git-lfs.github.com/spec/v1\nsize 4\noid sha256:${hash}\n`,
    text("4", hash) + `ext-0-compress sha256:${oid}\n`,
    text("4", hash) + `oid sha256:${hash}\n`,
    text("4", hash) + "version https://git-lfs.github.com/spec/v1\n",
  ]) {
    const recorded = parseLfsPointer(encode(invalid));
    expect(recorded).toEqual({ kind: "unverified-pointer", reason: "syntax" });
    expect(classifyLfsContent("lfs", recorded, working)).toBe("unverified");
  }
});

test("supported noncanonical encodings preserve ordered cores and valid extension positions", () => {
  const bytes = encode("data");
  const hash = createHash("sha256").update(bytes).digest("hex");
  const working = {
    pointer: parseLfsPointer(bytes),
    byteLength: "4",
    completeSha256: hash,
  };
  const noncanonical = `\u0085\t${text("4", hash).replace("https://git-lfs.github.com/spec/v1", "http://git-media.io/v/2").replaceAll("\n", "\r\n")}\u2000`;
  const recorded = parseLfsPointer(encode(noncanonical));
  expect(recorded).toMatchObject({ kind: "pointer", canonical: false, oid: hash, size: "4" });
  expect(classifyLfsContent("lfs", recorded, working)).toBe("hydrated");
  const between = parseLfsPointer(
    encode(text("4", hash).replace("size 4", `ext-0-compress sha256:${oid}\nsize 4`)),
  );
  expect(between).toMatchObject({ kind: "pointer", canonical: false });
  expect(classifyLfsContent("lfs", between, working)).toBe("unverified");
});

test("BOM-prefixed or BOM-suffixed pointer metadata is not normalized into hydration", () => {
  const bytes = encode("data");
  const hash = createHash("sha256").update(bytes).digest("hex");
  for (const invalid of [`\uFEFF${text("4", hash)}`, `${text("4", hash)}\uFEFF`]) {
    const recorded = parseLfsPointer(encode(invalid));
    expect(recorded).toEqual({ kind: "unverified-pointer", reason: "encoding" });
    expect(
      classifyLfsContent("lfs", recorded, {
        pointer: parseLfsPointer(bytes),
        byteLength: "4",
        completeSha256: hash,
      }),
    ).toBe("unverified");
  }
});

test("extension metadata remains observational and duplicate priorities or unknown keys refuse", () => {
  const extension = text().replace(
    "oid sha256:",
    `ext-0-compress sha256:${"b".repeat(64)}\noid sha256:`,
  );
  expect(parseLfsPointer(encode(extension))).toMatchObject({
    kind: "pointer",
    canonical: true,
    extensions: [{ key: "ext-0-compress", oid: "b".repeat(64) }],
  });
  expect(
    parseLfsPointer(
      encode(extension.replace("oid sha256:", `ext-0-second sha256:${oid}\noid sha256:`)),
    ),
  ).toMatchObject({ kind: "unverified-pointer", reason: "extension" });
  expect(
    parseLfsPointer(encode(text().replace("oid sha256:", "secret value\noid sha256:"))),
  ).toMatchObject({ kind: "unverified-pointer", reason: "extension" });
  expect(
    classifyLfsContent("lfs", parseLfsPointer(encode(extension)), {
      pointer: { kind: "not-pointer" },
      byteLength: "12",
      completeSha256: oid,
    }),
  ).toBe("unverified");
});

test("hydrated content needs admitted complete size and content hash, not just a non-pointer prefix", () => {
  const bytes = new Uint8Array([0, 255, 42, 10]);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const recorded = parseLfsPointer(encode(text(String(bytes.byteLength), hash)));
  const working = {
    pointer: parseLfsPointer(bytes),
    byteLength: String(bytes.byteLength),
    completeSha256: hash,
  };
  expect(classifyLfsContent("lfs", recorded, working)).toBe("hydrated");
  expect(classifyLfsContent("lfs", recorded, { ...working, completeSha256: null })).toBe(
    "unverified",
  );
  expect(classifyLfsContent("lfs", recorded, { ...working, completeSha256: oid })).toBe("modified");
  expect(classifyLfsContent("lfs", recorded, { ...working, byteLength: "5" })).toBe("modified");
  expect(classifyLfsContent("lfs", recorded, null)).toBe("missing");
});

test("pointer bytes, ordinary data and empty pass-through remain distinct from a managed grant", () => {
  const pointer = parseLfsPointer(encode(text()));
  const working = { pointer, byteLength: String(encode(text()).byteLength), completeSha256: null };
  expect(classifyLfsContent("lfs", pointer, working)).toBe("pointer");
  expect(classifyLfsContent("other", pointer, working)).toBe("pointer-like");
  expect(classifyLfsContent("unknown", pointer, working)).toBe("pointer-like");
  expect(
    classifyLfsContent(
      "other",
      { kind: "not-pointer" },
      { ...working, pointer: { kind: "not-pointer" } },
    ),
  ).toBe("ordinary");
  expect(
    classifyLfsContent(
      "lfs",
      { kind: "empty" },
      { pointer: { kind: "empty" }, byteLength: "0", completeSha256: null },
    ),
  ).toBe("hydrated");
  expect(
    classifyLfsContent("lfs", pointer, {
      ...working,
      pointer: parseLfsPointer(encode(text("13"))),
    }),
  ).toBe("unverified");
});

test("a payload that itself resembles a pointer is verified only by its complete content hash", () => {
  const bytes = encode(text());
  const hash = createHash("sha256").update(bytes).digest("hex");
  const recorded = parseLfsPointer(encode(text(String(bytes.byteLength), hash)));
  const working = {
    pointer: parseLfsPointer(bytes),
    byteLength: String(bytes.byteLength),
    completeSha256: hash,
  };
  expect(classifyLfsContent("lfs", recorded, working)).toBe("hydrated");
  expect(classifyLfsContent("lfs", recorded, { ...working, completeSha256: null })).toBe(
    "unverified",
  );
});
