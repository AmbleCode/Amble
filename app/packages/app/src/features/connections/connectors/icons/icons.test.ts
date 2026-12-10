import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { CONNECTOR_APP_ART, CONNECTOR_ART } from "./art.gen";
import manifest from "./manifest.json";
import { connectorArt, paintedSvg } from "./paint";

const here = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(here, "../../../../../../../..");
const apps = Object.keys(manifest.apps);

/** Catalogue ids as the host declares them; read as text so the app imports no server code. */
function catalogueIds(): Set<string> {
  const folder = path.join(repository, "app/packages/server/src/features/connections/connectors");
  const ids = ["catalog.ts", "catalog-vendor.ts"].flatMap((file) =>
    [...readFileSync(path.join(folder, file), "utf8").matchAll(/^\s+id: "([a-z0-9-]+)",$/gm)].map(
      (match) => match[1]!,
    ),
  );
  return new Set(ids);
}

describe("bundled connected-app logos", () => {
  test("the files, the manifest and the generated module agree", () => {
    const output = execFileSync(process.execPath, [path.join(here, "build-art.mjs"), "--check"], {
      encoding: "utf8",
    });
    expect(output).toContain("connector icons ok");
  });

  test("every logo belongs to an app in the catalogue", () => {
    const ids = catalogueIds();
    expect(ids.size).toBeGreaterThan(300);
    expect(apps.filter((id) => !ids.has(id))).toEqual([]);
    expect(Object.keys(manifest.withoutIcon).filter((id) => apps.includes(id))).toEqual([]);
    expect(Object.keys(CONNECTOR_APP_ART).sort()).toEqual(apps.sort());
  });

  test("every source records its licence, pin and a licence file in the notices", () => {
    // The published notices are the public record of each source's licence.
    const notices = readFileSync(path.join(repository, "legal/third-party-notices.txt"), "utf8");
    const noticeLines = notices.split("\n");
    const licenceText: Record<string, RegExp> = {
      MIT: /Permission is hereby granted, free of charge/,
      "Apache-2.0": /Apache License/,
      "CC0-1.0": /CC0|Creative Commons/,
    };
    const noticeWord: Record<string, string> = {
      MIT: "MIT",
      "Apache-2.0": "Apache-2.0",
      "CC0-1.0": "CC0",
    };
    for (const [id, source] of Object.entries(manifest.sources)) {
      // CC0 is allowed only for Simple Icons, the fallback the owner is told about.
      expect(
        source.license === "MIT" ||
          source.license === "Apache-2.0" ||
          (id === "simple-icons" && source.license === "CC0-1.0"),
        id,
      ).toBe(true);
      expect(source.pin.length, id).toBeGreaterThan(10);
      expect(source.licenseFile.startsWith("legal/licenses/"), id).toBe(true);
      const licence = readFileSync(path.join(repository, source.licenseFile), "utf8");
      expect(licence.length, id).toBeGreaterThan(200);
      expect(licence, id).toMatch(licenceText[source.license]!);
      // The published notices name the source with its licence, so the licence file is not orphaned.
      const label = source.name.replace(/ \(.*\)$/, "");
      expect(
        noticeLines.some(
          (line) => line.startsWith(label) && line.includes(noticeWord[source.license]!),
        ),
        `${id}: no line in legal/third-party-notices.txt names ${label} with ${source.license}`,
      ).toBe(true);
    }
    expect(manifest.note).toMatch(/trademarks/);
  });

  test("an unlisted app has no logo and so shows its initial", () => {
    expect(connectorArt("not-an-app")).toBeNull();
    expect(connectorArt("constructor")).toBeNull();
    expect(connectorArt("supabase")?.svg.startsWith("<svg")).toBe(true);
  });

  test("single-colour artwork takes the text colour; other artwork keeps its own", () => {
    const own = CONNECTOR_ART["devicon/supabase-original"]!;
    expect(paintedSvg(own, "#123456")).toBe(own.svg);
    for (const [key, art] of Object.entries(CONNECTOR_ART)) {
      if (art.paint !== "inherit") continue;
      const painted = paintedSvg(art, "#123456");
      expect(painted, key).not.toContain("currentColor");
      expect(painted, key).toContain(art.color ?? "#123456");
    }
  });
});
