// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { RpcInput } from "@amble/plugin";
import { incrementRpc } from "../shared/increment";

export function increment(input: RpcInput<typeof incrementRpc>) {
  return {
    value: input.value + 1,
    handledBy: "plugin subprocess",
  };
}
