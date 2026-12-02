import { describe, expect, test } from "vitest";
import { ContextReadError } from "../context-reader/index.js";
import { fetchAsanaContext } from "./client.js";
import { parseAsanaTaskLink } from "./links.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const TASK_URL = "https://app.asana.com/0/1111111111111111/2222222222222222";

describe("parseAsanaTaskLink", () => {
  test.each([
    [TASK_URL, "1111111111111111", "2222222222222222"],
    ["https://app.asana.com/0/0/2222222222222222/f", null, "2222222222222222"],
    [
      "https://app.asana.com/1/333/project/1111111111111111/task/2222222222222222",
      "1111111111111111",
      "2222222222222222",
    ],
  ])("accepts %s", (url, projectId, taskId) => {
    expect(parseAsanaTaskLink(url)).toEqual({ projectId, taskId });
  });

  test.each([
    "http://app.asana.com/0/111/222",
    "https://asana.com/0/111/222",
    "https://app.asana.com/0/abc/222",
    "https://app.asana.com/0/111",
    "https://app.asana.com/1/333/project/111",
  ])("refuses %s", (url) => {
    expect(parseAsanaTaskLink(url)).toBeNull();
  });
});

describe("fetchAsanaContext", () => {
  test("formats the task description and comments", async () => {
    const urls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      urls.push(input.toString());
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fake-token");
      if (urls.length === 1)
        return json({
          data: {
            gid: "2222222222222222",
            name: "Ship the release",
            notes: "Blocked on review.",
            created_at: "2026-10-01T10:00:00.000Z",
            assignee: { name: "Ada" },
            projects: [{ gid: "1111111111111111", name: "Release" }],
          },
        });
      return json({
        data: [
          {
            gid: "s1",
            type: "comment",
            text: "Review is done.",
            created_at: "2026-10-02T10:00:00.000Z",
            created_by: { name: "Grace" },
          },
          { gid: "s2", type: "system", text: "changed status", created_at: null, created_by: null },
        ],
      });
    };
    const context = await fetchAsanaContext({
      token: "fake-token",
      link: parseAsanaTaskLink(TASK_URL)!,
      fetchImpl,
    });
    expect(context.title).toBe("Asana: Ship the release");
    expect(context.markdown).toContain("Blocked on review.");
    expect(context.markdown).toContain("Review is done.");
    expect(context.markdown).not.toContain("changed status");
    expect(context.messageCount).toBe(2);
    expect(urls[0]).toContain("https://app.asana.com/api/1.0/tasks/2222222222222222?opt_fields=");
    expect(urls[1]).toContain("/stories?opt_fields=");
  });

  test("refuses a task outside the linked project", async () => {
    const fetchImpl: typeof fetch = async () =>
      json({
        data: {
          gid: "2222222222222222",
          name: "Task",
          notes: "",
          created_at: null,
          assignee: null,
          projects: [{ gid: "999", name: "Other" }],
        },
      });
    await expect(
      fetchAsanaContext({ token: "t", link: parseAsanaTaskLink(TASK_URL)!, fetchImpl }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  test("maps a rejected token to an unauthorized read", async () => {
    const failure = fetchAsanaContext({
      token: "t",
      link: parseAsanaTaskLink(TASK_URL)!,
      fetchImpl: async () => json({ errors: [{ message: "unauthorized" }] }, 401),
    });
    await expect(failure).rejects.toBeInstanceOf(ContextReadError);
    await expect(
      fetchAsanaContext({
        token: "t",
        link: parseAsanaTaskLink(TASK_URL)!,
        fetchImpl: async () => json({}, 401),
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
  });

  test("rejects a response for a different task", async () => {
    const fetchImpl: typeof fetch = async () =>
      json({
        data: { gid: "1", name: "Other", notes: "", created_at: null, assignee: null },
      });
    await expect(
      fetchAsanaContext({ token: "t", link: parseAsanaTaskLink(TASK_URL)!, fetchImpl }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});
