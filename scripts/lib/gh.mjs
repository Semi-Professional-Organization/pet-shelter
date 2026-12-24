/**
 * `gh` and `git` for the issue scripts (`issue-groups.mjs`, `issue-fields.mjs`,
 * `check-pr-issues.mjs`, which reads `HTTP 404` from the message): one way to run a command, wait out a rate limit, and read a GraphQL answer that carries data beside errors.
 */

import { execFileSync } from "node:child_process";

const RETRIES = 3;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Who may apply: write or more. Below it GitHub drops a new issue's labels and refuses new labels. */
export const canApply = (permission) => ["WRITE", "MAINTAIN", "ADMIN"].includes(permission);

/** The three calls, reporting waits under the calling script's name. */
export function ghClient(name) {
  /**
   * Runs a command, piping stderr so a failure is reported once, in gh's own words. A rate-limit answer
   * is waited out and retried.
   * ceiling: gh hides the Retry-After header, so the wait is a fixed 60s, 120s, 180s.
   */
  function run(command, args, input) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return execFileSync(command, args, { encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim();
      } catch (error) {
        const said = String(error?.stderr ?? "").trim() || String(error?.message ?? error).split("\n").pop();
        if (/rate limit|abuse detection/i.test(said) && attempt <= RETRIES) {
          process.stderr.write(`${name}: GitHub asked to slow down; waiting ${60 * attempt}s\n`);
          sleep(60_000 * attempt);
          continue;
        }
        const failure = new Error(`${command} ${args.slice(0, 2).join(" ")} failed\n${said}`);
        failure.stdout = error?.stdout;
        throw failure;
      }
    }
  }

  /** GraphQL through gh. gh exits non-zero when any error comes back, even beside data; keep both. */
  function graphql(query, variables) {
    const args = ["api", "graphql", "-f", `query=${query}`];
    for (const [key, value] of Object.entries(variables)) {
      if (value === null || value === undefined) continue;
      if (Array.isArray(value)) for (const item of value) args.push("-f", `${key}[]=${item}`);
      else args.push(typeof value === "number" ? "-F" : "-f", `${key}=${value}`);
    }
    try {
      return JSON.parse(run("gh", args));
    } catch (error) {
      const body = String(error.stdout ?? "").trim();
      const answer = body.startsWith("{") ? JSON.parse(body) : {};
      // A refused request (a bad token, a rate limit) answers { message } and neither of these.
      if (answer.data || answer.errors) return answer;
      throw error;
    }
  }

  const rest = (method, path, body) =>
    JSON.parse(run("gh", ["api", "-X", method, path, ...(body ? ["--input", "-"] : [])], body ? JSON.stringify(body) : undefined) || "null");

  return { run, graphql, rest };
}
