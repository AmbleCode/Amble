import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ReviewSnapshot } from "./model";
import { styles } from "./styles";
export function ReviewResults({ snapshot }: { snapshot: ReviewSnapshot }) {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      <Text style={styles.body}>
        {t("reviewPacket.captured", { time: new Date(snapshot.capturedAt).toLocaleString() })}
      </Text>
      <Text style={styles.heading}>{t("reviewPacket.checks")}</Text>
      <ReviewPreviewResults snapshot={snapshot} />
      <Text style={styles.heading}>{t("reviewPacket.files")}</Text>
      <ReviewChangedFiles snapshot={snapshot} />
    </View>
  );
}
export function ReviewPreviewResults({ snapshot }: { snapshot: ReviewSnapshot }) {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      {snapshot.unavailable.length ? (
        <Text style={styles.body}>
          {t("reviewPacket.partial")} {snapshot.unavailable.join(" · ")}
        </Text>
      ) : null}
      <CheckResults snapshot={snapshot} />
      {snapshot.omittedChecks > 0 ? (
        <Text style={styles.body}>
          {t("reviewPacket.omittedChecks", { count: snapshot.omittedChecks })}
        </Text>
      ) : null}
      <Text style={styles.body}>
        {t("reviewPacket.httpCheckLimit", {
          defaultValue: "HTTP responses only. Tests and console observations are separate.",
        })}
      </Text>
    </View>
  );
}
export function ReviewChangedFiles({ snapshot }: { snapshot: ReviewSnapshot }) {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      <FileResults snapshot={snapshot} />
      {snapshot.omittedFiles > 0 ? (
        <Text style={styles.body}>
          {t("reviewPacket.omittedFiles", { count: snapshot.omittedFiles })}
        </Text>
      ) : null}
    </View>
  );
}
function CheckResults({ snapshot }: { snapshot: ReviewSnapshot }) {
  const { t } = useTranslation();
  if (snapshot.unavailable.includes("PREVIEW_CHECKS_UNAVAILABLE"))
    return <Text style={styles.body}>{t("reviewPacket.checksUnavailable")}</Text>;
  if (!snapshot.checks.length) return <Text style={styles.body}>{t("reviewPacket.noChecks")}</Text>;
  return (
    <>
      {snapshot.checks.map((check) => (
        <Text key={check.name} style={styles.body}>
          {check.name} · {check.code}
          {check.httpStatus ? ` · HTTP ${check.httpStatus}` : ""}
        </Text>
      ))}
    </>
  );
}
function FileResults({ snapshot }: { snapshot: ReviewSnapshot }) {
  const { t } = useTranslation();
  if (snapshot.unavailable.includes("CHANGED_FILES_UNAVAILABLE"))
    return <Text style={styles.body}>{t("reviewPacket.filesUnavailable")}</Text>;
  if (!snapshot.files.length) return <Text style={styles.body}>{t("reviewPacket.noFiles")}</Text>;
  return (
    <>
      {snapshot.files.map((file) => (
        <View key={file.path} style={styles.fileRow}>
          <Text style={styles.filePath}>{file.path}</Text>
          <Text style={styles.additions}>+{file.additions}</Text>
          <Text style={styles.deletions}>−{file.deletions}</Text>
        </View>
      ))}
    </>
  );
}
