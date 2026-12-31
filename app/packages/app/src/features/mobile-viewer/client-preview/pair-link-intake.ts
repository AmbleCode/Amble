import { useEffect, useMemo, useRef } from "react";
import { useRouter } from "expo-router";
import { Platform } from "react-native";
import { isLocalPairingLink } from "@/features/pairing/invitation-link/local-link";
import type { LinkPairing, LinkPairingResult } from "@/runtime/host-runtime";
import {
  getClientPreviewBridge,
  parseClientPreviewInvitation,
  phonePreviewV1Unavailable,
  PHONE_SHARED_APP_V1_MESSAGE,
} from "@/features/mobile-viewer/client-preview";

const CANCELLED: LinkPairingResult = { status: "cancelled" };

/** An owner offer, relay link, connect link or local invitation: the forms the pair-link flow already accepts. */
export function isOwnerPairingLink(raw: string): boolean {
  return (
    raw.includes("#offer=") ||
    raw.startsWith("relay://") ||
    raw.includes("#connect=") ||
    isLocalPairingLink(raw)
  );
}

interface PairLinkIntakeOptions {
  clearInput: () => void;
  onClose: () => void;
  setErrorMessage: (message: string) => void;
  setIsSaving: (saving: boolean) => void;
}

/**
 * Amble's additions to the pair-link modal, kept out of that file:
 * - `intercept` routes links the owner flow must never see: a client-preview (app-only)
 *   invitation enrolls the viewer bridge and opens the app list without adding a host, and a
 *   developer invitation is refused (Amble has no Developer role, owner decision 2026-11-08).
 * - `submit` runs the owner pairing so that one flight is active at a time and a flight retired
 *   by unmounting (the modal is keyed by visibility) never reports, closes or shows an error.
 */
export function usePairLinkIntake(options: PairLinkIntakeOptions) {
  const router = useRouter();
  const alive = useRef(true);
  const busy = useRef(false);
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  return useMemo(() => {
    async function acceptPreviewInvitation(raw: string) {
      const { clearInput, onClose, setErrorMessage, setIsSaving } = latest.current;
      if (phonePreviewV1Unavailable(Platform.OS, "shared-app")) {
        setErrorMessage(PHONE_SHARED_APP_V1_MESSAGE);
        return;
      }
      busy.current = true;
      setIsSaving(true);
      setErrorMessage("");
      try {
        const invitation = parseClientPreviewInvitation(raw);
        const preview = getClientPreviewBridge();
        if (!preview) {
          setErrorMessage(
            "PREVIEW_CLIENT_UNAVAILABLE · Open this invitation in the Amble desktop or mobile app.",
          );
          return;
        }
        await preview.enroll(invitation);
        if (!alive.current) return;
        clearInput();
        onClose();
        router.replace("/viewer");
      } catch {
        if (!alive.current) return;
        setErrorMessage(
          "PREVIEW_PAIRING_FAILED · Unable to accept this app invitation. Check that the host is online and ask for a fresh link if it has expired or been revoked.",
        );
      } finally {
        if (alive.current) {
          busy.current = false;
          setIsSaving(false);
        }
      }
    }

    return {
      /** Returns true when the link was handled here and the default flow must stop. */
      intercept(raw: string): boolean {
        if (busy.current) return true;
        if (raw.includes("#invite=") && !isLocalPairingLink(raw)) {
          void acceptPreviewInvitation(raw);
          return true;
        }
        if (raw.includes("#developer=") && !isOwnerPairingLink(raw)) {
          // Refused before any owner-pairing path can see it, rather than enrolled with a wider grant.
          latest.current.setErrorMessage(
            "Developer access was retired: only Full Access and Viewer connections remain. Ask for an owner pairing link or a shared app link. (DEVELOPER_ACCESS_DENIED)",
          );
          return true;
        }
        return false;
      },
      async submit(
        pairing: LinkPairing,
        raw: string,
        password?: string,
      ): Promise<LinkPairingResult> {
        if (!alive.current || busy.current) return CANCELLED;
        busy.current = true;
        try {
          const result = await pairing.submit(raw, password);
          return alive.current ? result : CANCELLED;
        } catch (error) {
          if (!alive.current) return CANCELLED;
          throw error;
        } finally {
          busy.current = false;
        }
      },
    };
  }, [router]);
}
