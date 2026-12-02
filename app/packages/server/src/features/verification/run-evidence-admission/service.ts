import path from "node:path";
import { readProjectReviewSource } from "../../review/project-review/index.js";
import type { RunEvidenceSource } from "../run-evidence/index.js";
import {
  RunEvidenceAdmissionError,
  type RunEvidenceAdmissionAccess,
  type RunEvidenceAdmissionInput,
  type RunEvidenceAdmissionLease,
  type RunEvidenceAdmissionLookup,
  type RunEvidenceAdmissionPorts,
  type RunEvidenceAdmissionBinding,
} from "./contracts.js";

interface Receipt {
  input: RunEvidenceAdmissionInput;
  access: RunEvidenceAdmissionAccess;
  source: RunEvidenceSource;
  nativeTurnId: string;
}
const sourceCopy = (source: RunEvidenceSource): RunEvidenceSource => ({
  revision:
    typeof source.revision === "string" &&
    source.revision.length > 0 &&
    source.revision.length <= 1000
      ? source.revision
      : null,
  policyRevision:
    typeof source.policyRevision === "string" &&
    source.policyRevision.length > 0 &&
    source.policyRevision.length <= 1000
      ? source.policyRevision
      : null,
});

/** Memory-only input-source receipts, bound only after the exact native start acknowledges. */
export function createRunEvidenceAdmission(ports: RunEvidenceAdmissionPorts) {
  let disposed = false;
  const receipts = new Map<string, Receipt>();
  const pending = new Set<AbortController>();
  const identity = (input: RunEvidenceAdmissionInput, access: RunEvidenceAdmissionAccess) => {
    if (
      input.agentId !== access.agentId ||
      input.workspaceId !== access.workspaceId ||
      path.resolve(input.cwd) !== path.resolve(access.root) ||
      !access.computerId ||
      !access.projectId
    )
      throw new RunEvidenceAdmissionError("RUN_EVIDENCE_ADMISSION_SCOPE_CHANGED");
  };
  const current = (input: RunEvidenceAdmissionInput, access: RunEvidenceAdmissionAccess) => {
    input.assertCurrent();
    if (disposed || !access.current())
      throw new RunEvidenceAdmissionError("RUN_EVIDENCE_ADMISSION_DENIED");
    identity(input, access);
  };
  const authorize = async (
    input: RunEvidenceAdmissionInput,
    access: RunEvidenceAdmissionAccess,
  ) => {
    current(input, access);
    let allowed = false;
    try {
      allowed = await access.authorize(false);
    } catch {
      throw new RunEvidenceAdmissionError("RUN_EVIDENCE_ADMISSION_DENIED");
    }
    current(input, access);
    if (!allowed) throw new RunEvidenceAdmissionError("RUN_EVIDENCE_ADMISSION_DENIED");
  };
  const matches = (receipt: Receipt, query: Omit<RunEvidenceAdmissionLookup, "nativeRunToken">) => {
    const { input, access } = receipt;
    return (
      access.current() &&
      query.scope.agentId === input.agentId &&
      query.scope.workspaceId === access.workspaceId &&
      query.scope.projectId === access.projectId &&
      query.scope.computerId === access.computerId &&
      path.resolve(query.root) === path.resolve(access.root) &&
      query.provider === input.provider &&
      query.session === input.session &&
      query.nativeTurnId === receipt.nativeTurnId &&
      query.clientMessageId === input.clientMessageId
    );
  };
  return {
    async prepare(input: RunEvidenceAdmissionInput): Promise<RunEvidenceAdmissionLease | null> {
      input.assertCurrent();
      if (disposed) return null;
      // Registry/source discovery failure is missing evidence. Existing authorization is never swallowed.
      let access: RunEvidenceAdmissionAccess | null;
      try {
        access = await ports.resolve(input);
      } catch (error) {
        input.assertCurrent();
        if (error instanceof RunEvidenceAdmissionError) throw error;
        return null;
      }
      input.assertCurrent();
      if (!access || disposed) return null;
      await authorize(input, access);
      const controller = new AbortController();
      pending.add(controller);
      let finished = false;
      void input.settled.then(() => {
        if (!finished) controller.abort();
        return undefined;
      });
      let source: RunEvidenceSource = { revision: null, policyRevision: null };
      try {
        source = sourceCopy(
          await (ports.readSource ?? readProjectReviewSource)(access, controller.signal),
        );
      } catch {
        /* An unavailable bounded content scan cannot prevent ordinary user work. */
      } finally {
        finished = true;
        pending.delete(controller);
      }
      await authorize(input, access);
      let state: "prepared" | "accepted" | "rejected" = "prepared";
      const assertCurrent = () => {
        current(input, access);
        if (state !== "prepared")
          throw new RunEvidenceAdmissionError("RUN_EVIDENCE_ADMISSION_DENIED");
        // A changed input scan becomes unknown; edits do not become another work-denial policy.
        if (access.sourceCurrent && !access.sourceCurrent(source))
          source = { revision: null, policyRevision: null };
      };
      return {
        assertCurrent,
        accept(nativeTurnId) {
          // Post-start capture is advisory: native work already admitted must keep its lifecycle owner.
          try {
            assertCurrent();
          } catch {
            state = "rejected";
            return;
          }
          if (!nativeTurnId || nativeTurnId.length > 256) {
            state = "rejected";
            return;
          }
          state = "accepted";
          receipts.set(input.runToken, { input, access, source: { ...source }, nativeTurnId });
          while (receipts.size > 256) receipts.delete(receipts.keys().next().value!);
        },
        reject() {
          if (state === "prepared") state = "rejected";
        },
      };
    },
    /** Called only behind the current scoped runtime owner's authorization. No prompt/time matching. */
    lookup(query: RunEvidenceAdmissionLookup): RunEvidenceSource | null {
      if (disposed) return null;
      const receipt = receipts.get(query.nativeRunToken);
      if (!receipt) return null;
      // Admission-time pendingRun.current necessarily settles. Read authority belongs to the caller now.
      if (!matches(receipt, query)) return null;
      return { ...receipt.source };
    },
    readBinding(
      query: Omit<RunEvidenceAdmissionLookup, "nativeRunToken">,
    ): RunEvidenceAdmissionBinding | null {
      if (disposed) return null;
      const exact = [...receipts.values()].filter((receipt) => matches(receipt, query));
      if (exact.length !== 1) return null;
      return {
        nativeRunToken: exact[0]!.input.runToken,
        nativeTurnId: exact[0]!.nativeTurnId,
        clientMessageId: exact[0]!.input.clientMessageId,
      };
    },
    dispose() {
      disposed = true;
      for (const controller of pending) controller.abort();
      receipts.clear();
    },
  };
}
