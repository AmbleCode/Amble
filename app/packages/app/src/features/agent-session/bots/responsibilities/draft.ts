import { z } from "zod";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { SongConnectionMonitorSourceSchema } from "@getpaseo/protocol/song-connections";
import {
  canonicalSongResponsibilityRequest,
  SongResponsibilityTargetSchema,
  type SongResponsibilitiesRequest,
  type SongResponsibility,
  SongResponsibilitySourceRuleSchema,
} from "@getpaseo/protocol/song-responsibilities";

/** Display values are captured from the selected canonical conversation, never inferred from a title. */
export const ResponsibilitySelectionSchema = SongResponsibilityTargetSchema.extend({
  provider: z.string().min(1).max(200),
  model: z.string().min(1).max(200).nullable(),
});
export type ResponsibilitySelection = z.infer<typeof ResponsibilitySelectionSchema>;
export const ResponsibilityFormSchema = z.strictObject({
  name: z.string().max(160),
  objective: z.string().max(4000),
  updateCriteria: z.string().max(2000),
  nextWakeAt: z.string().max(80),
  maxWakes: z.string().max(8),
  expiresAt: z.string().max(80),
  sources: z.array(SongConnectionMonitorSourceSchema).max(32),
  sourceServer: z.string().max(100),
  sourceOperation: z.string().max(2200),
  sourceArguments: z.string().max(16000),
  sourceRuleMode: z.enum(["manual", "source-change"]).default("manual"),
  // COMPAT(botRunTarget): where this responsibility's scheduled wake runs.
  runOn: z.enum(["local", "cloud"]).default("local"),
  everyMinutes: z.string().max(8).default("5"),
  maxUnchangedMinutes: z.string().max(8).default("60"),
  maxCheckSeconds: z.string().max(8).default("60"),
});
export type ResponsibilityForm = z.infer<typeof ResponsibilityFormSchema>;
export type ResponsibilityTextField = Exclude<keyof ResponsibilityForm, "sources" | "runOn">;

export function responsibilitySelectionKey(selection: ResponsibilitySelection): string {
  return JSON.stringify([
    selection.dotId,
    selection.serverId,
    selection.workspaceId,
    selection.agentId,
    selection.provider,
    selection.model,
  ]);
}

/** A model replacement must not hide the prior canonical conversation's uncertain request. */
export function responsibilityDraftKey(selection: ResponsibilitySelection): string {
  return JSON.stringify([
    selection.dotId,
    selection.serverId,
    selection.workspaceId,
    selection.agentId,
  ]);
}

/** Local journal integrity only. Host admission independently validates its immutable intent. */
export const responsibilityIntentDigest = (intent: SongResponsibilitiesRequest): string =>
  bytesToHex(sha256(utf8ToBytes(canonicalSongResponsibilityRequest(intent))));

export function emptyResponsibilityForm(): ResponsibilityForm {
  return {
    name: "",
    objective: "",
    updateCriteria: "",
    nextWakeAt: "",
    maxWakes: "1",
    expiresAt: "",
    sources: [],
    sourceServer: "",
    sourceOperation: "",
    sourceArguments: "{}",
    sourceRuleMode: "manual",
    runOn: "local",
    everyMinutes: "5",
    maxUnchangedMinutes: "60",
    maxCheckSeconds: "60",
  };
}

export function responsibilityFormFor(record: SongResponsibility): ResponsibilityForm {
  return {
    name: record.name,
    objective: record.objective,
    updateCriteria: record.updateCriteria,
    nextWakeAt: record.nextWakeAt ?? "",
    maxWakes: String(record.budget.maxWakes),
    expiresAt: record.budget.expiresAt,
    sources: [...record.sourceCeiling],
    sourceServer: "",
    sourceOperation: "",
    sourceArguments: "{}",
    sourceRuleMode: record.sourceRule ? "source-change" : "manual",
    runOn: record.runOn?.type ?? "local",
    everyMinutes: String((record.sourceRule?.everyMs ?? 300_000) / 60_000),
    maxUnchangedMinutes: String((record.sourceRule?.maxUnchangedEveryMs ?? 3_600_000) / 60_000),
    maxCheckSeconds: String((record.sourceRule?.maxCheckMs ?? 60_000) / 1_000),
  };
}

export function validateResponsibilityForm(form: ResponsibilityForm, now: number): string | null {
  if (!form.name.trim()) return "Name this responsibility";
  if (!form.objective.trim()) return "Describe the outcome to keep on track";
  if (!form.updateCriteria.trim()) return "Specify when to send an update";
  if (!/^[1-9][0-9]{0,4}$/.test(form.maxWakes) || Number(form.maxWakes) > 10000)
    return "Enter a wake budget from 1 to 10000";
  const timestamp = z.iso.datetime({ offset: true });
  if (!timestamp.safeParse(form.nextWakeAt).success || Date.parse(form.nextWakeAt) <= now)
    return "Enter a future next check with a UTC offset";
  if (
    !timestamp.safeParse(form.expiresAt).success ||
    Date.parse(form.expiresAt) <= Date.parse(form.nextWakeAt)
  )
    return "Enter a budget expiry after the next check";
  if (form.sources.some((source) => source.expiresAt < Date.parse(form.expiresAt)))
    return "Review sources again for the selected budget expiry";
  if (form.sourceRuleMode === "source-change") {
    if (
      !form.sources.length ||
      form.sources.length > 8 ||
      new Set(form.sources.map((source) => source.seal)).size !== form.sources.length
    )
      return "Choose one to eight distinct reviewed source operations";
    const operations = form.sources.map(({ target, serverName, operation }) =>
      JSON.stringify([
        target.agentId,
        target.dotId,
        target.workspaceId,
        serverName,
        JSON.stringify(operation, (_key, value: unknown) =>
          !value || typeof value !== "object" || Array.isArray(value)
            ? value
            : Object.fromEntries(
                Object.entries(value).sort(([a], [b]) => {
                  if (a < b) return -1;
                  if (a > b) return 1;
                  return 0;
                }),
              ),
        ),
      ]),
    );
    if (new Set(operations).size !== operations.length)
      return "Choose each exact source operation once";
    if (
      ![form.everyMinutes, form.maxUnchangedMinutes, form.maxCheckSeconds].every((value) =>
        /^[1-9][0-9]*$/.test(value),
      ) ||
      !SongResponsibilitySourceRuleSchema.safeParse(responsibilitySourceRule(form)).success
    )
      return "Use a check interval from 1 to 10080 minutes, a backoff cap at least that interval, and a source deadline from 1 to 120 seconds";
  }
  return null;
}
export function responsibilitySourceRule(form: ResponsibilityForm) {
  return form.sourceRuleMode === "source-change"
    ? {
        mode: "scheduled-source-change" as const,
        comparisonVersion: 1 as const,
        everyMs: Number(form.everyMinutes) * 60_000,
        maxUnchangedEveryMs: Number(form.maxUnchangedMinutes) * 60_000,
        maxCheckMs: Number(form.maxCheckSeconds) * 1_000,
      }
    : undefined;
}
