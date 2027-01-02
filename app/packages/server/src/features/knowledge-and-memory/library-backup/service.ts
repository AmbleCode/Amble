import type { AgentProfile } from "@getpaseo/protocol/agent-profile";
import type { AgentMemoryTarget } from "@getpaseo/protocol/agent-memory";
import {
  LIBRARY_BACKUP_MAX_BYTES,
  type LibraryBackupItem,
  type LibraryBackupSkipped,
} from "@getpaseo/protocol/library-backup";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import type { SkillTargets } from "../../../server/orchestration-skills/index.js";
import { HostMemoryError, type HostMemory } from "../../agent-tools/host-memory/index.js";
import {
  BACKUP_FORMAT,
  BackupPresetSchema,
  holdsSecret,
  parseBackup,
  type BackupFile,
  type BackupPreset,
} from "./format.js";
import { bundledSkillNames, checkSkill, readOwnSkills, writeSkill } from "./skills.js";

export interface LibraryBackupDependencies {
  memory: Pick<HostMemory, "state" | "ownerWrite"> | undefined;
  config: {
    get(): Pick<MutableDaemonConfig, "agentProfiles">;
    patch(
      patch: (current: MutableDaemonConfig) => MutableDaemonConfigPatch,
    ): Promise<MutableDaemonConfig>;
  };
  skills: SkillTargets;
}

const MEMORY_TARGETS: AgentMemoryTarget[] = ["memory", "user"];
const MEMORY_LABEL: Record<AgentMemoryTarget, string> = {
  memory: "Agent notes",
  user: "About you",
};

/** Only switches and numbers cross over: a string setting could be a key or an address. */
function flags(values: Record<string, unknown> | undefined) {
  const kept = Object.entries(values ?? {}).filter(
    ([key, value]) =>
      (typeof value === "boolean" || Number.isFinite(value)) && !holdsSecret(`${key}=${value}`),
  );
  return kept.length ? (Object.fromEntries(kept) as Record<string, boolean | number>) : undefined;
}

const presetHoldsSecret = (preset: BackupPreset) =>
  holdsSecret(
    preset.id,
    preset.name,
    preset.icon,
    preset.color,
    preset.provider,
    preset.model,
    preset.modeId,
    preset.thinkingOptionId,
    preset.systemPrompt,
    preset.notes,
  );

function exportPreset(profile: AgentProfile): BackupPreset | string {
  // The schema drops every field it does not name.
  const parsed = BackupPresetSchema.safeParse({
    ...profile,
    featureValues: flags(profile.featureValues),
    options: flags(profile.options),
  });
  if (!parsed.success) return "too large";
  return presetHoldsSecret(parsed.data) ? "looks like it holds a password or key" : parsed.data;
}

/** The memory store applies its own screening and size limit. */
async function addEntry(
  memory: Pick<HostMemory, "ownerWrite">,
  target: AgentMemoryTarget,
  content: string,
  item: LibraryBackupItem,
) {
  try {
    await memory.ownerWrite(target, { action: "add", content });
    item.status = "added";
  } catch (error) {
    if (!(error instanceof HostMemoryError)) throw error;
    Object.assign(item, { status: "failed", note: error.message });
  }
}

export class LibraryBackupService {
  constructor(private readonly deps: LibraryBackupDependencies) {}

  async export(): Promise<{ content: string; skipped: LibraryBackupSkipped[] }> {
    const skipped: LibraryBackupSkipped[] = [];
    const file: BackupFile = {
      format: BACKUP_FORMAT,
      version: 1,
      createdAt: new Date().toISOString(),
      memory: { memory: [], user: [] },
      presets: [],
      skills: [],
    };
    for (const store of (await this.deps.memory?.state())?.stores ?? []) {
      for (const [index, entry] of store.entries.entries()) {
        const name = `${MEMORY_LABEL[store.target]} ${index + 1}`;
        if (holdsSecret(entry))
          skipped.push({ kind: "memory", name, reason: "looks like it holds a password or key" });
        else if (entry.length > 4000) skipped.push({ kind: "memory", name, reason: "too large" });
        else file.memory[store.target].push(entry);
      }
    }
    for (const profile of this.deps.config.get().agentProfiles ?? []) {
      const preset = exportPreset(profile);
      if (typeof preset === "string")
        skipped.push({ kind: "preset", name: profile.name, reason: preset });
      else file.presets.push(preset);
    }
    const own = await readOwnSkills(this.deps.skills);
    skipped.push(...own.skipped.map((item) => ({ kind: "skill" as const, ...item })));
    let bytes = Buffer.byteLength(JSON.stringify(file), "utf8");
    for (const skill of own.skills) {
      const size = Buffer.byteLength(JSON.stringify(skill), "utf8") + 1;
      if (bytes + size > LIBRARY_BACKUP_MAX_BYTES || file.skills.length >= 500) {
        skipped.push({
          kind: "skill",
          name: `${skill.name} (${skill.root})`,
          reason: "the backup file is full",
        });
        continue;
      }
      bytes += size;
      file.skills.push(skill);
    }
    const content = JSON.stringify(file);
    // Never hand out a file that restore would refuse.
    parseBackup(content);
    return { content, skipped };
  }

