import { execFileSync } from "node:child_process";

const [base, head, option] = process.argv.slice(2);
if (!base || !head || (option && option !== "--allow-missing")) {
  throw new Error("Usage: node check-migration-immutability.mjs <base> <head> [--allow-missing]");
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function blob(ref, path) {
  try {
    return git("rev-parse", "--verify", `${ref}:${path}`).trim();
  } catch {
    return null;
  }
}

const restoration = {
  path: "prisma/migrations/20261201120000_game_version_foundation/migration.sql",
  before: "d43f3c64d20b5b30060a11ca9d2ba5f95e49a94f",
  after: "55293a28f45556fc14cee95f99aa01248f255a3f",
};

const changed = git("diff", "--name-only", "--no-renames", "-z", base, head, "--", "prisma/migrations")
  .split("\0")
  .filter(Boolean);
const violations = [];

for (const path of changed) {
  const parts = path.split("/");
  if (parts.length < 4) continue;
  const previous = blob(base, path);
  const current = blob(head, path);
  if (option === "--allow-missing" && !current) continue;

  const existingDirectory = blob(base, parts.slice(0, 3).join("/"));
  if (!previous && !existingDirectory) continue;
  if (path === restoration.path && previous === restoration.before && current === restoration.after) continue;
  violations.push(path);
}

if (violations.length) {
  console.error("Previously committed migration directories are immutable; add a forward migration instead:");
  for (const path of violations) console.error(`  ${path}`);
  process.exitCode = 1;
} else {
  console.log("Migration immutability check passed.");
}
