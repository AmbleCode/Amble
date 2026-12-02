import {
  requiresNativeAccountService,
  type NativeAccountProvider,
} from "@getpaseo/protocol/native-cli-accounts";
import type { ProviderKeyEntry, ProviderKeysInput } from "@getpaseo/protocol/provider-keys";

export function openNativeAccountForm(input: {
  entry?: ProviderKeyEntry;
  provider?: NativeAccountProvider;
  loadServices?: () => Promise<Array<{ id: string; label: string }>>;
  save: (
    request: ProviderKeysInput,
  ) => Promise<{ entries: ProviderKeyEntry[]; diagnostic?: string }>;
  onSaved: (entry: ProviderKeyEntry) => void;
}) {
  let state = {
    name: input.entry?.name ?? "",
    busy: false,
    error: "",
    service: input.entry?.kind === "cli-account" ? (input.entry.service ?? "") : "",
    serviceLabel: "",
    services: [] as Array<{ id: string; label: string }>,
    servicesLoading: false,
  };
  const needsService = !input.entry && requiresNativeAccountService(input.provider ?? "codex");
  let closed = false;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close: () => {
      closed = true;
      listeners.clear();
    },
    setName: (name: string) => publish({ name, error: "" }),
    setService: (service: string, display: { label: string }) =>
      publish({ service, serviceLabel: display.label, error: "" }),
    async loadServices() {
      if (!needsService || closed || state.servicesLoading) return;
      publish({ servicesLoading: true });
      try {
        publish({ services: (await input.loadServices?.()) ?? [] });
      } catch {
        publish({
          error:
            "Native model services could not be checked. Reconnect and reopen this form. (PROVIDER_ACCOUNT_LIST_FAILED)",
        });
      } finally {
        publish({ servicesLoading: false });
      }
    },
    async submit() {
      if (closed || state.busy) return;
      const name = state.name.trim();
      if (!name || name.length > 100) {
        publish({ error: "Enter an account name of up to 100 characters." });
        return;
      }
      if (
        needsService &&
        (state.servicesLoading || !state.services.some((service) => service.id === state.service))
      ) {
        publish({ error: "Choose an available native model service." });
        return;
      }
      publish({ busy: true, error: "" });
      try {
        const result = await input.save(
          input.entry
            ? { operation: "edit-account", id: input.entry.id, name }
            : {
                operation: "save-account",
                provider: input.provider ?? "codex",
                name,
                ...(needsService ? { service: state.service } : {}),
              },
        );
        if (closed) return;
        if (result.diagnostic) throw new Error(result.diagnostic);
        const entry = result.entries.find(
          (candidate) =>
            candidate.kind === "cli-account" &&
            candidate.provider === (input.provider ?? "codex") &&
            (input.entry
              ? candidate.id === input.entry.id
              : candidate.name.toLowerCase() === name.toLowerCase() &&
                (!needsService || candidate.service === state.service)),
        );
        if (!entry) throw new Error("PROVIDER_ACCOUNT_SAVE_FAILED");
        input.onSaved(entry);
      } catch {
        publish({
          error:
            "The account could not be saved. Check the name and connection, then retry. (PROVIDER_ACCOUNT_SAVE_FAILED)",
        });
      } finally {
        publish({ busy: false });
      }
    },
  };
}
