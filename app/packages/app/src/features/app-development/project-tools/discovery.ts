import type { HostApp } from "@getpaseo/protocol/host-apps";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import {
  isInstalledApplicationTarget,
  matchInstalledProjectTool,
} from "@getpaseo/protocol/project-tool-discovery";
import { recommendProjectTools, type ProjectToolContext } from "./model";

interface ChoiceDetails {
  id: string;
  title: string;
  target: "project" | "file" | undefined;
  files: string[];
  score: number;
}
export type ProjectToolChoice = ChoiceDetails &
  ({ kind: "saved"; source: StreamSource } | { kind: "installed"; app: HostApp });

/** Explicit browsing can choose an app even without a matching project filename. */
export function browsedProjectToolChoice(
  app: HostApp,
  context: ProjectToolContext,
): ProjectToolChoice | null {
  if (!isInstalledApplicationTarget(app.target)) return null;
  const profile = matchInstalledProjectTool(app);
  return {
    kind: "installed",
    id: `installed:${app.id}`,
    app,
    title: app.name,
    target: profile?.projectLaunch.target,
    files: context.files.filter((file) =>
      profile?.projectLaunch.extensions?.some((extension) =>
        file.toLowerCase().endsWith(extension),
      ),
    ),
    score: 0,
  };
}

/** Discovery supplies suggestions only; adding and launching require a separate user action. */
export function projectToolChoices(
  sources: readonly StreamSource[],
  apps: readonly HostApp[],
  context: ProjectToolContext,
  projectId: string,
  preferred?: string,
): ProjectToolChoice[] {
  const saved = recommendProjectTools(sources, context, projectId, preferred);
  const choices: ProjectToolChoice[] = saved.map(({ source, files, score }) => ({
    kind: "saved",
    id: source.sourceId,
    title: source.title,
    target: source.projectLaunchTarget,
    source,
    files,
    score,
  }));
  const configuredTools = new Set(
    saved
      .filter(({ source }) => source.documentLaunchAvailable)
      .map(({ source }) => source.projectTool),
  );
  const seen = new Set<string>();
  for (const app of apps) {
    const id = `installed:${app.id}`;
    if (seen.has(app.id)) continue;
    seen.add(app.id);
    const profile = matchInstalledProjectTool(app);
    if (!profile) {
      const remembered = id === preferred ? browsedProjectToolChoice(app, context) : null;
      if (remembered) choices.push({ ...remembered, score: 100 });
      continue;
    }
    if (configuredTools.has(profile.projectTool) && id !== preferred) continue;
    const files = context.files.filter((file) =>
      profile.projectLaunch.extensions?.some((extension) => file.toLowerCase().endsWith(extension)),
    );
    const match = profile.projectTool === "unity" ? context.unity : files.length > 0;
    if (!match && id !== preferred) continue;
    choices.push({
      kind: "installed",
      id,
      app,
      title: app.name,
      target: profile.projectLaunch.target,
      files,
      score: (id === preferred ? 100 : 0) + (profile.projectTool === "unity" ? 50 : 40),
    });
  }
  return choices.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}

export interface RegistrationPorts {
  register(
    appId: string,
    projectId: string,
    options?: { applicationOnly?: true },
  ): Promise<{ sourceId: string }>;
  list(): Promise<{ sources: StreamSource[] }>;
  wait(signal: AbortSignal): Promise<void>;
  now(): number;
}
/** Resolve the newly saved source before contextual launching; never launch a catalog handle. */
export async function registerProjectToolChoice(
  choice: ProjectToolChoice,
  projectId: string,
  signal: AbortSignal,
  ports: RegistrationPorts,
): Promise<StreamSource> {
  const current = () => {
    if (signal.aborted) throw new Error("PROJECT_TOOLS_CANCELLED");
  };
  current();
  if (choice.kind === "saved") return choice.source;
  const { sourceId } = await (choice.target === undefined
    ? ports.register(choice.app.id, projectId, { applicationOnly: true })
    : ports.register(choice.app.id, projectId));
  current();
  const deadline = ports.now() + 60_000;
  while (ports.now() < deadline) {
    const result = await ports.list();
    current();
    const source = result.sources.find((item) => item.sourceId === sourceId);
    if (
      source &&
      source.projectLaunchTarget === choice.target &&
      (choice.target === undefined || source.documentLaunchAvailable)
    )
      return source;
    await ports.wait(signal);
    current();
  }
  throw new Error("PROJECT_TOOL_SETUP_UNCONFIRMED");
}
