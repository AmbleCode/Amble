import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import path from "node:path";
import { toCommandError } from "../output/index.js";
import { describeDaemonTarget } from "../utils/daemon-target.js";
import { isSameOrDescendantPath } from "../utils/paths.js";
import { resolveProviderAndModel } from "../utils/provider-model.js";
import type {
  InteractiveClient,
  InteractiveDependencies,
  InteractiveOptions,
} from "./contracts.js";
import { chatHelp, interactiveCommands, parseInput } from "./commands.js";
import { compactPath, timelineLines } from "./presentation.js";

type TimelineMessage = Parameters<InteractiveClient["subscribeAgentTimeline"]>[1] extends (
  message: infer T,
) => void
  ? T
  : never;

function validateOptions(options: InteractiveOptions): void {
  if (options.json || (options.format && options.format !== "table") || options.quiet)
    throw {
      code: "INVALID_OPTIONS",
      message:
        "Interactive chat uses terminal output. Use run/send/ls for JSON, YAML, or quiet output.",
    };
  if (options.resume && options.continue)
    throw { code: "INVALID_OPTIONS", message: "Choose --resume or --continue, not both." };
  if (options.model && !options.provider)
    throw {
      code: "MISSING_PROVIDER",
      message: "Use --provider with --model, or choose both through /model.",
    };
  if (
    (options.resume || options.continue) &&
    (options.provider || options.model || options.workspace || options.mode || options.thinking)
  )
    throw {
      code: "INVALID_OPTIONS",
      message:
        "Resume keeps the conversation's settings. Use /model after opening it to change its model.",
    };
}

