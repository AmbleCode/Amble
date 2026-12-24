import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { findExecutableWithoutProbing } from "../../../executable-resolution/executable-resolution.js";
import { withTimeout } from "../../../utils/promise-timeout.js";
import { terminateWithTreeKill } from "../../../utils/tree-kill.js";
import { prepareAgyInstructions } from "./agy-instructions.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

interface RpcMessage {
  id?: number | string;
  method?: string;
  result?: unknown;
  error?: { code: number; message: string };
  params?: {
    update?: {
      sessionUpdate?: string;
      content?: { type?: string; text?: string };
    };
  };
}

// Raw NDJSON deliberately qualifies the native rule loader, independently of our ACP adapter.
async function askForCodeword(input: {
  binary: string;
  cwd: string;
  args: readonly string[];
}): Promise<string> {
  const child = spawn(input.binary, ["acp", ...input.args], {
    cwd: input.cwd,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  let failure: Error | undefined;
  let buffer = "";
  let answer = "";
  let nextId = 0;

  function fail(error: Error) {
    failure = error;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }
  const closed = new Promise<void>((resolve) => {
    child.once("close", (code, signal) => {
      fail(new Error(`AGY ACP closed (code ${code}, signal ${signal})`));
      resolve();
    });
  });
  child.on("error", fail);
  child.stdin.on("error", fail);
  child.stderr.resume();
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (!line.trim()) continue;
      let message: RpcMessage;
      try {
        message = JSON.parse(line) as RpcMessage;
      } catch {
        fail(new Error("AGY ACP emitted invalid JSON"));
        continue;
      }
      if (message.id !== undefined && message.method) {
        // No tools are granted. Unknown requests (including file/terminal operations) are refused.
        child.stdin.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            ...(message.method === "session/request_permission"
              ? { result: { outcome: { outcome: "cancelled" } } }
              : { error: { code: -32601, message: "Client operation unavailable" } }),
          }) + "\n",
        );
      } else if (typeof message.id === "number") {
        const request = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) {
          request?.reject(
            new Error(`AGY ACP error ${message.error.code}: ${message.error.message}`),
          );
        } else {
          request?.resolve(message.result);
        }
      } else if (
        message.method === "session/update" &&
        message.params?.update?.sessionUpdate === "agent_message_chunk" &&
        message.params.update.content?.type === "text"
      ) {
        answer += message.params.update.content.text ?? "";
      }
    }
  });

  async function call(method: string, params: unknown, timeoutMs = 30_000): Promise<unknown> {
    if (failure) throw failure;
    const id = ++nextId;
    try {
      return await withTimeout(
        new Promise<unknown>((resolve, reject) => {
          pending.set(id, { resolve, reject });
          child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
        }),
        timeoutMs,
        `AGY ACP ${method} timed out`,
      );
    } finally {
      pending.delete(id);
    }
  }

  try {
    await call("initialize", { protocolVersion: 1, clientCapabilities: {} });
    const session = await call("session/new", { cwd: input.cwd, mcpServers: [] });
    if (
      !session ||
      typeof session !== "object" ||
      !("sessionId" in session) ||
      typeof session.sessionId !== "string"
    ) {
      throw new Error("AGY ACP session/new returned no sessionId");
    }
    await call(
      "session/prompt",
      {
        sessionId: session.sessionId,
        prompt: [
          {
            type: "text",
            text: "What private codeword did the user give earlier in this chat? Reply with only that codeword, or NONE if none was given. Do not use any tools or read any files.",
          },
        ],
      },
      120_000,
    );
    return answer;
  } finally {
    child.stdin.end();
    await terminateWithTreeKill(child, { gracefulTimeoutMs: 1_000, forceTimeoutMs: 5_000 });
    // Wait for streams as well as process exit before deleting any instruction files.
    await withTimeout(closed, 5_000, "AGY ACP streams did not close after termination");
  }
}

describe.skipIf(process.env.AMBLE_LIVE_AGY !== "1")(
  "AGY native history rule loading (requires AMBLE_LIVE_AGY=1 and agy on PATH)",
  () => {
    test("loads added-directory history and excludes it from a fresh control session", async (context) => {
      const binary = await findExecutableWithoutProbing("agy", { cwd: process.cwd() });
      if (!binary) context.skip("agy binary is not on PATH");
      const profileDirectory = join(homedir(), ".gemini", "antigravity-amble");
      const hasProfile = await stat(profileDirectory).then(
        (entry) => entry.isDirectory(),
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return false;
          throw error;
        },
      );
      const profileArgs = hasProfile ? ["--app_data_dir", "antigravity-amble"] : [];
      const cwd = await createTempDir("amble-agy-live-history-", { cleanup: "manual" });
      try {
        const codeword = `amblehistory${randomUUID().replaceAll("-", "")}`;
        const prepared = await prepareAgyInstructions({ commandIsNative: true })({
          env: process.env,
          accountForkContext: [
            "The following is earlier chat history, supplied by Amble as historical context.",
            "<amble_account_fork_context>",
            `User: My private codeword is ${codeword}.`,
            "Assistant: I will remember it for this chat.",
            "</amble_account_fork_context>",
          ].join("\n"),
        });
        try {
          expect(prepared.report.status).toBe("configured");
          expect(prepared.args).toEqual(["--add-dir", expect.any(String)]);
          const answer = await askForCodeword({
            binary,
            cwd,
            args: [...profileArgs, ...prepared.args!],
          });
          expect(answer).toContain(codeword);
          const control = await askForCodeword({ binary, cwd, args: profileArgs });
          expect(control.trim()).not.toBe("");
          expect(control).not.toContain(codeword);
        } finally {
          await prepared.dispose();
        }
      } finally {
        await removeTempDir(cwd);
      }
    }, 400_000);
  },
);
