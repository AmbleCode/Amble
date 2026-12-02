import { expect, test, vi } from "vitest";
import { describeFreshness, formatCaptureTime } from "./presentation";
import { MAX_LINE_DIFF_CELLS, lineDiffWithinBounds, summarizeLineChanges } from "./review";

vi.mock("@/components/diff-viewer", () => ({ DiffViewer: () => null }));
vi.mock("@/components/ui/scrollable-code-surface", () => ({
  ScrollableCodeSurface: () => null,
  SurfaceCard: () => null,
}));
vi.mock("@/components/ui/segmented-control", () => ({ SegmentedControl: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));

const t = (_key: string, options: { defaultValue: string; time?: string }) =>
  options.defaultValue.replace("{{time}}", options.time ?? "");

test("each state names what is sent and offers at most one next action", () => {
  expect(describeFreshness({ status: "reference" }, null, t)).toMatchObject({
    badge: "Path only",
    action: "capture",
  });
  expect(describeFreshness({ status: "unchecked" }, "2:32 PM", t)).toMatchObject({
    badge: "Text captured 2:32 PM",
    action: "check",
  });
  expect(describeFreshness({ status: "current" }, "2:32 PM", t)).toMatchObject({
    badge: "Unchanged at last check",
    variant: "success",
    action: "checkAgain",
  });
  const changed = describeFreshness(
    { status: "changed", content: "x", reviewing: false },
    "2:32 PM",
    t,
  );
  expect(changed).toMatchObject({ variant: "warning", action: "review" });
  expect(changed.hint).toContain("sends the text captured 2:32 PM");
});

test("checking distinguishes a first capture from a check", () => {
  expect(describeFreshness({ status: "checking" }, null, t).badge).toBe("Capturing…");
  expect(describeFreshness({ status: "checking" }, "2:32 PM", t).badge).toBe("Checking…");
});

test("recovery copy says whether captured text stays attached and never claims a repair", () => {
  const denied = {
    status: "unavailable",
    code: "FILE_FRESHNESS_READ_DENIED_OR_UNAVAILABLE",
  } as const;
  expect(describeFreshness(denied, "2:32 PM", t).hint).toContain("captured 2:32 PM stays attached");
  expect(describeFreshness(denied, null, t).hint).toContain("Only the file path is sent");
  expect(describeFreshness(denied, null, t)).toMatchObject({ variant: "error", action: "retry" });
  const scope = { status: "unavailable", code: "FILE_FRESHNESS_SCOPE_CHANGED" } as const;
  expect(describeFreshness(scope, "2:32 PM", t).action).toBeNull();
  const unsupported = { status: "unavailable", code: "FILE_FRESHNESS_UNSUPPORTED_SOURCE" } as const;
  expect(describeFreshness(unsupported, null, t).hint).toContain("256 KiB");
});

test("capture time includes the date when it was not taken today", () => {
  const today = new Date(2026, 9, 3, 14, 32).getTime();
  expect(formatCaptureTime(today, today)).not.toMatch(/Oct/);
  expect(formatCaptureTime(new Date(2026, 9, 1, 9, 5).getTime(), today)).toMatch(/Oct/);
});

test("line summary counts changes, keeps every line and refuses unbounded tables", () => {
  const summary = summarizeLineChanges("a\nb\nc", "a\nB\nc\nd")!;
  expect(summary).toMatchObject({ added: 2, removed: 1 });
  expect(summary.diff.map((line) => line.content.slice(1))).toEqual(
    expect.arrayContaining(["a", "b", "B", "c", "d"]),
  );
  expect(summarizeLineChanges("a\r\nb", "a\nb")).toMatchObject({ added: 0, removed: 0 });
  const side = Math.ceil(Math.sqrt(MAX_LINE_DIFF_CELLS)) + 1;
  const big = Array.from({ length: side }, (_, i) => `${i}`).join("\n");
  expect(summarizeLineChanges(big, `${big}\nx`)).toBeNull();
});

test("long single-line sources skip the word LCS that the line bound alone would allow", () => {
  const words = (seed: string) => Array.from({ length: 30_000 }, (_, i) => `${seed}${i}`).join(" ");
  const captured = words("a");
  const latest = words("b");
  expect(captured.length).toBeLessThan(256 * 1024);
  const started = performance.now();
  expect(lineDiffWithinBounds(captured, latest)).toBe(false);
  expect(summarizeLineChanges(captured, latest)).toBeNull();
  expect(performance.now() - started).toBeLessThan(1_000);
});

test("empty versus many lines is refused instead of rendering every row", () => {
  const many = "\n".repeat(100_000);
  expect(summarizeLineChanges("", many)).toBeNull();
  expect(summarizeLineChanges(many, "")).toBeNull();
});

test("an ordinary source file still gets a line diff", () => {
  const line = (i: number) => `  const value${i} = compute(input.items[${i}], options);`;
  const source = Array.from({ length: 500 }, (_, i) => line(i)).join("\n");
  const edited = source.replace(line(250), `${line(250)} // changed`);
  expect(summarizeLineChanges(source, edited)).toMatchObject({ added: 1, removed: 1 });
});
