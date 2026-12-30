/**
 * The phone's H.264 player: a self-contained page for a WebView, using the system's WebCodecs
 * decoder. It loads nothing from any server and only receives what the viewer injects.
 */
export const LIVE_PLAYER_PAGE = `<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}
canvas{width:100%;height:100%;object-fit:contain}</style></head>
<body><canvas width="0" height="0"></canvas><script>
(function () {
  var canvas = document.querySelector("canvas");
  var context = canvas.getContext("2d");
  var decoder, configured = "", size = "", failed = false, queue = Promise.resolve();
  function tell(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  function output(frame) {
    var width = frame.displayWidth, height = frame.displayHeight;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height; size = "";
    }
    context.drawImage(frame, 0, 0);
    frame.close();
    if (size !== width + "x" + height) {
      size = width + "x" + height;
      tell({ type: "picture", width: width, height: height });
    }
  }
  function bytes(text) {
    var binary = atob(text), out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  function drain() {
    if (!decoder || decoder.state !== "configured" || decoder.decodeQueueSize <= 4) return;
    return new Promise(function (resolve) { setTimeout(resolve, 8); }).then(drain);
  }
  async function decode(batch, units) {
    for (var i = 0; i < units.length; i++) {
      var unit = units[i], shape = unit.codec + " " + unit.width + "x" + unit.height;
      if (failed) throw new Error("decode");
      if (unit.keyframe && shape !== configured) {
        if (!decoder || decoder.state === "closed")
          decoder = new VideoDecoder({ output: output, error: function () { failed = true; tell({ type: "error" }); } });
        decoder.configure({ codec: unit.codec, optimizeForLatency: true });
        configured = shape;
      }
      if (!decoder || shape !== configured) continue;
      decoder.decode(new EncodedVideoChunk({
        type: unit.keyframe ? "key" : "delta", timestamp: unit.timestampUs, data: bytes(unit.data)
      }));
      await drain();
    }
    tell({ type: "done", batch: batch });
  }
  window.ambleSnapshot = function (id) {
    tell({ type: "snapshot", id: id, data: canvas.width ? canvas.toDataURL("image/png") : null });
  };
  window.amblePush = function (batch, units) {
    queue = queue.then(function () { return decode(batch, units); })
      .catch(function () { tell({ type: "error" }); });
  };
  tell({ type: "ready", supported: typeof VideoDecoder === "function" });
})();
</script></body></html>`;
