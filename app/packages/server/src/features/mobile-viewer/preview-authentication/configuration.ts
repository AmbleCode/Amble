import { createHash } from "node:crypto";
import {
  PreviewAuthConfigurationSchema,
  type PreviewAuthConfiguration,
} from "@getpaseo/protocol/preview-authentication";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import { PROJECT_CONFIG_FILE_NAMES } from "../../knowledge-and-memory/project-config-files/index.js";

export interface PreviewAuthConfigurationSnapshot {
  configuration: PreviewAuthConfiguration;
  fingerprint: string;
}
/** The first config present wins whole; a later name is read only when earlier ones are absent. */
async function readSelectedConfig(root: string): Promise<Uint8Array> {
  const [first, ...fallbacks] = PROJECT_CONFIG_FILE_NAMES;
  const read = (relativePath: string) => readBoundedExplorerFile({ root, relativePath }, 64 * 1024);
  let attempt = read(first);
  for (const name of fallbacks) {
    attempt = attempt.catch((error: unknown) => {
      if ((error as { code?: string })?.code !== "ENOENT") throw error;
      return read(name);
    });
  }
  return attempt;
}
/** Caller resolves the already approved workspace root; no project code is run. */
export async function readPreviewAuthenticationConfiguration(
  root: string,
): Promise<PreviewAuthConfigurationSnapshot | null> {
  try {
    const bytes = await readSelectedConfig(root);
    const raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const declaration = raw?.preview?.authentication;
    if (declaration === undefined) return null;
    const configuration = PreviewAuthConfigurationSchema.parse(declaration);
    return {
      configuration,
      fingerprint: createHash("sha256").update(JSON.stringify(configuration)).digest("hex"),
    };
  } catch (error) {
    if ((error as { code?: string })?.code === "ENOENT") return null;
    throw new Error("PREVIEW_AUTH_SETUP_REQUIRED", { cause: error });
  }
}
