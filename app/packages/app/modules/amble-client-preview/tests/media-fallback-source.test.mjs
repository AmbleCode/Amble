import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const ios = readFileSync(resolve(directory, "../ios/PreviewViewController.swift"), "utf8");
const android = readFileSync(
  resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
  "utf8",
);

const removalPattern =
  /SpeechRecognition.*webkitSpeechRecognition|webkitSpeechRecognition.*SpeechRecognition/;

test("iOS removes unusable speech recognition before page scripts", () => {
  assert.match(ios, removalPattern);
  assert.match(ios, /WKUserScript\(/);
  assert.match(ios, /injectionTime: \.atDocumentStart/);
  assert.match(ios, /forMainFrameOnly: false/);
  assert.match(ios, /userContentController\.addUserScript/);
  assert.ok(
    ios.indexOf("userContentController.addUserScript") < ios.indexOf("WKWebView(frame:"),
    "the user script must be installed before the preview WebView is created",
  );
});

test("Android removes unusable speech recognition at document start", () => {
  assert.match(android, removalPattern);
  assert.match(
    android,
    /WebViewFeature\.isFeatureSupported\(WebViewFeature\.DOCUMENT_START_SCRIPT\)/,
  );
  assert.match(android, /WebViewCompat\.addDocumentStartJavaScript\(/);
  assert.match(android, /java\.util\.Collections\.singleton\(origin\)/);
  assert.ok(
    android.indexOf("addDocumentStartJavaScript") < android.indexOf("webview.loadUrl(initialUrl)"),
    "the document-start script must be registered before the initial load",
  );
});
