import type { PluginServerContext } from "@lyre/plugin/server";
import { createBroker } from "./server/broker";
import { createPhoneTools } from "./server/tools";
import * as contracts from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  const broker = createBroker();
  server.handle(contracts.share, (input, context) => {
    const release = broker.register({
      instance: input.instance,
      deviceName: input.deviceName,
      offers: input.offers,
      send(request) {
        void context.push(request).catch(() => {
          broker.receive({
            requestId: request.requestId,
            ok: false,
            error: { code: "not_open", message: "The phone could not be reached." },
          });
        });
      },
    });
    context.signal.addEventListener("abort", release, { once: true });
  });
  server.handle(contracts.answer, (result) => {
    broker.receive(result);
    return {};
  });

  const tools = createPhoneTools(broker);
  server.addHook("agent.open.before", async ({ request }) => {
    // Background agents are short-lived helpers nobody is talking to.
    if (request.background) return;
    return { ...request, tools: [...(request.tools ?? []), ...tools] };
  });

  return () => {};
}
