process.on("message", (message) => {
  if (message?.type !== "amble_frame") return;
  process.send?.(message);
});
