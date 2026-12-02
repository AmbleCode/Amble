import { createContext, useContext, type ReactNode } from "react";

type ComposerPurpose = "workspace" | "assistant";

const ComposerPurposeContext = createContext<ComposerPurpose>("workspace");
const ComposerModelControlsHiddenContext = createContext(false);

/**
 * Scopes task presentation without changing saved modes or host permissions. `hideModelControls`
 * removes the provider/model picker from the composer only; the saved selection still applies and
 * its owner (for a Chords bot, the Bot panel and specialist settings) changes it.
 */
export function ComposerPurposeProvider({
  purpose,
  hideModelControls = false,
  children,
}: {
  purpose: ComposerPurpose;
  hideModelControls?: boolean;
  children: ReactNode;
}) {
  return (
    <ComposerPurposeContext.Provider value={purpose}>
      <ComposerModelControlsHiddenContext.Provider value={hideModelControls}>
        {children}
      </ComposerModelControlsHiddenContext.Provider>
    </ComposerPurposeContext.Provider>
  );
}

export function useComposerPurpose(): ComposerPurpose {
  return useContext(ComposerPurposeContext);
}

export function useComposerModelControlsHidden(): boolean {
  return useContext(ComposerModelControlsHiddenContext);
}
