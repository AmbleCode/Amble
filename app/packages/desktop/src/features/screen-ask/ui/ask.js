// The capture overlay. Every value from the screen or the model is written with textContent or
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
  let mode = "region";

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

  function place(element, rect) {
    element.style.left = `${rect.x}px`;
    element.style.top = `${rect.y}px`;
    element.style.width = `${rect.width}px`;
    element.style.height = `${rect.height}px`;
  }

  // Under the selection; above it, or over its bottom edge, when there is no room.
  function placeCard() {
    const card = byId("card");
    if (card.hidden) return;
    const picked = state.capture?.kind === "picture" ? state.capture.rect : null;
    const anchor = picked || { ...state.cursor, width: 0, height: 16 };
    const gap = 10;
    const { offsetWidth: width, offsetHeight: height } = card;
    let top = anchor.y + anchor.height + gap;
    if (top + height > window.innerHeight - 8) top = anchor.y - height - gap;
    if (top < 8) top = window.innerHeight - height - 8;
    const left = anchor.x + anchor.width / 2 - width / 2;
    card.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
    card.style.top = `${Math.max(8, top)}px`;
  }

  function renderCapture() {
    const capture = state.capture;
    const isPicture = capture?.kind === "picture";
    byId("card").hidden = !capture;
    byId("selection").hidden = !isPicture;
    byId("surface").classList.toggle("picked", isPicture);
    byId("text").hidden = capture?.kind !== "text";
    if (!isPicture) {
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
      place(byId("selection"), capture.rect);
      renderPicture(capture);
      byId("hint").textContent = "Drag over the selection to black out anything private";
    }
  }

  function renderMode() {
    const text = state.capture?.kind === "text";
    byId("use-text").setAttribute("aria-pressed", String(text));
    byId("region").setAttribute("aria-pressed", String(!text && mode === "region"));
    byId("window").setAttribute("aria-pressed", String(!text && mode === "window"));
    if (mode !== "window" || state.capture?.kind === "picture") byId("hover").hidden = true;
  }

  function render(next) {
    const hadCard = !byId("card").hidden;
    state = next;
    const busy = Boolean(state.busy);
    const frozen = byId("frozen");
    frozen.hidden = !state.frozen;
    if (state.frozen && frozen.getAttribute("src") !== state.frozen) frozen.src = state.frozen;
    byId("use-text").disabled = busy || !state.textAvailable;
    byId("region").disabled = busy || !state.frozen;
    byId("window").disabled = busy || !state.windows.length;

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

    renderCapture();
    renderMode();
    renderTargets();
    // For the chat draft there is no question or model, only the picture.
    byId("form").hidden = state.attach;
    byId("use-text").hidden = state.attach;
    byId("attach-row").hidden = !state.attach;
    byId("attach").disabled = busy || state.capture?.kind !== "picture";
    byId("remove").disabled = busy;
    byId("send").disabled = busy || !state.capture || !state.targets.length;
    byId("send").textContent = state.busy === "sending" ? "Sending..." : "Send";
    byId("answer").hidden = !state.answer;
    byId("answer-text").textContent = state.answer || "";
    placeCard();
    if (!hadCard && state.capture) byId(state.attach ? "attach" : "question").focus();
  }

  function point(event) {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * canvas.width,
      y: ((event.clientY - box.top) / box.height) * canvas.height,
    };
  }

  function between(start, end) {
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };
  }

  // The topmost window under the pointer.
  function windowAt(event) {
    return state.windows.find(
      ({ rect }) =>
        event.clientX >= rect.x &&
        event.clientX < rect.x + rect.width &&
        event.clientY >= rect.y &&
        event.clientY < rect.y + rect.height,
    );
  }

  // A drag on the selection blacks out part of it; a drag anywhere else picks a new region.
  const surface = byId("surface");
  surface.addEventListener("pointerdown", (event) => {
    if (!state || state.busy || event.button !== 0) return;
    surface.setPointerCapture(event.pointerId);
    if (event.target === canvas) {
      const start = point(event);
      drag = { kind: "black-out", start, x: start.x, y: start.y, width: 0, height: 0 };
    } else if (mode === "window") {
      const found = windowAt(event);
      if (found) act({ type: "window", id: found.id });
    } else if (state.frozen) {
      const start = { x: event.clientX, y: event.clientY };
      drag = { kind: "region", start, ...between(start, start) };
    }
  });
  surface.addEventListener("pointermove", (event) => {
    if (drag?.kind === "black-out") {
      Object.assign(drag, between(drag.start, point(event)));
      drawPicture();
    } else if (drag) {
      Object.assign(drag, between(drag.start, { x: event.clientX, y: event.clientY }));
      byId("marquee").hidden = false;
      place(byId("marquee"), drag);
    } else if (state && mode === "window" && state.capture?.kind !== "picture") {
      const found = state.busy ? null : windowAt(event);
      byId("hover").hidden = !found;
      if (!found) return;
      place(byId("hover"), found.rect);
      byId("hover-label").textContent = `${found.app} — ${found.title}`;
    }
  });
  surface.addEventListener("pointerup", () => {
    if (!drag) return;
    const { kind, x, y, width, height } = drag;
    drag = null;
    byId("marquee").hidden = true;
    const least = kind === "region" ? 4 : 2;
    if (width >= least && height >= least) act({ type: kind, rect: { x, y, width, height } });
    else if (kind === "black-out") drawPicture();
  });
  surface.addEventListener("pointercancel", () => {
    drag = null;
    byId("marquee").hidden = true;
    drawPicture();
  });

  function choose(next) {
    mode = next;
    if (state.capture) act({ type: "remove" });
    renderMode();
  }

  byId("use-text").addEventListener("click", () => act({ type: "use-text" }));
  byId("region").addEventListener("click", () => choose("region"));
  byId("window").addEventListener("click", () => choose("window"));
  byId("close").addEventListener("click", () => act({ type: "close" }));
  byId("remove").addEventListener("click", () => act({ type: "remove" }));
  byId("attach").addEventListener("click", () => act({ type: "attach" }));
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

  new ResizeObserver(() => state && placeCard()).observe(byId("card"));
  bridge.onState(render);
  bridge.ready().then(render);
})();
