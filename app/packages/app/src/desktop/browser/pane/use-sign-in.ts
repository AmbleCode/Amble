import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopHost, type DesktopBrowserSignInState } from "@/desktop/host";
import { confirmDialog } from "@/utils/confirm-dialog";

interface SignInGuest {
  getWebContentsId: () => number;
  loadURL?: (url: string) => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

const NOTHING: DesktopBrowserSignInState = { signIn: null, certificate: null };

function webContentsIdOf(guest: SignInGuest | null): number | null {
  try {
    return guest?.getWebContentsId() ?? null;
  } catch {
    return null;
  }
}

export function useBrowserSignIn(input: {
  guestRef: { readonly current: SignInGuest | null };
  guestReadyRevision: number;
  presented: boolean;
}) {
  const { guestRef, guestReadyRevision, presented } = input;
  const { t } = useTranslation();
  const [state, setState] = useState(NOTHING);

  const refresh = useCallback(() => {
    const guest = guestRef.current;
    const webContentsId = webContentsIdOf(guest);
    const signIn = getDesktopHost()?.browser?.signIn;
    if (!signIn || webContentsId === null) {
      setState(NOTHING);
      return;
    }
    void signIn({ action: "state", webContentsId })
      .then((next) => {
        if (guestRef.current === guest) {
          setState((next as DesktopBrowserSignInState | null) ?? NOTHING);
        }
        return undefined;
      })
      .catch(() => setState(NOTHING));
  }, [guestRef]);

  useEffect(() => {
    const guest = guestRef.current;
    if (!guest || !presented) return;
    refresh();
    // A challenge or a refused certificate shows up as the page loads or fails.
    const events = ["did-attach", "did-start-loading", "did-fail-load", "did-stop-loading"];
    for (const name of events) guest.addEventListener(name, refresh);
    const unsubscribe = getDesktopHost()?.events?.on?.("browser-sign-in", refresh);
    return () => {
      for (const name of events) guest.removeEventListener(name, refresh);
      if (typeof unsubscribe === "function") unsubscribe();
      else void unsubscribe?.then((dispose) => dispose());
    };
  }, [guestRef, guestReadyRevision, presented, refresh]);

  const answer = useCallback(
    (id: number, credentials: { username: string; password: string } | null) => {
      const webContentsId = webContentsIdOf(guestRef.current);
      if (webContentsId === null) return;
      setState((current) => ({ ...current, signIn: null }));
      void getDesktopHost()
        ?.browser?.signIn?.({ action: "answer", webContentsId, id, credentials })
        .then(refresh);
    },
    [guestRef, refresh],
  );

  const openAnyway = useCallback(async () => {
    const certificate = state.certificate;
    const guest = guestRef.current;
    const webContentsId = webContentsIdOf(guest);
    if (!certificate || webContentsId === null) return;
    const confirmed = await confirmDialog({
      title: t("browserPage.certificateTitle", { site: certificate.site }),
      message: t("browserPage.certificateMessage"),
      confirmLabel: t("browserPage.certificateOpen"),
      cancelLabel: t("browserPage.cancel"),
      destructive: true,
    });
    if (!confirmed || guestRef.current !== guest) return;
    const result = (await getDesktopHost()?.browser?.signIn?.({
      action: "accept-certificate",
      webContentsId,
      site: certificate.site,
    })) as { accepted?: boolean } | null | undefined;
    if (!result?.accepted) return;
    setState((current) => ({ ...current, certificate: null }));
    void guest?.loadURL?.(certificate.url).catch(() => {});
  }, [guestRef, state.certificate, t]);

  return { ...state, answer, openAnyway };
}
