/**
 * The device in a preview target's label. Apple labels read
 * "app / scheme / iPhone 17 Pro / iOS 26.0", Android ones "Android · module · variant" and Wear
 * ones "Wear OS · module · variant · Small round".
 */
export function previewDeviceName(platform: string | null, label: string | null): string | null {
  if (!label) return null;
  if (platform === "ios" || platform === "watchos") {
    const parts = label.split(" / ");
    return parts.length > 2 ? parts[parts.length - 2]! : label;
  }
  const parts = label.split(" · ");
  if (platform === "wearos") return parts.length > 3 ? `${parts[0]} · ${parts[3]}` : parts[0]!;
  if (platform === "android")
    return parts[0] === "Android emulator" ? (parts[1] ?? label) : parts[0]!;
  return label;
}
