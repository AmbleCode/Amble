import { strToU8, zipSync } from "fflate";
import { expect, test } from "vitest";
import { openSetupImport } from "./model";
import { readSkillArchive, skillBundleFiles, skillBundleName } from "./skill-bundle";

const SKILL = "---\nname: release-notes\ndescription: Writes release notes.\n---\nWrite them.\n";

function unpack(files: Record<string, string | Uint8Array>) {
  const zipped = zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, text]) => [
        path,
        typeof text === "string" ? strToU8(text) : text,
      ]),
    ),
  );
  return skillBundleFiles(readSkillArchive(zipped));
}

test("a zipped skill folder keeps nested paths and drops what a computer adds", () => {
  expect(
    unpack({
      "release-notes/SKILL.md": SKILL,
      "release-notes/references/style.md": "Short.",
      "release-notes/.DS_Store": "x",
      "__MACOSX/release-notes/._SKILL.md": "x",
    }),
  ).toEqual([
    { path: "SKILL.md", content: SKILL },
    { path: "references/style.md", content: "Short." },
  ]);
  expect(unpack({ "SKILL.md": SKILL })).toEqual([{ path: "SKILL.md", content: SKILL }]);
  expect(skillBundleName(SKILL)).toBe("release-notes");
});

test.each(["../evil.md", "a/../../evil.md", "/etc/evil.md", "C:/evil.md", "a\\evil.md"])(
  "refuses the archive path %s",
  (path) => {
    expect(() => unpack({ "SKILL.md": SKILL, [path]: "x" })).toThrow("SETUP_IMPORT_INVALID_PATH");
  },
);

test("refuses oversized, numerous, binary, repeated, many-skill and broken archives", () => {
  const large = new Uint8Array(129 * 1024);
  expect(() => unpack({ "SKILL.md": SKILL, "big.md": large })).toThrow("TOO_LARGE");
  const half = new Uint8Array(120 * 1024).fill(97);
  expect(() => unpack({ "SKILL.md": SKILL, a: half, b: half, c: half, d: half, e: half })).toThrow(
    "TOO_LARGE",
  );
  const many = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`f${i}.md`, "x"]));
  expect(() => unpack({ "SKILL.md": SKILL, ...many })).toThrow("TOO_LARGE");
  expect(() => readSkillArchive(new Uint8Array(3 * 1024 * 1024))).toThrow("TOO_LARGE");
  expect(() => unpack({ "SKILL.md": SKILL, "a.png": new Uint8Array([0xff, 0xfe]) })).toThrow(
    "SETUP_IMPORT_BINARY",
  );
  expect(() => unpack({ "SKILL.md": SKILL, "skill.md": SKILL })).toThrow("INVALID_PATH");
  expect(() => unpack({ "one/SKILL.md": SKILL, "two/SKILL.md": SKILL })).toThrow("SKILL_REQUIRED");
  expect(() => readSkillArchive(strToU8("not a zip"))).toThrow("ARCHIVE_INVALID");
});

const port = {
  preview: () => Promise.reject(new Error()),
  apply: () => Promise.reject(new Error()),
};

test("a picked zip or folder fills the draft and takes the skill's name", async () => {
  const archive = zipSync({
    "x/SKILL.md": strToU8(SKILL),
    "x/references/style.md": strToU8("Short."),
  });
  const zip = openSetupImport(port);
  await zip.selectFiles(async () => [
    { fileName: "C:\\Users\\me\\release-notes.zip", readBytes: async () => archive },
  ]);
  const folder = openSetupImport(port);
  await folder.selectFiles(async () => [
    { fileName: "SKILL.md", relativePath: "x/SKILL.md", readBytes: async () => strToU8(SKILL) },
    {
      fileName: "style.md",
      relativePath: "x/references/style.md",
      readBytes: async () => strToU8("Short."),
    },
  ]);
  for (const model of [zip, folder]) {
    const state = model.getState();
    expect(state).toMatchObject({ error: null, kind: "skill", namespace: "release-notes" });
    expect(state.text).toBe(SKILL);
    expect(JSON.parse(state.companions)).toEqual([
      { path: "references/style.md", content: "Short." },
    ]);
  }
});

test("a separately picked SKILL.md is found under a Windows path", async () => {
  const model = openSetupImport(port);
  await model.selectFiles(async () => [
    { fileName: "C:\\skills\\SKILL.md", readBytes: async () => strToU8(SKILL) },
  ]);
  expect(model.getState()).toMatchObject({ error: null, text: SKILL, namespace: "imported-skill" });
});
