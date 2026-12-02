import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import type { LocalPublishRecipeSuggestion } from "@getpaseo/protocol/local-publish";

/** Advisory metadata only. No CLI config evaluation, framework rewrite or install. */
export async function suggestLocalPublishRecipes(
  cwd: string,
): Promise<LocalPublishRecipeSuggestion[]> {
  let metadata: Record<string, unknown>;
  try {
    metadata = JSON.parse(
      new TextDecoder().decode(
        await readBoundedExplorerFile({ root: cwd, relativePath: "package.json" }, 128 * 1024),
      ),
    ) as Record<string, unknown>;
  } catch {
    return [];
  }
  if (!metadata || typeof metadata !== "object") return [];
  const scripts =
    metadata.scripts && typeof metadata.scripts === "object"
      ? (metadata.scripts as Record<string, unknown>)
      : {};
  const declaredRunner =
    typeof metadata.packageManager === "string" ? metadata.packageManager.split("@")[0] : "npm";
  const command = ["npm", "pnpm", "yarn", "bun"].includes(declaredRunner!)
    ? declaredRunner!
    : "npm";
  const buildCommand =
    typeof scripts.build === "string" ? { command, args: ["run", "build"] } : undefined;
  const dependencies = {
    ...(metadata.dependencies as object),
    ...(metadata.devDependencies as object),
  } as Record<string, unknown>;
  if ("next" in dependencies)
    return [
      {
        id: "next-standalone",
        name: "Production server bundle",
        mode: "server",
        outputDirectory: ".next/standalone",
        ...(buildCommand ? { buildCommand } : {}),
        explanation:
          "Assemble a self-contained Next.js standalone bundle with its public and static assets, then configure its production start command. A normal .next folder is not a static website.",
      },
    ];
  if ("vite" in dependencies)
    return [
      {
        id: "vite-static",
        name: "Static website",
        mode: "static",
        outputDirectory: "dist",
        ...(buildCommand ? { buildCommand } : {}),
        explanation:
          "Build the website, then serve its generated dist output. Vite preview is not used as the production server.",
      },
    ];
  if ("react-scripts" in dependencies)
    return [
      {
        id: "react-static",
        name: "Static website",
        mode: "static",
        outputDirectory: "build",
        ...(buildCommand ? { buildCommand } : {}),
        explanation:
          "Serve the generated browser website. Confirm its output directory and any external API requirements.",
      },
    ];
  return buildCommand
    ? [
        {
          id: "project-output",
          name: "Generated app output",
          mode: "static",
          outputDirectory: "dist",
          buildCommand,
          explanation:
            "This project declares a build script. Confirm its output directory and whether it produces a static website, a self-contained production server or packaged downloads.",
        },
      ]
    : [];
}
