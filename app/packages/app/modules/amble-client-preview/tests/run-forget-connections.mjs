import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Compile unchanged production deletion methods with an injectable persistence port.
// This proves scope/CAS/failure behavior, not Android Keystore or iOS Keychain runtime.
const directory = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "amble-forget-connections-"));
function extract(file, start, end) {
  const source = readFileSync(resolve(directory, file), "utf8");
  const first = source.indexOf(start),
    last = source.indexOf(end, first);
  if (first < 0 || last < 0) throw new Error("Production store methods unavailable");
  return source.slice(first, last);
}
if (process.argv.includes("--android")) {
  const jar = process.argv[process.argv.indexOf("--json-jar") + 1];
  if (!process.argv.includes("--json-jar") || !jar)
    throw new Error("An existing org.json JAR is required");
  const methods = extract(
    "../android/src/main/java/org/amble/preview/PreviewConnectionStore.java",
    "  synchronized void removeManual(",
    "  private void write(",
  );
  const fixture = `import java.io.*;
import org.json.*;
public class ForgetConnections {
  String storage; boolean failWrite; int writes;
  JSONArray read() throws Exception { return new JSONArray(storage); }
  void write(JSONArray value) throws Exception {
    if (failWrite) throw new IOException("PREVIEW_CREDENTIALS_UNAVAILABLE");
    storage = value.toString(); writes++;
  }
${methods}
  static JSONObject record(String id, String credential) throws Exception {
    return new JSONObject().put("connectionId", id).put("label", "App").put("credential", credential)
      .put("offer", new JSONObject().put("serverId", "host")).put("nativePreview", new JSONObject().put("target", "app"));
  }
  static ForgetConnections owner(JSONObject... records) throws Exception {
    ForgetConnections owner = new ForgetConnections(); owner.storage = new JSONArray(records).toString(); return owner;
  }
  static void deny(ForgetConnections owner, JSONObject record, String code) throws Exception {
    String before = owner.storage; int writes = owner.writes;
    try { owner.removeManual(record.toString()); throw new AssertionError("must deny"); }
    catch (IOException error) { if (!code.equals(error.getMessage())) throw error; }
    if (!before.equals(owner.storage) || writes != owner.writes) throw new AssertionError("denial preserves storage");
  }
  public static void main(String[] args) throws Exception {
    JSONObject manual = record("manual", "one"), sibling = record("sibling", "two"), account = record("account:app", "derived");
    ForgetConnections owner = owner(manual, sibling, account); owner.removeManual(manual.toString());
    JSONArray retained = owner.read();
    if (retained.length() != 2 || !sameValue(retained.get(0), sibling) || !sameValue(retained.get(1), account)) throw new AssertionError("exact siblings retained");
    deny(owner(manual, account), account, "PREVIEW_ACCESS_DENIED");
    deny(owner(manual), record("absent", "one"), "PREVIEW_ACCESS_DENIED");
    deny(owner(manual), record("manual", "replacement"), "PREVIEW_ACCESS_DENIED");
    JSONObject changedHost = record("manual", "one"); changedHost.getJSONObject("offer").put("serverId", "other");
    deny(owner(manual), changedHost, "PREVIEW_ACCESS_DENIED");
    JSONObject changedTarget = record("manual", "one"); changedTarget.getJSONObject("nativePreview").put("target", "other");
    deny(owner(manual), changedTarget, "PREVIEW_ACCESS_DENIED");
    deny(owner(manual, manual), manual, "PREVIEW_ACCESS_DENIED");
    ForgetConnections blocked = owner(manual, sibling); blocked.failWrite = true;
    deny(blocked, manual, "PREVIEW_CREDENTIALS_UNAVAILABLE");
    System.out.println("8 Android production store scope/CAS/persistence cases passed");
  }
}`;
  writeFileSync(join(output, "ForgetConnections.java"), fixture);
  execFileSync("javac", ["-cp", jar, "-d", output, join(output, "ForgetConnections.java")], {
    stdio: "inherit",
    timeout: 60_000,
  });
  execFileSync(
    "java",
    ["-cp", `${output}${process.platform === "win32" ? ";" : ":"}${jar}`, "ForgetConnections"],
    { stdio: "inherit", timeout: 30_000 },
  );
} else if (process.argv.includes("--ios")) {
  const method = extract(
    "../ios/PreviewConnectionStore.swift",
    "  static func removeManualConnection(",
    "  private static func write(",
  );
  const fixture = `import Foundation
struct PreviewFailure: Error { let code: String; init(_ code: String) { self.code = code } }
enum PreviewConnectionStore {
  static var storage = "[]", failWrite = false, writes = 0
  static func read() throws -> String { storage }
  static func write(_ entries: [[String: Any]]) throws {
    if failWrite { throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE") }
    storage = String(data: try JSONSerialization.data(withJSONObject: entries), encoding: .utf8)!; writes += 1
  }
${method}
}
func record(_ id: String, _ credential: String) -> [String: Any] {
  ["connectionId": id, "label": "App", "credential": credential, "offer": ["serverId": "host"], "nativePreview": ["target": "app"]]
}
func json(_ value: Any) throws -> String { String(data: try JSONSerialization.data(withJSONObject: value), encoding: .utf8)! }
func deny(_ expected: [String: Any], _ code: String) throws {
  let before = PreviewConnectionStore.storage, writes = PreviewConnectionStore.writes
  do { try PreviewConnectionStore.removeManualConnection(expected: json(expected)); fatalError("must deny") }
  catch let error as PreviewFailure { precondition(error.code == code) }
  precondition(PreviewConnectionStore.storage == before && PreviewConnectionStore.writes == writes)
}
let manual = record("manual", "one"), sibling = record("sibling", "two"), account = record("account:app", "derived")
PreviewConnectionStore.storage = try json([manual, sibling, account])
try PreviewConnectionStore.removeManualConnection(expected: json(manual))
let retained = try JSONSerialization.jsonObject(with: Data(PreviewConnectionStore.storage.utf8)) as! [[String: Any]]
precondition(retained.count == 2 && NSDictionary(dictionary: retained[0]).isEqual(to: sibling) && NSDictionary(dictionary: retained[1]).isEqual(to: account))
PreviewConnectionStore.storage = try json([manual, account])
try deny(account, "PREVIEW_ACCESS_DENIED")
try deny(record("absent", "one"), "PREVIEW_ACCESS_DENIED")
try deny(record("manual", "replacement"), "PREVIEW_ACCESS_DENIED")
var changedHost = manual; changedHost["offer"] = ["serverId": "other"]
try deny(changedHost, "PREVIEW_ACCESS_DENIED")
var changedTarget = manual; changedTarget["nativePreview"] = ["target": "other"]
try deny(changedTarget, "PREVIEW_ACCESS_DENIED")
PreviewConnectionStore.storage = try json([manual, manual])
try deny(manual, "PREVIEW_ACCESS_DENIED")
PreviewConnectionStore.storage = try json([manual, sibling]); PreviewConnectionStore.failWrite = true
try deny(manual, "PREVIEW_CREDENTIALS_UNAVAILABLE")
print("8 Swift production store scope/CAS/persistence cases passed")
`;
  if (process.argv.includes("--emit-fixture")) {
    const file = process.argv[process.argv.indexOf("--emit-fixture") + 1];
    if (!file) throw new Error("A Swift fixture output path is required");
    writeFileSync(file, fixture);
    console.log("Swift production-method fixture emitted; not compiled or validated");
  } else {
    if (process.platform !== "darwin")
      throw new Error("Swift store checks require macOS and Xcode");
    writeFileSync(join(output, "main.swift"), fixture);
    execFileSync("xcrun", ["swiftc", join(output, "main.swift"), "-o", join(output, "checks")], {
      stdio: "inherit",
      timeout: 60_000,
    });
    execFileSync(join(output, "checks"), [], { stdio: "inherit", timeout: 30_000 });
  }
} else throw new Error("Choose --android or --ios");
