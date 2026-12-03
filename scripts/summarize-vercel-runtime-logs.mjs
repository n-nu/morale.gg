import { readFile } from "node:fs/promises";

import {
  formatVercelRuntimeLogSummary,
  summarizeVercelRuntimeLogs,
} from "./vercel-runtime-log-summary.mjs";

const [logPath] = process.argv.slice(2);
if (!logPath) {
  throw new Error("Usage: node scripts/summarize-vercel-runtime-logs.mjs <jsonl-path>");
}

const jsonLines = await readFile(logPath, "utf8");
console.log(formatVercelRuntimeLogSummary(summarizeVercelRuntimeLogs(jsonLines)));
