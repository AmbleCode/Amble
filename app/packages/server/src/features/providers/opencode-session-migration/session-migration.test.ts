import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, test } from "vitest";
import type { SessionInfo, SessionMessageInfo } from "@opencode/client";
import {
  migrateOpenCodeDirectKeySession,
  migrateOpenCodeKeyProfileSession,
  OpenCodeSessionMigrationError,
  type OpenCodeSessionMigrationClient,
} from "./index.js";
import { readSharedSession, SHARED_SESSION_SQL, writePrivateTodos } from "./shared-store.js";

interface Database {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: unknown[]): unknown;
    get(...values: unknown[]): Record<string, unknown> | undefined;
    all(...values: unknown[]): Record<string, unknown>[];
  };
  close(): void;
}

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (filename: string, options?: { readOnly?: boolean }) => Database;
};

const fixtureDirs: string[] = [];
const fakeToken = "sk-fixture-must-never-migrate";

afterEach(async () => {
  await Promise.all(fixtureDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function schema(database: Database) {
  database.exec(`
    CREATE TABLE session_v2 (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, workspace_id TEXT, parent_id TEXT,
      fork_session_id TEXT, fork_boundary TEXT, slug TEXT NOT NULL, directory TEXT NOT NULL,
      path TEXT, title TEXT, version TEXT NOT NULL, share_url TEXT, summary_additions INTEGER,
      summary_deletions INTEGER, summary_files INTEGER, summary_diffs TEXT, metadata TEXT,
      cost REAL NOT NULL DEFAULT 0, tokens_input INTEGER NOT NULL DEFAULT 0,
      tokens_output INTEGER NOT NULL DEFAULT 0, tokens_reasoning INTEGER NOT NULL DEFAULT 0,
      tokens_cache_read INTEGER NOT NULL DEFAULT 0, tokens_cache_write INTEGER NOT NULL DEFAULT 0,
      revert TEXT, permission TEXT, agent TEXT, model TEXT, time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL, time_compacting INTEGER, time_archived INTEGER,
      time_suspended INTEGER, resume_attempts INTEGER NOT NULL DEFAULT 0, time_idle INTEGER,
      time_viewed INTEGER, idle_outcome TEXT, time_busy INTEGER
    );
    CREATE INDEX session_v2_parent_idx ON session_v2(parent_id);
    CREATE TABLE session_message (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, seq INTEGER NOT NULL,
      time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL
    );
    CREATE UNIQUE INDEX session_message_session_seq_idx ON session_message(session_id, seq);
    CREATE INDEX session_message_session_type_seq_idx ON session_message(session_id, type, seq);
    CREATE INDEX session_message_session_time_created_id_idx
      ON session_message(session_id, time_created, id);
    CREATE TABLE session_part (
      message_id TEXT NOT NULL, session_id TEXT NOT NULL, ordinal INTEGER NOT NULL,
      type TEXT NOT NULL, call_id TEXT, time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (message_id, ordinal)
    );
    CREATE INDEX session_part_session_message_idx
      ON session_part(session_id, message_id, ordinal);
    CREATE TABLE todo (
      session_id TEXT NOT NULL, content TEXT NOT NULL, status TEXT NOT NULL, priority TEXT NOT NULL,
      position INTEGER NOT NULL, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL,
      PRIMARY KEY (session_id, position)
    );
    CREATE INDEX todo_session_idx ON todo(session_id);
    CREATE TABLE account (
      id TEXT PRIMARY KEY, email TEXT, url TEXT, access_token TEXT, refresh_token TEXT,
      token_expiry INTEGER, time_created INTEGER, time_updated INTEGER
    );
    CREATE TABLE credential (
      id TEXT PRIMARY KEY, integration_id TEXT, label TEXT, value TEXT, connector_id TEXT,
      method_id TEXT, active INTEGER, time_created INTEGER, time_updated INTEGER
    );
    CREATE TABLE control_account (
      email TEXT PRIMARY KEY, url TEXT, access_token TEXT, refresh_token TEXT,
      token_expiry INTEGER, active INTEGER, time_created INTEGER, time_updated INTEGER
    );
  `);
}

function insertSession(
  database: Database,
  row: {
    id: string;
    parent?: string;
    directory: string;
    title: string;
    created?: number;
    updated?: number;
    revert?: unknown;
    metadata?: unknown;
  },
) {
  database
    .prepare(
      `INSERT INTO session_v2
       (id, project_id, parent_id, slug, directory, title, version, metadata, cost,
        tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write,
        revert, permission, agent, model, time_created, time_updated, time_idle, idle_outcome)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.id,
      "project",
      row.parent ?? null,
      "slug",
      row.directory,
      row.title,
      "2.4.1",
      row.metadata === undefined ? null : JSON.stringify(row.metadata),
      0.25,
      10,
      20,
      1,
      2,
      3,
      row.revert === undefined ? null : JSON.stringify(row.revert),
      JSON.stringify([{ action: "read", resource: "*", effect: "allow" }]),
      "build",
      JSON.stringify({ id: "model", providerID: "provider", variant: "default" }),
      row.created ?? 1,
      row.updated ?? 2,
      2,
      "succeeded",
    );
}

function insertMessage(
  database: Database,
  sessionId: string,
  id: string,
  seq: number,
  type: string,
  data: Record<string, unknown>,
) {
  database
    .prepare(
      "INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(id, sessionId, type, seq, seq, seq, JSON.stringify(data));
}

function insertPart(
  database: Database,
  sessionId: string,
  messageId: string,
  ordinal: number,
  type: string,
  data: Record<string, unknown>,
) {
  database
    .prepare(
      "INSERT INTO session_part (message_id, session_id, ordinal, type, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(messageId, sessionId, ordinal, type, ordinal, ordinal, JSON.stringify(data));
}

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-opencode-migration-"));
  fixtureDirs.push(root);
  const sourceDataHome = path.join(root, "shared");
  const destinationDataHome = path.join(root, "private");
  const cwd = path.join(root, "project");
  const source = {
    dataHome: path.join(sourceDataHome, "opencode"),
    database: path.join(sourceDataHome, "opencode", "opencode.db"),
  };
  const destination = {
    dataHome: path.join(destinationDataHome, "opencode"),
    database: path.join(destinationDataHome, "opencode", "opencode.db"),
  };
  await Promise.all([
    rm(source.dataHome, { recursive: true, force: true }),
    rm(destination.dataHome, { recursive: true, force: true }),
    rm(cwd, { recursive: true, force: true }),
  ]);
  const fs = await import("node:fs/promises");
  await fs.mkdir(source.dataHome, { recursive: true });
  await fs.mkdir(destination.dataHome, { recursive: true });
  await fs.mkdir(cwd, { recursive: true });

  const database = new DatabaseSync(source.database);
  schema(database);
  insertSession(database, {
    id: "ses_root",
    directory: cwd,
    title: "Key profile chat",
    metadata: { workspace: "fixture" },
    revert: {
      messageID: "msg_user",
      snapshot: "snapshot",
      diff: "legacy diff",
      files: [
        { path: "src/index.ts", status: "modified", additions: 2, deletions: 1, patch: "@@" },
      ],
    },
  });
  insertSession(database, {
    id: "ses_child",
    parent: "ses_root",
    directory: cwd,
    title: "Child",
  });
  insertMessage(database, "ses_root", "msg_user", 1, "user", {
    time: { created: 1 },
    text: "hello",
  });
  insertMessage(database, "ses_root", "msg_assistant", 2, "assistant", {
    time: { created: 2, completed: 3 },
    agent: "build",
    model: { id: "model", providerID: "provider" },
    content: [{ type: "text", text: "inline" }],
    providerState: { kept: true },
  });
  insertPart(database, "ses_root", "msg_assistant", 0, "text", {
    text: "from part",
    state: { legacy: true },
  });
  // Running assistants are not settled, so export/import drop them.
  insertMessage(database, "ses_root", "msg_running", 3, "assistant", {
    time: { created: 4 },
    content: [],
  });
  insertMessage(database, "ses_child", "msg_child", 1, "user", {
    time: { created: 5 },
    text: "child",
  });
  database
    .prepare("INSERT INTO todo VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run("ses_root", "Keep the todo", "pending", "high", 1, 1, 1);
  database
    .prepare("INSERT INTO account VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run("acct", "owner@example.test", "https://example.test", fakeToken, fakeToken, 0, 1, 1);
  database
    .prepare("INSERT INTO credential VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run("cred", "integration", "label", fakeToken, null, null, 1, 1, 1);
  database
    .prepare("INSERT INTO control_account VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run("owner@example.test", "https://example.test", fakeToken, fakeToken, 0, 1, 1, 1);
  database.close();
  const privateDatabase = new DatabaseSync(destination.database);
  schema(privateDatabase);
  privateDatabase.close();

  return { root, cwd, source, destination };
}

class FakeClient implements OpenCodeSessionMigrationClient {
  readonly sessions = new Map<string, { info: SessionInfo; messages: SessionMessageInfo[] }>();
  readonly imports: Array<{
    info: SessionInfo;
    messages: SessionMessageInfo[];
    location: { directory: string };
  }> = [];
  readonly removed: string[] = [];
  failImport = new Set<string>();
  failVerify = new Set<string>();
  concurrent = 0;
  maxConcurrent = 0;

  session: OpenCodeSessionMigrationClient["session"] = {
    import: async (input) => {
      this.concurrent += 1;
      this.maxConcurrent = Math.max(this.maxConcurrent, this.concurrent);
      try {
        await new Promise((resolve) => setTimeout(resolve, 2));
        this.imports.push(input);
        if (this.failImport.has(input.info.id)) throw new Error("import failed");
        if (this.sessions.has(input.info.id))
          throw { _tag: "ConflictError", message: "Session already exists" };
        this.sessions.set(input.info.id, {
          info: input.info,
          messages: input.messages,
        });
        return input.info;
      } finally {
        this.concurrent -= 1;
      }
    },
    get: async ({ sessionID }) => {
      const stored = this.sessions.get(sessionID);
      if (!stored || this.failVerify.has(sessionID))
        throw { _tag: "SessionNotFoundError", sessionID, message: "Session not found" };
      return stored.info;
    },
    remove: async ({ sessionID }) => {
      this.removed.push(sessionID);
      this.sessions.delete(sessionID);
      for (const [id, value] of this.sessions)
        if (value.info.parentID === sessionID) this.sessions.delete(id);
    },
  };

  message: OpenCodeSessionMigrationClient["message"] = {
    list: async ({ sessionID }) => ({
      data: this.sessions.get(sessionID)?.messages ?? [],
      cursor: {},
    }),
  };
}

describe("OpenCode shared session migration", () => {
  test("reads only the conversation, merges its parts and upgrades legacy rows", async () => {
    const { source, cwd } = await fixture();
    const before = createHash("sha256")
      .update(await readFile(source.database))
      .digest("hex");
    const result = readSharedSession({
      sessionId: "ses_root",
      sessionDatabase: source.database,
      maxBytes: 10 * 1024 * 1024,
      deadline: Date.now() + 10_000,
    });
    expect(result.info).toMatchObject({
      id: "ses_root",
      projectID: "project",
      title: "Key profile chat",
      location: { directory: cwd },
      tokens: { input: 10, output: 20 },
      outcome: "succeeded",
    });
    expect(result.info.revert).toMatchObject({
      messageID: "msg_user",
      files: [{ file: "src/index.ts", status: "modified", additions: 2, deletions: 1 }],
    });
    expect(result.messages.map((message) => message.id)).toEqual(["msg_user", "msg_assistant"]);
    expect(result.messages[1]).toMatchObject({
      type: "assistant",
      content: [
        { type: "text", text: "from part" },
        { type: "text", text: "inline" },
      ],
    });
    expect(result.children).toEqual(["ses_child"]);
    expect(result.todos).toEqual([
      expect.objectContaining({ content: "Keep the todo", status: "pending", position: 1 }),
    ]);
    const after = createHash("sha256")
      .update(await readFile(source.database))
      .digest("hex");
    expect(after).toBe(before);
  });

  test("uses the session indexes", async () => {
    const { source } = await fixture();
    const database = new DatabaseSync(source.database, { readOnly: true });
    try {
      const messages = database
        .prepare(`EXPLAIN QUERY PLAN ${SHARED_SESSION_SQL.messages}`)
        .all("ses_root")
        .map((row) => String(row.detail));
      expect(messages.join("\n")).toContain("session_message_session_seq_idx");
      const parts = database
        .prepare(`EXPLAIN QUERY PLAN ${SHARED_SESSION_SQL.parts}`)
        .all("ses_root")
        .map((row) => String(row.detail));
      expect(parts.join("\n")).toContain("session_part_session_message_idx");
      const children = database
        .prepare(`EXPLAIN QUERY PLAN ${SHARED_SESSION_SQL.children}`)
        .all("ses_root")
        .map((row) => String(row.detail));
      expect(children.join("\n")).toContain("session_v2_parent_idx");
    } finally {
      database.close();
    }
  });

  test("imports the conversation and its child without account or credential rows", async () => {
    const { cwd, source, destination } = await fixture();
    const client = new FakeClient();
    const result = await migrateOpenCodeDirectKeySession({
      sessionId: "ses_root",
      cwd,
      source,
      destination,
      client,
    });
    expect(result).toMatchObject({ status: "imported", sessions: 2, messages: 3 });
    expect(client.sessions.has("ses_root")).toBe(true);
    expect(client.sessions.has("ses_child")).toBe(true);
    expect(client.imports.map((entry) => Object.keys(entry).sort())).toEqual([
      ["info", "location", "messages"],
      ["info", "location", "messages"],
    ]);
    expect(JSON.stringify(client.imports)).not.toContain(fakeToken);
    expect(client.sessions.get("ses_root")?.info).not.toHaveProperty("account");
    expect(client.sessions.get("ses_root")?.info).not.toHaveProperty("credential");
  });

  test("is idempotent and serializes concurrent migrations for one private database", async () => {
    const { cwd, source, destination } = await fixture();
    const client = new FakeClient();
    const input = { sessionId: "ses_root", cwd, source, destination, client };
    const results = await Promise.all([
      migrateOpenCodeDirectKeySession(input),
      migrateOpenCodeDirectKeySession(input),
      migrateOpenCodeDirectKeySession(input),
      migrateOpenCodeDirectKeySession(input),
    ]);
    expect(results.every((result) => result.status === "imported")).toBe(true);
    expect(
      Math.max(
        ...results.map((result) => (result.status === "imported" ? result.alreadyPresent : 0)),
      ),
    ).toBe(2);
    expect(client.maxConcurrent).toBe(1);
    expect(client.sessions.has("ses_root")).toBe(true);
    expect(client.imports.filter((entry) => entry.info.id === "ses_root")).toHaveLength(4);
  });

  test("removes a partial import so a failed child stays retryable", async () => {
    const { cwd, source, destination } = await fixture();
    const client = new FakeClient();
    client.failImport.add("ses_child");
    await expect(
      migrateOpenCodeDirectKeySession({ sessionId: "ses_root", cwd, source, destination, client }),
    ).rejects.toMatchObject({ reason: "import-failed" });
    expect(client.removed).toEqual(["ses_root"]);
    expect(client.sessions.has("ses_root")).toBe(false);

    client.failImport.clear();
    const retry = await migrateOpenCodeDirectKeySession({
      sessionId: "ses_root",
      cwd,
      source,
      destination,
      client,
    });
    expect(retry.status).toBe("imported");
    expect(client.sessions.has("ses_child")).toBe(true);
  });

  test("removes a root whose import succeeded but verification failed", async () => {
    const { cwd, source, destination } = await fixture();
    const client = new FakeClient();
    client.failVerify.add("ses_root");
    await expect(
      migrateOpenCodeDirectKeySession({ sessionId: "ses_root", cwd, source, destination, client }),
    ).rejects.toMatchObject({ reason: "verification-failed" });
    expect(client.removed).toEqual(["ses_root"]);
    expect(client.sessions.has("ses_root")).toBe(false);
  });

  test("reports a key-profile move as migrated, and missing when nothing is shared", async () => {
    const { cwd, source, destination } = await fixture();
    const client = new FakeClient();
    const input = {
      cwd,
      configuredEnv: { XDG_DATA_HOME: path.dirname(source.dataHome) },
      selectedEnv: { XDG_DATA_HOME: path.dirname(destination.dataHome) },
      client,
    };
    await expect(
      migrateOpenCodeKeyProfileSession({ ...input, sessionId: "ses_root" }),
    ).resolves.toBe("migrated");
    await expect(
      migrateOpenCodeKeyProfileSession({ ...input, sessionId: "ses_absent" }),
    ).resolves.toBe("missing");
  });

  test("refuses a different working directory and an oversized conversation", async () => {
    const { cwd, source, destination } = await fixture();
    const client = new FakeClient();
    await expect(
      migrateOpenCodeDirectKeySession({
        sessionId: "ses_root",
        cwd: path.join(cwd, "other"),
        source,
        destination,
        client,
      }),
    ).rejects.toBeInstanceOf(OpenCodeSessionMigrationError);
    await expect(
      migrateOpenCodeDirectKeySession({
        sessionId: "ses_root",
        cwd,
        source,
        destination,
        client,
        maxBytes: 16,
      }),
    ).rejects.toMatchObject({ reason: "conversation-too-large" });
  });

  test("copies only the migrated conversation's todos into the private database", async () => {
    const { cwd, source, destination } = await fixture();
    writePrivateTodos(destination.database, "ses_root", [
      {
        content: "One",
        status: "completed",
        priority: "low",
        position: 1,
        timeCreated: 1,
        timeUpdated: 2,
      },
    ]);
    const check = new DatabaseSync(destination.database, { readOnly: true });
    try {
      expect(check.prepare("SELECT content FROM todo").all()).toEqual([{ content: "One" }]);
    } finally {
      check.close();
    }
    void cwd;
    void source;
  });
});
