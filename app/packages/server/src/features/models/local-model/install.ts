import { LOCAL_MODEL_CODES, LocalModelError } from "./errors.js";

export type LocalModelInstallRecipeId = "ollama-brew";

export interface LocalModelInstallEnvironment {
  run(command: string, args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string }>;
}

export interface LocalModelInstallRecipe {
  recipeId: LocalModelInstallRecipeId;
  label: string;
  command: string;
  args: string[];
  commandLine: string;
}

/** Kept as a compatibility entry point for older clients. Amble no longer provisions Ollama. */
export function getLocalModelInstallRecipe(
  recipeId: LocalModelInstallRecipeId,
): LocalModelInstallRecipe {
  throw new LocalModelError(
    LOCAL_MODEL_CODES.installUnknownRecipe,
    `Amble does not install this runner (${recipeId}).`,
    "Install Ollama from its official site, start it, then check again.",
  );
}

export interface LocalModelInstallResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

/** Run one whitelisted install recipe. Unknown ids are refused, never forwarded. */
export async function installLocalModelTool(
  _env: LocalModelInstallEnvironment,
  recipeId: LocalModelInstallRecipeId,
): Promise<LocalModelInstallResult> {
  getLocalModelInstallRecipe(recipeId);
  throw new Error("unreachable");
}
