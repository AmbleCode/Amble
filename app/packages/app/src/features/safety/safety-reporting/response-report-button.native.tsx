import { SafetyReportButton } from "./report-button";

/** Google Play requires in-app reporting of AI replies. */
export function ResponseReportButton({ getContent }: { getContent: () => string }) {
  return <SafetyReportButton getContent={getContent} />;
}
