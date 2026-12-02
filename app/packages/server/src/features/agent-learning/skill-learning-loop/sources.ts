import { createHash } from "node:crypto";
import type {
  AgentEngineeringLearningPorts,
  LearningMessageSource,
  LearningProjectAccess,
} from "../agent-engineering-learning/index.js";
import type {
  GitHistorySkillsService,
  GitHistorySkillsAccess,
} from "../git-history-skills/index.js";
import {
  fail,
  type EvidenceSnapshot,
  type LearningAccess,
  type LearningSource,
} from "./contracts.js";
import { assertAccess } from "./service.js";

export interface LearningSourceOwners {
  /** Existing filesystem gateway, including real-path containment, sensitive-file exclusions and byte limits. */
  readDirectory(access: LearningAccess, relativePath: string): Promise<EvidenceSnapshot>;
  /** Existing authorized research owner, including Web Access, redirects, network policy and body limits. */
  readUrl(access: LearningAccess, url: string): Promise<EvidenceSnapshot>;
  resolveProjectAccess(access: LearningAccess): Promise<LearningProjectAccess>;
  messages: Pick<AgentEngineeringLearningPorts, "readSelectedMessage">;
  /** Canonical run owner must verify the selected turn is finished and owns all selected messages. */
  assertFinishedTurn(
    access: LearningAccess,
    conversationId: string,
    turnId: string,
    messageIds: string[],
  ): Promise<void>;
  resolveGitAccess(access: LearningAccess): Promise<GitHistorySkillsAccess>;
  gitHistory: Pick<GitHistorySkillsService, "execute" | "assertResponseCurrent">;
}
function validSelection(source: LearningSource): void {
  if (source.kind === "directory") {
    if (source.relativePath === ".") return;
    const parts = source.relativePath.split("/");
    if (
      !source.relativePath ||
      /[\\:\p{Cc}]/u.test(source.relativePath) ||
      parts.some((part) => !part || part === "." || part === ".." || /[. ]$/u.test(part))
    )
      fail("INVALID");
  }
  if (source.kind === "url") {
    if (!URL.canParse(source.url)) fail("INVALID");
    const url = new URL(source.url);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
      fail("INVALID");
  }
  if (
    source.kind === "conversation" &&
    new Set(source.messageIds).size !== source.messageIds.length
  )
    fail("INVALID");
}
/** Thin composition over current authorized owners; no filesystem/network/provider implementation. */
export function createLearningEvidenceReader(
  owners: LearningSourceOwners,
): (access: LearningAccess, source: LearningSource) => Promise<EvidenceSnapshot> {
  return async (access, source) => {
    await assertAccess(access);
    validSelection(source);
    if (source.kind === "directory") return owners.readDirectory(access, source.relativePath);
    if (source.kind === "url") return owners.readUrl(access, source.url);
    if (source.kind === "notes") {
      const revision = createHash("sha256").update(source.text).digest("hex");
      return {
        documents: [{ ref: `notes:${revision}`, revision, text: source.text }],
        current: async () => access.current(),
      };
    }
    if (source.kind === "git-history") {
      const gitAccess = await owners.resolveGitAccess(access);
      if (gitAccess.projectId !== access.projectId) fail("DENIED");
      const { base, head, maxCommits } = source;
      const result = await owners.gitHistory.execute(gitAccess, {
        action: "analyze",
        range: { base, head, maxCommits },
      });
      if (result.type !== "analysis") fail("UNAVAILABLE");
      await assertAccess(access);
      return {
        documents: [
          {
            ref: `git-history:${result.source.baseOid}:${result.source.headOid}`,
            revision: result.source.revision,
            text: JSON.stringify({
              proposals: result.proposals,
              notices: result.notices,
              source: result.source,
            }),
          },
        ],
        current: async () => {
          await owners.gitHistory.assertResponseCurrent(gitAccess, result);
          return access.current() && gitAccess.current();
        },
      };
    }
    const project = await owners.resolveProjectAccess(access);
    if (project.projectId !== access.projectId) fail("DENIED");
    const read = async (): Promise<LearningMessageSource[]> => {
      await assertAccess(access);
      if (!project.current() || !(await project.authorize())) fail("DENIED");
      if (source.finishedTurnId)
        await owners.assertFinishedTurn(
          access,
          source.conversationId,
          source.finishedTurnId,
          source.messageIds,
        );
      const rows: LearningMessageSource[] = [];
      for (const messageId of source.messageIds) {
        const row = await owners.messages.readSelectedMessage(
          project,
          source.conversationId,
          messageId,
        );
        if (!row || row.id !== messageId || row.conversationId !== source.conversationId)
          fail("DENIED");
        rows.push(row);
        await assertAccess(access);
      }
      if (!project.current() || !(await project.authorize())) fail("DENIED");
      return rows;
    };
    const rows = await read();
    return {
      documents: rows.map((row) => ({
        ref: `conversation:${row.conversationId}:${row.id}`,
        revision: row.revision,
        text: JSON.stringify({ role: row.role, text: row.text }),
      })),
      current: async () => {
        const next = await read();
        return next.every(
          (row, index) =>
            row.revision === rows[index].revision &&
            row.sourceRevision === rows[index].sourceRevision &&
            row.text === rows[index].text,
        );
      },
    };
  };
}
