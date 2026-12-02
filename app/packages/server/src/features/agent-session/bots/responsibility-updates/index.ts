import type { BotsResponsibilityPorts } from "../responsibilities/index.js";

export interface BotsResponsibilityUpdatePorts {
  loaded(agentId: string): boolean;
  loadStoredHistory(agentId: string): Promise<unknown>;
  readCommitted(
    agentId: string,
  ): Promise<ReadonlyArray<{ item: { type: string; message?: string } }>>;
  append(
    agentId: string,
    item: { type: "notification"; level: "info" | "warning"; message: string },
  ): Promise<unknown>;
  attention(
    agentId: string,
    input: {
      responsibilityId: string;
      updateId: string;
      assertAdmissionCurrent(): Promise<void>;
      assertCurrent(): void;
    },
  ): Promise<void>;
}

/** One serialized writer over canonical inert history. Never resumes a provider. */
export function createBotsResponsibilityDelivery(ports: BotsResponsibilityUpdatePorts) {
  const tails = new Map<string, Promise<unknown>>();
  let disposed = false;
  const delivery: BotsResponsibilityPorts["delivery"] = {
    deliver(record, update, assertAdmissionCurrent, assertCurrent) {
      const agentId = record.target.agentId;
      const work = async () => {
        const check = () => {
          if (disposed) throw new Error("SONG_RESPONSIBILITY_UNAVAILABLE");
          assertCurrent();
        };
        const recheck = async () => {
          await assertAdmissionCurrent();
          check();
        };
        await recheck();
        if (!ports.loaded(agentId)) {
          await ports.loadStoredHistory(agentId);
          await recheck();
        }
        const message = `${update.report.summary}\n\n[Bots update ${update.id}:${update.digest}]`;
        // Rows written before the Song to Music to Bots renames carry a former marker.
        const formerMessages = new Set(
          ["[Music update ", "[Song update "].map((marker) =>
            message.replace("[Bots update ", marker),
          ),
        );
        let rows = await ports.readCommitted(agentId);
        await recheck();
        const contains = () =>
          rows.some(
            (row) =>
              row.item.type === "notification" &&
              (row.item.message === message || formerMessages.has(row.item.message ?? "")),
          );
        if (!contains()) {
          check();
          await ports.append(agentId, {
            type: "notification",
            level: ["unknown", "unavailable", "needs_input"].includes(update.report.kind)
              ? "warning"
              : "info",
            message,
          });
          await recheck();
          rows = await ports.readCommitted(agentId);
          await recheck();
          if (!contains()) throw new Error("SONG_RESPONSIBILITY_UNKNOWN");
        }
        if (update.attention) {
          await recheck();
          await ports.attention(agentId, {
            responsibilityId: record.id,
            updateId: update.id,
            assertAdmissionCurrent,
            assertCurrent: check,
          });
          await recheck();
        }
      };
      const result = (tails.get(agentId) ?? Promise.resolve()).then(work);
      const settled = result.then(
        () => undefined,
        () => undefined,
      );
      tails.set(agentId, settled);
      void settled.then(() => {
        if (tails.get(agentId) === settled) tails.delete(agentId);
        return undefined;
      });
      return result;
    },
  };
  return {
    delivery,
    dispose() {
      disposed = true;
    },
  };
}
