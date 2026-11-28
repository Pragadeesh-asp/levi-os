/**
 * A disposable PostgreSQL cluster built from locally installed server binaries.
 *
 * Used when Docker is not available. The cluster lives in a fresh temp folder,
 * listens only on 127.0.0.1 on a free port, uses trust authentication (no
 * password exists to leak), and is stopped and deleted afterwards. It never
 * connects to an installed PostgreSQL service and never reads Supabase
 * credentials.
 *
 * Binaries: LEVI_PG_BIN, else the newest C:\Program Files\PostgreSQL\<n>\bin on
 * Windows, else whatever `initdb` / `pg_ctl` / `psql` resolve to on PATH.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exe = process.platform === "win32" ? ".exe" : "";

export function findPgBin() {
  const fromEnv = process.env.LEVI_PG_BIN;
  if (fromEnv) return existsSync(join(fromEnv, `initdb${exe}`)) ? fromEnv : null;
  if (process.platform === "win32") {
    const base = "C:\\Program Files\\PostgreSQL";
    if (existsSync(base)) {
      const versions = readdirSync(base)
        .filter((name) => /^\d+$/.test(name) && existsSync(join(base, name, "bin", `initdb${exe}`)))
        .sort((a, b) => Number(b) - Number(a));
      if (versions.length) return join(base, versions[0], "bin");
    }
  }
  const probe = spawnSync(`initdb${exe}`, ["--version"], { encoding: "utf8" });
  return probe.status === 0 ? "" : null; // "" = use PATH
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/**
 * Starts a cluster. `superuser` names the bootstrap superuser: "postgres" for the
 * plain test harness, "supabase_admin" for the Supabase-like rehearsal (where
 * `postgres` must be an ordinary role, as it is on a hosted project).
 */
export async function startSandbox({ bin, superuser = "postgres", label = "levi-os-pg" } = {}) {
  const tool = (name) => (bin ? join(bin, `${name}${exe}`) : `${name}${exe}`);
  const dir = mkdtempSync(join(tmpdir(), `${label}-`));
  const data = join(dir, "data");
  const port = await freePort();
  // The server's own libpq calls (dblink in the SQL tests) must reach this cluster,
  // never a default 127.0.0.1:5432 service.
  const env = { ...process.env, PGHOST: "127.0.0.1", PGPORT: String(port), PGUSER: superuser };
  delete env.PGPASSWORD;
  delete env.DATABASE_URL;

  const run = (name, args, options = {}) => {
    const result = spawnSync(tool(name), args, { encoding: "utf8", env, ...options });
    if (result.error) throw result.error;
    return result;
  };

  const init = run("initdb", ["-D", data, "-U", superuser, "-A", "trust", "-E", "UTF8", "--no-locale", "--no-instructions"]);
  if (init.status !== 0) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(`initdb failed:\n${init.stderr}`);
  }
  // stdio must be detached: on Windows the server inherits pg_ctl's handles, and
  // a piped stdout would keep this call waiting until the server exits.
  const start = run("pg_ctl", [
    "-D", data, "-l", join(dir, "server.log"), "-w", "-t", "60",
    // UTC like a hosted Supabase project (and the Docker image): the SQL tests
    // compare `current_date` with dates computed in the profile's zone (UTC).
    "-o", `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off -c timezone=UTC -c log_timezone=UTC`,
    "start",
  ], { stdio: "ignore" });
  if (start.status !== 0) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(`pg_ctl start failed (exit ${start.status}); see the server log`);
  }

  let stopped = false;
  const sandbox = {
    port,
    env,
    tool,
    /** Connection URL with no password (trust auth on loopback only). */
    url: (user = superuser, db = "postgres") => `postgresql://${user}@127.0.0.1:${port}/${db}`,
    /** Runs SQL text through psql, stopping at the first error. */
    psql(sql, { user = superuser, db = "postgres", extraArgs = [] } = {}) {
      return run("psql", ["-X", "-h", "127.0.0.1", "-p", String(port), "-U", user, "-d", db,
        "-v", "ON_ERROR_STOP=1", "-q", "-t", ...extraArgs, "-f", "-"], { input: sql });
    },
    stop() {
      if (stopped) return;
      stopped = true;
      run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"], { stdio: "ignore" });
      rmSync(dir, { recursive: true, force: true });
    },
  };
  return sandbox;
}
