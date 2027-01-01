// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Page } from "@playwright/test";

declare global {
  var __PASEO_E2E_REACT_RENDERS__: Record<string, number> | undefined;
  var __PASEO_E2E_REACT_COMMITS__: number | undefined;
  var __PASEO_E2E_REACT_REASONS__: string[] | undefined;
}

/**
 * Counts which components render in each React commit, by name, the way React DevTools
 * highlights updates: a fiber rendered when React performed work on it in that commit.
 * Install before the app loads; React registers with the DevTools hook at startup.
 * For the component named in `explain`, it also notes which props and state changed.
 */
export async function recordReactRenders(page: Page, explain?: string): Promise<void> {
  await page.addInitScript((explained) => {
    const PERFORMED_WORK = 1;
    interface Fiber {
      type: unknown;
      flags: number;
      child: Fiber | null;
      sibling: Fiber | null;
      alternate: Fiber | null;
      memoizedProps: unknown;
      memoizedState: unknown;
    }
    /** One hook in a function component's hook list. Only state and store hooks have a queue. */
    interface Hook {
      memoizedState: unknown;
      queue: unknown;
      next: Hook | null;
    }
    const changedKeys = (before: unknown, after: unknown): string => {
      if (!before || !after || typeof before !== "object" || typeof after !== "object") {
        return `${String(before)} -> ${String(after)}`.slice(0, 120);
      }
      const was = before as Record<string, unknown>;
      const now = after as Record<string, unknown>;
      const keys = Object.keys({ ...was, ...now }).filter((key) => !Object.is(was[key], now[key]));
      return `changed keys [${keys.slice(0, 12).join(", ")}]`;
    };
    const explainRender = (fiber: Fiber, previous: Fiber): string => {
      const reasons: string[] = [];
      if (fiber.memoizedProps !== previous.memoizedProps) {
        reasons.push(`props: ${changedKeys(previous.memoizedProps, fiber.memoizedProps)}`);
      }
      let hook = fiber.memoizedState as Hook | null;
      let old = previous.memoizedState as Hook | null;
      for (let index = 0; hook && old; index += 1, hook = hook.next, old = old.next) {
        if (hook.queue && !Object.is(hook.memoizedState, old.memoizedState)) {
          reasons.push(`hook ${index}: ${changedKeys(old.memoizedState, hook.memoizedState)}`);
        }
      }
      return reasons.join("; ") || "no prop or state change, so a context";
    };
    const nameOf = (type: unknown): string | null => {
      if (typeof type === "function") {
        return (type as { displayName?: string }).displayName || type.name || null;
      }
      if (!type || typeof type !== "object") return null;
      const component = type as { displayName?: string; render?: unknown; type?: unknown };
      return component.displayName || nameOf(component.render) || nameOf(component.type);
    };
    const record = (root: Fiber) => {
      const renders = (globalThis.__PASEO_E2E_REACT_RENDERS__ ??= {});
      const pending: Fiber[] = [root];
      while (pending.length > 0) {
        const fiber = pending.pop()!;
        const name = typeof fiber.type === "string" ? null : nameOf(fiber.type);
        if (name && (fiber.flags & PERFORMED_WORK) !== 0) {
          renders[name] = (renders[name] ?? 0) + 1;
          if (name === explained && fiber.alternate) {
            (globalThis.__PASEO_E2E_REACT_REASONS__ ??= []).push(
              explainRender(fiber, fiber.alternate),
            );
          }
        }
        // A subtree React bailed out of is shared with the previous commit; skip it.
        if (fiber.alternate && fiber.child === fiber.alternate.child) continue;
        for (let child = fiber.child; child; child = child.sibling) pending.push(child);
      }
    };
    let rendererCount = 0;
    Object.defineProperty(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__", {
      configurable: true,
      value: {
        supportsFiber: true,
        isDisabled: false,
        renderers: new Map(),
        inject(renderer: unknown) {
          rendererCount += 1;
          this.renderers.set(rendererCount, renderer);
          return rendererCount;
        },
        checkDCE() {},
        onScheduleFiberRoot() {},
        onCommitFiberRoot(_rendererId: number, root: { current: Fiber }) {
          globalThis.__PASEO_E2E_REACT_COMMITS__ =
            (globalThis.__PASEO_E2E_REACT_COMMITS__ ?? 0) + 1;
          record(root.current);
        },
        onPostCommitFiberRoot() {},
        onCommitFiberUnmount() {},
      },
    });
  }, explain);
}

/** Why the component named to `recordReactRenders` rendered, one entry per render. */
export async function readReactRenderReasons(page: Page): Promise<string[]> {
  return page.evaluate(() => globalThis.__PASEO_E2E_REACT_REASONS__ ?? []);
}

export async function resetReactRenders(page: Page): Promise<void> {
  await page.evaluate(() => {
    globalThis.__PASEO_E2E_REACT_RENDERS__ = {};
    globalThis.__PASEO_E2E_REACT_COMMITS__ = 0;
    globalThis.__PASEO_E2E_REACT_REASONS__ = [];
  });
}

/** Render counts per component name since the last reset, read after the next painted frame. */
export async function readReactRenders(page: Page): Promise<Record<string, number>> {
  return page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { ...globalThis.__PASEO_E2E_REACT_RENDERS__ };
  });
}

/** React commits since the last reset, read after the next painted frame. */
export async function readReactCommits(page: Page): Promise<number> {
  return page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return globalThis.__PASEO_E2E_REACT_COMMITS__ ?? 0;
  });
}
