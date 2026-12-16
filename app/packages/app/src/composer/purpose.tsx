import { createContext, useContext, type ReactNode } from "react";

type ComposerPurpose = "workspace" | "assistant";

const ComposerPurposeContext = createContext<ComposerPurpose>("workspace");

/** Scopes task presentation without changing saved modes or host permissions. */
export function ComposerPurposeProvider({
  purpose,
  children,
}: {
  purpose: ComposerPurpose;
  children: ReactNode;
}) {
  return (
    <ComposerPurposeContext.Provider value={purpose}>
      {children}
    </ComposerPurposeContext.Provider>
  );
}

export function useComposerPurpose(): ComposerPurpose {
  return useContext(ComposerPurposeContext);
}
