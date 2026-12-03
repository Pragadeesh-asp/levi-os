#!/usr/bin/env node
/**
 * Prints the fingerprint (supabase/deploy/fingerprint.sql) of the live replica after
 * the repo's 8-file batch, from a disposable local cluster. Run the same SQL on the
 * deployed project: every row must match.
 *
 *   npm run db:fingerprint
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findPgBin, startSandbox } from "./lib/pg-sandbox.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => readFileSync(join(root, ...parts), "utf8");
const sandbox = await startSandbox({ bin: findPgBin(), superuser: "supabase_admin", label: "levi-os-fingerprint" });
try {
  const run = (label, sql, user) => {
    const result = sandbox.psql(sql, { user, extraArgs: ["-A", "-F", "\t"] });
    if (result.status !== 0) throw new Error(`${label} failed: ${result.stderr}`);
    return result.stdout;
  };
  run("bootstrap", read("supabase", "deploy", "rehearsal", "00_supabase_like.sql"), "supabase_admin");
  run("live replica", read("supabase", "deploy", "rehearsal", "10_live_replica_20261129.sql"), "postgres");
  const files = read("supabase", "deploy", "batch.sha256").split(/\r?\n/).map((l) => l.match(/^[0-9A-F]{64}\s+(\S+)$/)?.[1]).filter(Boolean);
  // Migrations added after that batch are applied one by one, in order.
  const later = readdirSync(join(root, "supabase", "migrations")).filter((f) => f.endsWith(".sql") && f > files[files.length - 1]).sort();
  for (const file of [...files, ...later]) run(file, read("supabase", "migrations", file), "postgres");
  console.log(run("fingerprint", read("supabase", "deploy", "fingerprint.sql"), "postgres").trim());
} finally {
  sandbox.stop();
}
