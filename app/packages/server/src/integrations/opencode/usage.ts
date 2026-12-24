import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import type { UsageReference } from "../../server/agent/agent-sdk-types.js";

const openCodeOAuthAuthSchema = z
  .object({
    openai: z
      .object({
        type: z.literal("oauth"),
        access: z.string().min(1),
        accountId: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const openCodeGoAuthSchema = z
  .object({
    "opencode-go": z
      .object({ type: z.literal("api"), key: z.string().min(1) })
      .passthrough()
      .optional(),
  })
  .passthrough();

async function readOpenCodeUsageAuth(env: NodeJS.ProcessEnv): Promise<unknown> {
  try {
    const content =
      env.OPENCODE_AUTH_CONTENT ??
      (await fs.readFile(
        path.join(
          env.XDG_DATA_HOME || path.join(env.HOME || os.homedir(), ".local", "share"),
          "opencode",
          "auth.json",
        ),
        "utf8",
      ));
    return JSON.parse(content);
  } catch {
    return null;
  }
}

function resolveOpenCodeUsageReference(model: string, auth: unknown): UsageReference | null {
  if (!auth) return null;
  if (model.startsWith("openai/")) {
    const parsed = openCodeOAuthAuthSchema.safeParse(auth);
    if (!parsed.success) return null;
    const credential = parsed.data.openai;
    if (!credential) return null;
    return {
      source: "codex",
      input: {
        accessToken: credential.access,
        ...(credential.accountId ? { accountId: credential.accountId } : {}),
      },
    };
  }
  const parsed = openCodeGoAuthSchema.safeParse(auth);
  if (!parsed.success) return null;
  const credential = parsed.data["opencode-go"];
  if (!credential) return null;
  return { source: "opencode-go", input: { apiKey: credential.key } };
}

export async function getOpenCodeUsageReference(
  model: string | undefined,
  usageEnv: NodeJS.ProcessEnv,
): Promise<UsageReference | null> {
  if (!model?.startsWith("openai/") && !model?.startsWith("opencode-go/")) return null;
  // A chat on an Amble-saved key spends that key, not the login stored by the CLI.
  if (model.startsWith("opencode-go/") && usageEnv.AMBLE_DIRECT_OPENCODE_PROVIDER) {
    const apiKey = usageEnv[usageEnv.AMBLE_DIRECT_OPENCODE_KEY_ENV ?? ""];
    return apiKey ? { source: "opencode-go", input: { apiKey } } : null;
  }
  const auth = await readOpenCodeUsageAuth(usageEnv);
  return resolveOpenCodeUsageReference(model, auth);
}
