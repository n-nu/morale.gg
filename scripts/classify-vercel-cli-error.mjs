import { readFile } from "node:fs/promises";

import { formatVercelCliFailure } from "./vercel-runtime-log-summary.mjs";

const [errorPath] = process.argv.slice(2);
if (!errorPath) {
  throw new Error("Usage: node scripts/classify-vercel-cli-error.mjs <stderr-path>");
}

console.log(formatVercelCliFailure(await readFile(errorPath, "utf8")));
