import { describe, expect, it } from "vitest";
import { CONTENT_MAX_ITEMS } from "../content.js";
import { GOOGLE_ADAPTER } from "./index.js";

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

interface RecordedRequest {
  readonly url: string;
  readonly authorization: string | null;
}

type Responder = (url: string) => Response | undefined;

function fakeFetch(responder: Responder): {
  fetchImpl: typeof fetch;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = requestUrl(input);
    requests.push({ url, authorization: new Headers(init?.headers).get("authorization") });
    const response = responder(url);
    if (!response) throw new Error(`Unexpected request: ${url}`);
    return response;
  };
  return { fetchImpl, requests };
}

async function read(
  providerId: string,
  operation: string,
  params: unknown,
  fetchImpl: typeof fetch,
): Promise<Awaited<ReturnType<typeof GOOGLE_ADAPTER.read>>> {
  return GOOGLE_ADAPTER.read({
    providerId,
    operation,
    params,
    accessToken: "test-token",
    fetchImpl,
  });
}

function base64Url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

function mailMessage(subject: string, body: string): Response {
  return Response.json({
    payload: {
      mimeType: "multipart/alternative",
      headers: [
        { name: "Subject", value: subject },
        { name: "From", value: "alice@example.com" },
        { name: "Date", value: "Sat, 01 Nov 2026 10:00:00 -0500" },
      ],
      parts: [
        { mimeType: "text/html", body: { data: base64Url(`<p>${body} html</p>`) } },
        { mimeType: "text/plain", body: { data: base64Url(body) } },
      ],
    },
  });
}

function eventFixture(index: number): Record<string, unknown> {
  return {
    summary: `Event ${index}`,
    location: "Room 1",
    start: { dateTime: "2026-11-01T10:00:00-05:00" },
    end: { dateTime: "2026-11-01T11:00:00-05:00" },
  };
}

function textOf(outcome: Awaited<ReturnType<typeof GOOGLE_ADAPTER.read>>): string {
  if (outcome.status !== "ok") throw new Error(`expected ok, received ${outcome.code}`);
  return outcome.text;
}

function occurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe("Google read-only content adapter", () => {
  it("searches mail, prefers plain text, and renders headers", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.startsWith("https://gmail.googleapis.com/gmail/v1/users/me/messages?")) {
        return Response.json({ messages: [{ id: "m1" }, { id: "m2" }] });
      }
      if (url.includes("/messages/m1?")) return mailMessage("First subject", "First body");
      if (url.includes("/messages/m2?")) return mailMessage("Second subject", "Second body");
      return undefined;
    });

    const outcome = await read(
      "gmail",
      "search_mail",
      { query: "from:alice", maxResults: 2 },
      fetchImpl,
    );

    expect(outcome).toMatchObject({
      status: "ok",
      providerId: "gmail",
      operation: "search_mail",
      truncated: false,
    });
    const text = textOf(outcome);
    expect(text).toContain("Subject: First subject");
    expect(text).toContain("From: alice@example.com");
    expect(text).toContain("First body");
    expect(text).not.toContain("First body html");
    expect(text).toContain("Second body");
    expect(requests[0]?.url).toContain("q=from%3Aalice");
    expect(requests[0]?.url).toContain("maxResults=2");
    expect(requests.every((request) => request.authorization === "Bearer test-token")).toBe(true);
    expect(text).not.toContain("test-token");
  });

  it("reads one mail message by id", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.endsWith("/messages/m1?format=full")) return mailMessage("Solo", "Solo body");
      return undefined;
    });

    const outcome = await read("gmail", "get_mail", { messageId: "m1" }, fetchImpl);

    const text = textOf(outcome);
    expect(text).toContain("Subject: Solo");
    expect(text).toContain("Solo body");
    expect(requests[0]?.url).toContain("/messages/m1?format=full");
  });

  it("lists calendar events and reads one event", async () => {
    const { fetchImpl } = fakeFetch((url) => {
      if (url.includes("/calendars/primary/events?")) {
        return Response.json({ items: [eventFixture(1), eventFixture(2)] });
      }
      if (url.endsWith("/calendars/primary/events/evt-1")) {
        return Response.json(eventFixture(3));
      }
      return undefined;
    });

    const listed = await read(
      "google-calendar",
      "list_events",
      { timeMin: "2026-11-01T00:00:00Z", timeMax: "2026-11-02T00:00:00Z", maxResults: 5 },
      fetchImpl,
    );
    const listText = textOf(listed);
    expect(listText).toContain("Summary: Event 1");
    expect(listText).toContain("When: 2026-11-01T10:00:00-05:00 to 2026-11-01T11:00:00-05:00");
    expect(listText).toContain("Location: Room 1");

    const single = await read("google-calendar", "get_event", { eventId: "evt-1" }, fetchImpl);
    expect(textOf(single)).toContain("Summary: Event 3");
  });

  it("lists drive files and exports Google-native documents as text", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.includes("/drive/v3/files?pageSize=")) {
        return Response.json({ files: [{ id: "f1", name: "Report", mimeType: "text/plain" }] });
      }
      if (url.endsWith("/files/doc1?fields=id,name,mimeType,modifiedTime,webViewLink")) {
        return Response.json({
          id: "doc1",
          name: "Notes",
          mimeType: "application/vnd.google-apps.document",
          modifiedTime: "2026-11-01T00:00:00Z",
          webViewLink: "https://docs.example/doc1",
        });
      }
      if (url.endsWith("/files/doc1/export?mimeType=text/plain")) {
        return new Response("Exported document text");
      }
      return undefined;
    });

    const listed = await read("google-drive", "list_files", { maxResults: 5 }, fetchImpl);
    const listText = textOf(listed);
    expect(listText).toContain("Name: Report");
    expect(listText).toContain("Type: text/plain");
    expect(decodeURIComponent(requests[0]?.url ?? "")).toContain(
      "fields=files(id,name,mimeType,modifiedTime,webViewLink)",
    );

    const opened = await read("google-drive", "get_file", { fileId: "doc1" }, fetchImpl);
    const openedText = textOf(opened);
    expect(openedText).toContain("Name: Notes");
    expect(openedText).toContain("Exported document text");
    expect(requests[2]?.url).toContain("/files/doc1/export?mimeType=text/plain");
  });

  it("reports metadata only for drive files that cannot be exported as text", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.includes("/files/binary1?fields=")) {
        return Response.json({ id: "binary1", name: "Scan", mimeType: "application/pdf" });
      }
      return undefined;
    });

    const outcome = await read("google-drive", "get_file", { fileId: "binary1" }, fetchImpl);

    const text = textOf(outcome);
    expect(text).toContain("Name: Scan");
    expect(text).toContain("Metadata only");
    expect(requests).toHaveLength(1);
  });

  it("lists task lists and tasks", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.startsWith("https://tasks.googleapis.com/tasks/v1/users/@me/lists?")) {
        return Response.json({ items: [{ id: "list-1", title: "Chores" }] });
      }
      if (url.includes("/lists/list-1/tasks?")) {
        return Response.json({
          items: [
            { title: "Water plants", status: "needsAction", due: "2026-11-02T00:00:00Z" },
            { title: "Pay bill", status: "completed" },
          ],
        });
      }
      return undefined;
    });

    const lists = await read("google-tasks", "list_task_lists", {}, fetchImpl);
    expect(textOf(lists)).toContain("Chores");
    expect(textOf(lists)).toContain("id: list-1");

    const tasks = await read(
      "google-tasks",
      "list_tasks",
      { taskListId: "list-1", showCompleted: true },
      fetchImpl,
    );
    const text = textOf(tasks);
    expect(text).toContain("[ ] Water plants");
    expect(text).toContain("due: 2026-11-02T00:00:00Z");
    expect(text).toContain("[x] Pay bill");
    expect(requests.map((request) => request.url)).toEqual([
      `https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=${CONTENT_MAX_ITEMS}`,
      `https://tasks.googleapis.com/tasks/v1/lists/list-1/tasks?maxResults=${CONTENT_MAX_ITEMS}&showCompleted=true`,
    ]);
  });

  it("searches contacts and reads one contact", async () => {
    const person = {
      resourceName: "people/c123",
      names: [{ displayName: "Alice Example" }],
      emailAddresses: [{ value: "alice@example.com" }],
      phoneNumbers: [{ value: "+15550100" }],
    };
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.includes("/people:searchContacts?")) {
        return Response.json({ results: [{ person }] });
      }
      if (url.endsWith("/people/c123?personFields=names,emailAddresses,phoneNumbers")) {
        return Response.json(person);
      }
      return undefined;
    });

    const found = await read("google-contacts", "search_contacts", { query: "alice" }, fetchImpl);
    const foundText = textOf(found);
    expect(foundText).toContain("Name: Alice Example");
    expect(foundText).toContain("Email: alice@example.com");
    expect(requests[0]?.url).toContain("readMask=names%2CemailAddresses%2CphoneNumbers");

    const single = await read(
      "google-contacts",
      "get_contact",
      { resourceName: "people/c123" },
      fetchImpl,
    );
    expect(textOf(single)).toContain("Phone: +15550100");
    expect(requests[1]?.url).toBe(
      "https://people.googleapis.com/v1/people/c123?personFields=names,emailAddresses,phoneNumbers",
    );
  });

  it("flattens a Google document into plain text", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.endsWith("/documents/doc-1")) {
        return Response.json({
          title: "Plan",
          body: {
            content: [
              { paragraph: { elements: [{ textRun: { content: "First line\n" } }] } },
              { paragraph: { elements: [{ textRun: { content: "Second line\n" } }] } },
            ],
          },
        });
      }
      return undefined;
    });

    const outcome = await read("google-docs", "get_document", { documentId: "doc-1" }, fetchImpl);

    const text = textOf(outcome);
    expect(outcome).toMatchObject({ status: "ok", title: "Plan" });
    expect(text).toBe("First line\nSecond line");
    expect(requests[0]?.url).toBe("https://docs.googleapis.com/v1/documents/doc-1");
  });

  it("renders sheet rows as tab-separated lines", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.includes("/values/Sheet1!A1%3AB2")) {
        return Response.json({
          range: "Sheet1!A1:B2",
          values: [
            ["name", "count"],
            ["apples", 3],
          ],
        });
      }
      return undefined;
    });

    const outcome = await read(
      "google-sheets",
      "get_values",
      { spreadsheetId: "sheet-1", range: "Sheet1!A1:B2" },
      fetchImpl,
    );

    expect(textOf(outcome)).toBe("name\tcount\napples\t3");
    expect(requests[0]?.url).toContain(
      "https://sheets.googleapis.com/v4/spreadsheets/sheet-1/values/Sheet1!A1%3AB2",
    );
  });

  it("maps a 401 to needs_reauth without echoing the provider body", async () => {
    const { fetchImpl } = fakeFetch(() => new Response("private provider detail", { status: 401 }));

    const outcome = await read("gmail", "search_mail", { query: "anything" }, fetchImpl);

    expect(outcome).toEqual({
      status: "error",
      code: "needs_reauth",
      message: "Sign in again on this computer.",
    });
    expect(JSON.stringify(outcome)).not.toContain("private provider detail");
    expect(JSON.stringify(outcome)).not.toContain("test-token");
  });

  it("rejects invalid params without calling the provider", async () => {
    const { fetchImpl, requests } = fakeFetch(() => Response.json({}));

    const emptyQuery = await read("gmail", "search_mail", { query: "" }, fetchImpl);
    expect(emptyQuery).toMatchObject({ status: "error", code: "invalid_input" });

    const tooMany = await read(
      "gmail",
      "search_mail",
      { query: "x", maxResults: CONTENT_MAX_ITEMS + 1 },
      fetchImpl,
    );
    expect(tooMany).toMatchObject({ status: "error", code: "invalid_input" });

    const extraField = await read("gmail", "get_mail", { messageId: "m1", extra: true }, fetchImpl);
    expect(extraField).toMatchObject({ status: "error", code: "invalid_input" });

    const badRange = await read(
      "google-sheets",
      "get_values",
      { spreadsheetId: "../escape", range: "A1" },
      fetchImpl,
    );
    expect(badRange).toMatchObject({ status: "error", code: "invalid_input" });

    expect(requests).toHaveLength(0);
  });

  it("reports an unsupported operation for an unknown provider or operation", async () => {
    const { fetchImpl } = fakeFetch(() => Response.json({}));
    await expect(read("notion", "search_mail", { query: "x" }, fetchImpl)).resolves.toMatchObject({
      status: "error",
      code: "unsupported_operation",
    });
    await expect(read("gmail", "list_events", {}, fetchImpl)).resolves.toMatchObject({
      status: "error",
      code: "unsupported_operation",
    });
  });

  it("caps a mail search fan-out at CONTENT_MAX_ITEMS messages", async () => {
    const ids = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) => `m${index}`);
    const messages = ids.map((id) => ({ id }));
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.startsWith("https://gmail.googleapis.com/gmail/v1/users/me/messages?")) {
        return Response.json({ messages });
      }
      const match = /\/messages\/(m\d+)\?/.exec(url);
      if (match) return mailMessage(`Subject ${match[1]}`, `Body ${match[1]}`);
      return undefined;
    });

    const outcome = await read("gmail", "search_mail", { query: "all" }, fetchImpl);

    expect(occurrences(textOf(outcome), "Subject: ")).toBe(CONTENT_MAX_ITEMS);
    expect(requests).toHaveLength(CONTENT_MAX_ITEMS + 1);
    expect(requests[0]?.url).toContain(`maxResults=${CONTENT_MAX_ITEMS}`);
  });

  it("caps calendar events at CONTENT_MAX_ITEMS", async () => {
    const items = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) => eventFixture(index));
    const { fetchImpl } = fakeFetch(() => Response.json({ items }));

    const outcome = await read(
      "google-calendar",
      "list_events",
      { timeMin: "2026-11-01T00:00:00Z", timeMax: "2026-11-30T00:00:00Z" },
      fetchImpl,
    );

    expect(occurrences(textOf(outcome), "Summary: ")).toBe(CONTENT_MAX_ITEMS);
  });

  it("caps drive files and contact results at CONTENT_MAX_ITEMS", async () => {
    const files = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) => ({
      id: `f${index}`,
      name: `File ${index}`,
    }));
    const drive = fakeFetch(() => Response.json({ files }));
    const listed = await read("google-drive", "list_files", {}, drive.fetchImpl);
    expect(occurrences(textOf(listed), "Name: ")).toBe(CONTENT_MAX_ITEMS);

    const results = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) => ({
      person: { names: [{ displayName: `Person ${index}` }] },
    }));
    const contacts = fakeFetch(() => Response.json({ results }));
    const found = await read(
      "google-contacts",
      "search_contacts",
      { query: "person" },
      contacts.fetchImpl,
    );
    expect(occurrences(textOf(found), "Name: ")).toBe(CONTENT_MAX_ITEMS);
  });

  it("caps sheet rows and task lists at CONTENT_MAX_ITEMS", async () => {
    const values = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) => [`row ${index}`]);
    const sheets = fakeFetch(() => Response.json({ values }));
    const rendered = await read(
      "google-sheets",
      "get_values",
      { spreadsheetId: "sheet-1", range: "A:A" },
      sheets.fetchImpl,
    );
    expect(textOf(rendered).split("\n")).toHaveLength(CONTENT_MAX_ITEMS);

    const items = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) => ({
      id: `list-${index}`,
      title: `List ${index}`,
    }));
    const tasks = fakeFetch(() => Response.json({ items }));
    const lists = await read("google-tasks", "list_task_lists", {}, tasks.fetchImpl);
    expect(textOf(lists).split("\n\n")).toHaveLength(CONTENT_MAX_ITEMS);
  });

  it("covers every operation the adapter advertises", () => {
    expect([...GOOGLE_ADAPTER.providerIds].sort()).toEqual([
      "gmail",
      "google-calendar",
      "google-contacts",
      "google-docs",
      "google-drive",
      "google-sheets",
      "google-tasks",
    ]);
    expect(Object.keys(GOOGLE_ADAPTER.operations).sort()).toEqual([
      "get_contact",
      "get_document",
      "get_event",
      "get_file",
      "get_mail",
      "get_values",
      "list_events",
      "list_files",
      "list_recent_mail",
      "list_task_lists",
      "list_tasks",
      "search_contacts",
      "search_mail",
    ]);
  });
});

