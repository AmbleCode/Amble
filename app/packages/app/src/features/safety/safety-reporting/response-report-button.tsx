/**
 * Desktop and web chat replies have no report control. Google Play requires one for AI replies, so
 * `response-report-button.native.tsx` keeps it on the iOS and Android apps.
 */
export function ResponseReportButton(_props: { getContent: () => string }) {
  return null;
}
