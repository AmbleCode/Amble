import "@/i18n/test-locales";
import { beforeEach, expect, test, vi } from "vitest";
import { ANDROID_LISTING_URL } from "./model";
import { i18n } from "@/i18n/i18next";
const native = vi.hoisted(() => ({
  platform: { OS: "android" },
  share: vi.fn(),
  copy: vi.fn(),
  open: vi.fn(),
}));
vi.mock("react-native", () => ({
  Platform: native.platform,
  Share: { share: native.share, dismissedAction: "dismissedAction" },
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: native.copy }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: native.open }));
vi.mock("@/features/navigation/branding/index", async () => {
  const { AMBLE_COMMUNITY_URL, withReferralCode } =
    await import("@/features/navigation/branding/support");
  return { AMBLE_COMMUNITY_URL, AMBLE_WEBSITE_URL: "https://www.amblecode.com/", withReferralCode };
});
import { createProductSharePorts as createPorts } from "./platform";
const PRODUCT_SHARE_MESSAGE = i18n.getFixedT("en")("productHelp.shareMessage");
const createProductSharePorts = () => createPorts(PRODUCT_SHARE_MESSAGE);
const WEBSITE_URL = "https://www.amblecode.com/";
beforeEach(() => {
  vi.unstubAllGlobals();
  native.platform.OS = "android";
  native.share.mockReset();
  native.copy.mockReset();
  native.open.mockReset();
});
test("Android shares the website and explicitly rates through the exact Play listing", async () => {
  const p = createProductSharePorts();
  expect(native.share).not.toHaveBeenCalled();
  expect(native.open).not.toHaveBeenCalled();
  native.share.mockResolvedValue({ action: "sharedAction" });
  expect(await p.share()).toBe("opened");
  expect(native.share).toHaveBeenCalledWith({
    title: "Amble",
    message: `${PRODUCT_SHARE_MESSAGE}\n${WEBSITE_URL}`,
  });
  await p.rate();
  expect(native.open).toHaveBeenCalledWith(ANDROID_LISTING_URL);
  native.share.mockResolvedValue({ action: "dismissedAction" });
  expect(await p.share()).toBe("cancelled");
});
test("iOS shares the website through the native sheet", async () => {
  native.platform.OS = "ios";
  native.share.mockResolvedValue({ action: "sharedAction" });
  await createProductSharePorts().share();
  expect(native.share).toHaveBeenCalledWith({
    title: "Amble",
    message: `${PRODUCT_SHARE_MESSAGE}\n${WEBSITE_URL}`,
  });
});
test("iOS rating explicitly uses the verified App Store review URL and never Play", async () => {
  native.platform.OS = "ios";
  const p = createProductSharePorts();
  expect(native.open).not.toHaveBeenCalled();
  await p.rate();
  expect(native.open).toHaveBeenCalledExactlyOnceWith(
    "https://apps.apple.com/app/id6811506229?action=write-review",
  );
  native.open.mockRejectedValueOnce(new Error("store unavailable"));
  await expect(p.rate()).rejects.toThrow("store unavailable");
});
test.each(["web", "unknown"])(
  "rating on %s does not fall back to either mobile store",
  async (platform) => {
    native.platform.OS = platform;
    await expect(createProductSharePorts().rate()).rejects.toThrow(
      "AMBLE_PRODUCT_RATE_UNAVAILABLE",
    );
    expect(native.open).not.toHaveBeenCalled();
  },
);
test.each(["android", "ios", "web"])(
  "copy on %s uses the website and predefined message",
  async (platform) => {
    native.platform.OS = platform;
    native.copy.mockResolvedValue(true);
    await createProductSharePorts().copy();
    expect(native.copy).toHaveBeenCalledWith(`${PRODUCT_SHARE_MESSAGE}\n${WEBSITE_URL}`);
    expect(native.share).not.toHaveBeenCalled();
    expect(native.open).not.toHaveBeenCalled();
  },
);
test("browser share and copy fallback remain explicit and preserve failures", async () => {
  native.platform.OS = "web";
  vi.stubGlobal("navigator", {});
  const p = createProductSharePorts();
  expect(await p.share()).toBe("unavailable");
  expect(native.copy).not.toHaveBeenCalled();
  const share = vi.fn(async () => {});
  vi.stubGlobal("navigator", { share });
  expect(await p.share()).toBe("opened");
  expect(share).toHaveBeenCalledWith(
    expect.objectContaining({ text: PRODUCT_SHARE_MESSAGE, url: WEBSITE_URL }),
  );
  native.copy.mockResolvedValue(true);
  await p.copy();
  expect(native.copy).toHaveBeenCalledWith(`${PRODUCT_SHARE_MESSAGE}\n${WEBSITE_URL}`);
  native.copy.mockResolvedValue(false);
  await expect(p.copy()).rejects.toThrow("AMBLE_PRODUCT_COPY_FAILED");
  share.mockRejectedValueOnce({ name: "AbortError" });
  await expect(p.share()).rejects.toEqual({ name: "AbortError" });
});

