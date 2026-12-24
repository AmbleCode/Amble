// Offline protocol probe. Synthetic tool output is confined to its temporary profile.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const codex = process.argv[2];
if (!codex) throw new Error("Pass an installed Codex binary path");
const simulateSkills = process.argv.includes("--simulate-skills");
const ownerSource = process.argv.includes("--owner-source");
const sourceControls = ownerSource
  ? await import("../../../../server/agent/providers/codex/index.js")
  : null;
const root = await mkdtemp(join(tmpdir(), "amble-codex-tool-probe-"));
let child;
let server;
let timer;
let aborted = false;
let childLaunchFailed = false;
try {
  const home = join(root, "home");
  const cwd = join(root, "scratch");
  const appData = join(root, "appdata");
  const localAppData = join(root, "localappdata");
  await Promise.all([mkdir(home), mkdir(cwd), mkdir(appData), mkdir(localAppData)]);
  const sentinelSkill = join(home, "skills", "amble_probe_sentinel");
  await mkdir(sentinelSkill, { recursive: true });
  await writeFile(
    join(sentinelSkill, "SKILL.md"),
    "---\nname: amble-probe-sentinel\ndescription: Temporary offline skill marker\n---\nNo user data.\n",
  );
  const modelRequests = [];
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    if (req.url?.endsWith("/responses") && req.method === "POST") {
      const body = JSON.parse(raw);
      modelRequests.push({
        model: body.model,
        sentinelOccurrencesInInput: (
          JSON.stringify(body.input ?? []).match(/amble-probe-sentinel/g) ?? []
        ).length,
        inputItemTypes: (body.input ?? []).map((item) => item.type ?? item.role ?? "unknown"),
        sentinelInToolOutput: JSON.stringify(
          (body.input ?? []).filter((item) => item.type === "function_call_output"),
        ).includes("amble-probe-sentinel"),
        toolOutputPreview: (body.input ?? [])
          .filter((item) => item.type === "function_call_output")
          .map((item) => String(item.output ?? "").slice(0, 500)),
        tools: (body.tools ?? []).map((tool) => ({
          name: tool.name ?? tool.type,
          namespaceTools: (tool.tools ?? []).map((nested) => ({
            name: nested.name,
            required: nested.parameters?.required ?? [],
            properties: Object.keys(nested.parameters?.properties ?? {}),
          })),
        })),
      });
      if (simulateSkills && modelRequests.length === 1) {
        const item = {
          type: "function_call",
          id: "fc_probe",
          call_id: "call_probe",
          namespace: "skills",
          name: "list",
          arguments: JSON.stringify({ authority: { kind: "orchestrator" } }),
          status: "completed",
        };
        const response = {
          id: "resp_probe",
          object: "response",
          created_at: 1,
          status: "completed",
          model: body.model,
          output: [item],
          parallel_tool_calls: false,
          previous_response_id: null,
          tool_choice: "auto",
          tools: body.tools ?? [],
          usage: {
            input_tokens: 1,
            output_tokens: 1,
            total_tokens: 2,
            output_tokens_details: { reasoning_tokens: 0 },
          },
        };
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        for (const event of [
          {
            type: "response.created",
            response: { ...response, status: "in_progress", output: [] },
          },
          { type: "response.output_item.added", output_index: 0, item },
          { type: "response.output_item.done", output_index: 0, item },
          { type: "response.completed", response },
        ])
          res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
        res.end("data: [DONE]\n\n");
        return;
      }
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Offline probe stops before model output" } }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await writeFile(
    join(home, "config.toml"),
    `model = "gpt-5.1"\nmodel_provider = "amble_probe"\nweb_search = "disabled"\n[model_providers.amble_probe]\nname = "Amble offline probe"\nbase_url = "http://127.0.0.1:${port}/v1"\nenv_key = "AMBLE_PROBE_KEY"\nwire_api = "responses"\nrequest_max_retries = 0\nstream_max_retries = 0\n[features]\napps = false\ngoals = false\nhooks = false\nmemories = false\nmulti_agent = false\npersonality = false\nremote_plugin = false\nshell_tool = false\nskill_mcp_dependency_install = false\nunified_exec = false\n`,
  );
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    WINDIR: process.env.WINDIR,
    TEMP: root,
    TMP: root,
    HOME: home,
    USERPROFILE: home,
    APPDATA: appData,
    LOCALAPPDATA: localAppData,
    CODEX_HOME: home,
    AMBLE_PROBE_KEY: "offline-dummy-key",
  };
  child = spawn(
    codex,
    [
      "app-server",
      "--listen",
      "stdio://",
      ...(sourceControls?.codexRemoteInferenceLaunchArgs() ?? []),
    ],
    {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  const pending = new Map();
  let nextId = 1;
  const events = [];
  let appServerExited = false;
  const resolvePendingOnExit = () => {
    appServerExited = true;
    for (const resolve of pending.values()) resolve({ error: { message: "App-server exited" } });
    pending.clear();
  };
  child.once("exit", resolvePendingOnExit);
  child.once("error", () => {
    childLaunchFailed = true;
    resolvePendingOnExit();
  });
  createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      const message = JSON.parse(line);
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      } else if (message.method) events.push(message.method);
    } catch {
      // Keep output bounded; protocol noise is not evidence.
    }
  });
  child.stderr.resume();
  const rpc = (method, params) =>
    new Promise((resolve) => {
      if (aborted || appServerExited) {
        resolve({ error: { message: "Probe is closed" } });
        return;
      }
      const id = nextId++;
      pending.set(id, resolve);
      child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    });
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Probe timed out")), 12000);
  });
  const run = async () => {
    const initialized = await rpc("initialize", {
      clientInfo: { name: "amble_offline_probe", title: "Amble offline probe", version: "0" },
      capabilities: { experimentalApi: true },
    });
    if (initialized.error) throw new Error(`initialize: ${initialized.error.message}`);
    child.stdin.write(JSON.stringify({ method: "initialized", params: {} }) + "\n");
    const threadParams = {
      model: "gpt-5.1",
      cwd,
      ephemeral: true,
      environments: [],
      dynamicTools: [
        {
          type: "function",
          name: "amble_probe_read",
          description: "Read a bounded Windows project file via Amble",
          inputSchema: {
            type: "object",
            properties: { path: { type: "string" } },
            required: ["path"],
          },
        },
      ],
    };
    if (ownerSource) {
      delete threadParams.dynamicTools;
      sourceControls.applyCodexRemoteInferenceRequest(threadParams);
    }
    const thread = await rpc("thread/start", threadParams);
    if (thread.error) throw new Error(`thread/start: ${thread.error.message}`);
    const threadId = thread.result?.thread?.id;
    if (!threadId) throw new Error("No thread id");
    const turnParams = {
      threadId,
      environments: [],
      input: [{ type: "text", text: "Say hello without calling tools." }],
    };
    if (ownerSource) sourceControls.applyCodexRemoteInferenceRequest(turnParams);
    const turn = await rpc("turn/start", turnParams);
    if (turn.error) throw new Error(`turn/start: ${turn.error.message}`);
    while (modelRequests.length < (simulateSkills ? 2 : 1)) {
      if (aborted || appServerExited) throw new Error("App-server stopped before model request");
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    const skills = await rpc("skills/list", { cwds: [cwd], forceReload: true });
    const skillEntries = skills.result?.data?.flatMap((entry) => entry.skills ?? []) ?? [];
    const toolNames = modelRequests[0].tools.map((tool) => tool.name);
    validateOwnerTools(toolNames);
    return {
      ownerSource,
      userAgent: initialized.result?.userAgent,
      modelRequests,
      additionalToolsVisible: toolNames.filter((name) => name !== "amble_probe_read"),
      sentinelSkillDiscoverable: skillEntries.some(
        (entry) => entry.name === "amble-probe-sentinel",
      ),
      skillsListError: skills.error?.message ?? null,
      events,
      threadIdPresent: true,
    };
  };
  const result = await Promise.race([run(), timeout]);
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  aborted = true;
  let childStopped = true;
  if (child) {
    // A failed probe must not leave its async RPC loop or a child using deleted state.
    // On Windows, signalCode is set when TerminateProcess completes.
    if (!childLaunchFailed && child.exitCode === null && child.signalCode === null) {
      child.kill();
      if (!(await waitForExit(child, 2000))) {
        child.kill("SIGKILL");
        childStopped = await waitForExit(child, 3000);
      }
    }
  }
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve) ?? resolve());
  if (childStopped) {
    await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  } else {
    process.stderr.write(`Codex child did not exit; temporary profile retained at ${root}.\n`);
    child?.unref();
    process.exitCode = 1;
  }
}

function waitForExit(processHandle, ms) {
  if (processHandle.exitCode !== null || processHandle.signalCode !== null)
    return Promise.resolve(true);
  let deadline;
  let onComplete;
  const waiting = new Promise((resolve) => {
    onComplete = () =>
      resolve(processHandle.exitCode !== null || processHandle.signalCode !== null);
    deadline = setTimeout(onComplete, ms);
    processHandle.once("exit", onComplete);
  });
  return waiting.finally(() => {
    clearTimeout(deadline);
    processHandle.off("exit", onComplete);
  });
}

function validateOwnerTools(toolNames) {
  if (ownerSource && toolNames.some((name) => !["skills", "request_user_input"].includes(name)))
    throw new Error("Owner source exposed an unexpected execution tool");
}
