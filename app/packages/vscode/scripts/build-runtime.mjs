import { build } from "esbuild";
import { join } from "node:path";

/** Source-owned public adapters plus the SDK's coherent compiled package exports. */
export async function buildExtensionRuntime(root, packages) {
  const firstParty = {
    "@getpaseo/client": join(packages, "client/src/index.ts"),
    "@getpaseo/client/owner-routing": join(packages, "client/src/owner-routing/index.ts"),
    "@getpaseo/server/local-client": join(
      packages,
      "server/src/features/pairing/local-client-connection/index.ts",
    ),
  };
  return build({
    absWorkingDir: root,
    entryPoints: ["src/extension.ts"],
    outfile: "dist/extension.cjs",
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["vscode"],
    sourcemap: false,
    metafile: true,
    legalComments: "inline",
    plugins: [
      {
        name: "amble-checkout-public-entries",
        setup(builder) {
          builder.onResolve({ filter: /^@getpaseo\// }, (args) => {
            if (firstParty[args.path]) return { path: firstParty[args.path] };
            // Normal resolution enforces each SDK package's public exports and
            // retains validators published atomically with its compiled schemas.
            if (/^@getpaseo\/(?:protocol|relay)(?:\/|$)/u.test(args.path)) return;
            throw new Error(`Unsupported first-party import: ${args.path}`);
          });
        },
      },
    ],
  });
}
