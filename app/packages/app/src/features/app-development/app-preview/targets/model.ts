import { z } from "zod";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { selectPreviewService } from "../startup";

export const PreviewViewportSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("responsive") }),
  z.strictObject({
    mode: z.literal("fixed"),
    width: z.number().int().min(160).max(3840),
    height: z.number().int().min(160).max(3840),
  }),
]);
const name = z.string().trim().min(1).max(80);
export const PreviewTargetSchema = z.strictObject({
  id: name,
  name,
  scriptName: z.string().trim().min(1).max(256),
  runtime: z.enum(["browser", "desktop"]).optional(),
  viewport: PreviewViewportSchema,
});
export const PreviewSetSchema = z
  .strictObject({
    id: name,
    name,
    targets: z.array(PreviewTargetSchema).min(1).max(12),
  })
  .refine((set) => new Set(set.targets.map((target) => target.id)).size === set.targets.length);
export type PreviewTarget = z.infer<typeof PreviewTargetSchema>;
export type PreviewSet = z.infer<typeof PreviewSetSchema>;
export interface SavedPreviewSets {
  selectedSetId: string;
  sets: PreviewSet[];
}

export function isDesktopTarget(target: PreviewTarget) {
  return target.runtime === "desktop";
}

export function targetScript(target: PreviewTarget, scripts: readonly WorkspaceScriptPayload[]) {
  return scripts.find(
    (script) =>
      script.scriptName === target.scriptName &&
      script.type === (isDesktopTarget(target) ? "script" : "service"),
  );
}

export function previewProjectKey(serverId: string, projectId: string) {
  return JSON.stringify([serverId, projectId]);
}

/** Keep the header summary and picker on the same selected set. */
export function resolvePreviewSets(
  scripts: readonly WorkspaceScriptPayload[],
  saved?: SavedPreviewSets,
): { sets: PreviewSet[]; selected: PreviewSet | null } {
  const fallback = defaultPreviewSet(scripts);
  const testSet = testPreviewSet(scripts);
  const sets = saved?.sets.length
    ? [
        ...saved.sets.map((set) => upgradeDefaultPreviewSet(set, scripts)),
        ...(testSet && !saved.sets.some((set) => set.id === testSet.id) ? [testSet] : []),
      ]
    : [...(testSet ? [testSet] : []), ...(fallback ? [fallback] : [])];
  return { sets, selected: sets.find((set) => set.id === saved?.selectedSetId) ?? sets[0] ?? null };
}

export function describeSelectedPreview(
  scripts: readonly WorkspaceScriptPayload[],
  saved: SavedPreviewSets | undefined,
  connected: boolean,
): string {
  if (!connected) return "Computer offline";
  const { selected } = resolvePreviewSets(scripts, saved);
  if (!selected) return "Choose an app view";
  const targets = [
    ...new Map(
      selected.targets.map((target) => [
        `${isDesktopTarget(target) ? "script" : "service"}:${target.scriptName}`,
        target,
      ]),
    ).values(),
  ];
  const statuses = targets.map((target) => {
    const script = targetScript(target, scripts);
    if (!script) return "Unavailable";
    if (script.lifecycle !== "running") return "Stopped";
    if (isDesktopTarget(target)) return "Running";
    if (script.health === "healthy") return "Ready";
    return script.health === "unhealthy" ? "Running, not ready" : "Checking readiness";
  });
  const displayName = targets.length === 1 ? targets[0].scriptName : selected.name;
  const state =
    statuses.length === 1
      ? statuses[0]
      : `${statuses.filter((status) => status === "Ready").length} of ${statuses.length} ready`;
  return `${displayName} · ${state}`;
}

