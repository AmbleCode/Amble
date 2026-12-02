export type AddConnectionStep = "direct" | "remoteSsh" | "pasteLink" | "pairCode";

type PendingTransition =
  | { kind: "open-step"; step: AddConnectionStep }
  | { kind: "return-to-methods"; step: AddConnectionStep }
  | { kind: "after-methods"; run: () => void };

/** Waits for one native presenter to dismiss before showing the next destination. */
export function createAddConnectionSheetTransition({
  showMethods,
  showStep,
}: {
  showMethods: (visible: boolean) => void;
  showStep: (step: AddConnectionStep, visible: boolean) => void;
}) {
  let pending: PendingTransition | null = null;

  return {
    requestStep(step: AddConnectionStep) {
      pending = { kind: "open-step", step };
      showMethods(false);
    },
    requestMethods(step: AddConnectionStep) {
      pending = { kind: "return-to-methods", step };
      showStep(step, false);
    },
    afterMethodsDismissed(run: () => void) {
      pending = { kind: "after-methods", run };
      showMethods(false);
    },
    methodsDismissed() {
      const next = pending;
      if (next?.kind !== "open-step" && next?.kind !== "after-methods") return;
      pending = null;
      if (next.kind === "open-step") showStep(next.step, true);
      else next.run();
    },
    stepDismissed(step: AddConnectionStep) {
      if (pending?.kind !== "return-to-methods" || pending.step !== step) return;
      pending = null;
      showMethods(true);
    },
    cancel() {
      pending = null;
    },
  };
}
