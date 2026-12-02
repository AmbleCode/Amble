import { randomUUID } from "node:crypto";
import type { TaskContextScope } from "../../agent-session/task-context/index.js";
import type {
  RetrievalChannel,
  WorkerAssignmentPacket,
  WorkerRetrievalCitation,
  WorkerRetrievalPort,
  WorkerRetrievalReport,
} from "./contracts.js";
import { WorkerRetrievalDependencyError } from "./contracts.js";

const MAX_ROUNDS = 3;
const MAX_RESULTS = 30;
const MAX_BYTES = 24 * 1024;
function fail(code: string): never {
  throw new Error(code);
}
const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
const sameScope = (a: TaskContextScope, b: TaskContextScope) =>
  a.projectId === b.projectId && a.workspaceId === b.workspaceId && a.agentId === b.agentId;
const relativePath = (path: string) =>
  typeof path === "string" &&
  path.length <= 500 &&
  path.length > 0 &&
  !/[\\:]/u.test(path) &&
  !Array.from(path).some((character) => character.charCodeAt(0) <= 31) &&
  path.split("/").every((part) => part && part !== "." && part !== "..");
function validatePacket(packet: WorkerAssignmentPacket) {
  if (
    !packet ||
    typeof packet.objective !== "string" ||
    !packet.objective.trim() ||
    packet.objective.length > 4000 ||
    typeof packet.ownedArea !== "string" ||
    !packet.ownedArea.trim() ||
    packet.ownedArea.length > 1000 ||
    !Array.isArray(packet.knownFiles) ||
    packet.knownFiles.length > 20 ||
    !packet.knownFiles.every(relativePath) ||
    !Array.isArray(packet.decisions) ||
    packet.decisions.length > 12 ||
    packet.decisions.some((value) => typeof value !== "string" || value.length > 4000) ||
    !Array.isArray(packet.evidenceNeeded) ||
    !packet.evidenceNeeded.length ||
    packet.evidenceNeeded.length > 12 ||
    packet.evidenceNeeded.some(
      (value) => typeof value !== "string" || !value.trim() || value.length > 500,
    ) ||
    size(packet) > 12 * 1024
  )
    fail("WORKER_RETRIEVAL_PACKET_INVALID");
}
function validCitation(citation: WorkerRetrievalCitation) {
  return (
    citation &&
    relativePath(citation.path) &&
    Number.isInteger(citation.line) &&
    citation.line > 0 &&
    (citation.endLine === undefined ||
      (Number.isInteger(citation.endLine) && citation.endLine >= citation.line)) &&
    typeof citation.revision === "string" &&
    citation.revision.length > 0 &&
    citation.revision.length <= 200 &&
    typeof citation.text === "string" &&
    citation.text.length <= 1600
  );
}
function validateQuery(query: string, channels: RetrievalChannel[]) {
  if (
    typeof query !== "string" ||
    !query.trim() ||
    query.length > 200 ||
    !Array.isArray(channels) ||
    !channels.length ||
    channels.length > 3 ||
    new Set(channels).size !== channels.length ||
    channels.some((channel) => !["lexical", "knowledge", "semantic"].includes(channel))
  )
    fail("WORKER_RETRIEVAL_QUERY_INVALID");
}
function validateMatches(matches: WorkerRetrievalCitation[]) {
  if (!Array.isArray(matches) || matches.length > MAX_RESULTS || !matches.every(validCitation))
    fail("WORKER_RETRIEVAL_SOURCE_INVALID");
}

