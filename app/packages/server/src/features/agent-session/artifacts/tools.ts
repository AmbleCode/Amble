import { randomUUID } from "node:crypto";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { ARTIFACT_MAX_CONTENT_BYTES } from "@getpaseo/protocol/artifacts";
import { dashboardContent, parseDashboardJson } from "@getpaseo/protocol/artifact-dashboard";
import { ensureValidJson } from "../../../server/json-utils.js";
import type {
  AmbleToolConfig,
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../server/agent/tools/types.js";
import { PaseoToolInputError } from "../../../server/agent/tools/types.js";
import type { AgentWorkflowAccess } from "../agent-workflow-discovery/index.js";
import type { ArtifactsAuthority, ArtifactsService } from "./service.js";

export const PUBLISH_ARTIFACT_TOOL = "publish_artifact";

/** Host-supplied port. Absent on older hosts, in which case the tool is not offered. */
export interface ArtifactsToolPort {
  service: ArtifactsService;
  /** The calling agent's original-actor binding, or null when it no longer holds one. */
  resolveAccess(callerAgentId: string): Promise<AgentWorkflowAccess | null>;
}

export interface RegisterArtifactsToolsOptions {
  registerTool: (
    name: string,
    config: AmbleToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tool inputs are validated by the catalog before execution.
    handler: (input: any, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>,
  ) => void;
  port: ArtifactsToolPort | undefined;
  callerAgentId: string | undefined;
}

const INPUT = {
  path: z.string().trim().min(1).describe("Path of the document you wrote, inside your workspace."),
  title: z.string().trim().min(1).max(200).describe("Title shown in the artifacts gallery."),
  kind: z
    .enum(["markdown", "html", "diagram", "dashboard"])
    .describe("How the document is rendered."),
  artifactId: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe("The id an earlier publish returned. Adds a new version to that item."),
};

function fail(message: string): never {
  throw new PaseoToolInputError(`ARTIFACTS_INVALID: ${message}`);
}

/** The source file is gone (deleted outside Amble or already removed). */
class ArtifactFileRemovedError extends Error {
  constructor() {
    super("This file is no longer available.");
    this.name = "ArtifactFileRemovedError";
  }
}

function isMissingPathError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR")
  );
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel) && !rel.startsWith(`..${sep}`));
}

/** Resolves symlinks on both sides, then re-checks containment, so a link cannot escape cwd. */
async function readContained(cwd: string, requested: string): Promise<string> {
  const lexicalRoot = resolve(cwd);
  const lexicalTarget = resolve(cwd, requested);
  if (!isInside(lexicalRoot, lexicalTarget)) return fail("The file must be inside your workspace.");
  let root: string;
  let real: string;
  try {
    root = await realpath(cwd);
    real = await realpath(lexicalTarget);
  } catch (error) {
    if (isMissingPathError(error)) throw new ArtifactFileRemovedError();
    return fail("The file could not be found inside your workspace.");
  }
  if (!isInside(root, real)) return fail("The file must be inside your workspace.");
  const handle = await open(real, "r").catch((error: unknown) => {
    if (isMissingPathError(error)) throw new ArtifactFileRemovedError();
    return fail("The file could not be read.");
  });
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return fail("The path is not a file.");
    if (stat.size > ARTIFACT_MAX_CONTENT_BYTES) return fail("The file is larger than 2 MiB.");
    const buffer = Buffer.alloc(Math.min(stat.size, ARTIFACT_MAX_CONTENT_BYTES) + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > ARTIFACT_MAX_CONTENT_BYTES) return fail("The file is larger than 2 MiB.");
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytesRead));
    } catch {
      return fail("The file is not valid UTF-8 text.");
    }
  } finally {
    await handle.close();
  }
}

export function registerArtifactsTools(options: RegisterArtifactsToolsOptions): void {
  const { port, callerAgentId } = options;
  if (!port || !callerAgentId) return;
  options.registerTool(
    PUBLISH_ARTIFACT_TOOL,
    {
      title: "Publish artifact",
      description:
        'Publish a document you wrote (markdown, html, diagram or dashboard) so it opens in the artifacts gallery. The file must be inside your workspace and at most 2 MiB. To keep a published item up to date, pass the id it returned as artifactId; earlier versions are kept. An html page runs sandboxed with no network, so inline its scripts, styles and images. It can keep its own data across versions with window.amble.storage: get(key), set(key, jsonValue), remove(key) and keys(), each returning a Promise (256 KiB per value, 1 MiB per page). A dashboard file is JSON: {"blocks": [{"component": "show_metrics", "value": {...}}]}, 1 to 12 blocks. Every value has "title" and optionally "caption", "basis" ("read", "given" or "own-knowledge"; required except for a table), "sources" ([{"title","url"?}], required when basis is "read") and "asOf". By component: show_metrics "metrics" [{"label","value" as text,"change"?,"changeTone"?}], up to 6; show_bar_chart and show_pie_chart "points" [{"label","value"}]; show_line_chart "labels" and "series" [{"name","values"}], one value per label, "filled"?; show_progress "points" [{"label","value","target"}]; show_table "columns" and "rows" [{"cells"}].',
      inputSchema: INPUT,
    },
    async (
      input: {
        path: string;
        title: string;
        kind: "markdown" | "html" | "diagram" | "dashboard";
        artifactId?: string;
      },
      context: AmbleToolExecutionContext,
    ) => {
      const access = await port.resolveAccess(callerAgentId);
      if (!access) fail("This session cannot publish artifacts.");
      const assertCurrent = async () => {
        if (!(await access.authorize("discover"))) throw new Error("ARTIFACTS_DENIED");
      };
      const authority: ArtifactsAuthority = {
        assertDeveloper: assertCurrent,
        assertCurrent,
        ...(context.signal ? { signal: context.signal } : {}),
      };
      let content: string;
      try {
        content = await readContained(access.cwd, input.path);
      } catch (error) {
        if (error instanceof ArtifactFileRemovedError) {
          const summary = {
            removed: true,
            code: "ARTIFACT_FILE_MISSING",
            message: error.message,
          };
          return {
            content: [{ type: "text", text: JSON.stringify(summary) }],
            structuredContent: ensureValidJson(summary),
          };
        }
        throw error;
      }
      if (input.kind === "dashboard") {
        const blocks = parseDashboardJson(content);
        if (typeof blocks === "string") return fail(blocks);
        content = dashboardContent(content);
      }
      const result = await port.service.handle(
        {
          requestId: randomUUID(),
          action: {
            op: "publish",
            kind: input.kind,
            title: input.title,
            content,
            ...(input.artifactId ? { artifactId: input.artifactId } : {}),
          },
        },
        authority,
      );
      if (result.kind === "error" && result.code === "ARTIFACTS_NOT_FOUND") {
        const summary = {
          removed: true,
          code: result.code,
          message: "This artifact is no longer available.",
        };
        return {
          content: [{ type: "text", text: JSON.stringify(summary) }],
          structuredContent: ensureValidJson(summary),
        };
      }
      if (result.kind !== "published") {
        return {
          content: [
            {
              type: "text",
              text: result.kind === "error" ? result.message : "Publishing failed.",
            },
          ],
          structuredContent: ensureValidJson({
            code: result.kind === "error" ? result.code : "ARTIFACTS_UNAVAILABLE",
          }),
          isError: true,
        };
      }
      const summary = {
        id: result.artifact.id,
        title: result.artifact.title,
        kind: result.artifact.kind,
        version: result.version.version,
      };
      return {
        content: [{ type: "text", text: JSON.stringify(summary) }],
        structuredContent: ensureValidJson(summary),
      };
    },
  );
}
