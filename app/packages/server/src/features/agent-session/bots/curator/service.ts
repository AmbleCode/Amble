import type {
  BotCuratorArchived,
  BotCuratorCandidate,
  BotCuratorProposal,
  BotCuratorResult,
} from "@getpaseo/protocol/song-bot-curator";
import {
  BOT_CURATOR_ARCHIVE_DAYS,
  BOT_CURATOR_STALE_DAYS,
  BotCuratorError,
  type BotCuratorHostPorts,
  type BotCuratorSettingsRecord,
  type CuratorPin,
  type CuratorSkillRecord,
} from "./contracts.js";
import { classifyBotSkills } from "./policy.js";

const pinKey = (pin: CuratorPin) => `${pin.scope}\0${pin.projectId}\0${pin.skillName}`;

/**
 * ADR-0319 curator. It reads the reviewed skill owner's installed skills, classifies them with the
 * deterministic policy, and applies only by submitting `archive` proposals. It never removes a
 * file, never touches a pinned/scheduled/owner or imported skill, and never runs on its own.
 */
export class BotsCuratorService {
  constructor(private readonly ports: BotCuratorHostPorts) {}

  private record(): BotCuratorSettingsRecord {
    return this.ports.readSettings() ?? {};
  }

  settings() {
    return {
      enabled: this.record().enabled === true,
      staleDays: BOT_CURATOR_STALE_DAYS,
      archiveDays: BOT_CURATOR_ARCHIVE_DAYS,
    };
  }

  saveSettings(enabled: boolean) {
    this.ports.saveSettings({ ...this.record(), enabled });
    return this.settings();
  }

  setPinned(
    skillName: string,
    projectId: string,
    scope: "project" | "user",
    pinned: boolean,
  ): boolean {
    const record = this.record();
    const next = { scope, projectId, skillName };
    const pins = (record.pins ?? []).filter((pin) => pinKey(pin) !== pinKey(next));
    if (pinned) pins.push(next);
    this.ports.saveSettings({ ...record, pins });
    return pinned;
  }

  async preview() {
    const now = this.ports.now?.() ?? Date.now();
    const skills = await this.listSkillsSafely();
    const pins = new Set((this.record().pins ?? []).map(pinKey));
    const inputs = [];
    for (const skill of skills) {
      const pinned = pins.has(pinKey(skill));
      const eligible = skill.origin === "agent" && skill.status === "active" && !pinned;
      inputs.push({
        skill,
        pinned,
        // An unavailable schedule check fails closed: the skill is treated as scheduled.
        scheduled: eligible ? await this.safeScheduled(skill) : false,
        alreadyProposed: eligible ? await this.safeProposed(skill) : false,
      });
    }
    const classified = classifyBotSkills(inputs, now);
    return {
      candidates: classified.candidates.slice(0, 64),
      skipped: classified.skipped.slice(0, 200),
    };
  }

  private async listSkillsSafely(): Promise<CuratorSkillRecord[]> {
    try {
      return await this.ports.listSkills();
    } catch {
      throw new BotCuratorError("SONG_BOT_CURATOR_UNAVAILABLE");
    }
  }

  /** A failed schedule read means "do not touch it": the policy must not archive blind. */
  private async safeScheduled(skill: CuratorSkillRecord): Promise<boolean> {
    try {
      return await this.ports.isScheduled(skill);
    } catch {
      return true;
    }
  }

  private async safeProposed(skill: CuratorSkillRecord): Promise<boolean> {
    try {
      return await this.ports.isProposed(skill);
    } catch {
      return true;
    }
  }

  async run(): Promise<{ proposed: BotCuratorProposal[]; skipped: number }> {
    if (!this.settings().enabled) throw new BotCuratorError("SONG_BOT_CURATOR_DENIED");
    const preview = await this.preview();
    const proposed: BotCuratorProposal[] = [];
    for (const candidate of preview.candidates) {
      if (candidate.state !== "archive") continue;
      if (proposed.length >= 32) break;
      // Re-check the authoritative choices immediately before every write.
      const record = this.record();
      if (record.pins?.some((pin) => pin.skillName === candidate.skillName)) continue;
      const skill: CuratorSkillRecord = {
        skillName: candidate.skillName,
        scope: candidate.scope,
        projectId: candidate.projectId,
        origin: "agent",
        status: "active",
        createdAt: 0,
        lastChangedAt: 0,
      };
      if (await this.safeScheduled(skill)) continue;
      try {
        proposed.push(await this.ports.submitArchiveProposal(skill));
      } catch {
        throw new BotCuratorError("SONG_BOT_CURATOR_UNAVAILABLE");
      }
    }
    return { proposed, skipped: preview.skipped.length };
  }

  listArchived(): Promise<BotCuratorArchived[]> {
    return this.ports.listArchived();
  }

  requestRestore(proposalId: string): Promise<BotCuratorArchived> {
    return this.ports.requestRestore(proposalId);
  }
}

/** Structural guard so the session handler can pass the service without importing policy types. */
export type BotsCuratorResult = BotCuratorResult;

export type { BotCuratorCandidate };