/** The assigned worker refines queries; no retrieval agent or index is created. */
export function createWorkerRetrievalService(port: WorkerRetrievalPort) {
  const sessions = new Map<string, WorkerRetrievalReport>();
  const busy = new Set<string>();
  async function current(scope: TaskContextScope, id: string) {
    if (
      !scope ||
      [scope.projectId, scope.workspaceId, scope.agentId].some(
        (value) => typeof value !== "string" || !value || value.length > 200,
      )
    )
      fail("WORKER_RETRIEVAL_SCOPE_INVALID");
    await port.authorize(scope);
    const report = sessions.get(id);
    if (!report || !sameScope(scope, report.scope)) fail("WORKER_RETRIEVAL_UNAVAILABLE");
    return report;
  }
  async function deliver(report: WorkerRetrievalReport) {
    await port.validate(report.scope, report.results);
    await port.authorize(report.scope);
    if (sessions.get(report.id) !== report) fail("WORKER_RETRIEVAL_UNAVAILABLE");
    return structuredClone(report);
  }
  return {
    async start(scope: TaskContextScope, packet: WorkerAssignmentPacket) {
      if (
        !scope ||
        [scope.projectId, scope.workspaceId, scope.agentId].some(
          (value) => typeof value !== "string" || !value || value.length > 200,
        )
      )
        fail("WORKER_RETRIEVAL_SCOPE_INVALID");
      await port.authorize(scope);
      validatePacket(packet);
      while (sessions.size >= 32) {
        const idle = [...sessions.keys()].find((id) => !busy.has(id));
        if (!idle) fail("WORKER_RETRIEVAL_CAPACITY");
        sessions.delete(idle);
      }
      const report: WorkerRetrievalReport = {
        id: randomUUID(),
        scope: { ...scope },
        packet: structuredClone(packet),
        rounds: [],
        results: [],
        missingDependencies: packet.evidenceNeeded.map((requirement) => ({
          requirement,
          reason: "Evidence requested by assigned worker; retrieval does not establish sufficiency",
        })),
        limitReached: false,
        limits: { rounds: MAX_ROUNDS, results: MAX_RESULTS, bytes: MAX_BYTES },
      };
      await port.authorize(scope);
      sessions.set(report.id, report);
      return structuredClone(report);
    },
    async round(scope: TaskContextScope, id: string, query: string, channels: RetrievalChannel[]) {
      const report = await current(scope, id);
      if (busy.has(id)) fail("WORKER_RETRIEVAL_BUSY");
      if (report.limitReached || report.rounds.length >= MAX_ROUNDS) fail("WORKER_RETRIEVAL_LIMIT");
      validateQuery(query, channels);
      busy.add(id);
      try {
        let found = 0;
        for (const channel of channels) {
          await port.authorize(scope);
          const search = port.search[channel];
          if (!search) {
            report.missingDependencies.push({
              requirement: `${channel} search`,
              reason:
                channel === "semantic"
                  ? "Semantic search is unavailable or not explicitly enabled; use lexical discovery or select Knowledge"
                  : "Authorized search owner is unavailable on this host",
            });
            continue;
          }
          let matches: WorkerRetrievalCitation[];
          try {
            matches = await search(scope, query, structuredClone(report.packet));
          } catch (error) {
            await port.authorize(scope);
            report.missingDependencies.push(
              error instanceof WorkerRetrievalDependencyError
                ? { requirement: error.requirement, reason: error.reason }
                : {
                    requirement: `${channel}: ${query}`,
                    reason: "Search unavailable; inspect the source connection and current access",
                  },
            );
            continue;
          }
          await port.authorize(scope);
          validateMatches(matches);
          for (const citation of matches) {
            if (
              report.results.some(
                (item) =>
                  item.channel === channel &&
                  item.path === citation.path &&
                  item.line === citation.line &&
                  item.revision === citation.revision,
              )
            )
              continue;
            const result = { ...citation, channel };
            if (
              report.results.length >= MAX_RESULTS ||
              size([...report.results, result]) > MAX_BYTES
            ) {
              report.limitReached = true;
              break;
            }
            report.results.push(result);
            found++;
          }
          if (report.limitReached) break;
        }
        report.rounds.push({ query, channels: [...channels], found });
        report.limitReached ||= report.rounds.length >= MAX_ROUNDS;
        if (report.limitReached)
          report.missingDependencies.push({
            requirement: "Further authorized context",
            reason:
              "Retrieval bound reached. Return the exact missing file, decision, permission or evidence to the assignment owner",
          });
        report.missingDependencies = [
          ...new Map(
            report.missingDependencies.map((item) => [JSON.stringify(item), item]),
          ).values(),
        ];
        return await deliver(report);
      } finally {
        busy.delete(id);
      }
    },
    async finish(scope: TaskContextScope, id: string, unresolved: string[]) {
      const report = await current(scope, id);
      if (busy.has(id)) fail("WORKER_RETRIEVAL_BUSY");
      if (
        !Array.isArray(unresolved) ||
        unresolved.length > 12 ||
        unresolved.some((value) => typeof value !== "string" || !value.trim() || value.length > 500)
      )
        fail("WORKER_RETRIEVAL_REQUIREMENTS_INVALID");
      const searches = report.missingDependencies.filter(
        (item) => !report.packet.evidenceNeeded.includes(item.requirement),
      );
      report.missingDependencies = [
        ...searches,
        ...unresolved.map((requirement) => ({
          requirement,
          reason: "Assigned worker reports this exact dependency remains unresolved",
        })),
      ];
      return deliver(report);
    },
    async assertReportCurrent(scope: TaskContextScope, id: string) {
      const report = await current(scope, id);
      await deliver(report);
    },
    close() {
      sessions.clear();
    },
  };
}
