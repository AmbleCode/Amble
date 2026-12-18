import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHostRename } from "@/features/host-presence/hosts";
import { useHosts } from "@/runtime/host-runtime";
import { normalizeDeviceName } from "./device-name";

export interface DeviceNameSetupController {
  /** What the field holds: the host's current name until the user types. */
  name: string;
  currentName: string;
  setName: (value: string) => void;
  canSave: boolean;
  isSaving: boolean;
  error: string | null;
  /** Drops any unsaved typing, for moving on with the name the host already has. */
  discard: () => void;
  /** Renames the host; resolves true when setup can move on. */
  save: () => Promise<boolean>;
}

/** The device name step's draft, renamed through the same path as Settings. */
export function useDeviceNameSetup(serverId: string): DeviceNameSetupController {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  const hasHost = host !== undefined;
  const currentName = host?.label ?? "";
  const { handleSubmit, allowUnchangedSubmit } = useHostRename({ serverId, label: currentName });
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const name = draft ?? currentName;

  const setName = useCallback((value: string) => {
    setDraft(value);
    setError(null);
  }, []);

  const discard = useCallback(() => {
    setDraft(null);
    setError(null);
  }, []);

  const save = useCallback(async () => {
    // A host removed while setup is open has nothing to rename.
    if (savingRef.current || !hasHost) return false;
    const nextName = normalizeDeviceName(name);
    if (!nextName) {
      setError(t("common.errors.nameRequired"));
      return false;
    }
    if (nextName === currentName && !allowUnchangedSubmit) return true;
    savingRef.current = true;
    setIsSaving(true);
    setError(null);
    try {
      await handleSubmit(nextName);
      setDraft(null);
      return true;
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("common.errors.unableToSave"));
      return false;
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [hasHost, name, currentName, allowUnchangedSubmit, handleSubmit, t]);

  return {
    name,
    currentName,
    setName,
    canSave: hasHost && normalizeDeviceName(name).length > 0,
    isSaving,
    error,
    discard,
    save,
  };
}
