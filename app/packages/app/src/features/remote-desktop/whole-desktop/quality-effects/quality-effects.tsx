import { DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import type { DesktopQualityPreference } from "../quality-preferences";

/** Describes selected tradeoffs without predicting a benchmark or changing capture. */
export function DesktopQualityEffects({
  preference,
  motionSupported,
  resolutionSupported,
  frameRateSupported,
}: {
  preference: DesktopQualityPreference;
  motionSupported: boolean;
  resolutionSupported: boolean;
  frameRateSupported: boolean;
}) {
  return (
    <>
      {motionSupported && (
        <DropdownMenuLabel>
          {preference.videoPreference === "motion"
            ? "Smoother motion prioritizes frame rate and may reduce resolution on a busy connection."
            : "Text clarity prioritizes detail and may reduce frame rate on a busy connection."}
        </DropdownMenuLabel>
      )}
      {resolutionSupported && (
        <DropdownMenuLabel>
          {preference.resolution
            ? "A lower resolution limit can reduce bandwidth and decoding work."
            : "Native resolution preserves the screen’s pixels and can use more bandwidth."}
        </DropdownMenuLabel>
      )}
      {frameRateSupported && preference.frameRate !== null && (
        <DropdownMenuLabel>
          Higher frame rates can improve motion and use more processing and bandwidth. The source
          screen and connection limit actual delivery.
        </DropdownMenuLabel>
      )}
    </>
  );
}
