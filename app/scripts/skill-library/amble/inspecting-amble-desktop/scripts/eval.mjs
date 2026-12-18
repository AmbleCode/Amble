// usage: node eval.mjs <port> "<javascript expression>" [part of the page URL]
const [port, expression, match = ""] = process.argv.slice(2);
if (!/^\d+$/.test(port ?? "") || !expression) {
  console.error('usage: node eval.mjs <port> "<javascript expression>" [part of the page URL]');
  process.exit(2);
}
const targets = await fetch(`http://127.0.0.1:${port}/json/list`)
  .then((response) => response.json())
  .catch(() => {
    console.error(
      `Nothing is answering on 127.0.0.1:${port}. Is the dev build running with that port?`,
    );
    process.exit(1);
  });
const pages = targets.filter((t) => t.type === "page" && !t.url.startsWith("devtools://"));
const matching = pages.filter((t) => t.url.includes(match));
if (matching.length === 0) {
  console.error(`No page matches "${match}". Open pages:\n${pages.map((t) => t.url).join("\n")}`);
  process.exit(1);
}
if (matching.length > 1)
  console.error(`Using the first of:\n${matching.map((t) => t.url).join("\n")}`);

const socket = new WebSocket(matching[0].webSocketDebuggerUrl);
const timer = setTimeout(() => {
  console.error("Timed out after 15s.");
  process.exit(1);
}, 15_000);
socket.addEventListener("error", () => {
  console.error("Could not attach to the page.");
  process.exit(1);
});
socket.addEventListener("open", () =>
  socket.send(
    JSON.stringify({
      id: 1,
      method: "Runtime.evaluate",
      params: { expression, returnByValue: true, awaitPromise: true },
    }),
  ),
);
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id !== 1) return;
  clearTimeout(timer);
  socket.close();
  const failure = message.error?.message ?? message.result.exceptionDetails?.exception?.description;
  if (failure) {
    console.error(failure);
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(message.result.result.value ?? null, null, 2));
});
