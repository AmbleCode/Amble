import { createContext } from "react";

/** Read-only capacity supplied by the existing dock; consumers own no keyboard listeners. */
export const ComposerSlotCapacityContext = createContext<
  number | { readonly value: number | undefined } | undefined
>(undefined);
