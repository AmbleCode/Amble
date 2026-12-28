// The chat window a sent question moves to. Every value from the screen or the model is written
// with textContent or an image from a data URL: nothing is parsed as HTML or Markdown.
(() => {
  const bridge = window.screenAsk;
  const byId = (id) => document.getElementById(id);
  const act = (action) => bridge.act(action);
  let state = null;
  let failed = null;

  function line(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  function answered(turn, index) {
    const copy = line("button", "copy", "Copy");
    copy.type = "button";
    copy.addEventListener("click", () => act({ type: "copy", turn: index }));
    return [line("p", "question", turn.question), line("pre", "answer", turn.answer), copy];
  }

  function renderAbout() {
    const capture = state.capture;
    byId("source").textContent = capture ? `From ${capture.source}` : "Ask Amble";
    const picture = byId("picture");
    picture.hidden = capture?.kind !== "picture";
    if (!picture.hidden && picture.getAttribute("src") !== capture.dataUrl)
      picture.src = capture.dataUrl;
    byId("excerpt").hidden = capture?.kind !== "text";
    byId("excerpt").textContent = capture?.kind === "text" ? capture.text : "";
  }

  function render(next) {
    state = next;
    renderAbout();
    const sending = state.busy === "sending";
    const log = byId("log");
    log.replaceChildren(
      ...state.turns.flatMap(answered),
      ...(state.question ? [line("p", "question", state.question)] : []),
      ...(sending ? [line("p", "hint", "Thinking...")] : []),
    );
    log.scrollTop = log.scrollHeight;

    // Before the first answer the question can always be sent again.
    const unsupported = state.turns.length > 0 && !state.followUps;
    byId("form").hidden = unsupported;
    byId("send").disabled = sending;
    const notice =
      state.notice === "answer-failed"
        ? "Unable to get an answer"
        : unsupported
          ? "Update Amble's background service on this computer to ask follow-ups"
          : null;
    byId("notice").hidden = !notice;
    byId("notice").textContent = notice || "";

    // A question that failed goes back in the box, unless something new is typed there.
    const retry = state.notice === "answer-failed" ? state.question : null;
    if (retry && retry !== failed && !byId("question").value) byId("question").value = retry;
    failed = retry;

    const target = state.targets.find((entry) => entry.provider === state.provider);
    byId("destination").textContent = target
      ? `Goes to ${target.providerLabel} with what you sent. The model has no tools.`
      : "";
  }

  byId("close").addEventListener("click", () => act({ type: "close" }));
  byId("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const question = byId("question").value.trim();
    if (!question || !state || state.busy) return;
    byId("question").value = "";
    failed = null;
    act({ type: "follow-up", question });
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
  bridge.ready().then((first) => {
    render(first);
    return byId("question").focus();
  });
})();
