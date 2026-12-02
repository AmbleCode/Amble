import type { ReaderChromeStringKey } from "./strings";

export type ReaderStatusKind =
  | "loading"
  | "empty"
  | "unavailable"
  | "disconnected"
  | "denied"
  | "failed";

export interface ReaderStatusPresentation {
  titleKey: ReaderChromeStringKey;
  /** Shows an inline spinner. */
  busy: boolean;
  /** Needs the person's attention: announced as an alert. */
  alert: boolean;
  alertVariant: "info" | "warning" | "error" | null;
  /** Offers the original file as the next step. */
  offersDownload: boolean;
}

const PRESENTATIONS: Record<ReaderStatusKind, ReaderStatusPresentation> = {
  loading: {
    titleKey: "readerChrome.status.loading",
    busy: true,
    alert: false,
    alertVariant: null,
    offersDownload: false,
  },
  empty: {
    titleKey: "readerChrome.status.empty",
    busy: false,
    alert: false,
    alertVariant: null,
    offersDownload: false,
  },
  unavailable: {
    titleKey: "readerChrome.status.unavailable",
    busy: false,
    alert: true,
    alertVariant: "info",
    offersDownload: true,
  },
  disconnected: {
    titleKey: "readerChrome.status.disconnected",
    busy: false,
    alert: true,
    alertVariant: "warning",
    offersDownload: false,
  },
  denied: {
    titleKey: "readerChrome.status.denied",
    busy: false,
    alert: true,
    alertVariant: "error",
    offersDownload: false,
  },
  failed: {
    titleKey: "readerChrome.status.failed",
    busy: false,
    alert: true,
    alertVariant: "error",
    offersDownload: true,
  },
};

export function statusPresentation(kind: ReaderStatusKind): ReaderStatusPresentation {
  return PRESENTATIONS[kind];
}
