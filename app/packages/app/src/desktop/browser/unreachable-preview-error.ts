const UNREACHABLE_PREVIEW_ERROR =
  /ERR_(CONNECTION_(REFUSED|RESET|CLOSED|TIMED_OUT)|EMPTY_RESPONSE|ADDRESS_UNREACHABLE)/;
const LOCAL_URL = /\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/;

/**
 * A local preview whose connection failed (the service stopped or never started) shows the
 * start screen with the error instead of a blank page. Other load errors keep the pane.
 */
export function isUnreachableLocalPreviewError(error: string | null | undefined): boolean {
  return Boolean(error && UNREACHABLE_PREVIEW_ERROR.test(error) && LOCAL_URL.test(error));
}
