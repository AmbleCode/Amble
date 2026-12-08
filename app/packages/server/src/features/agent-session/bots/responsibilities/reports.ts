import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import type { BotResponsibilityReport } from "@getpaseo/protocol/bot-responsibilities";
import {
  BotsResponsibilityError as Fault,
  type StoredResponsibility,
  type BotsResponsibilityState,
  type BotsResponsibilityWakeContext,
} from "./contracts.js";
import { hash, canonical } from "./digest.js";

/** Delivered completion proof stays pinned until its exact gateway ack is saved. */
export function reserveOutboxSlot(state: BotsResponsibilityState) {
  if (state.outbox.length < 256) return;
  const pinned = new Set(
    state.records.flatMap((record) => {
      const checkpoint = record.sourceRuleState?.checkpoint;
      return checkpoint?.completion && !checkpoint.acknowledged ? [checkpoint.completion.id] : [];
    }),
  );
  const index = state.outbox.findIndex((row) => row.phase === "delivered" && !pinned.has(row.id));
  if (index < 0) throw new Fault("BOT_RESPONSIBILITY_LIMIT");
  state.outbox.splice(index, 1);
}

export function validateCoverageReport(report: BotResponsibilityReport) {
  if (report.kind === "final" && (!report.coverage?.complete || !report.coverage.evidence.length))
    throw new Fault("BOT_RESPONSIBILITY_INVALID");
  if (report.coverage?.complete && !report.coverage.evidence.length)
    throw new Fault("BOT_RESPONSIBILITY_INVALID");
  if (report.coverage?.complete && (report.kind === "unavailable" || report.kind === "unknown"))
    throw new Fault("BOT_RESPONSIBILITY_INVALID");
}

/** Applies an already host-admitted report to a private cloned transaction. */
export function applyReport(
  state: BotsResponsibilityState,
  record: StoredResponsibility,
  context: BotsResponsibilityWakeContext,
  requestId: string,
  report: BotResponsibilityReport,
  now: number,
) {
  const admittedReport = {
    ...report,
    coverage: report.coverage
      ? { ...report.coverage, checkedAt: new Date(now).toISOString() }
      : null,
  };
  const meaningfulDigest = hash(canonical({ kind: report.kind, summary: report.summary }));
  const attention =
    report.kind !== "quiet" &&
    (report.kind !== "meaningful" || record.lastMeaningfulDigest !== meaningfulDigest);
  const updateId = `${RESPONSIBILITY_ID_PREFIX}${record.id}-${requestId}`;
  reserveOutboxSlot(state);
  state.outbox.push({
    id: updateId,
    recordId: record.id,
    revision: record.revision,
    runId: context.runId,
    digest: hash(
      canonical({
        id: updateId,
        revision: record.revision,
        runId: context.runId,
        report: admittedReport,
        attention,
      }),
    ),
    report: admittedReport,
    attention,
    phase: "pending",
  });
  record.lastReport = admittedReport;
  record.progress = report.progress;
  record.reportedWakeId = context.wakeId;
  if (admittedReport.coverage?.complete) record.lastSuccessfulCoverage = admittedReport.coverage;
  if (attention) record.lastMeaningfulDigest = meaningfulDigest;
  if (report.kind === "final") {
    record.desiredState = "complete";
    record.status = "complete";
    record.activeWake!.phase = "settled";
  }
  if (report.kind === "needs_input") record.status = "blocked";
  if (report.kind === "unavailable") record.status = "unavailable";
  if (report.kind === "unknown") {
    record.status = "recovery_required";
    record.activeWake!.phase = "unknown";
  }
}
