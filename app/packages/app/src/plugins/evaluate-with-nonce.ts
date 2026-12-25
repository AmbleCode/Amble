const NONCE_GLOBAL = "__ambleCspNonce";
const FACTORY_GLOBAL = "__amblePluginClientFactory";

/**
 * The per-response nonce the packaged desktop renderer publishes
 * (packages/desktop/src/features/safety/renderer-security). Null in development and browser builds,
 * which keep their own evaluator.
 */
export function rendererNonce(): string | null {
  const value = Reflect.get(globalThis, NONCE_GLOBAL);
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Packaged desktop builds keep `script-src` strict, so `eval` is blocked. Run the trusted
 * bundle as a nonce-authorized inline script instead; an inline script executes synchronously
 * when it is inserted.
 */
export function evaluateWithNonce(source: string, nonce: string): unknown {
  const script = document.createElement("script");
  script.nonce = nonce;
  script.textContent = `globalThis.${FACTORY_GLOBAL}=(${source});`;
  (document.head ?? document.documentElement).appendChild(script);
  script.remove();
  const factory = Reflect.get(globalThis, FACTORY_GLOBAL);
  Reflect.deleteProperty(globalThis, FACTORY_GLOBAL);
  if (typeof factory !== "function") {
    throw new Error("Plugin client bundle did not produce a factory");
  }
  return factory;
}
