const path = require("node:path");
const { readFileSync } = require("node:fs");
const { verifyNativeSpeechPayload, verifyOfficialOnnxBinding } = require("./integrity.cjs");
const { createSherpaBridge } = require("./bridge/index.cjs");

function resolveQualifiedSpeechRoot(platform = process.platform, arch = process.arch) {
  const target = `${platform}-${arch}`;
  const descriptor = JSON.parse(readFileSync(path.join(__dirname, "source.json"), "utf8"));
  return verifyNativeSpeechPayload(path.join(__dirname, "assets", target), target, descriptor);
}

function loadQualifiedSherpa() {
  const root = resolveQualifiedSpeechRoot();
  if (process.platform === "win32") {
    preloadQualifiedOnnx();
  }
  const addon = require(path.join(root, "sherpa-onnx.node"));
  return createSherpaBridge(addon);
}

function preloadQualifiedOnnx() {
  assertQualifiedOnnxBinding();
  return require("onnxruntime-node");
}

function assertQualifiedOnnxBinding() {
  const descriptor = JSON.parse(readFileSync(path.join(__dirname, "source.json"), "utf8"));
  return verifyOfficialOnnxBinding(`${process.platform}-${process.arch}`, descriptor);
}

module.exports = { resolveQualifiedSpeechRoot, loadQualifiedSherpa, assertQualifiedOnnxBinding };
