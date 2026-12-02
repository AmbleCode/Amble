import { useCallback, useRef, useState } from "react";
import { useRouter, type Href } from "expo-router";
import { relayLandingHref } from "./relay-link";
import { classifyScan, shouldReportUnrecognized } from "./scan-route";

/** Fixed text: the scanned payload is never echoed back. */
export const UNRECOGNIZED_SCAN_MESSAGE = "That QR code isn't an Amble pairing or invitation code.";

/**
 * Routes one decoded QR payload for the in-app scanner. Owner pairing links go to
 * `scanOwnerLink`; shared and app invitations open their own review/accept screen and
 * never enroll on sight; anything else says so, because a scan that does nothing looks
 * like a broken scanner.
 */
export function useInvitationScanRouting(input: {
  scanOwnerLink: (url: string) => void;
  canScan: () => boolean;
}) {
  const { scanOwnerLink, canScan } = input;
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const lastUnrecognizedAt = useRef<number | null>(null);
  const handedOff = useRef(false);

  const handleScan = useCallback(
    (result: { data: unknown }) => {
      if (handedOff.current || !canScan()) return;
      const route = classifyScan(result.data);
      if (route.kind === "ignore") return;
      if (route.kind === "owner") {
        setNotice(null);
        scanOwnerLink(route.url);
        return;
      }
      if (route.kind === "landing" || route.kind === "preview") {
        handedOff.current = true;
        setNotice(null);
        router.replace(
          (route.kind === "landing"
            ? relayLandingHref(route.fragment)
            : `/preview#${route.fragment}`) as Href,
        );
        return;
      }
      const now = Date.now();
      if (!shouldReportUnrecognized(lastUnrecognizedAt.current, now)) return;
      lastUnrecognizedAt.current = now;
      setNotice(UNRECOGNIZED_SCAN_MESSAGE);
    },
    [canScan, scanOwnerLink, router],
  );

  return { handleScan, notice };
}
