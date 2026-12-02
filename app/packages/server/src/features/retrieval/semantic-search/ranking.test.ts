import { expect, test } from "vitest";
import { lexicalEvidence, rankCandidates, type RankCandidate } from "./ranking.js";

function candidate(path: string, text: string, vector = [0, 1]): RankCandidate {
  return { path, text, vector, revision: "r1", line: 1, endLine: 3 };
}
test("exact symbols and whole paths outrank a misleading semantic neighbor", () => {
  const symbol = candidate("src/access.ts", "export function revokeAccess() { return false; }");
  const neighbor = candidate("src/dogs.ts", "canines bark", [1, 0]);
  expect(rankCandidates([neighbor, symbol], "revokeAccess", "hybrid", [1, 0])[0]).toMatchObject({
    path: symbol.path,
    match: "exact",
  });
  expect(rankCandidates([neighbor, symbol], "src/access.ts", "hybrid", [1, 0])[0]?.path).toBe(
    symbol.path,
  );
  expect(rankCandidates([neighbor, symbol], "access.ts", "exact").map((item) => item.path)).toEqual(
    [symbol.path],
  );
  expect(rankCandidates([neighbor, symbol], "src\\access.ts", "exact")[0]?.path).toBe(symbol.path);
  expect(rankCandidates([neighbor, symbol], "unmatched", "exact")).toEqual([]);
});
test("fusion distinguishes text and meaning and orders ties without input-order dependence", () => {
  const items = [
    candidate("z.ts", "unrelated"),
    candidate("a.ts", "unrelated"),
    candidate("b.ts", "an access boundary"),
  ];
  const first = rankCandidates(items, "boundary", "hybrid", [0, 1]);
  const second = rankCandidates(items.toReversed(), "boundary", "hybrid", [0, 1]);
  expect(second).toEqual(first);
  expect(first[0]).toMatchObject({ path: "b.ts", match: "exact" });
  expect(first.slice(1).map((item) => item.path)).toEqual(["a.ts", "z.ts"]);
  expect(first[1]?.match).toBe("semantic");
  expect(rankCandidates(items, "access ending", "hybrid", [0, 1])[0]?.match).toBe("hybrid");
  expect(rankCandidates(items, "access ending", "exact")).toEqual([]);
  expect(lexicalEvidence("src/accessControl.ts", "permission", "access control").score).toBe(24);
  expect(lexicalEvidence("src/access.ts", "text", "!!!").score).toBe(0);
});
