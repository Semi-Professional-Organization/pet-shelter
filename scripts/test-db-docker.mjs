#!/usr/bin/env node
/**
 * `npm run test:db:docker [-- <vitest arguments>]`: the database test tier against a Postgres that
 * exists only for this run (#142). Starts the container in docker-compose.test.yml, applies the
 * schema and the seed, runs `tests/integration/db/`, and removes the container, also after a failure
 * or Ctrl+C. Exits with the code of the first step that failed.
 *
 * The target is never read from anywhere: the connection string is built from the port Docker
 * published on 127.0.0.1, and handed to every step. `prisma/env.ts` loads `.env.local`, which names
 * production on the owner's machine, but dotenv does not replace a variable that is already set, so
 * the switches that would allow a remote target are set to blank as well.
 *
 * ceiling: a run that is killed outright cannot remove its container. It is named
 * `pet-shelter-test-db-<pid>-postgres-1`; `docker rm -f` removes it.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { invokedAs } from "./lib/invokedAs.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);

/** The connection string for what `docker compose port` printed. Refuses any address but 127.0.0.1. */
export function urlForPublishedPort(printed) {
  const port = /^127\.0\.0\.1:(\d+)$/.exec(printed.trim())?.[1];
  if (!port) throw new Error(`Expected Docker to publish the database on 127.0.0.1, got "${printed.trim()}".`);
  return `postgresql://postgres:postgrespassword@127.0.0.1:${port}/pet_shelter?schema=public`;
}

/** A package's command, run with this Node and no shell, so that arguments and Ctrl+C reach it intact. */
function tool(name, ...args) {
  const manifest = require.resolve(`${name}/package.json`);
  const { bin } = require(manifest);
  return [process.execPath, join(dirname(manifest), typeof bin === "string" ? bin : bin[name]), ...args];
}

/**
 * The whole run. `run(command, options)` resolves to `{ status, stdout }`; the tests pass a fake.
 * @param {{
 *   run: (command: string[], options: { env: Record<string, string | undefined>, capture?: boolean }) => Promise<{ status: number, stdout: string }>,
 *   project: string,
 *   env: Record<string, string | undefined>,
 *   vitestArgs?: string[],
 *   log?: (line: string) => void,
 * }} input
 * @returns {Promise<number>} the exit code
 */
export async function runDatabaseTier({ run, project, env, vitestArgs = [], log = console.log }) {
  const compose = (...args) => ["docker", "compose", "-p", project, "-f", join(ROOT, "docker-compose.test.yml"), ...args];
  const step = async (label, command, stepEnv = env) => {
    log(`\n[test:db:docker] ${label}`);
    const { status } = await run(command, { env: stepEnv });
    if (status !== 0) log(`[test:db:docker] FAILED: ${label} (exit ${status})`);
    return status;
  };

  let status;
  try {
    status = await step("Starting Postgres 17", compose("up", "--detach", "--wait"));
    if (status === 0) {
      const { stdout } = await run(compose("port", "postgres", "5432"), { env, capture: true });
      const databaseEnv = {
        ...env,
        DATABASE_URL: urlForPublishedPort(stdout),
        ALLOW_REMOTE_DB: "",
        ALLOW_REMOTE_DB_TESTS: "",
        ALLOW_REMOTE_SEED: "",
      };
      status =
        (await step("Applying the schema", tool("prisma", "db", "push"), databaseEnv)) ||
        (await step("Seeding", tool("tsx", "prisma/seed.ts"), databaseEnv)) ||
        (await step(
          "Running tests/integration/db",
          tool("vitest", "run", "--project", "integration-db", ...vitestArgs),
          databaseEnv
        ));
    }
  } finally {
    const removed = await step("Removing the database", compose("down", "--volumes", "--timeout", "0"));
    // A container left behind is a failure of its own, but must not hide the tests' exit code.
    status ||= removed;
  }
  return status;
}

/** Runs one command to its end. A command that could not start, or was stopped by a signal, is 2. */
function runCommand([command, ...args], { env, capture = false }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, env, stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"] });
    let stdout = "";
    child.stdout?.on("data", (chunk) => (stdout += chunk));
    child.on("error", (error) => {
      console.error(`Could not run ${command}: ${error.message}`);
      resolve({ status: 2, stdout });
    });
    child.on("close", (code) => resolve({ status: code ?? 2, stdout }));
  });
}

if (invokedAs("scripts/test-db-docker.mjs")) {
  // Ctrl+C reaches the running step as well, which ends it; staying alive here is what lets the
  // clean-up run.
  let stopped = false;
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => (stopped = true));
  process.exitCode = await runDatabaseTier({
    run: async (command, options) => (stopped && !command.includes("down") ? { status: 130, stdout: "" } : runCommand(command, options)),
    project: `pet-shelter-test-db-${process.pid}`,
    env: process.env,
    vitestArgs: process.argv.slice(2),
  });
}
