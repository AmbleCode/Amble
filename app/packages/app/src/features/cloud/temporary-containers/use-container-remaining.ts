import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { subscribeToRelativeTimeTick } from "@/utils/relative-time-ticker";
import { formatDuration } from "@/utils/time";

/**
 * A temporary container's remaining time, kept current by the shared relative-time
 * clock. Everything under a minute reads as "1m" so the label never claims a
 * sub-minute precision the minute tick cannot keep.
 */
export function useContainerRemaining(expiresAt: string | null): string | null {
  const { t } = useTranslation();
  const expiresAtMs = expiresAt === null ? null : Date.parse(expiresAt);
  const hasExpiry = expiresAtMs !== null && !Number.isNaN(expiresAtMs);

  const [label, setLabel] = useState<string | null>(() =>
    hasExpiry && expiresAtMs !== null ? describeRemaining(expiresAtMs, Date.now(), t) : null,
  );

  useEffect(() => {
    if (!hasExpiry || expiresAtMs === null) {
      setLabel(null);
      return undefined;
    }

    let current = describeRemaining(expiresAtMs, Date.now(), t);
    setLabel(current);

    return subscribeToRelativeTimeTick("minute", () => {
      const next = describeRemaining(expiresAtMs, Date.now(), t);
      if (next !== current) {
        current = next;
        setLabel(next);
      }
    });
  }, [expiresAtMs, hasExpiry, t]);

  return label;
}

function describeRemaining(expiresAtMs: number, nowMs: number, t: TFunction): string {
  const remainingMs = expiresAtMs - nowMs;
  if (remainingMs <= 0) {
    return t("settings.containers.remaining.expired");
  }
  // Bucket up to the next whole minute so the minute tick is always enough.
  const displayMs = Math.max(60_000, Math.ceil(remainingMs / 60_000) * 60_000);
  return t("settings.containers.remaining.expiresIn", { duration: formatDuration(displayMs) });
}
