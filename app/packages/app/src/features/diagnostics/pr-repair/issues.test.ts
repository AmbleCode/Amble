import { expect, it, vi } from "vitest";
import { loadTriageIssues } from "./issues";
import { repairContext } from "./fixtures";

const issue = {
  kind: "issue",
  number: 1,
  title: "Preserve selection",
  state: "open",
  labels: [],
  body: "Describe the failure",
  url: "https://github.com/owner/repo/issues/1",
};

it("uses one bounded forge read and filters cross-repository, wrong-kind and malformed results", async () => {
  const searchForge = vi.fn(async () => ({
    authState: "authenticated",
    error: null,
    items: [
      issue,
      { ...issue, url: "https://github.com/another/repo/issues/1" },
      { ...issue, kind: "change_request" },
      { token: "private" },
    ],
  }));
  const result = await loadTriageIssues({ searchForge }, "/repo/pr", repairContext().scope.prUrl);
  expect(searchForge).toHaveBeenCalledWith({
    cwd: "/repo/pr",
    query: "is:open",
    kinds: ["issue"],
    limit: 10,
  });
  expect(result.status).toBe("ready");
  if (result.status === "ready") expect(result.items.map((row) => row.id)).toEqual(["issue:1"]);
});
it.each(["unauthenticated", "cli_missing", "error", undefined])(
  "denies unconfirmed forge authority %s",
  async (authState) => {
    const result = await loadTriageIssues(
      { searchForge: async () => ({ items: [issue], authState, error: null }) },
      "/repo/pr",
      repairContext().scope.prUrl,
    );
    expect(result).toEqual({ status: "denied" });
  },
);
it("keeps offline/failure distinct from a successfully loaded empty page and hides raw exceptions", async () => {
  expect(
    await loadTriageIssues(
      {
        searchForge: async () => {
          throw new Error("token=secret");
        },
      },
      "/repo/pr",
      repairContext().scope.prUrl,
    ),
  ).toEqual({ status: "failedLoad" });
  expect(
    await loadTriageIssues(
      { searchForge: async () => ({ items: [], authState: "authenticated", error: null }) },
      "/repo/pr",
      repairContext().scope.prUrl,
    ),
  ).toEqual({ status: "ready", items: [] });
});
