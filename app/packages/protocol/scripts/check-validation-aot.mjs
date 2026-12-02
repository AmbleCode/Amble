import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const distDir = resolve(process.argv[2] ?? fileURLToPath(new URL("../dist/", import.meta.url)));
const { WSOutboundEnvelope, SessionOutboundMessageValidators } = await import(
  pathToFileURL(resolve(distDir, "generated/validation/ws-outbound.aot.js")).href
);

const fallbackTags = Object.entries({
  envelope: WSOutboundEnvelope,
  ...SessionOutboundMessageValidators,
})
  .filter(([, validator]) => validator.__aotFallback)
  .map(
    ([tag, validator]) => `${tag}: ${validator.__aotFailure ?? "Runtime reference unavailable"}`,
  );
if (fallbackTags.length) {
  throw new Error(
    "Generated outbound validator is using the transient source-schema fallback: " +
      fallbackTags.join(", "),
  );
}

const { validateWSOutboundMessage } = await import(
  pathToFileURL(resolve(distDir, "validation/ws-outbound.js")).href
);
const result = validateWSOutboundMessage({
  type: "session",
  message: {
    type: "workspace.script.execution.list.response",
    payload: {
      requestId: "build-check",
      workspaceId: "workspace",
      scriptName: "check",
      executions: [],
      error: null,
    },
  },
});

if (!result.success) {
  throw new Error("Generated outbound validator does not match the compiled protocol schema");
}
