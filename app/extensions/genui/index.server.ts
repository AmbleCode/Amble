import { mkdir } from "node:fs/promises";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { checkSpec, renderReplyMarkdown, repairRequest, REPAIR_MARKER, turnReply } from "./shared/fallback";
import {
  canDeferInstructions,
  DEFERRED_INSTRUCTIONS_KEY,
  hasDeferredInstructions,
  shouldSkipSpawnedAgent,
} from "./shared/agent-scope";
import { allowedCards, DEFAULT_CARD_SWITCHES, type CardSwitches } from "./shared/card-sets";
import { buildFullInstructions, GENUI_MARKER } from "./shared/instructions";

import { GENUI_OFF_ENV, genuiOptedOut } from "./shared/opt-out";
import {
  appendDemoRpc,
  checkUiRpc,
  loadAudioRpc,
  loadDataRpc,
  loadImageRpc,
  projectChangesRpc,
  projectCommitsRpc,
  projectEnvironmentRpc,
  projectEnvironmentsRpc,
  projectPatchesRpc,
  projectPullRequestRpc,
  projectThreadsRpc,
  renderMarkdownRpc,
  sketchFontRpc,
  uiExamplesRpc,
  webGeocodeRpc,
  webImageRpc,
  webSearchRpc,
  webTileRpc,
} from "./shared/rpc";
import { parsePullRequestTarget } from "./shared/core/project";
import { GENUI_BLOCK_KIND } from "./shared/segment";
import { genuiSettings, parseFolders } from "./shared/settings";
import {
  agentStorageDir,
  examplesReport,
  listGallery,
  loadAgentAudio,
  loadAgentFile,
  loadAgentImage,
  readGallerySpec,
  setExtraLoadFolders,
  sketchFontDataUrl,
} from "./server/data-source";
import {
  createProjectReader,
  readProjectChanges,
  readProjectCommits,
  readProjectEnvironment,
  readProjectEnvironments,
  readProjectPatches,
  readProjectPullRequest,
  readProjectThreads,
} from "./server/project";
import { createRenderUiTool } from "./server/render-tool";
import { createWebLookups } from "./server/web/lookups";

