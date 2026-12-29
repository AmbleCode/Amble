import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  startTestEvidence,
  readTestEvidence,
  removeTestEvidence,
  changedContentFingerprint,
  type TestEvidence,
  type TestEvidenceClient,
} from "./evidence";
import { useTestEvidenceStore, testEvidenceKey, type TestEvidenceScope } from "./store";

type TestReceiptClient = Pick<DaemonClient, "getCheckoutDiff"> &
  Partial<TestEvidenceClient & Pick<DaemonClient, "observeCheckoutDiff">>;

function evidenceClient(client: TestReceiptClient | null): TestEvidenceClient | null {
  return client &&
    typeof client.readFile === "function" &&
    typeof client.createTerminal === "function" &&
    typeof client.deleteFileEntry === "function"
    ? (client as TestReceiptClient & TestEvidenceClient)
    : null;
}

export async function withTerminalOutcome(
  gateway: Pick<TestEvidenceClient, "listTerminals">,
  cwd: string,
  workspaceId: TestEvidenceScope["workspaceId"],
  terminalId: string,
  result: TestEvidence | null,
  readAgain: () => Promise<TestEvidence | null>,
): Promise<TestEvidence | null> {
  if (result?.status !== "running" || typeof gateway.listTerminals !== "function") return result;
  try {
    const terminals = await gateway.listTerminals(cwd, undefined, { workspaceId });
    if (terminals.terminals.some((terminal) => terminal.id === terminalId)) return result;
    // The run can finish between the receipt read and the terminal list. The receipt is written
    // before the terminal closes, so read it again before calling the outcome unknown.
    const settled = await readAgain();
    if (settled?.status !== "running") return settled;
    // Missing terminal is an unknown UI outcome, never an invented success or saved finish.
    return { ...result, status: "unknown", finishedAt: new Date().toISOString() };
  } catch {
    return null;
  }
}

/** Reads the Tests terminal's receipts into the shared store and rechecks the tested content. */
export function useTestEvidenceReceipts(
  client: TestReceiptClient | null,
  scope: TestEvidenceScope,
  visible: boolean,
) {
  const { serverId, cwd, workspaceId } = scope;
  const scopedOwner = useMemo(() => ({ serverId, cwd, workspaceId }), [serverId, cwd, workspaceId]);
  const record = useTestEvidenceStore((state) => state.records[testEvidenceKey(scope)]);
  const run = record?.run;
  const finishedAt = record?.result?.finishedAt;
  const [busy, setBusy] = useState(false);
  const active = useRef(0);
  const pending = useRef(false);
  const invalidate = useCallback(() => {
    active.current++;
  }, []);
  const gateway = evidenceClient(client);
  useEffect(() => {
    const generation = ++active.current;
    pending.current = false;
    setBusy(false);
    let stopped = false,
      reading = false;
    const read = async () => {
      if (!visible || !gateway || !run || reading) return;
      reading = true;
      try {
        if (finishedAt) return;
        const receiptResult = await readTestEvidence(gateway, cwd, run);
        const result = await withTerminalOutcome(
          gateway,
          cwd,
          workspaceId,
          run.terminalId,
          receiptResult,
          () => readTestEvidence(gateway, cwd, run),
        );
        if (stopped || active.current !== generation) return;
        if (result) {
          useTestEvidenceStore.getState().received(scopedOwner, run.runId, result);
          if (result.finishedAt) {
            useTestEvidenceStore
              .getState()
              .checked(scopedOwner, run.runId, result.after, result.finishedAt);
          }
        }
      } finally {
        reading = false;
      }
    };
    void read();
    const timer = visible && run && !finishedAt ? setInterval(() => void read(), 1500) : null;
    return () => {
      stopped = true;
      invalidate();
      if (timer) clearInterval(timer);
    };
  }, [gateway, cwd, workspaceId, scopedOwner, visible, run, finishedAt, invalidate]);
  useEffect(() => {
    if (!visible || !client || !run || typeof client.observeCheckoutDiff !== "function") return;
    let disposed = false;
    const observe = client.observeCheckoutDiff(cwd, {
      mode: "uncommitted",
    });
    const apply = (payload: Parameters<typeof changedContentFingerprint>[0]) => {
      if (!disposed) {
        const fingerprint = changedContentFingerprint(payload);
        useTestEvidenceStore.getState().observed(scopedOwner, run.runId, fingerprint);
      }
    };
    const unsubscribe = observe.subscribe({
      snapshot: apply,
      update: (message) => {
        if (message.type === "checkout_diff_update") apply(message.payload);
      },
      error: () => {
        if (!disposed) {
          useTestEvidenceStore.getState().observed(scopedOwner, run.runId, null);
        }
      },
    });
    void observe.ready.catch(() => {
      if (!disposed) {
        useTestEvidenceStore.getState().observed(scopedOwner, run.runId, null);
      }
    });
    return () => {
      disposed = true;
      unsubscribe();
      void observe.release().catch(() => {});
    };
  }, [client, cwd, scopedOwner, visible, run]);
  const checkContent = useCallback(async () => {
    if (!client || !gateway || !run || !finishedAt || !visible || pending.current) return;
    pending.current = true;
    setBusy(true);
    const generation = active.current,
      runId = run.runId;
    try {
      const contentRun = await startTestEvidence({
        client: gateway,
        cwd,
        workspaceId,
        runId: randomUUID().replace(/-/g, ""),
        reporter: "npm-exit",
        identityOnly: true,
      });
      for (let attempt = 0; attempt < 20 && generation === active.current; attempt++) {
        const result = await readTestEvidence(gateway, cwd, contentRun);
        if (generation !== active.current) return;
        if (result?.finishedAt) {
          const diff = await client.getCheckoutDiff(cwd, { mode: "uncommitted" }).catch(() => null);
          if (generation !== active.current) return;
          useTestEvidenceStore
            .getState()
            .checked(
              scopedOwner,
              runId,
              result.after,
              result.finishedAt,
              diff ? changedContentFingerprint(diff) : null,
            );
          void removeTestEvidence(gateway, cwd, contentRun).catch(() => {});
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      if (generation === active.current) {
        useTestEvidenceStore.getState().checked(scopedOwner, runId, null);
      }
    } catch {
      if (generation === active.current) {
        useTestEvidenceStore.getState().checked(scopedOwner, runId, null);
      }
    } finally {
      if (generation === active.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }, [client, gateway, run, finishedAt, visible, cwd, workspaceId, scopedOwner]);
  return { busy, checkContent };
}
