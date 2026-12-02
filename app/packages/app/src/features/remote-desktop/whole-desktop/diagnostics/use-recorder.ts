import { useRef } from "react";
import { createDesktopDiagnosticRecorder, type DesktopDiagnosticRecorder } from "./recorder";

/** A new session owner starts a fresh report; retired callbacks keep their old recorder. */
export function useDesktopDiagnosticRecorder(owner: object): DesktopDiagnosticRecorder {
  const current = useRef<{ owner: object; recorder: DesktopDiagnosticRecorder } | null>(null);
  if (!current.current || current.current.owner !== owner)
    current.current = { owner, recorder: createDesktopDiagnosticRecorder() };
  return current.current.recorder;
}
