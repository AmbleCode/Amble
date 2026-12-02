import { ManagerInputSchema, type ManagerProjectContext } from "@getpaseo/protocol/manager";

export interface SourceDraft {
  id: string;
  title: string;
  kind: "local" | "connector";
  path: string;
  format: string;
  provider: string;
  url: string;
}
export function openManagerContextForm(context: ManagerProjectContext, newId: () => string) {
  let description = context.description;
  let sources: SourceDraft[] = context.sources.map((source) => ({
    id: source.id,
    title: source.title,
    kind: source.kind,
    path: source.kind === "local" ? source.path : "",
    format: source.kind === "local" ? source.format : "",
    provider: source.kind === "connector" ? source.provider : "",
    url: source.kind === "connector" ? source.url : "",
  }));
  let error: string | null = null;
  let state: { description: string; sources: SourceDraft[]; error: string | null } = {
    description,
    sources,
    error,
  };
  const listeners = new Set<() => void>();
  const publish = () => {
    state = { description, sources, error };
    listeners.forEach((listener) => listener());
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    describe(value: string) {
      description = value;
      publish();
    },
    add() {
      if (sources.length < 100) {
        sources = [
          ...sources,
          { id: newId(), title: "", kind: "local", path: "", format: "", provider: "", url: "" },
        ];
        publish();
      }
    },
    remove(id: string) {
      sources = sources.filter((source) => source.id !== id);
      publish();
    },
    edit(id: string, changes: Partial<Omit<SourceDraft, "id">>) {
      sources = sources.map((source) =>
        source.id === id ? Object.assign({}, source, changes) : source,
      );
      publish();
    },
    submit(managerId: string, current: ManagerProjectContext) {
      if (current.revision !== context.revision) {
        error = "MANAGER_REVISION_CONFLICT";
        publish();
        return null;
      }
      const selections = sources.map((draft) => {
        const previous = context.sources.find((source) => source.id === draft.id);
        const base = {
          id: draft.id,
          title: draft.title,
          hostId: context.hostId,
          projectId: context.projectId,
          workspaceId: context.workspaceId,
          selectionRevision: previous?.selectionRevision ?? 0,
        };
        const source = Object.assign(
          {},
          base,
          draft.kind === "local"
            ? { kind: "local", path: draft.path, format: draft.format }
            : { kind: "connector", provider: draft.provider, url: draft.url },
        );
        return previous && JSON.stringify(source) !== JSON.stringify(previous)
          ? Object.assign({}, source, { selectionRevision: previous.selectionRevision + 1 })
          : source;
      });
      const parsed = ManagerInputSchema.safeParse({
        action: "setProjectContext",
        managerId,
        hostId: context.hostId,
        projectId: context.projectId,
        workspaceId: context.workspaceId,
        expectedRevision: context.revision,
        description,
        sources: selections,
      });
      error = parsed.success ? null : "MANAGER_INVALID_REQUEST";
      publish();
      return parsed.success ? parsed.data : null;
    },
  };
}
export type ManagerContextForm = ReturnType<typeof openManagerContextForm>;