  /**
   * Without `apply`, says what the file would add. With it, adds the chosen items. Nothing that is
   * already here is ever replaced.
   */
  async restore(content: string, apply?: readonly string[]): Promise<LibraryBackupItem[]> {
    const file = parseBackup(content);
    const chosen = new Set(apply);
    return [
      ...(await this.restoreMemory(file, chosen)),
      ...(await this.restorePresets(file, chosen)),
      ...(await this.restoreSkills(file, chosen)),
    ];
  }

  private async restoreMemory(file: BackupFile, chosen: Set<string>) {
    const { memory } = this.deps;
    const stores = (await memory?.state())?.stores ?? [];
    const items: LibraryBackupItem[] = [];
    for (const target of MEMORY_TARGETS) {
      const here = new Set(stores.find((store) => store.target === target)?.entries);
      for (const [index, raw] of file.memory[target].entries()) {
        const entry = raw.trim();
        const item: LibraryBackupItem = {
          id: `memory:${target}:${index}`,
          kind: "memory",
          name: entry.slice(0, 160),
          detail: MEMORY_LABEL[target],
          status: "new",
        };
        items.push(item);
        if (!memory) Object.assign(item, { status: "blocked", note: "memory is unavailable" });
        else if (holdsSecret(entry))
          Object.assign(item, {
            name: MEMORY_LABEL[target],
            status: "blocked",
            note: "looks like it holds a password or key",
          });
        else if (here.has(entry)) item.status = "exists";
        else if (chosen.has(item.id)) {
          await addEntry(memory, target, entry, item);
          here.add(entry);
        }
      }
    }
    return items;
  }

  private async restorePresets(file: BackupFile, chosen: Set<string>) {
    const items: LibraryBackupItem[] = file.presets.map((preset, index) => ({
      id: `preset:${index}`,
      kind: "preset",
      name: preset.name,
      detail: [preset.provider, preset.model, preset.modeId].filter(Boolean).join(" · "),
      status: presetHoldsSecret(preset) ? "blocked" : "new",
    }));
    const judge = (profiles: readonly AgentProfile[]) => {
      const ids = new Set(profiles.map((profile) => profile.id));
      const names = new Set(profiles.map((profile) => profile.name.toLowerCase()));
      const added: AgentProfile[] = [];
      for (const [index, preset] of file.presets.entries()) {
        const item = items[index]!;
        if (item.status === "blocked") {
          item.note = "looks like it holds a password or key";
          continue;
        }
        const taken = ids.has(preset.id) || names.has(preset.name.toLowerCase());
        item.status = taken ? "exists" : "new";
        if (taken || !chosen.has(item.id)) continue;
        item.status = "added";
        ids.add(preset.id);
        names.add(preset.name.toLowerCase());
        added.push({
          ...preset,
          featureValues: flags(preset.featureValues),
          options: flags(preset.options),
        });
      }
      return added;
    };
    const current = this.deps.config.get().agentProfiles ?? [];
    if (judge(current).length === 0) return items;
    // Judged again inside the store's mutation queue, so a preset saved meanwhile is kept.
    await this.deps.config.patch((config) => {
      const profiles = config.agentProfiles ?? [];
      return { agentProfiles: [...profiles, ...judge(profiles)] };
    });
    return items;
  }

  private async restoreSkills(file: BackupFile, chosen: Set<string>) {
    const bundled = await bundledSkillNames(this.deps.skills);
    const items: LibraryBackupItem[] = [];
    for (const [index, skill] of file.skills.entries()) {
      const item: LibraryBackupItem = {
        id: `skill:${index}`,
        kind: "skill",
        name: skill.name,
        detail: skill.root,
        ...(await checkSkill(this.deps.skills, skill, bundled)),
      };
      items.push(item);
      if (item.status !== "new" || !chosen.has(item.id)) continue;
      try {
        await writeSkill(this.deps.skills, skill);
        item.status = "added";
      } catch {
        Object.assign(item, { status: "failed", note: "could not be written" });
      }
    }
    return items;
  }
}
