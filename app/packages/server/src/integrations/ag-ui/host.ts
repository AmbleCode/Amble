import type { ProviderRegistration } from "@getpaseo/plugin/server/provider";
import type { AgUiProvidersRequest, AgUiProvidersResult } from "@getpaseo/protocol/ag-ui-providers";
import {
  createAgUiConfigService,
  createAgUiConfigStore,
  type AgUiActor,
  type AgUiProviderView,
} from "./config.js";
import { createAgUiCredentialStore } from "./credential-store.js";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError } from "./errors.js";
import { createAgUiProviderSet, type AgUiRegistrationOptions } from "./registration.js";

export interface AgUiHostOptions extends AgUiRegistrationOptions {
  /** Called after a change so the host registers the new provider set. */
  onChange(): void;
}

/**
 * The Owner-only management surface the settings panel calls. It owns the provider set, rebuilds it
 * after every change, and returns views that carry no key, header value or full address. The key
 * arrives in `set_key`, goes straight to the owner-only secret file, and is never echoed.
 */
export function createAgUiHost(options: AgUiHostOptions) {
  const store = createAgUiConfigStore(options.paseoHome);
  const credentials = createAgUiCredentialStore(options.paseoHome);
  const config = createAgUiConfigService({ store, credentials });
  let set = createAgUiProviderSet(options);

  const rebuild = () => {
    set = createAgUiProviderSet(options);
    options.onChange();
  };
  const withAvailability = (actor: AgUiActor) => {
    const views: Array<AgUiProviderView & ReturnType<typeof set.peek>> = [];
    for (const view of config.list(actor)) views.push(Object.assign({}, view, set.peek(view.id)));
    return views;
  };
  const result = (actor: AgUiActor, tested?: { id: string; outcome: string }) =>
    ({
      type: "providers" as const,
      providers: withAvailability(actor),
      ...(tested ? { tested } : {}),
    }) as AgUiProvidersResult;

  return {
    registrations: (): ProviderRegistration[] => set.registrations,
    async execute(actor: AgUiActor, request: AgUiProvidersRequest): Promise<AgUiProvidersResult> {
      try {
        // The actor check comes first, before any file is read or written.
        config.list(actor);
        switch (request.action) {
          case "list":
            return result(actor);
          case "save": {
            config.save(actor, {
              id: request.id,
              label: request.label,
              ...(request.url !== undefined ? { url: request.url } : {}),
              ...(request.frameworkLabel ? { frameworkLabel: request.frameworkLabel } : {}),
              ...(request.header ? { header: request.header } : {}),
              ...(request.confirmDisclosure !== undefined
                ? { confirmDisclosure: request.confirmDisclosure }
                : {}),
              ...(request.confirmPrivateNetwork !== undefined
                ? { confirmPrivateNetwork: request.confirmPrivateNetwork }
                : {}),
            });
            rebuild();
            options.logger.info({ provider: request.id }, "AG-UI provider saved");
            return result(actor);
          }
          case "set_key":
            config.setCredential(actor, request.id, request.key);
            rebuild();
            options.logger.info({ provider: request.id }, "AG-UI provider key replaced");
            return result(actor);
          case "clear_key":
            config.clearCredential(actor, request.id);
            rebuild();
            return result(actor);
          case "remove":
            config.remove(actor, request.id);
            rebuild();
            options.logger.info({ provider: request.id }, "AG-UI provider removed");
            return result(actor);
          case "test": {
            const outcome = await set.test(request.id);
            // The registrations are unchanged, so the snapshot reads the cached result.
            options.onChange();
            return result(actor, { id: request.id, outcome });
          }
        }
      } catch (error) {
        // Only a diagnostic code leaves this function: no validation text, address or key.
        throw error instanceof AgUiError
          ? error
          : new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      }
    },
  };
}
export type AgUiHost = ReturnType<typeof createAgUiHost>;
