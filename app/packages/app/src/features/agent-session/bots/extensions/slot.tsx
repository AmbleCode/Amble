import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import type {
  ChordsBadge,
  ChordsEditorBlock,
  ChordsExportFormat,
  ChordsHost,
  ChordsPanel,
  ChordsQuickAction,
  ChordsSelection,
  ChordsThemeTokens,
  ChordsContribution,
} from "@amble/plugin/client/chords";
import type { DotsAccess } from "../access-policy";
import { ChordsHostContext, chordsContributionRegistry } from "./bridge";
import { ChordsContributionRegistry, type ChordsEntry } from "./registry";

export interface ChordsExtensionScope {
  /** Installation computer, never inferred from a page id. Null shows no contributions. */
  serverId: string | null;
  /** Forward the existing useDotsAccess decision; only allowed admits contributions. */
  access: DotsAccess;
  /** Intersect screen, pane, disclosure and app foreground visibility. */
  visible: boolean;
  selection: ChordsSelection;
  /** Injectable for isolated tests/composition; production uses the evaluator registry. */
  registry?: ChordsContributionRegistry;
}
type Action<C> = Readonly<{ key: string; contribution: C; activate(): void }>;
export interface ChordsExportResult {
  contents: string;
  extension: string;
  mimeType: string;
}
export type ChordsExtensionSlotProps = ChordsExtensionScope &
  (
    | {
        slot: "quick-actions";
        render(action: Action<ChordsQuickAction>): ReactNode;
        fillDraft(text: string): void;
      }
    | { slot: "settings" }
    | {
        slot: "panels";
        location: "page" | "space";
        presentation?: "tabs" | "content";
        selectedPanelKey: string | null;
        selectPanel(key: string): void;
        renderTab(action: Action<ChordsPanel>): ReactNode;
      }
    | {
        slot: "badges";
        location: "bot-row" | "overview";
        render(badge: ChordsBadge, key: string): ReactNode;
      }
    | {
        slot: "export-formats";
        getMarkdown(): string;
        render(format: {
          key: string;
          contribution: ChordsExportFormat;
          convert(): Promise<ChordsExportResult | null>;
        }): ReactNode;
      }
    | {
        slot: "editor-blocks";
        insertMarkdown(markdown: string): void;
        render(action: Action<ChordsEditorBlock>): ReactNode;
      }
  );

function admitted(scope: ChordsExtensionScope): boolean {
  return scope.access === "allowed" && scope.visible === true && !!scope.serverId;
}
function scopeKey(scope: ChordsExtensionScope): string {
  return JSON.stringify([
    scope.serverId,
    scope.selection.bot?.id,
    scope.selection.space?.id,
    scope.selection.page?.id,
  ]);
}

/** No raw plugin error text is displayed: it may contain private content. */
export class ChordsExtensionBoundary extends Component<
  {
    entry: ChordsEntry;
    registry: ChordsContributionRegistry;
    children: ReactNode;
  },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.registry.fail(this.props.entry);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Render callbacks keep all visuals in the inherited Chords controls. */
export function ChordsExtensionSlot(props: ChordsExtensionSlotProps) {
  const registry = props.registry ?? chordsContributionRegistry;
  const entries = useSyncExternalStore(
    registry.subscribe,
    registry.getSnapshot,
    registry.getSnapshot,
  );
  const current = useRef(props);
  current.current = props;
  const identity = `${scopeKey(props)}/${props.slot}/${props.access}/${props.visible}`;
  const generation = useRef({ identity, value: 0 });
  if (generation.current.identity !== identity)
    generation.current = { identity, value: generation.current.value + 1 };
  const expectedGeneration = generation.current.value;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const host = useMemo<ChordsHost>(
    () => ({
      visible: true,
      selection: Object.freeze({
        ...(props.selection.bot
          ? { bot: Object.freeze({ id: props.selection.bot.id, name: props.selection.bot.name }) }
          : {}),
        ...(props.selection.space
          ? {
              space: Object.freeze({
                id: props.selection.space.id,
                name: props.selection.space.name,
              }),
            }
          : {}),
        ...(props.selection.page
          ? {
              page: Object.freeze({
                id: props.selection.page.id,
                title: props.selection.page.title,
              }),
            }
          : {}),
      }),
    }),
    [props.selection],
  );
  if (!admitted(props)) return null;
  return entries
    .filter((entry) => entry.owner.serverId === props.serverId)
    .map((entry) => (
      <ChordsExtensionBoundary
        key={`${entry.key}/${entry.generation}/${scopeKey(props)}`}
        entry={entry}
        registry={registry}
      >
        <Suspense fallback={null}>
          <ChordsHostContext.Provider value={host}>
            <EntryContent
              entry={entry}
              props={props}
              registry={registry}
              current={current}
              mounted={mounted}
              generation={generation}
              expectedGeneration={expectedGeneration}
            />
          </ChordsHostContext.Provider>
        </Suspense>
      </ChordsExtensionBoundary>
    ));
}

