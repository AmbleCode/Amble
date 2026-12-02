import { describe, expect, it, vi } from "vitest";
import {
  createAddConnectionSheetTransition,
  type AddConnectionStep,
} from "./add-connection-sheet-transition";

const steps: AddConnectionStep[] = ["direct", "remoteSsh", "pasteLink", "pairCode"];

describe("Settings Add connection sheet transition", () => {
  it.each(steps)("opens %s only after methods dismisses and returns after it dismisses", (step) => {
    const events: string[] = [];
    const transition = createAddConnectionSheetTransition({
      showMethods: (visible) => events.push(`methods:${visible}`),
      showStep: (nextStep, visible) => events.push(`${nextStep}:${visible}`),
    });

    transition.requestStep(step);
    expect(events).toEqual(["methods:false"]);
    transition.methodsDismissed();
    expect(events).toEqual(["methods:false", `${step}:true`]);

    transition.requestMethods(step);
    expect(events).toEqual(["methods:false", `${step}:true`, `${step}:false`]);
    transition.stepDismissed(step);
    expect(events).toEqual(["methods:false", `${step}:true`, `${step}:false`, "methods:true"]);
  });

  it("runs QR navigation only after the methods sheet dismisses", () => {
    const navigate = vi.fn();
    const transition = createAddConnectionSheetTransition({
      showMethods: vi.fn(),
      showStep: vi.fn(),
    });
    transition.afterMethodsDismissed(navigate);
    expect(navigate).not.toHaveBeenCalled();
    transition.methodsDismissed();
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("ignores stale dismissals after the flow closes", () => {
    const showMethods = vi.fn();
    const showStep = vi.fn();
    const navigate = vi.fn();
    const transition = createAddConnectionSheetTransition({ showMethods, showStep });

    transition.requestStep("direct");
    transition.cancel();
    transition.methodsDismissed();
    expect(showStep).not.toHaveBeenCalled();

    transition.requestMethods("pasteLink");
    transition.stepDismissed("pairCode");
    expect(showMethods).toHaveBeenCalledExactlyOnceWith(false);
    transition.cancel();
    transition.stepDismissed("pasteLink");
    expect(showMethods).toHaveBeenCalledExactlyOnceWith(false);

    transition.afterMethodsDismissed(navigate);
    transition.cancel();
    transition.methodsDismissed();
    expect(navigate).not.toHaveBeenCalled();
  });
});
