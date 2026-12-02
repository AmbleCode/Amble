export {
  DEVICE_SIZE_PRESETS,
  DEVICE_TYPES,
  type DeviceSizeId,
  type DeviceSizePreset,
  type DeviceType,
} from "./catalog";
export { useCustomSizeStore } from "./custom-store";
export type { CustomSize } from "./custom-model";
export { resolveFoldLayout, type DeviceFold, type FoldLayout, type FoldRect } from "./fold";
export { foldLayoutForViewport } from "./viewport-fold";
