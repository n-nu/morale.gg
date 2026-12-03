import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const checker = fileURLToPath(new URL("./check-migration-immutability.mjs", import.meta.url));

test("committed migration files and directories are immutable", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "migration-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: "pipe" }).trim();
  const write = (path, contents) => {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
  };
  const check = (base, head, ...options) => spawnSync(process.execPath, [checker, base, head, ...options], { cwd: dir });
  const commit = (message) => {
    git("add", "-A");
    git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", message);
    return git("rev-parse", "HEAD");
  };

  git("init", "-q");
  write("prisma/migrations/20260101000000_original/migration.sql", "SELECT 1;\n");
  const base = commit("base");
  write("prisma/migrations/20260102000000_new/migration.sql", "SELECT 2;\n");
  const added = commit("new migration");
  assert.equal(check(base, added).status, 0);

  write("prisma/migrations/20260101000000_original/migration.sql", "SELECT 3;\n");
  const modified = commit("modified migration");
  assert.equal(check(base, modified).status, 1);
  assert.equal(check(base, modified, "--allow-missing").status, 1);

  git("switch", "--detach", base);
  write("prisma/migrations/20260101000000_original/extra.sql", "SELECT 4;\n");
  const extra = commit("added file to old migration");
  assert.equal(check(base, extra).status, 1);

  git("switch", "--detach", base);
  rmSync(join(dir, "prisma/migrations/20260101000000_original/migration.sql"));
  const deleted = commit("deleted migration");
  assert.equal(check(base, deleted).status, 1);
  assert.equal(check(base, deleted, "--allow-missing").status, 0);
});

test("only the exact reviewed historical restoration is accepted", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "migration-restoration-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: "pipe" }).trim();
  const readBlob = (hash) => execFileSync("git", ["cat-file", "blob", hash], { cwd: dirname(checker) });
  const path = "prisma/migrations/20261201120000_game_version_foundation/migration.sql";
  const target = join(dir, path);
  const commit = () => {
    git("add", "-A");
    git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "test");
    return git("rev-parse", "HEAD");
  };
  const check = (base, head) => spawnSync(process.execPath, [checker, base, head], { cwd: dir }).status;

  git("init", "-q");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readBlob("d43f3c64d20b5b30060a11ca9d2ba5f95e49a94f"));
  const base = commit();
  writeFileSync(target, readBlob("55293a28f45556fc14cee95f99aa01248f255a3f"));
  const restored = commit();
  assert.equal(check(base, restored), 0);

  writeFileSync(target, "SELECT 1;\n");
  const modified = commit();
  assert.equal(check(base, modified), 1);
  assert.equal(check(restored, base), 1);
});
