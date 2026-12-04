import { performIdentityOperation } from "@getpaseo/relay/e2ee";
import { installationIdentity } from "./index";
export async function identityRequest<C extends { close(): unknown }>(
  host: string,
  operation: string,
  authority: string,
  input: Record<string, unknown>,
  open: () => Promise<C>,
  exchange: (channel: C, input: unknown) => Promise<unknown>,
  options?: Parameters<typeof performIdentityOperation>[6],
) {
  const identity = await installationIdentity();
  const channel = await open();
  try {
    return await performIdentityOperation(
      (value) => exchange(channel, value),
      identity,
      host,
      operation,
      authority,
      input,
      options,
    );
  } finally {
    channel.close();
  }
}
