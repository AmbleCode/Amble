/**
 * The outline of a device screen, in our own plain shapes. Numbers are fractions of the screen's
 * short side, estimated by eye from the products; no Apple artwork or mask is read or bundled.
 */
export interface ScreenShape {
  cornerRadius: number;
  cutout: "island" | "notch" | null;
}

/** The device named at the end of a preview target label, so a scheme named after one is ignored. */
function deviceFrom(targetLabel: string): string | undefined {
  return /(?:^| \/ |· )((?:iPhone|iPad|Apple Watch)[^/]*) \/ (?:iOS|watchOS) [\d.]+$/u.exec(
    targetLabel,
  )?.[1];
}

/** The hardware controls a preview can press on this device. */
export function deviceControlsFor(targetLabel: string | undefined) {
  const wear = targetLabel?.startsWith("Wear OS") ?? false;
  const android = wear || /^Android(?: emulator)? · /u.test(targetLabel ?? "");
  const device = targetLabel && !android ? deviceFrom(targetLabel) : undefined;
  const watch = device?.startsWith("Apple Watch") ?? false;
  return {
    /** A car screen has no keyboard, rotation or hardware buttons. */
    car: / \/ CarPlay on [^/]+ \/ iOS [\d.]+$/u.test(targetLabel ?? ""),
    watch: watch || wear,
    /** Two screens: it can be folded and unfolded. */
    fold: device?.startsWith("iPhone Duo") ?? false,
    home: android || (Boolean(device) && !watch),
    action: /^(?:iPhone (?:15 Pro|1[6-9]|Air|Duo)|Apple Watch Ultra)/u.test(device ?? ""),
  };
}

const NOTCHED = /^iPhone (?:X|1[123]\b|14(?! Pro)|1[67]e\b)/u;

/** Reads the device from a preview target label; unknown devices stay rectangular. */
export function screenShapeFor(targetLabel: string | undefined): ScreenShape | null {
  if (!targetLabel) return null;
  if (targetLabel.startsWith("Wear OS"))
    return /\bround\b/iu.test(targetLabel) ? { cornerRadius: 0.5, cutout: null } : null;
  const device = deviceFrom(targetLabel);
  if (!device) return null;
  if (device.startsWith("Apple Watch"))
    return { cornerRadius: device.startsWith("Apple Watch SE") ? 0.17 : 0.25, cutout: null };
  if (device.startsWith("iPad")) return { cornerRadius: 0.025, cutout: null };
  if (/^iPhone (?:SE\b|[678]\b)/u.test(device)) return null;
  if (device.startsWith("iPhone Duo")) return { cornerRadius: 0.08, cutout: null };
  return { cornerRadius: 0.14, cutout: NOTCHED.test(device) ? "notch" : "island" };
}

export interface ScreenBox {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

/** Where the contain-fitted frame sits inside the viewport, and where its cut-out goes. */
export function screenGeometry(
  shape: ScreenShape,
  layout: { width: number; height: number },
  frame: { width: number; height: number },
): { screen: ScreenBox; cutout: ScreenBox | null } {
  const scale = Math.min(layout.width / frame.width, layout.height / frame.height);
  const width = frame.width * scale;
  const height = frame.height * scale;
  const short = Math.min(width, height);
  const screen = {
    left: (layout.width - width) / 2,
    top: (layout.height - height) / 2,
    width,
    height,
    radius: short * shape.cornerRadius,
  };
  if (!shape.cutout) return { screen, cutout: null };
  const island = shape.cutout === "island";
  const long = short * (island ? 0.31 : 0.42);
  const thick = short * (island ? 0.092 : 0.075);
  const inset = island ? short * 0.028 : 0;
  const radius = island ? thick / 2 : thick * 0.6;
  // Rotating left puts the sensors on the left edge.
  const cutout =
    width > height
      ? { left: inset, top: (height - long) / 2, width: thick, height: long, radius }
      : { left: (width - long) / 2, top: inset, width: long, height: thick, radius };
  return { screen, cutout };
}
