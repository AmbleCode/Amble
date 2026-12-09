import { describe, expect, it } from "vitest";
import { CONTENT_MAX_ITEMS, type ConnectionsReadOutcome } from "../content.js";
import { MICROSOFT_ADAPTER } from "./index.js";

const ACCESS_TOKEN = "secret-access-token";

interface RecordedFetch {
  fetchImpl: typeof fetch;
  urls: string[];
  methods: string[];
}

function recorder(respond: (url: string) => Response): RecordedFetch {
  const urls: string[] = [];
  const methods: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    let url: string;
    if (typeof input === "string") url = input;
    else if (input instanceof URL) url = input.href;
    else url = input.url;
    urls.push(url);
    methods.push(init?.method ?? "GET");
    return respond(url);
  }) as typeof fetch;
  return { fetchImpl, urls, methods };
}

async function read(
  providerId: string,
  operation: string,
  params: unknown,
  respond: (url: string) => Response,
): Promise<{ outcome: ConnectionsReadOutcome; urls: string[]; methods: string[] }> {
  const { fetchImpl, urls, methods } = recorder(respond);
  const outcome = await MICROSOFT_ADAPTER.read({
    providerId,
    operation,
    params,
    accessToken: ACCESS_TOKEN,
    fetchImpl,
  });
  return { outcome, urls, methods };
}

function ok(outcome: ConnectionsReadOutcome) {
  expect(outcome.status).toBe("ok");
  if (outcome.status !== "ok") throw new Error(`expected ok, received ${outcome.code}`);
  expect(JSON.stringify(outcome)).not.toContain(ACCESS_TOKEN);
  return outcome;
}

function message(index: number) {
  return {
    subject: `Subject ${index}`,
    from: { emailAddress: { name: `Sender ${index}`, address: `sender${index}@example.com` } },
    receivedDateTime: "2026-10-30T12:00:00Z",
    bodyPreview: `Preview ${index}`,
  };
}

