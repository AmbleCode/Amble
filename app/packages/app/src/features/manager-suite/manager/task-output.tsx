import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { SPACING } from "@/styles/theme";
import { managerStyles as styles } from "./styles";

/** File-type art only. Preview/download always use the authorized deliverable owner. */
export function ManagerTaskOutput({
  path,
  newProject = false,
}: {
  path: string;
  newProject?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.taskOutput} testID="manager-planned-output">
      <View style={styles.outputIcon} aria-hidden>
        <MaterialFileIcon fileName={path} size={SPACING[8]} />
      </View>
      <View style={styles.outputCopy}>
        {newProject ? (
          <Text style={styles.metadataLine}>
            <Text style={styles.metadataLabel}>{t("manager.output")}: </Text>
            {path}
          </Text>
        ) : (
          <>
            <Text style={styles.muted}>{t("manager.plannedOutput")}</Text>
            <Text style={styles.outputPath}>{path}</Text>
          </>
        )}
      </View>
    </View>
  );
}
