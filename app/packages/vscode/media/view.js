/* Local-only webview. All authority and safe DTO projection live in the extension. */
(() => {
  "use strict";
  const bridge = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const drafts = new Map();
  const models = new Map();
  const agentModels = new Map();
  const settingDrafts = new Map();
  const pending = new Map();
  let serial = 0;
  let state = { connection: "connecting", workspaces: [], agents: [], providers: [] };
  let key = "";
  // VS Code's acquired Webview API requires one argument; it is not Window.postMessage.
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  const post = (message) => bridge.postMessage(message);
  const draftKey = () =>
    JSON.stringify([
      state.hostScope || "",
      state.selectedAgentId || "",
      state.selectedAgentId ? "" : state.selectedWorkspaceId || "",
      state.selectedAgentId ? "" : state.selectedProviderId || "",
    ]);
  const modelKey = () => JSON.stringify([state.hostScope || "", state.selectedProviderId || ""]);
  const settingKey = () => JSON.stringify([state.hostScope || "", state.selectedAgentId || ""]);
  function saveDraft() {
    if (key) drafts.set(key, $("draft").value);
  }
  function options(control, rows, selected, empty, retainUnknown = false) {
    control.replaceChildren();
    const placeholder = new Option(empty, "");
    control.add(placeholder);
    rows.forEach((row) => {
      const option = new Option(row.name || row.id, row.id);
      option.disabled = row.available === false;
      control.add(option);
    });
    const known = !selected || rows.some((row) => row.id === selected);
    if (retainUnknown && !known) {
      const retained = new Option(`Saved selection · ${selected}`, selected);
      retained.disabled = true;
      control.add(retained);
    }
    control.value = known || retainUnknown ? selected || "" : "";
    return known;
  }
  function restoreSelectedDraft() {
    saveDraft();
    const next = draftKey();
    if (key !== next) {
      key = next;
      $("draft").value = drafts.get(key) || "";
      $("feedback").textContent = "";
    }
  }
  function renderConnection(online) {
    $("status").textContent =
      {
        online: "Connected",
        connecting: "Connecting…",
        offline: "Offline",
        denied: "Access denied",
        error: "Connection error",
      }[state.connection] || "Offline";
    $("detail").textContent = state.detail || "";
    $("connect").hidden = online;
    $("connect").disabled = state.connection === "connecting";
    $("refresh").disabled = !online || !!state.busy;
  }
  function renderSelection(online) {
    options(
      $("workspace"),
      state.workspaces,
      state.selectedWorkspaceId,
      state.workspaces.length ? "Choose a workspace" : "No workspaces available",
    );
    options(
      $("agent"),
      state.agents.filter((a) => a.workspaceId === state.selectedWorkspaceId),
      state.selectedAgentId,
      "Choose an agent",
    );
    options(
      $("provider"),
      state.providers,
      state.selectedProviderId,
      state.providers.length ? "Choose a provider" : "No providers available",
    );
    ["workspace", "agent", "provider"].forEach((id) => {
      $(id).disabled = !online || !!state.busy;
    });
    $("model").value = models.get(modelKey()) || "";
    $("models").replaceChildren();
    for (const model of state.models || []) $("models").append(new Option(model.label, model.id));
    $("start").disabled =
      !online ||
      !!state.busy ||
      !state.selectedWorkspaceId ||
      !state.providers.some((p) => p.id === state.selectedProviderId && p.available) ||
      !$("model").value.trim();
  }
  function composerHint(online, agent, sending) {
    if (!online) return "Reconnect to send. Your draft is kept here.";
    if (!agent) return "Choose an agent, or choose a provider and model to start one.";
    if (sending) return "Sending… Your draft clears only after acceptance.";
    if (state.busy) return "An action is pending. Your draft is kept here.";
    return `Message ${agent.name}. Ctrl+Enter or ⌘+Enter to send.`;
  }
  function renderComposer(online, agent) {
    const sending = [...pending.values()].some((p) => p.agentId === state.selectedAgentId);
    $("send").disabled = !online || !agent || !!state.busy || sending || !$("draft").value.trim();
    $("stop").disabled =
      !online || !agent || !!state.busy || !["running", "initializing"].includes(agent.status);
    $("hint").textContent = composerHint(online, agent, sending);
  }
  function emptyHistoryText(online, agent) {
    if (!agent) return "Choose an agent to view its conversation.";
    if (!online) return "Offline. Showing the last received conversation when available.";
    return "No messages yet. Send a message to begin.";
  }
  function renderHistory(online, agent) {
    const timeline = state.timeline?.agentId === agent?.id ? state.timeline : undefined;
    $("older").hidden = !timeline?.hasOlder;
    $("older").disabled = !online || !!state.busy;
    $("empty").hidden = !!timeline?.rows.length;
    $("empty").textContent = emptyHistoryText(online, agent);
    const history = $("history");
    const atBottom = history.scrollHeight - history.scrollTop - history.clientHeight < 40;
    $("messages").replaceChildren();
    for (const row of timeline?.rows || []) {
      const article = document.createElement("article");
      const label = document.createElement("h2");
      label.textContent = row.kind;
      const body = document.createElement("p");
      body.textContent = row.text;
      article.append(label, body);
      $("messages").append(article);
    }
    if (atBottom) history.scrollTop = history.scrollHeight;
  }
  function renderPermissions(online, agent) {
    $("permissions").replaceChildren();
    for (const permission of agent?.permissions || []) {
      const section = document.createElement("section");
      section.className = "permission";
      const title = document.createElement("h2");
      title.textContent = permission.title || permission.name;
      const description = document.createElement("p");
      description.textContent = `Provider permission · ${permission.kind}`;
      section.append(title, description);
      for (const action of permission.actions) {
        const button = document.createElement("button");
        button.textContent = action.label;
        button.disabled = !online || !!state.busy;
        button.addEventListener("click", () => {
          if (button.disabled) return;
          post({
            type: "permission",
            agentId: agent.id,
            requestId: permission.id,
            actionId: action.id,
          });
          // Host sets busy and supplies success/failure; do not fabricate resolution.
        });
        section.append(button);
      }
      $("permissions").append(section);
    }
  }
  function render() {
    restoreSelectedDraft();
    const online = state.connection === "online";
    const agent = state.agents.find(
      (a) => a.id === state.selectedAgentId && a.workspaceId === state.selectedWorkspaceId,
    );
    renderConnection(online);
    renderSelection(online);
    renderComposer(online, agent);
    renderHistory(online, agent);
    renderPermissions(online, agent);
    renderAgentSettings(online, agent);
    // Persist selections only: never drafts, provider content, URLs or secrets.
    bridge.setState({
      workspaceId: state.selectedWorkspaceId,
      agentId: state.selectedAgentId,
      providerId: state.selectedProviderId,
    });
  }
  function renderAgentSettings(online, agent) {
    const writable = online && !!agent && !agent.archivedAt && !state.busy;
    $("agent-settings").hidden = !agent;
    renderAgentModel(writable, agent);
    renderAgentMode(writable, agent);
    renderAgentThinking(writable, agent);
    $("agent-settings-notice").textContent =
      agent?.settingNotice ||
      (agent?.thinkingUpdateSupported ? "" : "Update this Amble host to change thinking.");
  }
  function renderAgentModel(writable, agent) {
    $("agent-model").value = agentModels.get(settingKey()) ?? agent?.model ?? "";
    $("agent-models").replaceChildren();
    for (const model of state.agentModels || [])
      $("agent-models").append(new Option(model.label, model.id));
    $("agent-model").disabled = !writable || !agent?.modelUpdateSupported;
    $("set-model").disabled = $("agent-model").disabled || !$("agent-model").value.trim();
  }
  function renderAgentMode(writable, agent) {
    const draft = settingDrafts.get(settingKey()) || {};
    const rows = (agent?.availableModes || []).map((mode) => ({ id: mode.id, name: mode.label }));
    const known = options(
      $("agent-mode"),
      rows,
      draft.mode ?? agent?.currentModeId,
      "Choose mode",
      true,
    );
    $("agent-mode").disabled = !writable || !agent?.availableModes?.length;
    $("set-mode").disabled = $("agent-mode").disabled || !$("agent-mode").value || !known;
  }
  function renderAgentThinking(writable, agent) {
    const draft = settingDrafts.get(settingKey()) || {};
    const model = state.agentModels?.find((entry) => entry.id === agent?.model);
    const rows = (model?.thinkingOptions || []).map((option) => ({
      id: option.id,
      name: option.label,
    }));
    const known = options(
      $("agent-thinking"),
      rows,
      draft.thinking ?? agent?.thinkingOptionId,
      "Provider default",
      true,
    );
    $("agent-thinking").disabled = !writable || !agent?.thinkingUpdateSupported;
    $("set-thinking").disabled = $("agent-thinking").disabled || !known;
  }
  $("draft").addEventListener("input", () => {
    saveDraft();
    render();
  });
  $("model").addEventListener("input", () => {
    models.set(modelKey(), $("model").value);
    render();
  });
  for (const [control, field, type] of [
    ["workspace", "workspaceId", "selectWorkspace"],
    ["agent", "agentId", "selectAgent"],
    ["provider", "providerId", "selectProvider"],
  ]) {
    $(control).addEventListener("change", () => {
      saveDraft();
      if ($(control).value) post({ type, [field]: $(control).value });
    });
  }
  $("connect").addEventListener("click", () => post({ type: "connect" }));
  $("refresh").addEventListener("click", () => post({ type: "refresh" }));
  $("start").addEventListener("click", () => {
    if (!$("start").disabled)
      post({
        type: "start",
        workspaceId: state.selectedWorkspaceId,
        providerId: state.selectedProviderId,
        model: $("model").value.trim(),
      });
  });
  $("stop").addEventListener("click", () => {
    if (!$("stop").disabled) post({ type: "stop", agentId: state.selectedAgentId });
  });
  $("agent-model").addEventListener("input", () => {
    agentModels.set(settingKey(), $("agent-model").value);
    $("set-model").disabled = $("agent-model").disabled || !$("agent-model").value.trim();
  });
  $("agent-mode").addEventListener("change", () => {
    settingDrafts.set(settingKey(), {
      ...settingDrafts.get(settingKey()),
      mode: $("agent-mode").value,
    });
    $("set-mode").disabled = $("agent-mode").disabled || !$("agent-mode").value;
  });
  $("agent-thinking").addEventListener("change", () => {
    settingDrafts.set(settingKey(), {
      ...settingDrafts.get(settingKey()),
      thinking: $("agent-thinking").value,
    });
    render();
  });
  for (const [control, setting] of [
    ["model", "model"],
    ["mode", "mode"],
    ["thinking", "thinking"],
  ]) {
    $(`set-${control}`).addEventListener("click", () => {
      if ($(`set-${control}`).disabled) return;
      post({
        type: "setAgentSetting",
        agentId: state.selectedAgentId,
        setting,
        value: $(`agent-${control}`).value.trim() || null,
      });
    });
  }
  $("older").addEventListener("click", () => {
    if (!$("older").disabled) post({ type: "loadOlderHistory", agentId: state.selectedAgentId });
  });
  $("composer").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("send").disabled) return;
    const requestId = `view-${Date.now()}-${++serial}`;
    const text = $("draft").value;
    pending.set(requestId, { key, text, agentId: state.selectedAgentId });
    post({ type: "send", agentId: state.selectedAgentId, text, requestId });
    render();
  });
  $("draft").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      $("composer").requestSubmit();
    }
  });
  window.addEventListener("message", (event) => {
    const message = event.data;
    if (message?.type === "state") {
      state = message.state;
      render();
    }
    if (message?.type === "sendResult") {
      const sent = pending.get(message.requestId);
      if (!sent || sent.agentId !== message.agentId) return;
      saveDraft();
      pending.delete(message.requestId);
      if (message.ok && drafts.get(sent.key) === sent.text) {
        drafts.delete(sent.key);
        if (key === sent.key) $("draft").value = "";
      }
      if (key === sent.key)
        $("feedback").textContent = message.ok
          ? "Message accepted."
          : "Message was not accepted. Your draft is kept; try again.";
      render();
    }
  });
  render();
  post({ type: "ready" });
})();
