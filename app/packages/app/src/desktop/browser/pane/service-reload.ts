import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

function httpOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

// The caller supplies only this pane's workspace scripts, never a host-wide list.
export function serviceForUrl(
  currentUrl: string,
  scripts: readonly WorkspaceScriptPayload[],
  lifecycle: "running" | "stopped",
): string | null {
  const origin = httpOrigin(currentUrl);
  if (!origin) return null;
  return (
    scripts.find(
      (script) =>
        script.type === "service" &&
        script.lifecycle === lifecycle &&
        [script.proxyUrl, script.localProxyUrl, script.publicProxyUrl].some(
          (url) => httpOrigin(url) === origin,
        ),
    )?.scriptName ?? null
  );
}

export function stoppedServiceForReload(
  currentUrl: string,
  scripts: readonly WorkspaceScriptPayload[],
): string | null {
  return serviceForUrl(currentUrl, scripts, "stopped");
}

export function createServiceKeepAliveThrottle(now: () => number = Date.now) {
  const lastCalls = new Map<string, number>();
  return (scriptName: string): boolean => {
    const time = now();
    const lastCall = lastCalls.get(scriptName);
    if (lastCall !== undefined && time - lastCall < 20_000) return false;
    lastCalls.set(scriptName, time);
    return true;
  };
}

// Start's legacy response has no health/lifecycle; observe the same live replica
// used by the Scripts menu. A timeout still lets the page show its actual error.
export function waitForReloadService(
  getScripts: () => readonly WorkspaceScriptPayload[],
  subscribe: (listener: () => void) => () => void,
  scriptName: string,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted || getScripts().some(isRunning)) return Promise.resolve();
  function isRunning(script: WorkspaceScriptPayload) {
    return script.scriptName === scriptName && script.lifecycle === "running";
  }
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      unsubscribe();
      signal.removeEventListener("abort", finish);
      // Replica updates, timeout and abort share one guarded settlement.
      // oxlint-disable-next-line promise/no-multiple-resolved
      resolve();
    };
    const timeout = setTimeout(finish, 10_000);
    const unsubscribe = subscribe(() => {
      if (getScripts().some(isRunning)) finish();
    });
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted || getScripts().some(isRunning)) finish();
  });
}
