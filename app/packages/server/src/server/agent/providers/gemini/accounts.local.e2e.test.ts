import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, realpath } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { geminiHomeKey, transferGeminiHistory } from "./accounts.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

// Explicit pinned native reader/writer qualification. No authentication or inference.
const core = process.env.AMBLE_GEMINI_FIXTURE_CORE;
test.skipIf(!core)(
  "Gemini's native reader/writer retains context after account transfer and reopen",
  async () => {
    const root = await realpath(await createTempDir("amble-gemini-native-", { cleanup: "manual" }));
    try {
      const cwd = path.join(root, "project"),
        source = path.join(root, "source"),
        selected = path.join(root, "selected");
      await Promise.all([mkdir(cwd), mkdir(source), mkdir(selected)]);
      const sourceId = randomUUID(),
        targetId = randomUUID();
      const execute = promisify(execFile);
      const native = async (
        home: string,
        sessionId: string,
        mode: "create" | "load",
        message?: string,
      ) => {
        const script = `
        const {Storage, ChatRecordingService, loadConversationRecord} = await import(process.argv[1]);
        const fs = await import('node:fs/promises');
        const path = await import('node:path');
        const cwd = process.argv[2], id = process.argv[3], mode = process.argv[4], text = process.argv[5];
        const storage = new Storage(cwd, id); await storage.initialize();
        const recorder = new ChatRecordingService({config:{storage,getProjectRoot:()=>cwd},promptId:id});
        const chats = path.join(storage.getProjectTempDir(),'chats');
        if (mode === 'create') { await recorder.initialize(undefined,'main'); if(text) recorder.recordMessage({type:'user',content:[{text}]}); }
        const files = (await fs.readdir(chats)).filter(name=>name.endsWith('-'+id.slice(0,8)+'.jsonl'));
        if(files.length!==1) throw new Error('Native session identity missing');
        const filePath = path.join(chats,files[0]);
        const conversation = await loadConversationRecord(filePath);
        if(mode==='load') { await recorder.initialize({conversation,filePath}); if(text) recorder.recordMessage({type:'user',content:[{text}]}); }
        const updated = await loadConversationRecord(filePath);
        console.log(JSON.stringify({sessionId:updated.sessionId,messages:updated.messages}));
      `;
        const result = await execute(
          process.execPath,
          [
            "--input-type=module",
            "-e",
            script,
            pathToFileURL(core!).href,
            cwd,
            sessionId,
            mode,
            message ?? "",
          ],
          {
            cwd,
            env: {
              PATH: process.env.PATH,
              HOME: home,
              GEMINI_CLI_HOME: home,
              GEMINI_TELEMETRY_ENABLED: "false",
            },
            timeout: 30_000,
          },
        );
        return JSON.parse(result.stdout.trim().split("\n").at(-1)!);
      };
      await native(source, sourceId, "create", "Exact earlier requirements and completed work.");
      await native(selected, targetId, "create");
      await transferGeminiHistory({
        knownHomes: [source, selected],
        sourceKey: geminiHomeKey(source),
        sourceId,
        selectedHome: selected,
        targetId,
        cwd,
      });
      const loaded = await native(selected, targetId, "load", "Continue with the next task.");
      expect(loaded.sessionId).toBe(targetId);
      expect(JSON.stringify(loaded.messages)).toContain(
        "Exact earlier requirements and completed work.",
      );
      expect(JSON.stringify((await native(selected, targetId, "load")).messages)).toContain(
        "Continue with the next task.",
      );
      expect(JSON.stringify((await native(source, sourceId, "load")).messages)).not.toContain(
        "Continue with the next task.",
      );
    } finally {
      await removeTempDir(root);
    }
  },
  90_000,
);
