import type { Page, TestInfo } from "@playwright/test";
import { writeFile } from "node:fs/promises";

/** Test-only hook. Records names/timings, never component props, text or state. */
export function installStreamFiberDiagnostics(): void {
  interface Fiber {
    tag: number;
    flags?: number;
    type?: { name?: string; displayName?: string; render?: { name?: string } } | string;
    actualDuration?: number;
    actualStartTime?: number;
    selfBaseDuration?: number;
    memoizedProps?: { id?: string };
    child?: Fiber;
    sibling?: Fiber;
  }
  function captureSubtree(root: Fiber) {
    const nodes: object[] = [];
    const subtree: Array<{ node: Fiber; parent: number | null }> = [{ node: root, parent: null }];
    while (subtree.length > 0 && nodes.length < 4_096) {
      const { node, parent } = subtree.pop()!;
      let childDuration = 0;
      const index = nodes.length;
      for (let child = node.child; child; child = child.sibling) {
        childDuration += child.actualDuration ?? 0;
        subtree.push({ node: child, parent: index });
      }
      const type = node.type;
      nodes.push({
        parent,
        name:
          typeof type === "string"
            ? type
            : (type?.displayName ?? type?.name ?? type?.render?.name ?? `tag:${node.tag}`),
        tag: node.tag,
        flags: node.flags ?? 0,
        actualDuration: node.actualDuration ?? 0,
        actualStartTime: node.actualStartTime ?? -1,
        selfBaseDuration: node.selfBaseDuration ?? 0,
        // Retained/bailout fibers may carry earlier values. Raw timings,
        // flags and ancestry are retained so this estimate is auditable.
        estimatedSelfDuration: Math.max(0, (node.actualDuration ?? 0) - childDuration),
      });
    }
    return nodes;
  }
  const commits: unknown[] = [];
  let enabled = false;
  Reflect.set(globalThis, "__AMBLE_STREAM_FIBER_DIAGNOSTICS__", {
    start() {
      commits.length = 0;
      enabled = true;
    },
    stop() {
      enabled = false;
      return commits;
    },
  });
  // Isolated Chromium has no DevTools extension. Refuse to replace another hook.
  if (Reflect.get(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__")) {
    throw new Error("Stream diagnostics require a browser without an existing React DevTools hook");
  }
  let rendererId = 0;
  const renderers = new Map<number, unknown>();
  Reflect.set(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__", {
    supportsFiber: true,
    // Metro's React Refresh runtime enumerates already injected renderers and
    // wraps inject/onScheduleFiberRoot before the first application render.
    renderers,
    inject(renderer: unknown) {
      const id = ++rendererId;
      renderers.set(id, renderer);
      return id;
    },
    onScheduleFiberRoot() {},
    onCommitFiberUnmount() {},
    onCommitFiberRoot(_id: number, root: { current?: Fiber }) {
      if (!enabled || !root.current || commits.length >= 200) return;
      const pending = [root.current];
      let visited = 0;
      while (pending.length > 0 && visited++ < 20_000) {
        const fiber = pending.pop()!;
        if (fiber.sibling) pending.push(fiber.sibling);
        if (
          fiber.tag === 12 &&
          fiber.memoizedProps?.id?.startsWith("AgentStreamSection:") &&
          (fiber.actualDuration ?? 0) >= 8
        ) {
          const nodes = captureSubtree(fiber);
          commits.push({
            capturedAt: performance.now(),
            sectionDuration: fiber.actualDuration,
            nodes,
          });
          continue;
        }
        if (fiber.child) pending.push(fiber.child);
      }
    },
  });
}

export async function startStreamRenderDiagnostics(page: Page, testInfo: TestInfo) {
  const session = await page.context().newCDPSession(page);
  await session.send("Profiler.enable");
  await session.send("Profiler.setSamplingInterval", { interval: 1_000 });
  await page.evaluate(() => {
    const diagnostics = Reflect.get(globalThis, "__AMBLE_STREAM_FIBER_DIAGNOSTICS__");
    if (!diagnostics) throw new Error("Stream fiber diagnostics were not installed");
    diagnostics.start();
  });
  await session.send("Profiler.start");
  let stopped = false;
  return async () => {
    if (stopped) return;
    stopped = true;
    try {
      const { profile } = await session.send("Profiler.stop");
      const fibers = await page.evaluate(() =>
        Reflect.get(globalThis, "__AMBLE_STREAM_FIBER_DIAGNOSTICS__").stop(),
      );
      const cpuPath = testInfo.outputPath("DIAGNOSTIC-agent-stream-cpu.cpuprofile");
      const fiberPath = testInfo.outputPath("DIAGNOSTIC-agent-stream-fibers.json");
      await writeFile(cpuPath, JSON.stringify(profile));
      await writeFile(
        fiberPath,
        JSON.stringify({
          diagnosticOnly: true,
          note: "Sampling/traversal overhead means this run is not release acceptance. Fiber self times are estimates; inspect raw start times/flags for bailouts and corroborate with CPU samples.",
          fibers,
        }),
      );
      await testInfo.attach("DIAGNOSTIC-agent-stream-cpu.cpuprofile", {
        path: cpuPath,
        contentType: "application/json",
      });
      await testInfo.attach("DIAGNOSTIC-agent-stream-fibers", {
        path: fiberPath,
        contentType: "application/json",
      });
    } finally {
      await session.detach();
    }
  };
}