export function defaultPreviewSet(scripts: readonly WorkspaceScriptPayload[]): PreviewSet | null {
  const services = scripts.filter((script) => script.type === "service");
  const preferred =
    selectPreviewService(services) ??
    services.find((s) => !["backend", "api", "server"].includes(s.scriptName)) ??
    services[0];
  const desktop = scripts.find((script) => script.scriptName === "desktop");
  if (!preferred && !desktop) return null;
  return {
    id: "default",
    name: preferred ? "Desktop & Mobile" : "Desktop",
    targets: [
      {
        id: "desktop",
        name: "Desktop",
        scriptName: desktop?.scriptName ?? preferred!.scriptName,
        ...(desktop?.type === "script" ? { runtime: "desktop" as const } : {}),
        viewport: { mode: "fixed", width: 1366, height: 768 },
      },
      ...(preferred
        ? [
            {
              id: "mobile",
              name: "Mobile",
              scriptName:
                services.find((s) => s.scriptName === "mobile")?.scriptName ?? preferred.scriptName,
              viewport: { mode: "fixed" as const, width: 390, height: 844 },
            },
          ]
        : []),
    ],
  };
}

/** AmbleCode's seeded services are separate from its normal app preview. */
export function testPreviewSet(scripts: readonly WorkspaceScriptPayload[]): PreviewSet | null {
  if (!scripts.some((script) => script.scriptName === "backend-test" && script.type === "service"))
    return null;
  const services = new Set(
    scripts.filter((script) => script.type === "service").map((script) => script.scriptName),
  );
  const targets: PreviewTarget[] = [
    ...(services.has("desktop-test")
      ? [
          {
            id: "desktop-test",
            name: "Desktop test",
            scriptName: "desktop-test",
            viewport: { mode: "fixed" as const, width: 1366, height: 768 },
          },
        ]
      : []),
    ...([2, 3] as const).flatMap((slot) =>
      services.has(`desktop-test-${slot}`)
        ? [
            {
              id: `desktop-test-${slot}`,
              name: `Desktop test ${slot}`,
              scriptName: `desktop-test-${slot}`,
              viewport: { mode: "fixed" as const, width: 1366, height: 768 },
            },
          ]
        : [],
    ),
    ...(services.has("mobile-test")
      ? [
          {
            id: "mobile-test",
            name: "Mobile test",
            scriptName: "mobile-test",
            viewport: { mode: "fixed" as const, width: 390, height: 844 },
          },
        ]
      : []),
  ];
  return targets.length ? { id: "amble-test", name: "Test views", targets } : null;
}

export function viewportLabel(target: PreviewTarget) {
  if (isDesktopTarget(target)) return "Desktop app window";
  return target.viewport.mode === "fixed"
    ? `${target.viewport.width} × ${target.viewport.height}`
    : "Responsive";
}

/** Repair only the exact generated legacy set; edited/saved custom views stay intact. */
export function upgradeDefaultPreviewSet(
  set: PreviewSet,
  scripts: readonly WorkspaceScriptPayload[],
) {
  const services = new Set(
    scripts.filter((script) => script.type === "service").map((script) => script.scriptName),
  );
  // Keep saved AmbleCode views usable after its service renames. The test
  // desktop entries now open Studio browser previews instead of native windows.
  const targets = set.targets.map((target) => {
    if (
      !isDesktopTarget(target) &&
      target.scriptName === "preview" &&
      !services.has("preview") &&
      services.has("mobile")
    )
      return { ...target, scriptName: "mobile" };
    if (
      !isDesktopTarget(target) &&
      target.scriptName === "preview-test" &&
      !services.has("preview-test") &&
      services.has("mobile-test")
    )
      return { ...target, scriptName: "mobile-test" };
    if (
      isDesktopTarget(target) &&
      /^desktop-test(?:-[23])?$/.test(target.scriptName) &&
      services.has(target.scriptName)
    )
      return { ...target, runtime: "browser" as const };
    return target;
  });
  const renamed = targets.some((target, index) => target !== set.targets[index])
    ? { ...set, targets }
    : set;
  const current = defaultPreviewSet(scripts);
  if (!current || !isDesktopTarget(current.targets[0]) || set.id !== "default") return renamed;
  const legacy = defaultPreviewSet(scripts.filter((script) => script.scriptName !== "desktop"));
  return JSON.stringify(renamed) === JSON.stringify(legacy) ? current : renamed;
}