export async function runInteractive(
  initialPrompt: string | undefined,
  initialOptions: InteractiveOptions,
  dependencies: InteractiveDependencies,
): Promise<void> {
  validateOptions(initialOptions);
  const ui = dependencies.terminal();
  const options = { ...initialOptions, cwd: initialOptions.cwd ?? process.cwd() };
  if (options.daemonTarget.kind === "instance" && !path.isAbsolute(options.cwd))
    options.cwd = path.resolve(options.cwd);
  let client: InteractiveClient | undefined;
  let active: AgentSnapshotPayload | undefined;
  let release: ReturnType<InteractiveClient["subscribeAgentTimeline"]> | undefined;
  let generation = 0;
  let historyRevision = 0;
  let title = "Home";
  let lines = ["Connecting to the selected computer…"];
  let transcript: string[] = [];
  let lastTimelineItem: AgentTimelineItem | undefined;
  let status = "Connecting";
  let unopenedSessionId: string | undefined;
  const projectName = () =>
    (active?.cwd ?? options.cwd)
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .at(-1) || options.cwd;

  const draw = () =>
    ui.show({
      title,
      subject:
        title === "Conversation" && active ? active.title || active.id.slice(0, 8) : undefined,
      context: `${projectName()} · ${options.daemonTarget.kind === "instance" ? `Local · ${compactPath(options.daemonTarget.home)}` : describeDaemonTarget(options.daemonTarget)}`,
      status: active
        ? `${status} · ${active.provider}${active.model ? `/${active.model}` : ""}`
        : `${status} · ${options.provider ?? "Choose a model with /model"}${options.model ? `/${options.model}` : ""}`,
      lines: title === "Conversation" ? transcript : lines,
      emphasis:
        title === "Home"
          ? [
              lines[0] ?? "",
              "Recent conversations   /sessions",
              "Projects   /projects",
              "Scheduled tasks   /commands schedule",
            ]
          : undefined,
      followTail: title === "Conversation",
    });
  const append = (added: string[]) => {
    if (title === "Conversation") transcript = [...transcript, ...added].slice(-2000);
    else lines = [...lines, ...added].slice(-2000);
    draw();
  };
  const appendConversation = (added: string[]) => {
    lastTimelineItem = undefined;
    transcript = [...transcript, ...added].slice(-2000);
    draw();
  };
  const appendTimeline = (item: AgentTimelineItem) => {
    const previous = lastTimelineItem;
    const textItem = item.type === "assistant_message" || item.type === "reasoning";
    const differentMessage =
      item.type === "assistant_message" &&
      previous?.type === "assistant_message" &&
      item.messageId &&
      previous.messageId &&
      item.messageId !== previous.messageId;
    if (textItem && previous?.type === item.type && !differentMessage) {
      const [first = "", ...rest] = item.text.split("\n");
      transcript = [...transcript.slice(0, -1), (transcript.at(-1) ?? "") + first, ...rest].slice(
        -2000,
      );
    } else transcript = [...transcript, ...timelineLines(item)].slice(-2000);
    lastTimelineItem = item;
  };
  const report = (error: unknown) => {
    const result = toCommandError(error);
    const add = title === "Conversation" ? appendConversation : append;
    add([
      "",
      `${result.code}: ${result.message}`,
      ...(typeof result.details === "string" ? result.details.split("\n") : []),
    ]);
  };
  const requireClient = (): InteractiveClient => {
    if (!client)
      throw {
        code: "DAEMON_UNREACHABLE",
        message:
          "No connection. Use /connect to retry or /commands daemon start for local startup.",
      };
    return client;
  };
  const detach = () => {
    generation++;
    historyRevision++;
    release?.();
    release = undefined;
    active = undefined;
    unopenedSessionId = undefined;
    lastTimelineItem = undefined;
  };

  async function connect(): Promise<void> {
    detach();
    await client?.close();
    client = undefined;
    status = "Connecting";
    draw();
    try {
      client = await dependencies.connect(options);
      status = "Connected";
    } catch (error) {
      status = "Offline";
      report(error);
    }
    draw();
  }

  async function sessions(all = options.all): Promise<AgentSnapshotPayload[]> {
    const result = await requireClient().fetchAgents({
      scope: "active",
      sort: [{ key: "updated_at", direction: "desc" }],
      page: { limit: 100 },
    });
    return result.entries
      .map((entry) => entry.agent)
      .filter(
        (agent) => !agent.archivedAt && (all || isSameOrDescendantPath(options.cwd!, agent.cwd)),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function home(): Promise<void> {
    title = "Home";
    const nextAction = active
      ? "Continue your conversation with a follow-up."
      : "What would you like to work on?";
    lines = [nextAction, "", "Refreshing projects, conversations, and scheduled tasks…"];
    draw();
    if (!client) {
      append(["", "Offline. /connect retries; /commands daemon start explains local startup."]);
      return;
    }
    const results = await Promise.allSettled([
      client.listProjects(),
      sessions(),
      client.scheduleList(),
    ]);
    const [projects, agents, schedules] = results;
    lines = [nextAction, "", "Recent conversations   /sessions"];
    if (agents.status === "fulfilled") {
      lines.push(
        ...agents.value
          .slice(0, 4)
          .map(
            (agent) =>
              `  ${agent.title ?? agent.id.slice(0, 8)} · ${agent.provider} · ${agent.status}${agent.pendingPermissions.length ? " · Needs permission" : ""}`,
          ),
      );
      if (!agents.value.length) lines.push("  No conversations yet. Start with a task below.");
    } else lines.push(`  Unavailable: ${toCommandError(agents.reason).code}`);
    lines.push("", "Projects   /projects");
    if (projects.status === "fulfilled") {
      lines.push(
        ...projects.value.projects.slice(0, 3).map((project) => `  ${project.projectDisplayName}`),
      );
      if (!projects.value.projects.length)
        lines.push("  No projects. /commands project create shows how to add one.");
    } else lines.push(`  Unavailable: ${toCommandError(projects.reason).code}`);
    lines.push("", "Scheduled tasks   /commands schedule");
    if (schedules.status === "fulfilled" && !schedules.value.error) {
      lines.push(
        ...schedules.value.schedules
          .slice(0, 3)
          .map(
            (schedule) =>
              `  ${schedule.name ?? schedule.id.slice(0, 8)} · ${schedule.status} · ${schedule.nextRunAt ?? "No next run"}`,
          ),
      );
      if (!schedules.value.schedules.length) lines.push("  No scheduled tasks on this computer.");
    } else
      lines.push("  Unavailable on this computer. /commands schedule has the existing controls.");
    draw();
  }

  async function selectSession(id?: string, all?: boolean): Promise<void> {
    const connected = requireClient();
    let selected = id;
    if (!selected) {
      const agents = await sessions(all);
      if (!agents.length) {
        append(["No conversations in this scope. Use /new or /sessions --all."]);
        return;
      }
      selected =
        (await ui.choose(
          "Resume a conversation (up to 100 recent sessions)",
          agents.map((agent) => ({
            value: agent.id,
            label: agent.title ?? agent.id.slice(0, 8),
            hint: `${agent.provider} · ${agent.status} · ${agent.cwd}`,
          })),
        )) ?? undefined;
    }
    if (!selected) return;
    const fetched = await connected.fetchAgent({ agentId: selected });
    if (!fetched)
      throw {
        code: "AGENT_NOT_FOUND",
        message: "Conversation not found. Refresh /sessions and choose again.",
      };
    // Do not dispose the current selection until the host admits the new one.
    detach();
    active = fetched.agent;
    options.cwd = active.cwd;
    options.workspace = active.workspaceId;
    options.provider = active.provider;
    options.model = active.model ?? undefined;
    status = active.status;
    title = "Conversation";
    transcript = ["Loading conversation history…"];
    const selection = generation;
    let buffered: TimelineMessage[] | undefined = [];
    let watermark = -1;
    let epoch: string | undefined;
    const isCurrent = () => generation === selection && active?.id === fetched.agent.id;

    async function reloadHistory(): Promise<void> {
      const revision = ++historyRevision;
      buffered = [];
      try {
        const history = await connected.fetchAgentTimeline(fetched!.agent.id, {
          direction: "tail",
          limit: 200,
          projection: "projected",
          timeout: 2000,
        });
        if (!isCurrent() || historyRevision !== revision) return;
        watermark = history.window.maxSeq;
        epoch = history.epoch;
        transcript = history.hasOlder
          ? ["Showing the latest 200 timeline entries. Full history: amble logs <id>."]
          : [];
        lastTimelineItem = undefined;
        history.entries.forEach((entry) => appendTimeline(entry.item));
        if (history.agent) {
          active = history.agent;
          status = active.status;
        }
      } catch (error) {
        if (!isCurrent() || historyRevision !== revision) return;
        transcript = [
          "History unavailable. Live events may be incomplete; /status refreshes session status.",
        ];
        report(error);
      }
      if (!isCurrent() || historyRevision !== revision) return;
      const pending = buffered ?? [];
      buffered = undefined;
      pending.forEach(handleEvent);
      draw();
    }

    function applyStatus(
      event: Extract<TimelineMessage, { type: "agent_stream" }>["payload"]["event"],
    ): void {
      if (event.type === "turn_started") status = "running";
      else if (event.type === "turn_completed" || event.type === "turn_canceled") status = "idle";
      else if (event.type === "turn_failed") {
        status = "error";
        appendConversation([`Turn failed: ${event.error}`]);
      } else if (event.type === "permission_requested") {
        active!.pendingPermissions = active!.pendingPermissions
          .filter((item) => item.id !== event.request.id)
          .concat(event.request);
        status = "Needs permission";
        appendConversation([
          `Permission requested: ${event.request.name}`,
          event.request.description ?? "",
          "Use /permissions to review the request.",
        ]);
      } else if (event.type === "permission_resolved") {
        active!.pendingPermissions = active!.pendingPermissions.filter(
          (item) => item.id !== event.requestId,
        );
        status = active!.pendingPermissions.length ? "Needs permission" : "Permission resolved";
        appendConversation(["Permission resolved by the host."]);
      } else if (event.type === "attention_required")
        appendConversation([`Needs attention: ${event.reason}`]);
    }

    function handleEvent(message: TimelineMessage): void {
      if (!isCurrent()) return;
      if (message.type === "agent.timeline.error") {
        status = "Live output unavailable";
        appendConversation([
          `TIMELINE_UNAVAILABLE: ${message.payload.error}`,
          "Use /connect to reconnect or /sessions to reopen.",
        ]);
        return;
      }
      if (
        message.type === "agent.timeline.replacement" ||
        message.type === "agent.timeline.subscription_restored" ||
        // A rewind retired rows; the CLI re-reads instead of reasoning about the cut.
        message.type === "agent.timeline.rewind"
      ) {
        void reloadHistory();
        return;
      }
      if (buffered) {
        buffered.push(message);
        return;
      }
      const { event, seq, epoch: eventEpoch } = message.payload;
      if (event.type === "timeline") {
        if (eventEpoch && epoch && eventEpoch !== epoch) {
          void reloadHistory();
          return;
        }
        if (seq !== undefined && seq <= watermark) return;
        if (seq !== undefined) watermark = seq;
        appendTimeline(event.item);
      } else applyStatus(event);
      draw();
    }

    release = connected.subscribeAgentTimeline(active.id, handleEvent);
    try {
      await release.ready;
      await reloadHistory();
    } catch (error) {
      release?.();
      release = undefined;
      status = "Live output unavailable";
      report(error);
    }
    draw();
  }

  async function chooseModel(): Promise<boolean> {
    const connected = requireClient();
    let provider = active?.provider;
    if (!provider) {
      const snapshot = await connected.getProvidersSnapshot({ cwd: options.cwd });
      const available = snapshot.entries.filter(
        (entry) => entry.enabled !== false && entry.status === "ready",
      );
      if (!available.length)
        throw {
          code: "NO_AVAILABLE_PROVIDER",
          message: "No provider is ready. Use /commands provider for diagnostics and setup.",
        };
      provider =
        available.length === 1
          ? available[0]!.provider
          : ((await ui.choose(
              "Choose a provider",
              available.map((entry) => ({
                value: entry.provider,
                label: entry.label ?? entry.provider,
              })),
            )) ?? undefined);
      if (!provider) return false;
    }
    const result = await connected.listProviderModels(provider);
    if (result.error) throw { code: "PROVIDER_ERROR", message: result.error };
    const model = await ui.choose(`Choose a model · ${provider}`, [
      { value: "", label: "Provider default", hint: "Use the provider's configured default" },
      ...(result.models ?? [])
        .filter((item) => item.isSelectable !== false)
        .map((item) => ({ value: item.id, label: item.label, hint: item.id })),
    ]);
    if (model === null) return false;
    if (active) {
      await connected.setAgentModel(active.id, model || null);
      active.model = model || null;
    }
    options.provider = provider;
    options.model = model || undefined;
    draw();
    return true;
  }

  async function reviewPermissions(): Promise<void> {
    const connected = requireClient();
    if (!active)
      throw { code: "MISSING_AGENT_ID", message: "Select a conversation with /sessions first." };
    const fetched = await connected.fetchAgent({ agentId: active.id });
    if (!fetched)
      throw {
        code: "AGENT_NOT_FOUND",
        message: "The selected conversation is no longer available.",
      };
    if (!fetched.agent.pendingPermissions.length) {
      append(["No pending permissions for this conversation."]);
      return;
    }
    const requestId = await ui.choose(
      "Review a pending permission",
      fetched.agent.pendingPermissions.map((request) => ({
        value: request.id,
        label: request.name,
        hint: request.description,
      })),
    );
    if (!requestId) return;
    const request = fetched.agent.pendingPermissions.find((item) => item.id === requestId)!;
    if (request.kind === "question") {
      append([
        "This request needs a structured answer. Open this conversation in Amble, or use the existing permit command with --input.",
      ]);
      return;
    }
    const decision = await ui.choose(
      `${request.name}: ${request.description ?? "Review this request"}`,
      [
        { value: "deny", label: "Deny this request" },
        { value: "allow", label: "Allow this request once" },
      ],
      [
        request.description ?? "Review this request before deciding.",
        ...(request.input ? JSON.stringify(request.input, null, 2).split("\n") : []),
        ...(request.detail ? JSON.stringify(request.detail, null, 2).split("\n") : []),
      ],
    );
    if (decision !== "allow" && decision !== "deny") return;
    // Recheck the exact pending ID after the person decides. Never approve all.
    const current = await connected.fetchAgent({ agentId: fetched.agent.id });
    if (!current?.agent.pendingPermissions.some((item) => item.id === request.id))
      throw {
        code: "PERMISSION_NOT_FOUND",
        message: "This request is no longer pending. Refresh /permissions.",
      };
    await connected.respondToPermission(fetched.agent.id, request.id, { behavior: decision });
    append([
      `${decision === "allow" ? "Allow" : "Deny"} decision sent for ${request.name}. Waiting for host resolution.`,
    ]);
  }

  const actions: Record<string, (argument: string) => Promise<void>> = {
    "/home": home,
    "/back": async () => {
      title = "Conversation";
      if (!active && !transcript.length)
        transcript = ["Type a task to start chatting; /sessions opens earlier work."];
      draw();
    },
    "/connect": async () => {
      await connect();
      await home();
    },
    "/help": async () => {
      title = "Help";
      lines = chatHelp;
      draw();
    },
    "/commands": async (argument) => {
      title = "Command reference";
      lines = dependencies.commandHelp(argument).split("\n");
      draw();
    },
    "/new": async () => {
      detach();
      title = "Conversation";
      status = "Ready";
      transcript = ["New conversation. Type a task; /sessions returns to earlier work."];
      draw();
    },
    "/sessions": async (argument) => {
      await selectSession(
        argument === "--all" ? undefined : argument || undefined,
        argument === "--all" || options.all,
      );
    },
    "/model": async () => {
      await chooseModel();
    },
    "/permissions": reviewPermissions,
    "/projects": async () => {
      const projects = (await requireClient().listProjects()).projects;
      if (!projects.length) {
        append(["No projects on this computer. /commands project create shows how to add one."]);
        return;
      }
      const id = await ui.choose(
        "Choose a project",
        projects.map((project) => ({
          value: project.projectId,
          label: project.projectDisplayName,
          hint: project.projectRootPath,
        })),
      );
      const project = projects.find((item) => item.projectId === id);
      if (project) {
        detach();
        options.cwd = project.projectRootPath;
        options.workspace = undefined;
        await home();
      }
    },
    "/status": async () => {
      if (active) {
        const fetched = await requireClient().fetchAgent({ agentId: active.id });
        if (!fetched)
          throw {
            code: "AGENT_NOT_FOUND",
            message: "Selected conversation is no longer available.",
          };
        active = fetched.agent;
        status = active.status;
      }
      append([
        "",
        `Computer: ${describeDaemonTarget(options.daemonTarget)}`,
        `Project: ${active?.cwd ?? options.cwd}`,
        ...(active ? [`Conversation: ${active.id}`] : []),
      ]);
    },
    "/stop": async () => {
      if (active) {
        await requireClient().cancelAgent(active.id);
        appendConversation(["Stop requested for the selected turn."]);
      } else append(["Select a conversation with /sessions before stopping a turn."]);
    },
  };

  async function act(input: string): Promise<boolean> {
    const parsed = parseInput(input);
    if (!parsed) {
      requireClient();
      if (!active) {
        if (unopenedSessionId)
          throw {
            code: "CONVERSATION_REOPEN_REQUIRED",
            message: `A conversation was created but could not be opened. Use /sessions ${unopenedSessionId} to reopen it, or /new to start another.`,
          };
        if (!options.provider && !(await chooseModel())) {
          ui.restoreDraft(input);
          return true;
        }
        const id = await dependencies.create(input, options);
        unopenedSessionId = id;
        try {
          await selectSession(id);
        } catch (error) {
          report(error);
          append([`Conversation created: ${id}. Use /sessions ${id} to reopen it.`]);
        }
      } else {
        title = "Conversation";
        draw();
        await dependencies.send(active.id, input, options);
        draw();
      }
      return true;
    }
    const { command, argument } = parsed;
    if (command === "/exit") return false;
    if (command === "/palette") {
      const selected = await ui.choose("What would you like to do?", interactiveCommands);
      if (!selected) return true;
      ui.restoreDraft("");
      return act(selected);
    }
    const action = actions[command];
    if (!action)
      throw {
        code: "UNKNOWN_COMMAND",
        message: `Unknown action ${command}. Type / to browse available actions.`,
      };
    await action(argument);
    return true;
  }

  try {
    if (options.provider) Object.assign(options, resolveProviderAndModel(options));
    draw();
    await connect();
    if (client) {
      if (options.resume) await selectSession(options.resume);
      else if (options.pickSession) await selectSession();
      else if (options.continue) {
        const previous = (await sessions())[0];
        if (previous) await selectSession(previous.id);
        else {
          status = "Ready";
          lines = ["No previous conversation in this project. Type a task to start one."];
          draw();
        }
      } else await home();
    }
    if (initialPrompt?.trim()) {
      try {
        await act(initialPrompt);
      } catch (error) {
        report(error);
        ui.restoreDraft(initialPrompt);
      }
    }
    while (true) {
      const input = await ui.read();
      if (input === null) break;
      if (!input.trim()) continue;
      try {
        if (!(await act(input))) break;
      } catch (error) {
        report(error);
        if (!parseInput(input)) ui.restoreDraft(input);
      }
    }
  } finally {
    detach();
    try {
      await client?.close();
    } finally {
      ui.close();
    }
  }
}