function EntryContent({
  entry,
  props,
  registry,
  current,
  mounted,
  generation,
  expectedGeneration,
}: {
  entry: ChordsEntry;
  props: ChordsExtensionSlotProps;
  registry: ChordsContributionRegistry;
  current: RefObject<ChordsExtensionSlotProps>;
  mounted: RefObject<boolean>;
  generation: RefObject<{ identity: string; value: number }>;
  expectedGeneration: number;
}) {
  const isCurrent = () =>
    mounted.current &&
    admitted(current.current) &&
    generation.current.value === expectedGeneration &&
    scopeKey(current.current) === scopeKey(props) &&
    registry.isActive(entry);
  const controller = useRef<AbortController | null>(null);
  const exporting = useRef(false);
  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    const abort = () => active.abort();
    entry.signal.addEventListener("abort", abort);
    if (entry.signal.aborted) active.abort();
    return () => {
      active.abort();
      entry.signal.removeEventListener("abort", abort);
    };
  }, [entry]);
  const c = entry.contribution;
  if (props.slot === "quick-actions" && c.kind === "quick-action" && props.selection.bot) {
    return props.render({
      key: entry.key,
      contribution: c,
      activate: () => {
        if (isCurrent()) void registry.run(entry, async () => props.fillDraft(c.promptDraft));
      },
    });
  }
  if (props.slot === "settings" && c.kind === "settings-section") return <c.Component />;
  if (props.slot === "panels" && matchesPanel(c, props)) {
    return (
      <>
        {props.presentation !== "content" &&
          props.renderTab({
            key: entry.key,
            contribution: c,
            activate: () => {
              if (isCurrent()) props.selectPanel(entry.key);
            },
          })}
        {props.presentation !== "tabs" && props.selectedPanelKey === entry.key && <c.Component />}
      </>
    );
  }
  if (props.slot === "badges" && matchesBadge(c, props)) return props.render(c, entry.key);
  if (props.slot === "editor-blocks" && c.kind === "editor-block" && props.selection.page) {
    return props.render({
      key: entry.key,
      contribution: c,
      activate: () => {
        if (isCurrent()) void registry.run(entry, async () => props.insertMarkdown(c.markdown));
      },
    });
  }
  if (props.slot === "export-formats" && c.kind === "export-format" && props.selection.page) {
    return props.render({
      key: entry.key,
      contribution: c,
      convert: async () => {
        const signal = controller.current?.signal;
        if (!isCurrent() || !signal || signal.aborted || exporting.current) return null;
        // Snapshot is supplied only on explicit invocation; never in useChordsHost.
        const markdown = props.getMarkdown();
        exporting.current = true;
        try {
          const result = await registry.run(
            entry,
            async () => {
              const contents = await c.convert(markdown, signal);
              if (
                typeof contents !== "string" ||
                new TextEncoder().encode(contents).length > 400000
              )
                throw new Error("CHORDS_EXTENSION_INVALID");
              return { contents, extension: c.extension, mimeType: c.mimeType };
            },
            signal,
          );
          return isCurrent() && !signal.aborted && result ? result.value : null;
        } finally {
          exporting.current = false;
        }
      },
    });
  }
  return null;
}

function matchesPanel(
  c: ChordsContribution,
  props: ChordsExtensionScope & { location: "space" | "page" },
): c is ChordsPanel {
  return (
    c.kind === "panel" &&
    props.location === c.location &&
    Boolean(c.location === "space" ? props.selection.space : props.selection.page)
  );
}
function matchesBadge(
  c: ChordsContribution,
  props: ChordsExtensionScope & { location: "bot-row" | "overview" },
): c is ChordsBadge {
  return (
    c.kind === "badge" &&
    props.location === c.location &&
    (!c.botId || props.selection.bot?.id === c.botId)
  );
}

/** Merge only inside the Chords subtree; never mutate the global Amble theme.
 * Later entries win, using the registry's deterministic order. */
export function useChordsThemeOverrides(scope: ChordsExtensionScope): ChordsThemeTokens {
  const registry = scope.registry ?? chordsContributionRegistry;
  const entries = useSyncExternalStore(
    registry.subscribe,
    registry.getSnapshot,
    registry.getSnapshot,
  );
  return useMemo(() => {
    if (scope.access !== "allowed" || !scope.visible || !scope.serverId) return {};
    return Object.assign(
      {},
      ...entries
        .filter(
          (entry) => entry.owner.serverId === scope.serverId && entry.contribution.kind === "theme",
        )
        .map((entry) => (entry.contribution.kind === "theme" ? entry.contribution.tokens : {})),
    );
  }, [entries, scope.access, scope.visible, scope.serverId]);
}
