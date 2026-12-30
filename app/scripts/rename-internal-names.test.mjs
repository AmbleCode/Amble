import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { planRenames, renameStorage, renameText } from "./rename-internal-names.mjs";

const ts = createRequire(new URL("../package.json", import.meta.url))("typescript");
const plan = (files) => Object.fromEntries(planRenames(ts, new Map(Object.entries(files))));
const A = "app/packages/server/src/a.ts";

test("renames bindings, types and functions the compiler alone can see", () => {
  assert.deepEqual(
    plan({
      [A]: "export interface PaseoThing {}\nexport function makeLyreThing(): PaseoThing { return {}; }",
      "app/packages/cli/src/b.ts":
        'import { makeLyreThing } from "./paseo/a.js";\nmakeLyreThing();',
    }),
    { PaseoThing: "AmbleThing", makeLyreThing: "makeAmbleThing" },
  );
});

test("keeps every name that can be saved, sent or read as text", () => {
  const kept = [
    "const paseoHome = 1; export const config = { paseoHome };",
    "declare const input: any; const { lyreRoute } = input; lyreRoute();",
    "export const read = (value: any) => value.paseoHome; const paseoHome = 1;",
    'const PASEO_HOME = process.env["PASEO_HOME"];',
    "const paseoId = 1; export const key = `id:${paseoId}:paseoId`;",
    "export class Store { lyreState = 1 } const lyreState = 2;",
    "enum Kind { Paseo } const Paseo = 1;",
    "declare global { const __PASEO_FLAG__: boolean } export const on = __PASEO_FLAG__;",
  ];
  for (const source of kept) assert.deepEqual(plan({ [A]: source }), {}, source);
});

test("keeps names that another package or a script reads", () => {
  const source = "export function startPaseo() {}";
  assert.deepEqual(
    plan({ [A]: source, "app/packages/protocol/src/x.ts": "export const startPaseo = 1;" }),
    {},
  );
  assert.deepEqual(plan({ [A]: source, "scripts/run.mjs": "startPaseo();" }), {});
  assert.deepEqual(
    plan({
      "app/packages/server/package.json": '{"exports":{".":{"source":"./src/exports.ts"}}}',
      "app/packages/server/src/exports.ts": 'export * from "./a.js";',
      [A]: source,
    }),
    {},
  );
});

test("never merges two names", () => {
  assert.deepEqual(plan({ [A]: "const PaseoX = 1; const AmbleX = 2;" }), {});
  assert.deepEqual(plan({ [A]: "const PaseoY = 1; const LyreY = 2;" }), {});
});

test("a second run changes nothing", () => {
  const source = "const makePaseo = () => 1; makePaseo();";
  const once = renameText(source, planRenames(ts, new Map([[A, source]])));
  assert.equal(once, "const makeAmble = () => 1; makeAmble();");
  assert.deepEqual(plan({ [A]: once }), {});
});

test("renames only the storage keys that have a fallback, and routes app storage through it", () => {
  const file = "app/packages/app/src/x.ts";
  const source = [
    'import AsyncStorage from "@react-native-async-storage/async-storage";',
    '"@paseo:app-settings" "@lyre:shared-app-icons:v1" `@paseo:expo-push-token:${id}`',
    '"@paseo:e2e" "@paseo:route-leave-history:v1" "@paseo:settings-unknown"',
  ].join("\n");
  const next = renameStorage(file, source);
  assert.match(next, /from "@\/storage\/legacy-key-storage";/);
  assert.match(next, /"@amble:app-settings" "@amble:shared-app-icons:v1" `@amble:expo-push-token:/);
  assert.match(next, /"@paseo:e2e" "@paseo:route-leave-history:v1" "@paseo:settings-unknown"/);
  assert.equal(renameStorage(file, next), next);
  const fallback = "app/packages/app/src/storage/legacy-key-fallback.ts";
  assert.equal(renameStorage(fallback, source), source);
});