describe("Google list output can be followed up", () => {
  it("returns the ID that each get operation takes", async () => {
    const mail = fakeFetch((url) =>
      url.includes("/messages?")
        ? Response.json({ messages: [{ id: "mail-1" }] })
        : mailMessage("Subject", "Body"),
    );
    const found = await read("gmail", "search_mail", { query: "x" }, mail.fetchImpl);
    expect(textOf(found)).toContain("ID: mail-1");

    const calendar = fakeFetch(() => Response.json({ items: [{ id: "evt-1", summary: "A" }] }));
    const events = await read(
      "google-calendar",
      "list_events",
      { timeMin: "2026-11-01T00:00:00Z", timeMax: "2026-11-02T00:00:00Z" },
      calendar.fetchImpl,
    );
    expect(textOf(events)).toContain("ID: evt-1");

    const drive = fakeFetch(() => Response.json({ files: [{ id: "file-1", name: "Notes" }] }));
    expect(textOf(await read("google-drive", "list_files", {}, drive.fetchImpl))).toContain(
      "ID: file-1",
    );

    const contacts = fakeFetch(() =>
      Response.json({ results: [{ person: { resourceName: "people/c1" } }] }),
    );
    expect(
      textOf(await read("google-contacts", "search_contacts", { query: "a" }, contacts.fetchImpl)),
    ).toContain("ID: people/c1");

    const tasks = fakeFetch(() => Response.json({ items: [{ id: "list-1", title: "Home" }] }));
    expect(textOf(await read("google-tasks", "list_task_lists", {}, tasks.fetchImpl))).toContain(
      "id: list-1",
    );
  });

  it("lists the newest inbox mail without a query and without bodies", async () => {
    const { fetchImpl, requests } = fakeFetch((url) => {
      if (url.includes("/messages?")) return Response.json({ messages: [{ id: "new-1" }] });
      return Response.json({
        snippet: "Short preview",
        payload: { headers: [{ name: "Subject", value: "Newest" }] },
      });
    });
    const text = textOf(await read("gmail", "list_recent_mail", {}, fetchImpl));
    expect(text).toContain("ID: new-1");
    expect(text).toContain("Subject: Newest");
    expect(text).toContain("Preview: Short preview");
    expect(requests[0]?.url).toMatch(/\/messages\?labelIds=INBOX&maxResults=10$/);
    expect(requests[1]?.url).toContain("format=metadata");

    const over = await read(
      "gmail",
      "list_recent_mail",
      { maxResults: CONTENT_MAX_ITEMS + 1 },
      fetchImpl,
    );
    expect(over).toMatchObject({ status: "error", code: "invalid_input" });
    expect(requests).toHaveLength(2);
  });
});
