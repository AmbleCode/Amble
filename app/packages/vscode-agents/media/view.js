/* Each webview owns its drafts. Nothing is persisted or shared with other surfaces. */
(() => {
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const empty = () => ({ connection: "offline", agents: [], providers: [], workspaces: [] });
  let state = empty(),
    host = { selected: false },
    pane = "list",
    pinnedElsewhere = false;
  let activeDraftKey,
    picker,
    previousOrchestrationStatus,
    previousBusy = false;
  let runtimeSettingsAvailable = false;
  const pickerMemory = new Map();
  const settingDrafts = new Map();
  const draftRevisions = new Map();
  const drafts = new Map(),
    forms = new Map(),
    configs = new Map(),
    pending = new Map();
  const key = (...parts) => JSON.stringify(parts);
  // eslint-disable-next-line unicorn/require-post-message-target-origin -- VS Code bridge has no targetOrigin parameter.
  const send = (action) => vscode.postMessage({ ...action, scopeKey: host.scopeKey });
  const node = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const button = (text, click, className) => {
    const el = node("button", text, className);
    el.type = "button";
    el.addEventListener("click", click);
    return el;
  };
  const setOptions = (select, values, selected) => {
    const signature = JSON.stringify(values);
    if (select.dataset.options !== signature) {
      select.replaceChildren(
        ...values.map(([value, label, disabled]) => {
          const option = node("option", label);
          option.value = value;
          option.disabled = disabled === true;
          return option;
        }),
      );
      select.dataset.options = signature;
    }
    select.value = selected ?? "";
  };
  const form = () => {
    if (!forms.has(host.scopeKey))
      forms.set(host.scopeKey, { workspace: "", provider: "", model: "", label: "", models: {} });
    return forms.get(host.scopeKey);
  };
  // Last provider, model and workspace per host. VS Code keeps this with the webview, not in the host.
  const memory = () => {
    try {
      return vscode.getState?.()?.last?.[host.scopeKey] || {};
    } catch {
      return {};
    }
  };
  const remember = (value) => {
    try {
      const previous = vscode.getState?.() || {};
      vscode.setState?.({
        ...previous,
        last: { ...previous.last, [host.scopeKey]: value },
      });
    } catch {
      /* Remembering is a convenience only. */
    }
  };
  const readyProviders = () => state.providers.filter((row) => row.available);
  /** Plain-language description of a provider problem the host data proves, or "". */
  const providerProblem = () => {
    if (!available() || state.connection !== "online") return "";
    if (!state.providers.length)
      return "This host did not report any providers, so agents cannot start. Open Studio to set up a provider, then refresh.";
    if (!readyProviders().length)
      return `No provider is available on this host (${state.providers.map((row) => row.id).join(", ")} reported unavailable). Open Studio to set one up, then refresh.`;
    return "";
  };
  const agent = () => state.agents.find((row) => row.id === state.selectedAgentId);
  const available = () => host.selected && state.connection === "online" && !pinnedElsewhere;
  const modelLabel = (provider, model, savedLabel) =>
    state.catalogs?.[provider]?.models.find((row) => row.id === model)?.label ||
    savedLabel ||
    model;
  const saveDraft = () => {
    if (activeDraftKey) drafts.set(activeDraftKey, $("draft").value);
  };
  function show(next) {
    saveDraft();
    pane = next;
    document.body.dataset.pane = pane;
    $("new-pane").hidden = pane !== "new";
    $("orchestration-pane").hidden = pane !== "orchestration";
    render();
  }
  function renderList() {
    const selectedFilter = $("filter").value;
    setOptions(
      $("filter"),
      [
        ["", "All workspaces"],
        ["@unscoped", "No workspace"],
        ...state.workspaces.map((row) => [row.id, row.name]),
      ],
      selectedFilter,
    );
    const query = $("search").value.toLocaleLowerCase();
    const status = $("status-filter").value;
    const rows = state.agents.filter(
      (row) =>
        (!selectedFilter ||
          (selectedFilter === "@unscoped"
            ? row.workspaceId === null
            : row.workspaceId === selectedFilter)) &&
        `${row.name} ${row.provider} ${row.model || ""}`.toLocaleLowerCase().includes(query) &&
        (status === "all" || status === "archived"
          ? status === "all" || !!row.archivedAt
          : !row.archivedAt &&
            (status === "active" ||
              (status === "running" && row.status === "running") ||
              (status === "attention" && row.permissions.length > 0))),
    );
    $("agents").replaceChildren(
      ...rows.map((row) => {
        const info = rowStatus(row);
        const el = button(
          "",
          () => {
            send({ type: "selectAgent", agentId: row.id });
            show("chat");
          },
          "agent",
        );
        el.setAttribute("aria-current", String(row.id === state.selectedAgentId));
        const workspace =
          state.workspaces.find((item) => item.id === row.workspaceId)?.name ||
          (row.workspaceId ? "Workspace unavailable" : "No workspace");
        const dot = node("span", undefined, `dot s-${info.tone}`);
        dot.setAttribute("aria-hidden", "true");
        el.append(
          dot,
          node("span", row.name, "agent-name"),
          node("small", `${info.label} · ${workspace} · ${row.provider}`),
        );
        el.disabled = !available();
        const item = node("div", undefined, "agent-row");
        item.setAttribute("role", "listitem");
        item.append(el);
        return item;
      }),
    );
    const emptyText = rows.length ? "" : emptyInventoryText();
    $("agents-empty").hidden = !emptyText;
    $("agents-empty").textContent = emptyText;
    if (emptyText && available() && !state.agents.length && !providerProblem())
      $("agents-empty").append(button("Start your first agent", () => show("new"), "primary"));
  }
  function rowStatus(row) {
    if (row.archivedAt) return { label: "Archived", tone: "archived" };
    if (row.permissions.length) return { label: "Needs input", tone: "attention" };
    if (row.status === "running") return { label: "Working", tone: "running" };
    if (row.status === "error") return { label: "Error", tone: "error" };
    return { label: row.status === "idle" ? "Idle" : row.status, tone: "idle" };
  }
  function emptyInventoryText() {
    if (state.connection === "connecting") return "Loading agents\u2026";
    if (pinnedElsewhere) return "This tab belongs to another host.";
    if (state.connection === "denied")
      return "This host did not allow access. Choose another host or check pairing in Studio.";
    if (state.connection === "error")
      return "Could not reach this host. Refresh, or choose another host.";
    if (!available())
      return "This host is offline. Make sure Amble is running on it, then refresh.";
    if (state.agents.length) return "No agents match these filters.";
    return "No agents yet on this host.";
  }
  function renderChat() {
    const current = agent();
    const nextKey = current && host.scopeKey ? key(host.scopeKey, current.id) : undefined;
    if (nextKey !== activeDraftKey) {
      saveDraft();
      activeDraftKey = nextKey;
      $("draft").value = nextKey ? drafts.get(nextKey) || "" : "";
    }
    renderChatHeader(current, nextKey);
    renderPermissions(current);
    renderHistory(current);
    renderAgentSettings(current);
  }
  function renderAgentSettings(current) {
    $("model-info-name").textContent = current?.model
      ? modelLabel(current.provider, current.model)
      : "Model unavailable";
    $("model-info-provider").textContent = current?.provider || "";
    $("model-info-id").textContent = current?.model || "This host did not report the model.";
    const writable =
      runtimeSettingsAvailable && available() && !!current && !current.archivedAt && !state.busy;
    renderAgentModelSetting(writable, current);
    renderAgentModeSetting(writable, current);
    renderAgentThinkingSetting(writable, current);
    $("agent-setting-notice").textContent = settingsNotice(current);
    if ($("model-info").open && !current) $("model-info").close();
  }
  function renderAgentModelSetting(writable, current) {
    $("change-agent-model").disabled = !writable || !current?.modelUpdateSupported;
  }
  function renderAgentModeSetting(writable, current) {
    const draft = settingDrafts.get(key(host.scopeKey, current?.id)) || {};
    const modeKnown = runtimeOptions(
      $("agent-mode"),
      current?.availableModes || [],
      draft.mode ?? current?.currentModeId,
      "Choose mode",
    );
    $("agent-mode").disabled = !writable || !current?.availableModes?.length;
    $("apply-agent-mode").disabled =
      $("agent-mode").disabled || !$("agent-mode").value || !modeKnown;
  }
  function renderAgentThinkingSetting(writable, current) {
    const draft = settingDrafts.get(key(host.scopeKey, current?.id)) || {};
    const model = state.agentModels?.find((entry) => entry.id === current?.model);
    const thinkingKnown = runtimeOptions(
      $("agent-thinking"),
      model?.thinkingOptions || [],
      draft.thinking ?? current?.thinkingOptionId,
      "Provider default",
    );
    $("agent-thinking").disabled = !writable || !current?.thinkingUpdateSupported;
    $("apply-agent-thinking").disabled = $("agent-thinking").disabled || !thinkingKnown;
  }
  function settingsNotice(current) {
    if (!runtimeSettingsAvailable)
      return "Update Amble to change agent settings. Your conversation remains available.";
    if (current?.settingNotice) return current.settingNotice;
    if (!current?.thinkingUpdateSupported) return "Update this Amble host to change thinking.";
    return "Changes apply to the selected agent on this host.";
  }
  function runtimeOptions(select, choices, selected, placeholder) {
    const known = !selected || choices.some((choice) => choice.id === selected);
    setOptions(
      select,
      [
        ["", placeholder],
        ...choices.map((choice) => [choice.id, choice.label]),
        ...(!known ? [[selected, `Saved selection · ${selected}`]] : []),
      ],
      selected,
    );
    return known;
  }
  function chatContext(current) {
    if (!current) return "";
    const status = current.archivedAt ? "Archived \u00b7 Read only" : current.status;
    const workspace =
      state.workspaces.find((row) => row.id === current.workspaceId)?.name ||
      (current.workspaceId ? "Workspace unavailable" : "No workspace");
    return `${status} \u00b7 ${workspace}`;
  }
  function renderChatHeader(current, nextKey) {
    $("agent-name").textContent = current?.name || "Choose an agent";
    $("agent-context").textContent = chatContext(current);
    const label = current?.model
      ? modelLabel(current.provider, current.model)
      : "Model unavailable";
    $("model-details").textContent = `${label} · ${current?.provider || "No agent"} · Info`;
    $("model-details").setAttribute(
      "aria-label",
      `Model details: ${label}, ${current?.provider || "No agent"}`,
    );
    $("model-details").title = current?.model || "The host did not report a model";
    $("model-details").disabled = !current;
    $("editor").disabled = !current || !available();
    const writable = !!current && !current.archivedAt && available();
    for (const id of ["archive", "stop", "draft"]) $(id).disabled = !writable;
    $("send").disabled =
      !writable ||
      !!state.busy ||
      !$("draft").value.trim() ||
      [...pending.values()].some((row) => row.key === nextKey);
  }
  function renderPermissions(current) {
    $("permissions").replaceChildren(
      ...(current?.permissions || []).map((request) => {
        const box = node("div", undefined, "permission");
        box.append(node("p", request.title || request.name));
        for (const action of request.actions) {
          const el = button(action.label, () =>
            send({
              type: "permission",
              agentId: current.id,
              requestId: request.id,
              actionId: action.id,
            }),
          );
          el.disabled = !available() || !!current.archivedAt;
          box.append(el);
        }
        if (!request.actions.length)
          box.append(button("Respond in Studio", () => send({ type: "openStudio" })));
        return box;
      }),
    );
  }
  const kindLabel = (kind) =>
    ({ user_message: "You", assistant_message: "Agent", reasoning: "Thinking", tool_call: "Tool" })[
      kind
    ] || kind.replaceAll("_", " ");
  function renderHistory(current) {
    const rows = current && state.timeline?.agentId === current.id ? state.timeline.rows : [];
    const signature = JSON.stringify([host.scopeKey, current?.id, state.timeline?.epoch, rows]);
    if ($("messages").dataset.signature !== signature) {
      const history = $("history"),
        bottom = history.scrollHeight - history.clientHeight - history.scrollTop < 64,
        oldHeight = history.scrollHeight;
      $("messages").replaceChildren(
        ...rows.map((row) => {
          const el = node("article", undefined, `message ${row.kind}`);
          el.append(node("span", kindLabel(row.kind), "kind"), node("div", row.text));
          return el;
        }),
      );
      $("messages").dataset.signature = signature;
      if (bottom) history.scrollTop = history.scrollHeight;
      else if (history.dataset.loadingOlder === "true")
        history.scrollTop += history.scrollHeight - oldHeight;
      history.dataset.loadingOlder = "false";
    }
    $("older").hidden = !state.timeline?.hasOlder;
    $("older").disabled = !available();
    $("empty").hidden = rows.length > 0;
    if (pinnedElsewhere)
      $("empty").textContent = "This tab belongs to another host. Select that host to continue.";
    else
      $("empty").textContent = current
        ? "No conversation history returned yet."
        : "Choose a conversation or start an agent.";
  }
  function applyNewDefaults(draft) {
    const last = memory();
    if (!draft.touchedWorkspace && !draft.workspace) {
      const only = state.workspaces.length === 1 ? state.workspaces[0] : undefined;
      const remembered = state.workspaces.find((row) => row.id === last.workspace);
      if (only || remembered) draft.workspace = (only || remembered).id;
    }
    if (!draft.touchedProvider && !draft.provider) {
      const ready = readyProviders();
      const choice =
        ready.find((row) => row.id === last.provider) ||
        (ready.length === 1 ? ready[0] : undefined);
      if (choice) {
        draft.provider = choice.id;
        if (!draft.model && last.provider === choice.id && last.model) {
          draft.model = last.model;
          draft.label = last.label || "";
        }
      }
    }
  }
  function startBlocker(draft) {
    if (!available()) return "Connect to a host to start an agent.";
    if (state.busy || draft.starting) return "";
    if (!state.workspaces.length)
      return "This host has no workspace yet. Create one in Studio, then refresh.";
    if (!state.providers.some((row) => row.available))
      return "No provider is available on this host. Open Studio to set one up.";
    if (!state.workspaces.some((row) => row.id === draft.workspace)) return "Choose a workspace.";
    if (!state.providers.some((row) => row.id === draft.provider && row.available))
      return "Choose a provider.";
    if (!draft.model.trim()) return "Choose a model, or enter a model ID.";
    return "";
  }
  function providerSummary(draft) {
    if (!state.providers.length) return "";
    const current = state.providers.find((row) => row.id === draft.provider);
    if (current)
      return current.available
        ? `${current.id} is available on this host.`
        : `${current.id} is unavailable on this host.`;
    const ready = readyProviders().length;
    return `${ready} of ${state.providers.length} providers available on this host.`;
  }
  function renderNew() {
    if (!host.scopeKey) return;
    const draft = form();
    applyNewDefaults(draft);
    setOptions(
      $("new-workspace"),
      [["", "Choose workspace"], ...state.workspaces.map((row) => [row.id, row.name])],
      draft.workspace,
    );
    setOptions(
      $("new-provider"),
      [
        ["", "Choose provider"],
        ...state.providers.map((row) =>
          row.available ? [row.id, row.id] : [row.id, `${row.id} · unavailable`, true],
        ),
      ],
      draft.provider,
    );
    $("new-provider-status").textContent = providerSummary(draft);
    $("new-model").textContent = draft.model
      ? `${modelLabel(draft.provider, draft.model, draft.label)} · ${draft.provider}`
      : "Choose model";
    $("new-model").title = draft.model;
    $("new-model").disabled = !draft.provider || !available();
    if (document.activeElement !== $("manual-model")) $("manual-model").value = draft.model;
    const blocker = startBlocker(draft);
    $("start").disabled = !!blocker || !available() || !!state.busy || !!draft.starting;
    const problem =
      providerProblem() ||
      (available() && !state.workspaces.length
        ? "This host has no workspace yet. Create one in Studio, then refresh."
        : "");
    $("start-reason").textContent =
      problem && blocker ? "Start is unavailable until this is fixed." : blocker;
    $("new-notice").hidden = !problem;
    $("new-notice-text").textContent = problem;
  }
  const config = () => configs.get(host.scopeKey);
  const configValues = (source) => ({
    enabled: source.enabled,
    orchestrator: structuredClone(source.orchestrator),
    subAgents: structuredClone(source.subAgents),
    ...(source.maxWorkers === undefined ? {} : { maxWorkers: source.maxWorkers }),
  });
  function reconcileConfig(local) {
    if (previousOrchestrationStatus === "saving" && state.orchestrationStatus === "ready") {
      local.base = configValues(state.orchestration);
      local.draft = configValues(state.orchestration);
      local.workers = String(state.orchestration.maxWorkers ?? "");
      local.unknown = false;
      local.saving = false;
      local.rowIds = local.draft.subAgents.map(() => crypto.randomUUID());
      local.baseRowIds = [...local.rowIds];
      local.rowChoices = new Map();
      local.baseRowChoices = new Map();
      $("orchestration-feedback").textContent = "Saved by host.";
    } else if (state.orchestrationStatus === "unknown") {
      local.unknown = true;
      local.saving = false;
      $("orchestration-feedback").textContent =
        "Save result unknown. Your edits are kept. Reload from host and review before retrying.";
    } else if (
      previousOrchestrationStatus === "loading" &&
      state.orchestrationStatus === "ready" &&
      local.unknown
    ) {
      local.base = configValues(state.orchestration);
      local.unknown = false;
      local.baseRowIds = local.base.subAgents.map(() => crypto.randomUUID());
      local.baseRowChoices = new Map();
      $("orchestration-feedback").textContent =
        "Reloaded host values. Your edits remain; review them before saving again.";
    }
  }
  function ensureConfig() {
    if (!config() && state.orchestration)
      configs.set(host.scopeKey, {
        base: configValues(state.orchestration),
        draft: configValues(state.orchestration),
        workers: String(state.orchestration.maxWorkers ?? ""),
        unknown: false,
        saving: false,
        rowIds: state.orchestration.subAgents.map(() => crypto.randomUUID()),
        rowChoices: new Map(),
      });
    const local = config();
    if (local && !local.baseRowIds) {
      local.baseRowIds = [...local.rowIds];
      local.baseRowChoices = new Map(local.rowChoices);
    }
    return local;
  }
  function renderConfig(force = false) {
    if (!host.scopeKey) return;
    const local = ensureConfig();
    const problem = providerProblem();
    $("orchestration-notice").hidden = !problem;
    $("orchestration-notice-text").textContent = problem;
    if (!local) {
      $("enabled").disabled = true;
      $("orchestration-feedback").textContent =
        state.orchestrationStatus === "error"
          ? "Orchestration unavailable. Open Studio for recovery."
          : "Loading host settings…";
      $("save-orchestration").disabled = true;
      return;
    }
    reconcileConfig(local);
    $("enabled").checked = local.draft.enabled;
    if (state.orchestrationStatus === "error") local.saving = false;
    const saving = local.saving || state.orchestrationStatus === "saving";
    $("enabled").disabled = !available() || saving;
    $("workers").disabled = state.orchestration?.maxWorkersSupported !== true || saving;
    if (document.activeElement !== $("workers")) $("workers").value = local.workers;
    $("workers").placeholder =
      state.orchestration?.maxWorkersSupported === true ? "Host default" : "Not reported";
    $("workers-hint").textContent = $("workers").disabled
      ? "Worker-limit capability is unavailable through this connection. Manage it in Studio."
      : "Whole number from 1 to 10.";
    const rows = [
      ["orchestrator", local.draft.orchestrator],
      ...local.draft.subAgents.map((row, index) => [index, row]),
    ];
    // Preserve a focused native select while canonical updates arrive.
    if (force || saving || !$("orchestration-models").contains(document.activeElement))
      $("orchestration-models").replaceChildren(
        ...rows.map(([index, entry]) => createConfigRow(local, saving, index, entry)),
      );
    validateConfig();
  }
  function setConfigProviders(provider, entry) {
    const choices = state.providers
      .filter((value) => value.available)
      .map((value) => [value.id, value.id]);
    if (entry && !choices.some((value) => value[0] === entry.provider))
      choices.push([entry.provider, `${entry.provider} · Unavailable`]);
    setOptions(provider, [["", "Choose provider"], ...choices], entry?.provider);
  }
  function createConfigRow(local, saving, index, entry) {
    const rowId = index === "orchestrator" ? "orchestrator" : local.rowIds[index];
    const row = node("div", undefined, "model-row");
    row.append(node("label", index === "orchestrator" ? "Orchestrator" : `Helper ${index + 1}`));
    const provider = node("select");
    provider.setAttribute(
      "aria-label",
      `${index === "orchestrator" ? "Orchestrator" : "Helper"} provider`,
    );
    setConfigProviders(provider, entry);
    const getEntry = () =>
      index === "orchestrator" ? local.draft.orchestrator : local.draft.subAgents[index];
    const setEntry = (value) => {
      if (index === "orchestrator") local.draft.orchestrator = value;
      else local.draft.subAgents[index] = value;
    };
    provider.disabled = saving || !available();
    provider.addEventListener("change", () => {
      const current = getEntry();
      if (current?.provider)
        local.rowChoices.set(key(rowId, current.provider), {
          ...current,
          label: local.rowChoices.get(key(rowId, current.provider))?.label,
        });
      const saved = local.rowChoices.get(key(rowId, provider.value));
      setEntry(
        saved
          ? { provider: saved.provider, model: saved.model }
          : { provider: provider.value, model: "" },
      );
      provider.blur();
      renderConfig(true);
    });
    row.append(provider);
    const choose = button(
      entry?.model
        ? `${modelLabel(entry.provider, entry.model, local.rowChoices.get(key(rowId, entry.provider))?.label)} · ${entry.provider}`
        : "Choose model",
      () =>
        openPicker(
          getEntry().provider,
          getEntry().model,
          (selected) => {
            const value = { provider: entry.provider, model: selected.id };
            setEntry(value);
            local.rowChoices.set(key(rowId, entry.provider), {
              ...value,
              label: selected.label,
            });
            renderConfig();
          },
          key("orchestration", rowId),
          local.rowChoices.get(key(rowId, entry?.provider))?.label,
        ),
      "field-button",
    );
    const editable = !saving && !!entry?.provider && available();
    choose.disabled = !editable;
    choose.title = entry?.model || "";
    row.append(choose);
    const disclosure = node("details"),
      summary = node("summary", "Enter model ID"),
      manual = node("input");
    manual.value = entry?.model || "";
    manual.disabled = !editable;
    manual.maxLength = 256;
    manual.setAttribute("aria-label", "Exact model ID");
    manual.addEventListener("input", () => {
      if (entry?.provider) {
        setEntry({ provider: entry.provider, model: manual.value });
        local.rowChoices.set(key(rowId, entry.provider), {
          provider: entry.provider,
          model: manual.value,
        });
        choose.textContent = manual.value || "Choose model";
        choose.title = manual.value;
        validateConfig();
      }
    });
    disclosure.append(summary, manual);
    row.append(disclosure);
    if (index !== "orchestrator")
      row.append(
        button(
          "Remove helper",
          () => {
            local.draft.subAgents.splice(index, 1);
            local.rowIds.splice(index, 1);
            renderConfig(true);
          },
          "ghost",
        ),
      );
    else
      row.append(
        button(
          "Clear orchestrator",
          () => {
            setEntry(null);
            renderConfig(true);
          },
          "ghost",
        ),
      );
    if (saving)
      for (const control of row.querySelectorAll("button,input,select")) control.disabled = true;
    return row;
  }
  function configPatch() {
    const local = config(),
      patch = {};
    if (!local) return patch;
    for (const field of ["enabled", "orchestrator", "subAgents", "maxWorkers"])
      if (JSON.stringify(local.draft[field]) !== JSON.stringify(local.base[field]))
        patch[field] = local.draft[field];
    return patch;
  }
  function validateConfig() {
    const local = config();
    if (!local) return;
    const models = [local.draft.orchestrator, ...local.draft.subAgents].filter(Boolean);
    const invalidModel = models.some((row) => !row.provider || !row.model.trim());
    const invalidWorkers = !$("workers").disabled && !/^(?:[1-9]|10)$/.test(local.workers);
    const changed = Object.keys(configPatch()).length > 0;
    $("save-orchestration").disabled =
      !available() ||
      state.orchestrationStatus !== "ready" ||
      local.unknown ||
      local.saving ||
      invalidModel ||
      invalidWorkers ||
      !changed;
    $("revert-orchestration").disabled =
      !changed || local.saving || state.orchestrationStatus === "saving";
    $("reload-orchestration").disabled = local.saving || state.orchestrationStatus === "saving";
    $("add-helper").disabled =
      local.draft.subAgents.length >= 128 || local.saving || state.orchestrationStatus === "saving";
    if (invalidModel || invalidWorkers)
      $("orchestration-feedback").textContent = invalidModel
        ? "Choose a provider and model for each row."
        : "Enter a whole number from 1 to 10.";
  }
  function openPicker(provider, selected, choose, owner = "new", savedLabel) {
    const memoryKey = key(host.scopeKey, owner, provider);
    picker = {
      provider,
      selected,
      savedLabel,
      choose,
      memoryKey,
      scopeKey: host.scopeKey,
      trigger: document.activeElement,
    };
    $("model-search").value = pickerMemory.get(memoryKey) || "";
    $("picker").showModal();
    $("model-search").focus();
    send({ type: "loadModelCatalog", providerId: provider });
    renderPicker();
  }
  function closePicker() {
    if (picker) pickerMemory.set(picker.memoryKey, $("model-search").value);
    const trigger = picker?.trigger;
    picker = undefined;
    $("picker").close();
    if (trigger?.isConnected) trigger.focus();
    else $("orchestration-back").focus();
  }
  function catalogStatus(catalog, providerAvailable, count) {
    if (!providerAvailable)
      return "This provider is not available on this host. Open Studio to set it up. Your selected model is kept.";
    if (!catalog || catalog.status === "loading")
      return catalog?.stale ? "Refreshing models · Last received choices" : "Loading models…";
    if (catalog.status === "error")
      return catalog.stale
        ? "Could not refresh · Last received choices"
        : "Could not load this provider's models. Retry, check the provider in Studio, or enter a model ID instead.";
    if (!catalog.models.length)
      return "This provider returned no models. Check it in Studio, or enter a model ID instead.";
    return count ? `${count} models` : "No models match your search.";
  }
  function renderPicker() {
    if (!picker || picker.scopeKey !== host.scopeKey) return;
    const catalog = state.catalogs?.[picker.provider];
    $("picker-context").textContent = `${picker.provider} · ${host.label || "Selected host"}`;
    const query = $("model-search").value.toLocaleLowerCase();
    const matches = (catalog?.models || []).filter((row) =>
      `${row.label} ${row.id}`.toLocaleLowerCase().includes(query),
    );
    const providerAvailable = state.providers.some(
      (row) => row.id === picker.provider && row.available,
    );
    $("catalog-status").textContent = catalogStatus(catalog, providerAvailable, matches.length);
    $("catalog-retry").hidden = catalog?.status !== "error";
    $("catalog-studio").hidden =
      providerAvailable &&
      catalog?.status !== "error" &&
      !(catalog?.status === "ready" && !catalog.models.length);
    const options = matches.map((row) => {
      const option = button(`${row.id === picker.selected ? "\u2713 " : ""}${row.label}`, () => {
        const target = picker;
        target.choose(row);
        closePicker();
        render();
      });
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(row.id === picker.selected));
      option.append(node("small", row.id));
      option.disabled = !providerAvailable || !available() || catalog.status !== "ready";
      return option;
    });
    if (picker.selected && !(catalog?.models || []).some((row) => row.id === picker.selected)) {
      const saved = node("div", undefined, "saved-model");
      saved.append(
        node("strong", picker.savedLabel || picker.selected),
        node("small", `Saved selection · ${picker.selected} · Not in current catalog`),
      );
      options.unshift(saved);
    }
    $("model-options").replaceChildren(...options);
  }
  function statusText() {
    if (!host.selected) return "Not connected";
    if (pinnedElsewhere) return "Tab belongs to another host";
    return (
      {
        online: "Connected",
        connecting: "Connecting\u2026",
        offline: "Offline",
        denied: "Access denied",
        error: "Connection error",
      }[state.connection] || state.connection
    );
  }
  function render() {
    $("host").textContent = host.label || "No host selected";
    $("status").textContent = statusText();
    $("host-dot").className =
      `dot c-${host.selected ? (pinnedElsewhere ? "error" : state.connection) : "none"}`;
    $("connect").textContent = host.selected ? "Change host" : "Connect";
    $("connect").className =
      host.selected && (available() || pinnedElsewhere) ? "ghost" : "primary";
    const firstRun = !host.selected;
    $("first-run").hidden = !firstRun;
    $("list-body").hidden = firstRun;
    document.querySelector(".tools").hidden = firstRun;
    document.body.dataset.firstRun = String(firstRun);
    const problem = providerProblem();
    $("setup-notice").hidden = !problem || pane !== "list";
    $("setup-notice-text").textContent = problem;
    $("detail").textContent = state.detail || "";
    $("detail").hidden = !state.detail;
    $("new").disabled = !available();
    $("refresh").disabled = !host.selected;
    $("orchestration").disabled = !available();
    renderList();
    renderChat();
    renderNew();
    if (pane === "orchestration") renderConfig();
    renderPicker();
  }
  // eslint-disable-next-line unicorn/require-post-message-target-origin -- VS Code bridge has no targetOrigin parameter.
  $("connect").addEventListener("click", () => vscode.postMessage({ type: "connect" }));
  $("refresh").addEventListener("click", () => send({ type: "refresh" }));
  for (const id of ["search", "filter", "status-filter"])
    $(id).addEventListener("input", renderList);
  $("new").addEventListener("click", () => show("new"));
  $("back").addEventListener("click", () => show("list"));
  $("new-back").addEventListener("click", () => show("list"));
  $("orchestration-back").addEventListener("click", () => show("list"));
  $("studio").addEventListener("click", () => send({ type: "openStudio" }));
  for (const id of ["welcome-studio", "setup-studio", "new-notice-studio", "catalog-studio"])
    $(id).addEventListener("click", () => send({ type: "openStudio" }));
  $("welcome-connect").addEventListener("click", () => vscode.postMessage({ type: "connect" }));
  $("model-info-studio").addEventListener("click", () => send({ type: "openStudio" }));
  $("orchestration-studio").addEventListener("click", () => send({ type: "openStudio" }));
  $("desktop").addEventListener("click", () => send({ type: "openDesktop" }));
  $("editor").addEventListener("click", () => {
    if (agent()) send({ type: "openEditor", agentId: agent().id });
  });
  $("archive").addEventListener("click", () => {
    if (agent()) send({ type: "archive", agentId: agent().id });
  });
  $("stop").addEventListener("click", () => {
    if (agent()) send({ type: "stop", agentId: agent().id });
  });
  $("older").addEventListener("click", () => {
    if (agent()) {
      $("history").dataset.loadingOlder = "true";
      send({ type: "loadOlderHistory", agentId: agent().id });
    }
  });
  $("draft").addEventListener("input", () => {
    if (activeDraftKey)
      draftRevisions.set(activeDraftKey, (draftRevisions.get(activeDraftKey) || 0) + 1);
    saveDraft();
    renderChat();
  });
  let composing = false;
  $("draft").addEventListener("compositionstart", () => {
    composing = true;
  });
  $("draft").addEventListener("compositionend", () => {
    composing = false;
  });
  $("draft").addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      (event.ctrlKey || event.metaKey) &&
      !event.isComposing &&
      !composing
    ) {
      event.preventDefault();
      if (!$("send").disabled) $("composer").requestSubmit();
    }
  });
  $("composer").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("send").disabled || !agent()) return;
    const requestId = crypto.randomUUID(),
      text = $("draft").value;
    pending.set(requestId, {
      key: activeDraftKey,
      revision: draftRevisions.get(activeDraftKey) || 0,
      text,
      scopeKey: host.scopeKey,
      agentId: agent().id,
    });
    $("feedback").textContent = "Sending…";
    send({ type: "send", agentId: agent().id, text, requestId });
    renderChat();
  });
  $("model-details").addEventListener("click", () => {
    const current = agent();
    if (!current) return;
    renderAgentSettings(current);
    $("model-info").showModal();
  });
  $("model-info-close").addEventListener("click", () => $("model-info").close());
  $("change-agent-model").addEventListener("click", () => {
    const current = agent();
    if (!current || $("change-agent-model").disabled) return;
    const scopeKey = host.scopeKey;
    $("model-info").close();
    openPicker(
      current.provider,
      current.model,
      (row) => {
        if (host.scopeKey !== scopeKey || agent()?.id !== current.id) return;
        send({ type: "setAgentSetting", agentId: current.id, setting: "model", value: row.id });
      },
      `agent:${current.id}`,
    );
  });
  $("agent-mode").addEventListener("change", () => {
    const draftKey = key(host.scopeKey, agent()?.id);
    settingDrafts.set(draftKey, { ...settingDrafts.get(draftKey), mode: $("agent-mode").value });
    $("apply-agent-mode").disabled = $("agent-mode").disabled || !$("agent-mode").value;
  });
  $("agent-thinking").addEventListener("change", () => {
    const draftKey = key(host.scopeKey, agent()?.id);
    settingDrafts.set(draftKey, {
      ...settingDrafts.get(draftKey),
      thinking: $("agent-thinking").value,
    });
    renderAgentSettings(agent());
  });
  for (const setting of ["mode", "thinking"]) {
    $(`apply-agent-${setting}`).addEventListener("click", () => {
      if ($(`apply-agent-${setting}`).disabled || !agent()) return;
      send({
        type: "setAgentSetting",
        agentId: agent().id,
        setting,
        value: $(`agent-${setting}`).value || null,
      });
    });
  }
  $("new-workspace").addEventListener("change", () => {
    form().workspace = $("new-workspace").value;
    form().touchedWorkspace = true;
    renderNew();
  });
  $("new-provider").addEventListener("change", () => {
    const draft = form();
    draft.models[draft.provider] = { model: draft.model, label: draft.label };
    draft.provider = $("new-provider").value;
    draft.touchedProvider = true;
    const saved = draft.models[draft.provider];
    const last = memory();
    draft.model = saved?.model || (last.provider === draft.provider ? last.model || "" : "");
    draft.label =
      saved?.label || (saved || last.provider !== draft.provider ? "" : last.label || "");
    renderNew();
  });
  $("new-model").addEventListener("click", () => {
    const draft = form();
    openPicker(
      draft.provider,
      draft.model,
      (row) => {
        draft.model = row.id;
        draft.label = row.label;
      },
      "new",
      draft.label,
    );
  });
  $("manual-model").addEventListener("input", () => {
    form().model = $("manual-model").value;
    form().label = "";
    renderNew();
  });
  $("start").addEventListener("click", () => {
    if ($("start").disabled) return;
    const draft = form();
    draft.starting = true;
    remember({
      workspace: draft.workspace,
      provider: draft.provider,
      model: draft.model,
      label: draft.label,
    });
    renderNew();
    $("new-feedback").textContent = "Starting agent…";
    send({
      type: "start",
      workspaceId: draft.workspace,
      providerId: draft.provider,
      model: draft.model,
    });
  });
  $("orchestration").addEventListener("click", () => {
    show("orchestration");
    send({ type: "loadOrchestration" });
  });
  $("enabled").addEventListener("change", () => {
    if (config()) {
      config().draft.enabled = $("enabled").checked;
      validateConfig();
    }
  });
  $("add-helper").addEventListener("click", () => {
    if (config()) {
      config().draft.subAgents.push({ provider: "", model: "" });
      config().rowIds.push(crypto.randomUUID());
      renderConfig();
    }
  });
  $("workers").addEventListener("input", () => {
    if (config()) {
      config().workers = $("workers").value;
      if (/^(?:[1-9]|10)$/.test(config().workers))
        config().draft.maxWorkers = Number(config().workers);
      validateConfig();
    }
  });
  $("save-orchestration").addEventListener("click", () => {
    if (!$("save-orchestration").disabled) {
      const patch = configPatch();
      config().saving = true;
      renderConfig();
      $("orchestration-feedback").textContent = "Saving…";
      send({ type: "saveOrchestration", patch });
    }
  });
  $("revert-orchestration").addEventListener("click", () => {
    const local = config();
    if (local) {
      local.draft = structuredClone(local.base);
      local.rowIds = [...local.baseRowIds];
      local.rowChoices = new Map(local.baseRowChoices);
      local.workers = String(local.base.maxWorkers ?? "");
      renderConfig(true);
    }
  });
  $("reload-orchestration").addEventListener("click", () => {
    if (config()) config().unknown = true;
    send({ type: "loadOrchestration" });
  });
  $("picker-close").addEventListener("click", closePicker);
  $("picker").addEventListener("cancel", (event) => {
    event.preventDefault();
    closePicker();
  });
  $("model-search").addEventListener("input", renderPicker);
  $("catalog-retry").addEventListener("click", () => {
    if (picker) send({ type: "loadModelCatalog", providerId: picker.provider });
  });
  $("picker").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePicker();
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    const options = [...$("model-options").querySelectorAll("button:not(:disabled)")];
    if (!options.length) return;
    event.preventDefault();
    const index = options.indexOf(document.activeElement);
    options[
      (index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length
    ].focus();
  });
  function receiveHost(update) {
    saveDraft();
    if (config()?.saving) {
      config().saving = false;
      config().unknown = true;
    }
    if (pending.size) {
      pending.clear();
      $("feedback").textContent =
        "Connection changed. Drafts kept; review history before retrying.";
    }
    const changed = host.scopeKey !== update.host.scopeKey;
    host = update.host;
    runtimeSettingsAvailable = update.runtimeSettingsAvailable === true;
    document.body.dataset.pinned = String(!!update.pinned);
    pinnedElsewhere = update.pinnedElsewhere;
    state = empty();
    previousOrchestrationStatus = undefined;
    if (changed) {
      activeDraftKey = undefined;
      $("draft").value = "";
      if (picker) closePicker();
      $("model-info").close();
      show(update.pinned ? "chat" : "list");
    }
    render();
  }
  function receiveState(update) {
    const before = state;
    previousOrchestrationStatus = before.orchestrationStatus;
    previousBusy = !!before.busy;
    state = update.state;
    if (state.orchestrationStatus === "loading" && before.orchestrationStatus !== "loading")
      show("orchestration");
    if (form().starting && previousBusy && !state.busy) {
      form().starting = false;
      $("new-feedback").textContent =
        state.detail || "Agent request completed. Review the selected conversation.";
      if (!state.detail && state.selectedAgentId) show("chat");
    }
    render();
    previousOrchestrationStatus = state.orchestrationStatus;
  }
  function receiveSendResult(update) {
    const sent = pending.get(update.requestId);
    if (!sent || sent.scopeKey !== update.scopeKey || sent.agentId !== update.agentId) return;
    pending.delete(update.requestId);
    saveDraft();
    if (
      update.ok &&
      (draftRevisions.get(sent.key) || 0) === sent.revision &&
      drafts.get(sent.key) === sent.text
    ) {
      drafts.delete(sent.key);
      if (activeDraftKey === sent.key) $("draft").value = "";
    }
    $("feedback").textContent = update.ok
      ? "Message accepted by host."
      : "Send result not confirmed. Draft kept; review history before retrying.";
    renderChat();
  }
  window.addEventListener("message", (event) => {
    const update = event.data;
    if (!update || typeof update !== "object") return;
    if (update.type === "host") {
      receiveHost(update);
      return;
    }
    if (update.scopeKey !== host.scopeKey) return;
    if (update.type === "state") receiveState(update);
    else if (update.type === "sendResult") receiveSendResult(update);
  });
  document.body.dataset.pane = "list";
  render();
  // eslint-disable-next-line unicorn/require-post-message-target-origin -- VS Code bridge, not Window.
  vscode.postMessage({ type: "ready" });
})();
