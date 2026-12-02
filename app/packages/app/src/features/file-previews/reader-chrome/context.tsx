import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  canDecreaseText,
  canIncreaseText,
  DEFAULT_READER_PREFERENCES,
  isDefaultPreferences,
  resetText,
  stepText,
  type LineSpacing,
  type ReaderPreferences,
  type ReadingWidth,
} from "./preferences";

/**
 * What the pane or artifact tab that hosts a reader can offer. Absent values mean the
 * action does not exist for this host, and the toolbar shows nothing for it.
 */
export interface ReaderChromeValue {
  /** Quiet size metadata such as "58.5 KB". */
  sizeLabel?: string;
  onDownload?: () => void;
  downloadDisabled?: boolean;
  /** Further host-owned actions (for example Open on this computer), rendered in More. */
  extraActions?: ReactNode;
  /** A mode switch the host owns, such as Preview / Source. */
  modeControl?: ReactNode;
}

const ReaderChromeContext = createContext<ReaderChromeValue | null>(null);

export function ReaderChromeProvider({
  sizeLabel,
  onDownload,
  downloadDisabled,
  extraActions,
  modeControl,
  children,
}: ReaderChromeValue & { children: ReactNode }) {
  const value = useMemo<ReaderChromeValue>(
    () => ({ sizeLabel, onDownload, downloadDisabled, extraActions, modeControl }),
    [sizeLabel, onDownload, downloadDisabled, extraActions, modeControl],
  );
  return <ReaderChromeContext.Provider value={value}>{children}</ReaderChromeContext.Provider>;
}

/** Null outside a provider (embedded or test use). */
export function useReaderChrome(): ReaderChromeValue | null {
  return useContext(ReaderChromeContext);
}

export interface ReaderPreferencesApi {
  /** False when no owner supplied a provider: values are defaults and setters do nothing. */
  provided: boolean;
  preferences: ReaderPreferences;
  canIncrease: boolean;
  canDecrease: boolean;
  isDefault: boolean;
  increaseText(): void;
  decreaseText(): void;
  resetTextSize(): void;
  setLineSpacing(value: LineSpacing): void;
  setWidth(value: ReadingWidth): void;
}

const noop = () => undefined;
const DEFAULT_API: ReaderPreferencesApi = {
  provided: false,
  preferences: DEFAULT_READER_PREFERENCES,
  canIncrease: false,
  canDecrease: false,
  isDefault: true,
  increaseText: noop,
  decreaseText: noop,
  resetTextSize: noop,
  setLineSpacing: noop,
  setWidth: noop,
};

const ReaderPreferencesContext = createContext<ReaderPreferencesApi>(DEFAULT_API);

/**
 * Mount in the retained owner, outside any byte or file-name identity key, so the choices
 * survive hide/show and live refresh. They live in component state only and end with the
 * owner; nothing is stored.
 */
export function ReaderPreferencesProvider({
  children,
  initial = DEFAULT_READER_PREFERENCES,
}: {
  children: ReactNode;
  initial?: ReaderPreferences;
}) {
  const [preferences, setPreferences] = useState(initial);
  const increaseText = useCallback(() => setPreferences((p) => stepText(p, 1)), []);
  const decreaseText = useCallback(() => setPreferences((p) => stepText(p, -1)), []);
  const resetTextSize = useCallback(() => setPreferences(resetText), []);
  const setLineSpacing = useCallback(
    (lineSpacing: LineSpacing) => setPreferences((p) => ({ ...p, lineSpacing })),
    [],
  );
  const setWidth = useCallback(
    (width: ReadingWidth) => setPreferences((p) => ({ ...p, width })),
    [],
  );
  const api = useMemo<ReaderPreferencesApi>(
    () => ({
      provided: true,
      preferences,
      canIncrease: canIncreaseText(preferences),
      canDecrease: canDecreaseText(preferences),
      isDefault: isDefaultPreferences(preferences),
      increaseText,
      decreaseText,
      resetTextSize,
      setLineSpacing,
      setWidth,
    }),
    [preferences, increaseText, decreaseText, resetTextSize, setLineSpacing, setWidth],
  );
  return (
    <ReaderPreferencesContext.Provider value={api}>{children}</ReaderPreferencesContext.Provider>
  );
}

export function useReaderPreferences(): ReaderPreferencesApi {
  return useContext(ReaderPreferencesContext);
}
