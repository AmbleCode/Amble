// A Claude CLI that is installed and idle: it answers the SDK's control requests and runs no turns.
// A stand-in that exits instead would add a "Claude stopped unexpectedly" message to open chats.
import readline from "node:readline";

if (process.argv.includes("--version")) {
  // Reads as a recent CLI, so no model is held back for its version.
  process.stdout.write(`${process.version}\n`);
  process.exit(0);
}

readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const message = JSON.parse(line);
  if (message.type !== "control_request") return;
  process.stdout.write(
    `${JSON.stringify({
      type: "control_response",
      response: {
        subtype: "success",
        request_id: message.request_id,
        response: { commands: [], agents: [], models: [], account: {} },
      },
    })}\n`,
  );
});
