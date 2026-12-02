import { MousePointer2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/** Local DOM selection only; the browser owner retains support and draft admission. */
export function PreviewFeedbackButton({
  selecting,
  onPress,
}: {
  selecting: boolean;
  onPress(): void;
}) {
  const { t } = useTranslation();
  const label = t(selecting ? "previewFeedback.cancel" : "previewFeedback.select");
  return (
    <Button
      variant="ghost"
      size="sm"
      leftIcon={MousePointer2}
      testID="preview-select-feedback"
      onPress={onPress}
      accessibilityLabel={label}
    >
      {label}
    </Button>
  );
}
