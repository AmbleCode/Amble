// Standalone CLI launcher for the blind rooms mailbox server (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/mailbox/src/server.mjs (MIT, Copyright (c) 2026 Hermes Conduit).
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { limitsFromEnv } from "./limits.js";
import { MailboxStore } from "./store.js";
import { createMailboxServer } from "./http.js";

export async function startMailboxFromEnv(env = process.env) {
  const dataPath = env.DATA_PATH?.trim();
  const publicUrl = env.PUBLIC_URL?.trim();
  if (!dataPath || !publicUrl) throw new Error("DATA_PATH and PUBLIC_URL are required.");
  const parsed = new URL(publicUrl);
  const publicHost = parsed.host.toLowerCase();
  const host = env.HOST?.trim() || "127.0.0.1";
  const port = Number(env.PORT?.trim() || "9130");
  const proxyHops = Number(env.TRUST_PROXY?.trim() || "0");
  const registrationToken = env.MAILBOX_REGISTRATION_TOKEN?.trim() || undefined;
  await mkdir(dirname(dataPath), { recursive: true });
  const limits = limitsFromEnv(env);
  const store = new MailboxStore(dataPath, limits);
  const log = {
    info: (fields: Record<string, unknown>) =>
      console.log(JSON.stringify({ level: "info", ...fields })),
    error: (fields: Record<string, unknown>) =>
      console.error(JSON.stringify({ level: "error", ...fields })),
  };
  const mailbox = createMailboxServer({
    store,
    limits,
    publicHost,
    ...(registrationToken ? { registrationToken } : {}),
    proxyHops,
    log,
  });
  mailbox.server.listen(port, host);
  return { ...mailbox, store };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mailbox = await startMailboxFromEnv();
  const stop = () => {
    void mailbox.close().then(() => mailbox.store.close());
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
