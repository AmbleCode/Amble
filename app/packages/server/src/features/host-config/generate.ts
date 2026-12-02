import path from "node:path";
import { fileURLToPath } from "node:url";

import { writePublishedSchema } from "./schema.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../../../../..");

process.stdout.write(`Wrote ${writePublishedSchema(repoRoot)}\n`);
