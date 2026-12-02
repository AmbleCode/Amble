import type { StreamSource } from "@getpaseo/protocol/remote-desktop";

export interface ProjectToolContext {
  files: string[];
  unity: boolean;
  truncated: boolean;
}
export interface ToolDirectoryEntry {
  name: string;
  path: string;
  kind: "file" | "directory";
}
const EXCLUDED = /^(?:\.|node_modules$|vendor$|build$|dist$|library$|temp$)/i;
/** Only names from the existing authorized Explorer gateway; no project code evaluation. */
export async function inspectProjectTools(
  list: (path: string) => Promise<{ entries: ToolDirectoryEntry[] }>,
  signal: AbortSignal,
): Promise<ProjectToolContext> {
  const queue = [{ path: ".", depth: 0 }];
  const files: string[] = [];
  const rootNames = new Set<string>();
  let directories = 0;
  let entries = 0;
  while (queue.length && directories < 12 && entries < 512) {
    if (signal.aborted) throw new Error("PROJECT_TOOLS_CANCELLED");
    const current = queue.shift()!;
    const result = await list(current.path);
    if (signal.aborted) throw new Error("PROJECT_TOOLS_CANCELLED");
    directories++;
    for (const entry of result.entries) {
      if (++entries > 512) break;
      if (EXCLUDED.test(entry.name)) continue;
      if (current.depth === 0) rootNames.add(entry.name.toLowerCase());
      if (entry.kind === "file") files.push(entry.path);
      else if (current.depth < 2 && queue.length < 24)
        queue.push({ path: entry.path, depth: current.depth + 1 });
    }
  }
  return {
    files,
    unity: rootNames.has("assets") && rootNames.has("projectsettings"),
    truncated: queue.length > 0 || entries > 512,
  };
}
export function toolDocuments(source: StreamSource, context: ProjectToolContext): string[] {
  const extensions =
    source.projectFileExtensions?.map((extension) => extension.toLowerCase()) ??
    (source.projectTool === "soma" ? [".soma"] : []);
  return extensions.length
    ? context.files.filter((file) =>
        extensions.some((extension) => file.toLowerCase().endsWith(extension)),
      )
    : [];
}
export function recommendProjectTools(
  sources: readonly StreamSource[],
  context: ProjectToolContext,
  projectId: string,
  preferred?: string,
) {
  return sources
    .filter((source) => source.projectIds === undefined || source.projectIds.includes(projectId))
    .map((source) => ({
      source,
      files: toolDocuments(source, context),
      score:
        (source.sourceId === preferred ? 100 : 0) +
        (source.projectTool === "unity" && context.unity ? 50 : 0) +
        (toolDocuments(source, context).length ? 40 : 0),
    }))
    .sort(
      (left, right) =>
        right.score - left.score || left.source.title.localeCompare(right.source.title),
    );
}

export interface NativeToolLaunchPorts {
  launch(
    sourceId: string,
    document?: { projectId: string; workspaceId?: string; relativePath?: string },
  ): Promise<{ result: { status: string; code?: string } }>;
  list(): Promise<{ sources: StreamSource[] }>;
  wait(signal: AbortSignal): Promise<void>;
  now(): number;
  open(source: StreamSource): void;
}
/** User action only. A launch receipt is not proof that the selected document loaded. */
export async function openProjectTool(input: {
  source: StreamSource;
  projectId: string;
  workspaceId?: string;
  relativePath?: string;
  documentSupported: boolean;
  signal: AbortSignal;
  ports: NativeToolLaunchPorts;
}) {
  const { source, ports, signal } = input;
  const current = () => {
    if (signal.aborted) throw new Error("PROJECT_TOOLS_CANCELLED");
  };
  current();
  const needsProject = source.projectLaunchTarget !== undefined;
  if (needsProject && (!input.documentSupported || !source.documentLaunchAvailable))
    throw new Error("STREAM_UNAVAILABLE");
  if (source.projectLaunchTarget === "file" && !input.relativePath)
    throw new Error("PROJECT_TOOL_FILE_REQUIRED");
  if (needsProject || source.available === false) {
    if (!source.launchAvailable) throw new Error("STREAM_ACCESS_DENIED");
    const result = await ports.launch(
      source.sourceId,
      needsProject
        ? {
            projectId: input.projectId,
            ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
            ...(source.projectLaunchTarget === "file" ? { relativePath: input.relativePath } : {}),
          }
        : undefined,
    );
    current();
    if (result.result.status !== "started")
      throw new Error(result.result.code ?? "STREAM_UNAVAILABLE");
    const deadline = ports.now() + 60_000;
    while (ports.now() < deadline) {
      const listed = await ports.list();
      current();
      const available = listed.sources.find((item) => item.sourceId === source.sourceId);
      if (!available) throw new Error("STREAM_REVOKED");
      if (available.available === true) {
        ports.open(available);
        return;
      }
      await ports.wait(signal);
      current();
    }
    throw new Error("PROJECT_TOOL_LAUNCH_UNCONFIRMED");
  }
  current();
  ports.open(source);
}
