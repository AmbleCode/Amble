import { GitToolsFullRefSchema } from "./git-tools.js";

/** A comparison ref is a read-only target, never a mutation/checkout target. */
export const ComparisonBaseRefSchema = GitToolsFullRefSchema.refine(
  (value) => value.startsWith("refs/heads/") || value.startsWith("refs/remotes/"),
  "Choose an available local or remote comparison branch",
);
