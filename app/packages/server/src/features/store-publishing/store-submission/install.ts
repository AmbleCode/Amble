import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";

export type StoreInstallRecipeId = "fastlane-gem" | "fastlane-brew";

export interface StoreInstallEnvironment {
  run(command: string, args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string }>;
}

export interface StoreInstallRecipe {
  recipeId: StoreInstallRecipeId;
  label: string;
  command: string;
  args: string[];
  /** Human-readable command shown in the wizard before it runs. */
  commandLine: string;
}

/**
 * The host only ever runs commands from this fixed list. A prerequisite advertises
 * one of these by id; the client never sends a command. `gem install fastlane`
 * needs a Ruby toolchain and `brew install fastlane` needs Homebrew on macOS.
 */
const RECIPES: Record<StoreInstallRecipeId, StoreInstallRecipe> = {
  "fastlane-brew": {
    recipeId: "fastlane-brew",
    label: "Install fastlane with Homebrew",
    command: "brew",
    args: ["install", "fastlane"],
    commandLine: "brew install fastlane",
  },
  "fastlane-gem": {
    recipeId: "fastlane-gem",
    label: "Install fastlane with RubyGems",
    command: "gem",
    args: ["install", "fastlane"],
    commandLine: "gem install fastlane",
  },
};

export function getInstallRecipe(recipeId: StoreInstallRecipeId): StoreInstallRecipe {
  const recipe = RECIPES[recipeId];
  if (!recipe) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.installUnknownRecipe,
      "That install step is not one Amble can run.",
      "Install the tool yourself from its official instructions, then check again.",
    );
  }
  return recipe;
}

export interface StoreInstallResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

/** Run one whitelisted install recipe. Unknown ids are refused, never forwarded. */
export async function installStoreTool(
  env: StoreInstallEnvironment,
  recipeId: StoreInstallRecipeId,
): Promise<StoreInstallResult> {
  const recipe = getInstallRecipe(recipeId);
  const result = await env.run(recipe.command, recipe.args);
  return { ok: result.ok, stdout: result.stdout, stderr: result.stderr };
}
