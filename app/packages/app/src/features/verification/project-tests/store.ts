import { create } from "zustand";
import type { TestEvidence, TestEvidenceRun, ContentIdentity } from "./evidence";
export interface TestEvidenceScope {
  serverId: string;
  cwd: string;
  workspaceId: string;
}
export interface TestEvidenceRecord {
  run: TestEvidenceRun;
  result: TestEvidence | null;
  current: ContentIdentity | null;
  checkedAt: string | null;
  changedContent?: string | null;
  changed?: boolean;
  observationUnavailable?: boolean;
}
export const testEvidenceKey = (scope: TestEvidenceScope) =>
  JSON.stringify([scope.serverId, scope.cwd, scope.workspaceId]);
/** Device-local metadata, scoped like workspace drafts; no client or credential is retained. */
export const useTestEvidenceStore = create<{
  records: Record<string, TestEvidenceRecord>;
  started(scope: TestEvidenceScope, run: TestEvidenceRun, changedContent?: string | null): void;
  received(scope: TestEvidenceScope, runId: string, result: TestEvidence): void;
  checked(
    scope: TestEvidenceScope,
    runId: string,
    current: ContentIdentity | null,
    at?: string,
    changedContent?: string | null,
  ): void;
  observed(scope: TestEvidenceScope, runId: string, changedContent: string | null): void;
}>((set) => ({
  records: {},
  started: (scope, run, changedContent) =>
    set((state) => ({
      records: {
        ...state.records,
        [testEvidenceKey(scope)]: {
          run: { runId: run.runId, terminalId: run.terminalId, path: run.path },
          result: null,
          current: null,
          checkedAt: null,
          changedContent,
        },
      },
    })),
  received: (scope, runId, result) =>
    set((state) => {
      const key = testEvidenceKey(scope),
        record = state.records[key];
      if (!record || record.run.runId !== runId) return state;
      return { records: { ...state.records, [key]: { ...record, result } } };
    }),
  checked: (scope, runId, current, at, changedContent) =>
    set((state) => {
      const key = testEvidenceKey(scope),
        record = state.records[key];
      if (!record || record.run.runId !== runId) return state;
      return {
        records: {
          ...state.records,
          [key]: {
            ...record,
            current,
            checkedAt: at ?? new Date().toISOString(),
            ...(changedContent !== undefined
              ? {
                  changedContent,
                  changed: false,
                  observationUnavailable: changedContent === null,
                }
              : {}),
          },
        },
      };
    }),
  observed: (scope, runId, changedContent) =>
    set((state) => {
      const key = testEvidenceKey(scope),
        record = state.records[key];
      if (!record || record.run.runId !== runId) return state;
      return {
        records: {
          ...state.records,
          [key]: {
            ...record,
            changed:
              record.changed ||
              Boolean(
                record.changedContent && changedContent && record.changedContent !== changedContent,
              ),
            observationUnavailable: changedContent === null,
          },
        },
      };
    }),
}));
