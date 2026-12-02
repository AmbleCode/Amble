import { useCallback } from "react";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { Text, View } from "react-native";
import { parseOwnerLanPin } from "@getpaseo/protocol/owner-lan";
import { Button } from "@/components/ui/button";
const cameraStyle = { height: 240 };
const barcodeSettings = { barcodeTypes: ["qr"] as ["qr"] };
export function OwnerPinScanner({
  onPin,
  onClose,
}: {
  onPin(value: string): void;
  onClose(): void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const scan = useCallback(
    (result: BarcodeScanningResult) => {
      try {
        parseOwnerLanPin(result.data);
        onPin(result.data);
        onClose();
      } catch {
        /* Ignore unrelated QR codes without sending them anywhere. */
      }
    },
    [onPin, onClose],
  );
  return (
    <View>
      <Text>Scan the verification QR displayed on the host computer.</Text>
      {permission?.granted ? (
        <CameraView
          style={cameraStyle}
          barcodeScannerSettings={barcodeSettings}
          onBarcodeScanned={scan}
        />
      ) : (
        <Button onPress={requestPermission}>Allow camera</Button>
      )}
      <Button onPress={onClose}>Close scanner</Button>
    </View>
  );
}
