import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";
import { nativePeerPage, parseNativePeerMessage } from "./native-peer";

it("the actual native page frames the screen, acknowledges it and refuses hidden/unready video", () => {
  const messages: string[] = [];
  const video = {
    style: { objectFit: "contain", transform: "" },
    videoWidth: 1600,
    videoHeight: 900,
    addEventListener() {},
  };
  const document = {
    hidden: false,
    body: { clientWidth: 800, clientHeight: 450 },
    getElementById: () => video,
    addEventListener() {},
  };
  const window = {
    ReactNativeWebView: { postMessage: (raw: string) => messages.push(raw) },
    addEventListener() {},
    ambleFocusDesktopRegion: (_id: string, _region: object) => {},
  };
  runInNewContext(
    nativePeerPage({ control: false, zoom: true }).match(/<script>([\s\S]*?)<\/script>/)![1],
    { window, document, RTCPeerConnection: function () {} },
  );
  const region = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  window.ambleFocusDesktopRegion("one", region);
  expect(video.style.transform).toBe("translate(0px,0px) scale(2)");
  expect(parseNativePeerMessage(messages.at(-1))).toEqual({
    type: "view-focus",
    requestId: "one",
    scale: 2,
  });
  document.hidden = true;
  window.ambleFocusDesktopRegion("hidden", region);
  expect(parseNativePeerMessage(messages.at(-1))).toEqual({
    type: "view-focus",
    requestId: "hidden",
    scale: null,
  });
  document.hidden = false;
  video.videoWidth = 0;
  window.ambleFocusDesktopRegion("unready", region);
  expect(parseNativePeerMessage(messages.at(-1))).toMatchObject({ scale: null });
  expect(messages.map((raw) => JSON.parse(raw).type)).not.toContain("input");
});