describe("Microsoft Graph content adapter", () => {
  it("registers every operations provider with unique operation names", () => {
    expect(MICROSOFT_ADAPTER.providerIds).toEqual([
      "outlook",
      "microsoft-calendar",
      "onedrive",
      "microsoft-todo",
      "onenote",
      "sharepoint",
      "microsoft-contacts",
    ]);
    expect(Object.keys(MICROSOFT_ADAPTER.operations).sort()).toEqual(
      [
        "get_contact",
        "get_event",
        "get_item",
        "get_message",
        "get_page",
        "list_events",
        "list_files",
        "list_items",
        "list_lists",
        "list_notebooks",
        "list_pages",
        "list_recent_mail",
        "list_task_lists",
        "list_tasks",
        "search_contacts",
        "search_mail",
        "search_sites",
      ].sort(),
    );
  });

  it("searches Outlook mail", async () => {
    const { outcome, urls, methods } = await read(
      "outlook",
      "search_mail",
      { query: "Q4 plan" },
      () => Response.json({ value: [message(1), message(2)] }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Subject 1");
    expect(result.text).toContain("Sender 1 <sender1@example.com>");
    expect(result.text).toContain("Preview 2");
    expect(urls[0]).toContain("/me/messages?$search=%22Q4%20plan%22");
    expect(urls[0]).toContain("$top=25");
    expect(urls[0]).toContain("$select=id,subject,from,receivedDateTime,bodyPreview");
    expect(methods).toEqual(["GET"]);
  });

  it("reads one Outlook message", async () => {
    const { outcome, urls } = await read("outlook", "get_message", { messageId: "msg-1" }, () =>
      Response.json({
        subject: "Hello",
        from: { emailAddress: { name: "Ada", address: "ada@example.com" } },
        toRecipients: [{ emailAddress: { name: "Bob", address: "bob@example.com" } }],
        receivedDateTime: "2026-10-30T12:00:00Z",
        body: { contentType: "text", content: "Plain message body" },
      }),
    );
    const result = ok(outcome);
    expect(result.title).toBe("Hello");
    expect(result.text).toContain("Plain message body");
    expect(result.text).toContain("Bob <bob@example.com>");
    expect(urls[0]).toContain("/me/messages/msg-1");
  });

  it("lists calendar events in a window", async () => {
    const { outcome, urls } = await read(
      "microsoft-calendar",
      "list_events",
      { startDateTime: "2026-11-01T00:00:00.000Z", endDateTime: "2026-11-02T00:00:00.000Z" },
      () =>
        Response.json({
          value: [
            {
              subject: "Standup",
              start: { dateTime: "2026-11-01T15:00:00.000", timeZone: "UTC" },
              end: { dateTime: "2026-11-01T15:15:00.000", timeZone: "UTC" },
              location: { displayName: "Room 1" },
              organizer: { emailAddress: { name: "Ada", address: "ada@example.com" } },
            },
          ],
        }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Standup");
    expect(result.text).toContain("Room 1");
    expect(result.text).toContain("Organizer: Ada <ada@example.com>");
    expect(urls[0]).toContain("/me/calendarView?startDateTime=");
    expect(urls[0]).toContain("$orderby=start/dateTime");
  });

  it("reads one calendar event", async () => {
    const { outcome, urls } = await read(
      "microsoft-calendar",
      "get_event",
      { eventId: "evt-1" },
      () =>
        Response.json({
          subject: "Review",
          start: { dateTime: "2026-11-01T15:00:00.000", timeZone: "UTC" },
          end: { dateTime: "2026-11-01T16:00:00.000", timeZone: "UTC" },
          location: { displayName: "Room 2" },
          organizer: { emailAddress: { name: "Ada", address: "ada@example.com" } },
          attendees: [{ emailAddress: { name: "Bob", address: "bob@example.com" } }],
          bodyPreview: "Quarterly review",
        }),
    );
    const result = ok(outcome);
    expect(result.title).toBe("Review");
    expect(result.text).toContain("Room 2");
    expect(result.text).toContain("Attendees: Bob <bob@example.com>");
    expect(result.text).toContain("Quarterly review");
    expect(urls[0]).toContain("/me/events/evt-1");
  });

  it("lists OneDrive files", async () => {
    const { outcome, urls } = await read("onedrive", "list_files", {}, () =>
      Response.json({
        value: [
          {
            id: "file-1",
            name: "notes.txt",
            file: { mimeType: "text/plain" },
            lastModifiedDateTime: "2026-10-30T12:00:00Z",
            webUrl: "https://example.sharepoint.com/notes.txt",
          },
          { id: "folder-1", name: "Archive", folder: { childCount: 2 } },
        ],
      }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("notes.txt");
    expect(result.text).toContain("Type: text/plain");
    expect(result.text).toContain("Archive");
    expect(result.text).toContain("Type: Folder");
    expect(urls[0]).toContain("/me/drive/root/children?$top=25");
  });

  it("searches OneDrive with a single-quoted query", async () => {
    const { outcome, urls } = await read("onedrive", "list_files", { query: "annual report" }, () =>
      Response.json({ value: [{ id: "file-2", name: "annual report.docx" }] }),
    );
    ok(outcome);
    expect(urls[0]).toContain("/me/drive/search(q='annual%20report')");
  });

  it("reads OneDrive text content and keeps binary files as metadata", async () => {
    const textItem = await read("onedrive", "get_item", { itemId: "item-1" }, (url) =>
      url.endsWith("/content")
        ? new Response("Notes body", { headers: { "content-type": "text/plain" } })
        : Response.json({
            id: "item-1",
            name: "notes.txt",
            file: { mimeType: "text/plain" },
            size: 10,
          }),
    );
    const textResult = ok(textItem.outcome);
    expect(textResult.text).toContain("Notes body");
    expect(textItem.urls).toHaveLength(2);
    expect(textItem.urls[1]).toContain("/me/drive/items/item-1/content");

    const binaryItem = await read("onedrive", "get_item", { itemId: "item-2" }, () =>
      Response.json({
        id: "item-2",
        name: "photo.png",
        file: { mimeType: "image/png" },
        size: 2048,
      }),
    );
    const binaryResult = ok(binaryItem.outcome);
    expect(binaryResult.text).toContain("Metadata only");
    expect(binaryResult.text).toContain("image/png");
    expect(binaryItem.urls).toHaveLength(1);
  });

  it("lists Microsoft To Do lists", async () => {
    const { outcome, urls } = await read("microsoft-todo", "list_task_lists", {}, () =>
      Response.json({
        value: [{ id: "list-1", displayName: "Tasks", wellknownListName: "defaultList" }],
      }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Tasks");
    expect(result.text).toContain("Kind: defaultList");
    expect(urls[0]).toContain("/me/todo/lists");
  });

  it("lists tasks and can exclude completed work", async () => {
    const { outcome, urls } = await read(
      "microsoft-todo",
      "list_tasks",
      { listId: "list-1", includeCompleted: false },
      () =>
        Response.json({
          value: [
            { title: "Open task", status: "notStarted", importance: "high" },
            { title: "Finished task", status: "completed", importance: "normal" },
          ],
        }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Open task");
    expect(result.text).not.toContain("Finished task");
    expect(urls[0]).toContain("/me/todo/lists/list-1/tasks");
  });

  it("lists OneNote notebooks", async () => {
    const { outcome, urls } = await read("onenote", "list_notebooks", {}, () =>
      Response.json({
        value: [
          { id: "book-1", displayName: "Work", lastModifiedDateTime: "2026-10-30T12:00:00Z" },
        ],
      }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Work");
    expect(urls[0]).toContain("/me/onenote/notebooks");
  });

  it("lists OneNote pages for a section", async () => {
    const { outcome, urls } = await read("onenote", "list_pages", { sectionId: "section-1" }, () =>
      Response.json({ value: [{ id: "page-1", title: "Daily note" }] }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Daily note");
    expect(urls[0]).toContain("/me/onenote/sections/section-1/pages");
  });

  it("reads a OneNote page as text", async () => {
    const { outcome, urls } = await read(
      "onenote",
      "get_page",
      { pageId: "page-1" },
      () =>
        new Response(
          "<html><head><title>Daily note</title></head><body><p>First line</p><p>Second line</p></body></html>",
          { headers: { "content-type": "text/html" } },
        ),
    );
    const result = ok(outcome);
    expect(result.title).toBe("Daily note");
    expect(result.text).toContain("First line");
    expect(result.text).toContain("Second line");
    expect(result.text).not.toContain("<p>");
    expect(urls[0]).toContain("/me/onenote/pages/page-1/content");
  });

  it("searches SharePoint sites", async () => {
    const { outcome, urls } = await read("sharepoint", "search_sites", { query: "finance" }, () =>
      Response.json({
        value: [{ id: "site-1", displayName: "Finance", name: "finance", webUrl: "https://x" }],
      }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Finance");
    expect(urls[0]).toContain("/sites?search=finance");
  });

  it("lists SharePoint list items with fields", async () => {
    const { outcome, urls } = await read(
      "sharepoint",
      "list_items",
      { siteId: "site-1", listId: "list-1" },
      () =>
        Response.json({
          value: [{ id: "1", fields: { Title: "Budget", Amount: 100 } }],
        }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Budget");
    expect(result.text).toContain("Amount: 100");
    expect(urls[0]).toContain("/sites/site-1/lists/list-1/items?expand=fields&$top=25");
  });

  it("searches Outlook contacts", async () => {
    const { outcome, urls } = await read(
      "microsoft-contacts",
      "search_contacts",
      { query: "ada" },
      () =>
        Response.json({
          value: [
            {
              displayName: "Ada Lovelace",
              emailAddresses: [{ address: "ada@example.com" }],
              phoneNumbers: [{ number: "+1 555 0100" }],
            },
          ],
        }),
    );
    const result = ok(outcome);
    expect(result.text).toContain("Ada Lovelace");
    expect(result.text).toContain("Email: ada@example.com");
    expect(result.text).toContain("Phone: +1 555 0100");
    expect(urls[0]).toContain("/me/contacts?$search=%22ada%22");
    expect(urls[0]).toContain("$top=25");
  });

  it("reads one Outlook contact", async () => {
    const { outcome, urls } = await read(
      "microsoft-contacts",
      "get_contact",
      { contactId: "c-1" },
      () =>
        Response.json({
          displayName: "Ada Lovelace",
          emailAddresses: [{ address: "ada@example.com" }],
          phoneNumbers: [{ number: "+1 555 0100" }],
        }),
    );
    const result = ok(outcome);
    expect(result.title).toBe("Ada Lovelace");
    expect(urls[0]).toContain("/me/contacts/c-1");
  });

  it("maps a 401 response to needs_reauth", async () => {
    const { outcome } = await read(
      "outlook",
      "search_mail",
      { query: "anything" },
      () => new Response("unauthorized", { status: 401 }),
    );
    expect(outcome).toEqual({
      status: "error",
      code: "needs_reauth",
      message: "Sign in again on this computer.",
    });
  });

  it("rejects invalid parameters before any request", async () => {
    const cases: Array<{ providerId: string; operation: string; params: unknown }> = [
      { providerId: "outlook", operation: "search_mail", params: { query: "" } },
      { providerId: "outlook", operation: "search_mail", params: { query: "x", unexpected: true } },
      { providerId: "outlook", operation: "search_mail", params: { query: "x", maxResults: 100 } },
      {
        providerId: "microsoft-calendar",
        operation: "list_events",
        params: { startDateTime: "yesterday", endDateTime: "tomorrow" },
      },
      { providerId: "microsoft-todo", operation: "list_tasks", params: { listId: "" } },
    ];
    for (const testCase of cases) {
      const { outcome, urls } = await read(
        testCase.providerId,
        testCase.operation,
        testCase.params,
        () => Response.json({ value: [] }),
      );
      expect(outcome).toMatchObject({ status: "error", code: "invalid_input" });
      expect(urls).toEqual([]);
    }
  });

  it("returns unsupported_operation for an unknown operation or provider", async () => {
    const unknownOperation = await read("outlook", "list_events", {}, () =>
      Response.json({ value: [] }),
    );
    expect(unknownOperation.outcome.status).toBe("error");
    if (unknownOperation.outcome.status === "error") {
      expect(unknownOperation.outcome.code).toBe("unsupported_operation");
    }

    const unknownProvider = await read("dropbox", "search_mail", { query: "x" }, () =>
      Response.json({ value: [] }),
    );
    expect(unknownProvider.outcome.status).toBe("error");
    if (unknownProvider.outcome.status === "error") {
      expect(unknownProvider.outcome.code).toBe("unsupported_operation");
    }
  });

  it("maps an unexpected response shape to failed", async () => {
    const { outcome } = await read("outlook", "search_mail", { query: "x" }, () =>
      Response.json({ items: [] }),
    );
    expect(outcome.status).toBe("error");
    if (outcome.status === "error") expect(outcome.code).toBe("failed");
  });

  it("caps rendered lists at CONTENT_MAX_ITEMS", async () => {
    const messagesFixture = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) =>
      message(index + 1),
    );
    const mail = await read("outlook", "search_mail", { query: "all" }, () =>
      Response.json({ value: messagesFixture }),
    );
    const mailResult = ok(mail.outcome);
    expect(mail.urls[0]).toContain(`$top=${CONTENT_MAX_ITEMS}`);
    expect(mailResult.text).toContain(`Subject ${CONTENT_MAX_ITEMS}`);
    expect(mailResult.text).not.toContain(`Subject ${CONTENT_MAX_ITEMS + 1}`);

    const listsFixture = Array.from({ length: CONTENT_MAX_ITEMS + 5 }, (_, index) => ({
      id: `list-${index + 1}`,
      displayName: `List ${index + 1}`,
    }));
    const lists = await read("microsoft-todo", "list_task_lists", {}, () =>
      Response.json({ value: listsFixture }),
    );
    const listsResult = ok(lists.outcome);
    expect(listsResult.text).toContain(`List ${CONTENT_MAX_ITEMS}`);
    expect(listsResult.text).not.toContain(`List ${CONTENT_MAX_ITEMS + 1}`);
  });
});

describe("Microsoft list output can be followed up", () => {
  const cases: Array<[string, string, unknown, Record<string, unknown>, string]> = [
    ["outlook", "search_mail", { query: "x" }, { id: "mail-1" }, "Id: mail-1"],
    [
      "microsoft-calendar",
      "list_events",
      { startDateTime: "2026-11-01T00:00:00Z", endDateTime: "2026-11-02T00:00:00Z" },
      { id: "evt-1" },
      "Id: evt-1",
    ],
    ["microsoft-contacts", "search_contacts", { query: "x" }, { id: "person-1" }, "Id: person-1"],
    ["onedrive", "list_files", {}, { id: "item-1" }, "Id: item-1"],
    ["microsoft-todo", "list_task_lists", {}, { id: "todo-1" }, "Id: todo-1"],
    ["onenote", "list_notebooks", {}, { id: "book-1" }, "Id: book-1"],
    [
      "onenote",
      "list_pages",
      {},
      { id: "page-1", parentSection: { id: "section-1", displayName: "Inbox" } },
      "Section id: section-1",
    ],
    ["sharepoint", "search_sites", { query: "x" }, { id: "site-1" }, "Id: site-1"],
    ["sharepoint", "list_lists", { siteId: "site-1" }, { id: "list-1" }, "Id: list-1"],
  ];

  it.each(cases)("%s %s returns its IDs", async (providerId, operation, params, item, line) => {
    const { outcome, methods } = await read(providerId, operation, params, () =>
      Response.json({ value: [item] }),
    );
    expect(ok(outcome).text).toContain(line);
    expect(methods).toEqual(["GET"]);
  });

  it("lists the newest inbox mail without a query, newest first and bounded", async () => {
    const { outcome, urls } = await read("outlook", "list_recent_mail", {}, () =>
      Response.json({ value: [{ ...message(1), id: "mail-1" }] }),
    );
    expect(ok(outcome).text).toContain("Id: mail-1");
    expect(urls[0]).toContain("/me/mailFolders/inbox/messages?");
    expect(urls[0]).toContain("$orderby=receivedDateTime%20desc");
    expect(urls[0]).toContain("$top=10&$select=id,");

    const over = await read(
      "outlook",
      "list_recent_mail",
      { maxResults: CONTENT_MAX_ITEMS + 1 },
      () => Response.json({ value: [] }),
    );
    expect(over.outcome).toMatchObject({ status: "error", code: "invalid_input" });
    expect(over.urls).toEqual([]);
  });
});
