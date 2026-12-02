export interface NetworkReport {
  connected: boolean;
  /** Changes whenever the device moves to a different network. */
  key: string;
}

/** Browser and desktop shell: the platform only says whether any network is up. */
export function watchNetwork(listener: (report: NetworkReport) => void): () => void {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function")
    return () => {};
  const report = () => {
    const connected = globalThis.navigator?.onLine !== false;
    listener({ connected, key: String(connected) });
  };
  window.addEventListener("online", report);
  window.addEventListener("offline", report);
  report();
  return () => {
    window.removeEventListener("online", report);
    window.removeEventListener("offline", report);
  };
}
