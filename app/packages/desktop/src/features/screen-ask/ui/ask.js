// The ask window. Every value from the screen or the model is written with textContent or
// a canvas: nothing is parsed as HTML or Markdown, so it cannot load or open anything.
(() => {
  const bridge = window.screenAsk;
  const byId = (id) => document.getElementById(id);
  const act = (action) => bridge.act(action);

  const NOTICES = {
    permissions: "Amble needs a system permission first",
    "password-field": "A password field is active, so no text was read",
    "excluded-app": "This app is excluded, so no text was read",
    "focus-moved": "The active app changed, so no text was read",
    "check-failed": "Amble could not check for password fields, so no text was read",
    "capture-failed": "Unable to capture the screen",
    "window-unchecked": "Amble could not check this window for password fields",
    "hidden-areas": "Excluded apps and password fields are blacked out",
    "no-windows": "No windows to pick",
    "no-model": "No model can answer this yet. Add a Claude account or an OpenAI API key",
    "host-unavailable": "Amble's background service on this computer is not available",
    "answer-failed": "Unable to get an answer",
  };
  const PERMISSIONS = { screen: "Screen Recording", accessibility: "Accessibility" };

  let state = null;
  let picture = null;
  let pictureUrl = null;
  let textShown = null;
  let drag = null;

  const canvas = byId("canvas");
  const context = canvas.getContext("2d");

  function option(value, label) {
    const element = document.createElement("option");
    element.value = value;
    element.textContent = label;
    return element;
  }

  function button(label, onClick) {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.addEventListener("click", onClick);
    return element;
  }

  function currentTarget() {
    return state.targets.find((target) => target.provider === byId("provider").value);
  }

  function renderModels(selected) {
    const target = currentTarget();
    const models = target ? target.models : [];
    byId("model").replaceChildren(...models.map((model) => option(model.id, model.label)));
    if (models.some((model) => model.id === selected)) byId("model").value = selected;
    renderDestination();
  }

  function renderDestination() {
    const target = currentTarget();
    byId("destination").textContent = target
      ? `Your question and what is shown above go to ${target.providerLabel}. The model has no tools.`
      : "";
  }

  function renderTargets() {
    const select = byId("provider");
    const known = [...select.options].map((entry) => entry.value).join("\n");
    if (known === state.targets.map((target) => target.provider).join("\n")) return;
    select.replaceChildren(
      ...state.targets.map((target) => option(target.provider, target.providerLabel)),
    );
    if (state.provider) select.value = state.provider;
    renderModels(state.model);
  }

  function drawPicture() {
    if (!picture) return;
    context.drawImage(picture, 0, 0);
    if (!drag) return;
    context.fillStyle = "#000";
    context.fillRect(drag.x, drag.y, drag.width, drag.height);
  }

  function renderPicture(capture) {
    if (capture.dataUrl === pictureUrl) return;
    pictureUrl = capture.dataUrl;
    const image = new Image();
    image.addEventListener("load", () => {
      if (pictureUrl !== capture.dataUrl) return;
      picture = image;
      canvas.width = capture.width;
      canvas.height = capture.height;
      drawPicture();
    });
    image.src = capture.dataUrl;
  }

  function renderCapture() {
    const capture = state.capture;
    byId("preview").hidden = !capture;
    byId("empty").hidden = Boolean(capture) || Boolean(state.windows);
    byId("text").hidden = capture?.kind !== "text";
    byId("picture").hidden = capture?.kind !== "picture";
    if (capture?.kind !== "picture") {
      picture = null;
      pictureUrl = null;
      canvas.width = canvas.height = 0;
    }
    if (capture?.kind !== "text") {
      textShown = null;
      byId("text").value = "";
    }
    if (!capture) return;
    byId("source").textContent = `From ${capture.source}`;
    if (capture.kind === "text") {
      // Keep the person's edits when only something else changed.
      if (capture.text !== textShown) byId("text").value = textShown = capture.text;
      byId("hint").textContent = capture.cut
        ? "The selection was too long and has been cut. Delete anything you do not want to send"
        : "Delete anything you do not want to send";
    } else {
      renderPicture(capture);
      byId("hint").textContent = "Drag over the picture to black out anything private";
    }
  }

  function render(next) {
    state = next;
    const busy = Boolean(state.busy);
    byId("use-text").disabled = busy || !state.textAvailable;
    byId("region").disabled = busy;
    byId("windows").disabled = busy;
    byId("use-text").setAttribute("aria-pressed", String(state.capture?.kind === "text"));
    byId("region").setAttribute("aria-pressed", String(state.capture?.kind === "picture"));

    const notice = state.busy === "capturing" ? "Capturing..." : NOTICES[state.notice];
    byId("notice").hidden = !notice;
    byId("notice").textContent = notice || "";

    byId("permissions").hidden = !state.missing.length;
    byId("permissions").replaceChildren(
      ...state.missing.map((permission) =>
        button(`Open ${PERMISSIONS[permission]} settings`, () =>
          act({ type: "open-permission", permission }),
        ),
      ),
    );

    byId("window-list").hidden = !state.windows;
    byId("window-list").replaceChildren(
      ...(state.windows || []).map((entry) => {
        const item = document.createElement("li");
        item.append(
          button(`${entry.app} — ${entry.title}`, () => act({ type: "window", id: entry.id })),
        );
        return item;
      }),
    );

    renderCapture();
    renderTargets();
    byId("remove").disabled = busy;
    byId("send").disabled = busy || !state.capture || !state.targets.length;
    byId("send").textContent = state.busy === "sending" ? "Sending..." : "Send";
    byId("answer").hidden = !state.answer;
    byId("answer-text").textContent = state.answer || "";
  }

  function point(event) {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * canvas.width,
      y: ((event.clientY - box.top) / box.height) * canvas.height,
    };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (state?.busy) return;
    canvas.setPointerCapture(event.pointerId);
    const start = point(event);
    drag = { start, x: start.x, y: start.y, width: 0, height: 0 };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const end = point(event);
    drag.x = Math.min(drag.start.x, end.x);
    drag.y = Math.min(drag.start.y, end.y);
    drag.width = Math.abs(end.x - drag.start.x);
    drag.height = Math.abs(end.y - drag.start.y);
    drawPicture();
  });
  canvas.addEventListener("pointerup", () => {
    if (!drag) return;
    const { x, y, width, height } = drag;
    drag = null;
    if (width >= 2 && height >= 2) act({ type: "black-out", rect: { x, y, width, height } });
    else drawPicture();
  });

  byId("use-text").addEventListener("click", () => act({ type: "use-text" }));
  byId("region").addEventListener("click", () => act({ type: "region" }));
  byId("windows").addEventListener("click", () => act({ type: "windows" }));
  byId("remove").addEventListener("click", () => act({ type: "remove" }));
  byId("copy").addEventListener("click", () => act({ type: "copy" }));
  byId("provider").addEventListener("change", () => renderModels(null));
  byId("form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!state?.capture) return;
    const question = byId("question").value.trim();
    if (!question) {
      byId("question").focus();
      return;
    }
    act({
      type: "send",
      question,
      ...(state.capture.kind === "text" ? { text: byId("text").value } : {}),
      provider: byId("provider").value,
      model: byId("model").value,
    });
  });
  byId("question").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    byId("form").requestSubmit();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") act({ type: "close" });
  });

  bridge.onState(render);
  bridge.ready().then(render);
})();