test.each(["android", "ios", "web"])(
  "%s hands off a translated message with the canonical URL and unchanged brand",
  async (platform) => {
    native.platform.OS = platform;
    const message = i18n.getFixedT("ja")("productHelp.shareMessage");
    expect(message).toContain("デバイス");
    const share = vi.fn(async () => {});
    vi.stubGlobal("navigator", { share });
    native.share.mockResolvedValue({ action: "sharedAction" });
    native.copy.mockResolvedValue(true);
    const p = createPorts(message);
    await p.share();
    await p.copy();
    if (platform === "web") {
      expect(share).toHaveBeenCalledWith({ title: "Amble", text: message, url: WEBSITE_URL });
    } else {
      expect(native.share).toHaveBeenCalledWith({
        title: "Amble",
        message: `${message}\n${WEBSITE_URL}`,
      });
    }
    expect(native.copy).toHaveBeenCalledWith(`${message}\n${WEBSITE_URL}`);
    expect(native.open).not.toHaveBeenCalled();
  },
);

const REFERRAL_CODE = "AMBLE-AB2C3D";
const ATTRIBUTED_URL = "https://www.amblecode.com/?ref=AMBLE-AB2C3D";

test("a referral code attributes both the system share and the copied link", async () => {
  native.share.mockResolvedValue({ action: "sharedAction" });
  native.copy.mockResolvedValue(true);
  const p = createPorts(PRODUCT_SHARE_MESSAGE, REFERRAL_CODE);
  await p.share();
  await p.copy();
  expect(native.share).toHaveBeenCalledWith({
    title: "Amble",
    message: `${PRODUCT_SHARE_MESSAGE}\n${ATTRIBUTED_URL}`,
  });
  expect(native.copy).toHaveBeenCalledWith(`${PRODUCT_SHARE_MESSAGE}\n${ATTRIBUTED_URL}`);
  expect(native.open).not.toHaveBeenCalled();
});

test("the web share sheet carries the attributed url", async () => {
  native.platform.OS = "web";
  const share = vi.fn(async () => {});
  vi.stubGlobal("navigator", { share });
  await createPorts(PRODUCT_SHARE_MESSAGE, REFERRAL_CODE).share();
  expect(share).toHaveBeenCalledWith({
    title: "Amble",
    text: PRODUCT_SHARE_MESSAGE,
    url: ATTRIBUTED_URL,
  });
});

test.each([null, undefined, ""])(
  "no usable referral code keeps the plain website link (%s)",
  async (code) => {
    native.share.mockResolvedValue({ action: "sharedAction" });
    native.copy.mockResolvedValue(true);
    const p = createPorts(PRODUCT_SHARE_MESSAGE, code);
    await p.share();
    await p.copy();
    expect(native.share).toHaveBeenCalledWith({
      title: "Amble",
      message: `${PRODUCT_SHARE_MESSAGE}\n${WEBSITE_URL}`,
    });
    expect(native.copy).toHaveBeenCalledWith(`${PRODUCT_SHARE_MESSAGE}\n${WEBSITE_URL}`);
  },
);

test.each(["android", "ios"])(
  "%s sends comments to the community Discord only when asked",
  async (platform) => {
    native.platform.OS = platform;
    const p = createProductSharePorts();
    expect(native.open).not.toHaveBeenCalled();
    await p.feedback();
    expect(native.open).toHaveBeenCalledExactlyOnceWith("https://discord.gg/2DvqFBDa2V");
  },
);
