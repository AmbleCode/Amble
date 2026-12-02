import { useMemo } from "react";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { isFdroidBuild } from "@/constants/build-profile";
import { getIsElectron, isNative } from "@/constants/platform";

export type ConnectionMethod = "nearby" | "qr" | "link";
const methodOptions: SegmentedControlOption<ConnectionMethod>[] = [
  { value: "nearby", label: "Nearby" },
  { value: "qr", label: "QR code" },
  { value: "link", label: "Link" },
];
const centeredMethods = { alignSelf: "center" } as const;

/** Whether the caller scans a QR code with a camera or shows one for others to scan. */
export type QrRole = "scan" | "display";

/**
 * The methods this device can actually run, in display order. Nearby needs LAN
 * discovery, which native gets from its mDNS module and desktop through the
 * Electron bridge; scanning needs a camera. Browser camera access is requested
 * only after selecting QR. Callers that display a QR for
 * the client pass `qr: "display"`.
 */
export function availableConnectionMethods(qr: QrRole = "scan"): ConnectionMethod[] {
  const methods: ConnectionMethod[] = [];
  if (isNative || getIsElectron()) methods.push("nearby");
  if (qr === "display" || (isNative && !isFdroidBuild) || (!isNative && !getIsElectron()))
    methods.push("qr");
  methods.push("link");
  return methods;
}

export function ConnectionMethods({
  value,
  onChange,
  methods,
}: {
  value: ConnectionMethod;
  onChange: (value: ConnectionMethod) => void;
  methods: readonly ConnectionMethod[];
}) {
  const options = useMemo(
    () => methodOptions.filter((option) => methods.includes(option.value)),
    [methods],
  );
  // A lone method is not a choice, so leave the control out rather than render a
  // tab the user cannot switch away from.
  if (options.length < 2) return null;
  return (
    <SegmentedControl
      options={options}
      value={value}
      onValueChange={onChange}
      style={centeredMethods}
    />
  );
}
