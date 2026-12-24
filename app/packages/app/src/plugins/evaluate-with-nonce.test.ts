import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluateWithNonce, rendererNonce } from "./evaluate-with-nonce";

function stubDocument(onInsert: (script: { nonce: string; textContent: string }) => void) {
  vi.stubGlobal("document", {
    createElement: () => ({ nonce: "", textContent: "", remove() {} }),
    head: {
      appendChild(script: { nonce: string; textContent: string }) {
        onInsert(script);
      },
    },
  });
}

describe("evaluating add-on client bundles under a strict renderer policy", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(globalThis, "__ambleCspNonce");
  });

  it("reads the nonce the packaged renderer publishes, and nothing else", () => {
    expect(rendererNonce()).toBeNull();
    Reflect.set(globalThis, "__ambleCspNonce", "");
    expect(rendererNonce()).toBeNull();
    Reflect.set(globalThis, "__ambleCspNonce", 7);
    expect(rendererNonce()).toBeNull();
    Reflect.set(globalThis, "__ambleCspNonce", "abc");
    expect(rendererNonce()).toBe("abc");
  });

  it("runs the bundle as a nonce-authorised script and never calls eval", () => {
    const realEval = globalThis.eval;
    const evalSpy = vi.spyOn(globalThis, "eval");
    const inserted: { nonce: string; textContent: string }[] = [];
    stubDocument((script) => {
      inserted.push({ nonce: script.nonce, textContent: script.textContent });
      // Stand in for the browser executing a nonce-authorised inline script.
      realEval(script.textContent);
    });

    const factory = evaluateWithNonce("(function (value) { return value + 1; })", "test-nonce");

    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.nonce).toBe("test-nonce");
    expect(evalSpy).not.toHaveBeenCalled();
    expect(typeof factory).toBe("function");
    expect((factory as (value: number) => number)(1)).toBe(2);
    // The temporary global is cleaned up so one add-on cannot read another's factory.
    expect(Reflect.get(globalThis, "__amblePluginClientFactory")).toBeUndefined();
  });

  it("rejects a bundle that does not evaluate to a function", () => {
    stubDocument((script) => {
      (0, eval)(script.textContent);
    });
    expect(() => evaluateWithNonce("({ not: 'a factory' })", "nonce")).toThrow(
      "Plugin client bundle did not produce a factory",
    );
    expect(Reflect.get(globalThis, "__amblePluginClientFactory")).toBeUndefined();
  });
});
