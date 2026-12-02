import { expect, test } from "vitest";
import { mayUseHostedRendered, mayUseHostedRtc } from "./hosted-rtc-capability";

test("rendered preview requires its own advertised host capability", () => {
  expect(
    mayUseHostedRendered({
      isConnected: true,
      getLastServerInfoMessage: () => ({ features: { previewRtcLan: true } }),
    }),
  ).toBe(false);
  expect(
    mayUseHostedRendered({
      isConnected: true,
      getLastServerInfoMessage: () => ({ features: { previewRendered: true } }),
    }),
  ).toBe(true);
});

test("uses the live client capability after RTC engine registration", () => {
  let advertised = false;
  const client = {
    isConnected: true,
    getLastServerInfoMessage: () => ({ features: { previewRtcLan: advertised } }),
  };
  expect(mayUseHostedRtc(client)).toBe(false);
  advertised = true;
  expect(mayUseHostedRtc(client)).toBe(true);
});

test("does not signal RTC to disconnected or older hosts", () => {
  expect(mayUseHostedRtc(null)).toBe(false);
  expect(
    mayUseHostedRtc({
      isConnected: false,
      getLastServerInfoMessage: () => ({ features: { previewRtcLan: true } }),
    }),
  ).toBe(false);
  expect(
    mayUseHostedRtc({
      isConnected: true,
      getLastServerInfoMessage: () => ({ features: {} }),
    }),
  ).toBe(false);
});