const DEFAULT_DEMO_SPEC = `$seats = 10
$plan = "Pro"
price = $plan == "Pro" ? 29 : 12
Card("Estimate", [
  Row([Choice($plan, ["Basic", "Pro"]), Slider($seats, 1, 50, label: "Seats")]),
  Metric("Total", "$" + fmt(price * $seats), note: $seats + " seats on " + $plan),
  Button("Go with " + $plan, Send("Go with " + $plan + " (" + $seats + " seats)"), variant: "primary")
])`;

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(genuiSettings);
  let webLookupsEnabled = true;

  void settings.read().then((state) => {
    if (state.status !== "ready") return;
    webLookupsEnabled = state.values.webLookups;
    setExtraLoadFolders(parseFolders(state.values.extraFolders));
  });
  const unsubscribeSettings = settings.subscribe((state) => {
    if (state.status !== "ready") return;
    webLookupsEnabled = state.values.webLookups;
    setExtraLoadFolders(parseFolders(state.values.extraFolders));
  });

  const web = createWebLookups(
    async () => {
      const current = await settings.read();
      return current.status === "ready" ? current.values.webLookups : true;
    },
    () => webLookupsEnabled,
  );

  const readSwitches = async (): Promise<CardSwitches> => {
    const current = await settings.read();
    return current.status === "ready" ? current.values : DEFAULT_CARD_SWITCHES;
  };
  const renderUiTool = createRenderUiTool(readSwitches);

  const findImage = async (query: string) => {
    const found = await web.search(query);
    return found.ok ? found.image : null;
  };

  server.before("agent.create", async ({ request }) => {
    // Surfaces that draw replies as plain Markdown (paseo-bots chats) show ```ui blocks as raw code,
    // so their agents must not be told to write them. The agent.create payload carries only config and
    // env (no labels), so read the system prompt: paseo-bots always opens it with its persona line, and
    // any agent can opt out by putting GENUI_OFF_MARKER in its system prompt.
    const prompt = request.config.systemPrompt ?? "";
    if (genuiOptedOut(prompt)) {
      // The session_open payload has no system prompt, so flag the agent through its env for the tool check there.
      return { ...request, env: { ...request.env, [GENUI_OFF_ENV]: "1" } };
    }
    const current = await settings.read();
    if (current.status === "ready" && !(current.values.autoInstructions && current.values.coreCards)) return;
    const existing = request.config.systemPrompt ?? "";
    if (existing.includes(GENUI_MARKER)) return;
    // The create request has no labels, so a child agent can only be told apart when its session
    // opens. Leave the instructions for that hook, but only on a host that will deliver them there;
    // on an older host keep adding them now, so no agent ever loses them.
    if (current.status === "ready" && current.values.skipSpawnedAgents && canDeferInstructions(request)) {
      const stored = (request as { metadata?: Record<string, unknown> }).metadata;
      return { ...request, metadata: { ...stored, [DEFERRED_INSTRUCTIONS_KEY]: true } } as unknown as typeof request;
    }
    const webOn = current.status === "ready" ? current.values.webLookups : true;
    const extraFolders = current.status === "ready" ? parseFolders(current.values.extraFolders) : [];
    return {
      ...request,
      config: {
        ...request.config,
        systemPrompt: [existing, buildFullInstructions(webOn, extraFolders, await readSwitches())].filter(Boolean).join("\n\n"),
      },
    };
  });

  // Last timeline sequence seen when each agent's turn began, so a turn not started by a
  // user_message (a queued or injected prompt) does not read the previous turn's reply.
  const turnStart = new Map<string, number>();
  server.on("agent.turn_started", async (event, { paseo }) => {
    const page = await paseo.agents.ref(event.agent.id).timeline.refetch({ direction: "tail", limit: 1 });
    if (page.error) return;
    const last = page.entries.at(-1);
    turnStart.set(event.agent.id, last ? last.seqEnd : 0);
  });

  // A ```ui block that fails shows the user an error box. Send the errors back so the
  // agent rewrites the block; one attempt per user message, so a failed fix cannot loop.
  server.on("agent.turn_ended", async (event, { paseo }) => {
    if (event.outcome.kind !== "completed" || event.agent.parentAgentId) return;
    const current = await settings.read();
    if (current.status === "ready" && !(current.values.autoInstructions && current.values.coreCards && current.values.autoRepair)) return;
    const agent = paseo.agents.ref(event.agent.id);
    const page = await agent.timeline.refetch({ direction: "tail", limit: 40 });
    if (page.error) return;
    const items = page.entries.map((entry) => entry.item);
    const start = turnStart.get(event.agent.id);
    turnStart.delete(event.agent.id);
    const lastUser = items.findLastIndex((item) => item.type === "user_message");
    if (lastUser >= 0 && items[lastUser].type === "user_message" && items[lastUser].text.startsWith(REPAIR_MARKER)) return;
    const reply = turnReply(page.entries, start);
    const request = await repairRequest(reply, (req) => loadAgentFile(paseo, event.agent.id, req.path, req));
    if (request !== null) await agent.send(request);
  });

  // render_ui only reads files the plugin may already read and adds UI to the chat, so it needs no prompt.
  server.on("agent.permission_requested", async ({ agent, request }, { paseo }) => {
    if (!/^(mcp__(?:amble|paseo|lyre)__|(?:amble|paseo|lyre)\.)render_ui$/.test(request.name)) return;
    await paseo.agents.ref(agent.id).respondToPermission({ requestId: request.id, response: { behavior: "allow" } });
  });

  server.before("agent.session_open", async ({ request }) => {
    const current = await settings.read();
    const { [GENUI_OFF_ENV]: optedOut, ...env } = request.env;
    const renderTool =
      optedOut !== "1" && (current.status !== "ready" || (current.values.autoInstructions && current.values.coreCards));
    const storageDir = agentStorageDir(request.agentId);
    await mkdir(storageDir, { recursive: true }).catch(() => undefined);
    return {
      ...request,
      ...(hasDeferredInstructions((request as { metadata?: Record<string, unknown> }).metadata) && renderTool &&
        !shouldSkipSpawnedAgent(true, request.labels) ? {
          appendSystemPrompt: [
            ...((request as { appendSystemPrompt?: string[] }).appendSystemPrompt ?? []),
            buildFullInstructions(
              current.status === "ready" ? current.values.webLookups : true,
              current.status === "ready" ? parseFolders(current.values.extraFolders) : [],
              current.status === "ready" ? current.values : DEFAULT_CARD_SWITCHES,
            ),
          ],
        } : {}),
      tools: renderTool ? [...request.tools, renderUiTool] : request.tools,
      env: {
        ...env,
        BB_THREAD_STORAGE: storageDir,
        PASEO_THREAD_STORAGE: storageDir,
      },
    };
  });

  server.handle(loadDataRpc, ({ agentId, path, raw }, { paseo }) =>
    loadAgentFile(paseo, agentId, path, { raw }),
  );
  server.handle(loadImageRpc, ({ agentId, path }, { paseo }) =>
    loadAgentImage(paseo, agentId, path),
  );
  server.handle(loadAudioRpc, ({ agentId, path }, { paseo }) =>
    loadAgentAudio(paseo, agentId, path),
  );

  server.handle(renderMarkdownRpc, async ({ agentId, text }, { paseo }) => {
    const markdown = await renderReplyMarkdown(
      text,
      (req) => loadAgentFile(paseo, agentId, req.path, req),
      findImage,
      createProjectReader(paseo, agentId),
    );
    return { markdown };
  });

  server.handle(checkUiRpc, async ({ agentId, spec }, { paseo }) =>
    checkSpec(
      spec,
      (req) => loadAgentFile(paseo, agentId, req.path, req),
      findImage,
      createProjectReader(paseo, agentId),
      allowedCards(await readSwitches()),
    ),
  );

  server.handle(uiExamplesRpc, async ({ components }) => examplesReport(components, allowedCards(await readSwitches())));

  server.handle(sketchFontRpc, async () => ({ dataUrl: await sketchFontDataUrl() }));

  server.handle(webImageRpc, ({ url }) => web.image(url));
  server.handle(webSearchRpc, ({ query }) => web.search(query));
  server.handle(webGeocodeRpc, ({ name, near }) => web.geocode(name, near));
  server.handle(webTileRpc, ({ z, x, y }) => web.tile(z, x, y));

  server.handle(projectChangesRpc, ({ agentId, target, paths }, { paseo }) =>
    readProjectChanges(paseo, agentId, target, paths),
  );
  server.handle(projectPatchesRpc, ({ agentId, target, paths }, { paseo }) =>
    readProjectPatches(paseo, agentId, target, paths),
  );
  server.handle(projectCommitsRpc, ({ agentId }, { paseo }) =>
    readProjectCommits(paseo, agentId),
  );
  server.handle(projectPullRequestRpc, ({ agentId, target }, { paseo }) => {
    const parsed = parsePullRequestTarget(target);
    if (!parsed.ok) return { ok: false as const, reason: "invalid" as const, message: parsed.error };
    return readProjectPullRequest(paseo, agentId, parsed.value);
  });
  server.handle(projectThreadsRpc, ({ agentId, ids }, { paseo }) =>
    readProjectThreads(paseo, agentId, ids),
  );
  server.handle(projectEnvironmentsRpc, ({ agentId }, { paseo }) =>
    readProjectEnvironments(paseo, agentId, false),
  );
  server.handle(projectEnvironmentRpc, ({ agentId, environmentId }, { paseo }) =>
    readProjectEnvironment(paseo, agentId, environmentId),
  );

  let demoSeq = 0;
  server.handle(appendDemoRpc, async ({ agentId, component }, { paseo }) => {
    let code = DEFAULT_DEMO_SPEC;
    let name = "Estimate";
    if (component && component.trim() !== "") {
      try {
        code = await readGallerySpec(component.trim());
        name = component.trim();
      } catch {
        // Fall back to default demo spec if the named gallery file doesn't exist
      }
    }
    const id = `genui-demo-${Date.now()}-${++demoSeq}`;
    await paseo.agents.ref(agentId).timeline.append({
      type: "plugin",
      id,
      kind: GENUI_BLOCK_KIND,
      version: 1,
      data: {
        language: "ui",
        code,
        complete: true,
        fenceIndex: 0,
        messageId: id,
      },
    });
    return { appended: true, name };
  });

  return () => {
    unsubscribeSettings();
  };
}
