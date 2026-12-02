import type { SongKnowledgeSkill } from "@getpaseo/protocol/song-knowledge";

export type BotsSkillDetail = SongKnowledgeSkill & { content: string };
export const botsSkillKey = (skill: SongKnowledgeSkill) =>
  JSON.stringify([skill.id, skill.projectId ?? null]);

/** One visible selection/read at a time; old reads cannot publish after reset or scope change. */
export function createBotsSkillSelection(ports: {
  read(skill: SongKnowledgeSkill): Promise<BotsSkillDetail | null>;
  canRead(): boolean;
}) {
  let state: { key: string; skill: BotsSkillDetail | null; busy: boolean } = {
    key: "",
    skill: null,
    busy: false,
  };
  let generation = 0;
  const listeners = new Set<() => void>();
  const publish = (next: typeof state) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset() {
      generation++;
      publish({ key: "", skill: null, busy: false });
    },
    async select(skill: SongKnowledgeSkill): Promise<boolean> {
      // Refuse the selection itself when busy; never show B while only A is being read.
      if (state.busy || !ports.canRead()) return false;
      const stamp = ++generation;
      const key = botsSkillKey(skill);
      publish({ key, skill: null, busy: true });
      try {
        const result = await ports.read(skill);
        if (stamp !== generation || state.key !== key || !ports.canRead()) return false;
        if (result && botsSkillKey(result) !== key) return false;
        publish({ key, skill: result, busy: false });
        return !!result;
      } catch {
        return false;
      } finally {
        if (stamp === generation && state.busy) publish({ ...state, busy: false });
      }
    },
  };
}
