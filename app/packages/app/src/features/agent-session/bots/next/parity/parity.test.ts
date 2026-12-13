// The parity gate's own checks. They pass while the new layout is not at parity: what they hold is
// that the list of rows is complete and honest, and that the layout cannot become the default
// before every row is covered. The verdict itself comes from `npm run bots:parity`.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_UI } from "../../seams/storage";
import {
  expectedRowIds,
  loadManifest,
  renderReport,
  resolveSpec,
  summarize,
  validate,
  type ParityManifest,
  type ParityRow,
} from "./gate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "../../../../../../../..");
const manifest = loadManifest(resolve(here, "rows.json"));

function copy(): ParityManifest {
  return JSON.parse(JSON.stringify(manifest)) as ParityManifest;
}

function row(source: ParityManifest, id: string): ParityRow {
  const found = source.rows.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no row ${id}`);
  return found;
}

/** A manifest where every row is covered and every precondition is met. */
function allGreen(): ParityManifest {
  const green = copy();
  for (const each of green.rows) {
    each.status = "covered";
    each.missing = "";
    each.basis = "layout-independent";
  }
  for (const pre of green.preconditions) {
    pre.met = true;
    pre.missing = "";
  }
  return green;
}

describe("the parity list", () => {
  it("names every row of the plan once, R1 to R92 with R16 split", () => {
    expect(expectedRowIds()).toHaveLength(93);
    const listed = [...manifest.rows, ...(manifest.outOfGate ?? [])].map((each) => each.id);
    expect(listed.sort()).toEqual([...expectedRowIds()].sort());
  });

  it("has no problem: every cited file exists and every claim has its proof", () => {
    expect(validate(manifest, appRoot)).toEqual([]);
  });

  it("lets a row leave the gate only with its reason, and only while no layout mounts its screens", () => {
    expect((manifest.outOfGate ?? []).map((each) => each.id)).toEqual(["R87"]);
    expect(manifest.rows.some((each) => each.id === "R87")).toBe(false);
    const noReason = copy();
    noReason.outOfGate![0]!.reason = "Not needed.";
    expect(validate(noReason, appRoot).join("\n")).toContain(
      "R87: an out-of-gate row needs its reason",
    );
    // Sources that import the folder prove it is mounted: pointing the check at a folder that
    // layout files do import must fail, so the row cannot stay out once something mounts it.
    const mounted = copy();
    mounted.outOfGate![0]!.unmounted.folder = "bots:kit";
    expect(validate(mounted, appRoot).join("\n")).toContain("so the row belongs back in the gate");
  });

  it("is honest about what is not there: each gap is written, each covered row has a proof", () => {
    for (const each of manifest.rows) {
      if (each.status === "covered") expect(each.missing.trim(), each.id).toBe("");
      else expect(each.missing.trim().length, each.id).toBeGreaterThan(20);
    }
  });

  it("keeps the gap in the mixed board list written beside the owner's decision on it", () => {
    expect(row(manifest, "R54").status).toBe("accepted");
    expect(row(manifest, "R54").missing).toContain("hand-ordered list");
    expect(row(manifest, "R54").decision?.date).toBe("2026-12-08");
  });

  it("records the rows that slices moved: each is covered with a proof, or says what is missing", () => {
    // Per-tool Enabled and Ask first (the tool review) and the Slack tools review.
    for (const id of [
      "R1",
      "R14",
      "R15",
      "R16a",
      "R17",
      "R7",
      "R25",
      "R32",
      "R33",
      "R34",
      "R37",
      "R39",
      "R40",
      "R41",
      "R43",
      "R45",
      "R47",
      "R53",
      "R56",
      "R63",
      "R90",
      "R91",
    ])
      expect(row(manifest, id).status, id).toBe("covered");
    // The catalog and presets sections are mounted by neither layout: the owner left them out.
    expect(row(manifest, "R44").status).toBe("accepted");
    expect(row(manifest, "R44").missing).toContain("neither layout mounts");
  });

  it("counts the rows by status", () => {
    const sum = summarize(manifest);
    expect(sum.total).toBe(92);
    const blocking = sum.counts.partial + sum.counts["not-covered"];
    expect(sum.counts.covered + sum.counts.accepted + blocking).toBe(92);
    expect(sum.blockingRows).toHaveLength(blocking);
  });

  it("writes a report that lists every row and every gap", () => {
    const report = renderReport(manifest, [], "2000-01-01");
    for (const each of manifest.rows) expect(report).toContain(`| ${each.id} |`);
    // A row outside the gate is named with its reason, not dropped.
    for (const each of manifest.outOfGate ?? []) expect(report).toContain(`- ${each.id} `);
    expect(report).toContain(summarize(manifest).reached ? "parity reached" : "NOT at parity");
  });
});

describe("the new layout is the default", () => {
  // Owner decision 2026-12-09: the new layout opens by default even though the gate still lists
  // partial rows. The report keeps naming every gap, so the decision is made with them in view.
  it("is the default, and the report still lists every row and every gap", () => {
    expect(DEFAULT_UI.layout).toBe("next");
    const report = renderReport(manifest, [], "2000-01-01");
    for (const each of manifest.rows) expect(report).toContain(`| ${each.id} |`);
  });
});

describe("the gate refuses a claim it cannot back", () => {
  it("is not reached while one row is partial", () => {
    const sum = summarize(allGreen());
    expect(sum.reached).toBe(true);
    const one = allGreen();
    row(one, "R40").status = "partial";
    row(one, "R40").missing = "One part is missing.";
    expect(summarize(one).reached).toBe(false);
    expect(summarize(one).blockingRows).toEqual(["R40"]);
  });

  it("is not reached while a precondition is open", () => {
    const open = allGreen();
    open.preconditions[0].met = false;
    open.preconditions[0].missing = "Not yet.";
    expect(summarize(open).reached).toBe(false);
  });

  it("reports a row that was deleted", () => {
    const less = copy();
    less.rows = less.rows.filter((each) => each.id !== "R37");
    expect(validate(less, appRoot)).toContain("R37: row is missing");
  });

  it("reports a row listed twice or not in the plan", () => {
    const more = copy();
    more.rows.push({ ...row(more, "R2") });
    more.rows.push({ ...row(more, "R3"), id: "R99" });
    const errors = validate(more, appRoot);
    expect(errors).toContain("R2: listed twice");
    expect(errors).toContain("R99: not a plan row");
  });

  it("reports a cited test that does not exist", () => {
    const bad = copy();
    row(bad, "R2").tests = ["bots:next/does-not-exist.browser.test.tsx"];
    expect(validate(bad, appRoot)).toContain(
      "R2: test not found: bots:next/does-not-exist.browser.test.tsx",
    );
  });

  it("reports a covered row that still lists a gap, and a gap with no words", () => {
    const bad = copy();
    row(bad, "R2").missing = "Something is missing.";
    row(bad, "R53").status = "partial";
    row(bad, "R53").missing = "  ";
    const errors = validate(bad, appRoot);
    expect(errors).toContain("R2: a covered row cannot list what is missing");
    expect(errors).toContain("R53: partial needs a statement of what is missing");
  });

  it("lets a gap stop blocking only with the owner's dated decision", () => {
    const green = allGreen();
    row(green, "R40").status = "accepted";
    row(green, "R40").missing = "One part is missing.";
    expect(validate(green, appRoot)).toContain(
      "R40: accepted needs the owner's decision and its date",
    );
    row(green, "R40").decision = { date: "2026-01-01", text: "Ship without that one part." };
    expect(validate(green, appRoot).filter((error) => error.startsWith("R40"))).toEqual([]);
    expect(summarize(green).reached).toBe(true);
    row(green, "R40").status = "partial";
    expect(validate(green, appRoot)).toContain("R40: only an accepted row records a decision");
    expect(summarize(green).reached).toBe(false);
  });

  it("reports a covered row with no basis", () => {
    const bad = copy();
    row(bad, "R2").basis = "";
    expect(validate(bad, appRoot).join("\n")).toContain("R2: a covered row needs a basis");
  });

  it("wants a new-layout test for a new-side claim, so an old test alone is not enough", () => {
    const bad = copy();
    row(bad, "R2").tests = ["bots:repository.test.ts"];
    expect(validate(bad, appRoot).join("\n")).toContain("R2: new-side needs a test under");
  });

  it("wants a mount proof for a shared-owner claim, and checks the proof is real", () => {
    const bad = copy();
    row(bad, "R18").mounts = [];
    expect(validate(bad, appRoot)).toContain("R18: shared-owner needs a mount proof");
    const fake = copy();
    row(fake, "R18").mounts = [{ file: "bots:next/chat.tsx", has: "not-in-the-file-xyz" }];
    expect(validate(fake, appRoot).join("\n")).toContain('does not contain "not-in-the-file-xyz"');
  });

  it("reports a precondition that claims to be met with a gap, or open with none", () => {
    const bad = copy();
    bad.preconditions[0].missing = "A gap.";
    bad.preconditions[1].missing = "";
    const errors = validate(bad, appRoot);
    expect(errors).toContain("P1: a met precondition lists a gap");
    expect(errors).toContain("P2: an open precondition needs its gap");
  });

  it("finds a file by a pattern in its name", () => {
    expect(resolveSpec(manifest, appRoot, "bots:use-*-restoring.test.tsx")).not.toBeNull();
    expect(resolveSpec(manifest, appRoot, "bots:no-such-*.test.tsx")).toBeNull();
  });
});
