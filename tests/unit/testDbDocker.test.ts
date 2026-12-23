import { describe, expect, it, vi } from "vitest";
import { runDatabaseTier, urlForPublishedPort } from "../../scripts/test-db-docker.mjs";
import { isLocalDatabaseUrl } from "../../prisma/env";
import { readRepoFile } from "../support/sourceTree";

/**
 * `npm run test:db:docker` (#142), with the commands faked: what each step is told to connect to,
 * and that the container is removed however the run ends. `prisma db push` and the seed have no
 * undo, so the target is what matters most here.
 */

const PRODUCTION = "postgresql://owner:secret@ep-production.neon.tech/neondb";
type Step = "up" | "port" | "push" | "seed" | "tests" | "down";

function stepOf(command: string[]): Step {
  const text = command.join(" ");
  if (command[0] === "docker") return (["up", "port", "down"] as const).find((verb) => command.includes(verb))!;
  if (text.includes("db push")) return "push";
  return text.includes("prisma/seed.ts") ? "seed" : "tests";
}

async function runWith({ exit = {}, published = "127.0.0.1:55123\n" }: { exit?: Partial<Record<Step, number>>; published?: string } = {}) {
  const calls: { step: Step; command: string[]; env: Record<string, string | undefined> }[] = [];
  const run = vi.fn(async (command: string[], options: { env: Record<string, string | undefined> }) => {
    const step = stepOf(command);
    calls.push({ step, command, env: options.env });
    return { status: exit[step] ?? 0, stdout: step === "port" ? published : "" };
  });
  const outcome = runDatabaseTier({
    run,
    project: "probe",
    env: { DATABASE_URL: PRODUCTION, ALLOW_REMOTE_DB: "true", ALLOW_REMOTE_DB_TESTS: "true", ALLOW_REMOTE_SEED: "true" },
    vitestArgs: ["pets"],
    log: () => {},
  });
  const status = await outcome.catch((error: Error) => error);
  return { status, calls, steps: calls.map(({ step }) => step) };
}

describe("the throwaway database run", () => {
  it("starts, applies the schema, seeds, tests and removes, in that order", async () => {
    const { status, steps, calls } = await runWith();

    expect(status).toBe(0);
    expect(steps).toEqual(["up", "port", "push", "seed", "tests", "down"]);
    expect(calls[4].command.slice(-4)).toEqual(["run", "--project", "integration-db", "pets"]);
  });

  it("points every step at its own container, whatever the shell says", async () => {
    const { calls } = await runWith();
    const touching = calls.filter(({ step }) => ["push", "seed", "tests"].includes(step));

    expect(touching).toHaveLength(3);
    for (const { env } of touching) {
      expect(env.DATABASE_URL).toBe("postgresql://postgres:postgrespassword@127.0.0.1:55123/pet_shelter?schema=public");
      expect(isLocalDatabaseUrl(env.DATABASE_URL!)).toBe(true);
      // Blank and not absent: `.env.local` fills in a variable that is absent.
      expect([env.ALLOW_REMOTE_DB, env.ALLOW_REMOTE_DB_TESTS, env.ALLOW_REMOTE_SEED]).toEqual(["", "", ""]);
    }
  });

  it.each([
    ["the container does not start", "up", ["up", "down"]],
    ["the schema is refused", "push", ["up", "port", "push", "down"]],
    ["the seed fails", "seed", ["up", "port", "push", "seed", "down"]],
    ["a test fails", "tests", ["up", "port", "push", "seed", "tests", "down"]],
  ] as const)("stops, removes the container and reports the failure when %s", async (_what, step, expected) => {
    const { status, steps } = await runWith({ exit: { [step]: 7 } });

    expect(status).toBe(7);
    expect(steps).toEqual(expected);
  });

  it.each([["0.0.0.0:55123"], ["db.example:5432"], [""]])("connects to nothing when Docker publishes %j", async (published) => {
    const { status, steps } = await runWith({ published });

    expect(status).toBeInstanceOf(Error);
    expect(steps).toEqual(["up", "port", "down"]);
    expect(() => urlForPublishedPort(published)).toThrow(/127\.0\.0\.1/);
  });

  it("fails when the container could not be removed, and keeps the tests' own code when both fail", async () => {
    expect((await runWith({ exit: { down: 3 } })).status).toBe(3);
    expect((await runWith({ exit: { down: 3, tests: 1 } })).status).toBe(1);
  });
});

describe("docker-compose.test.yml", () => {
  const compose = readRepoFile("docker-compose.test.yml");

  it("runs the image that CI's database job runs", () => {
    const databaseJob = readRepoFile(".github/workflows/ci.yml").split(/^ {2}database:/m)[1];
    const image = /^\s+image: (postgres:\S+)/m;

    expect(image.exec(compose)?.[1]).toBeDefined();
    expect(image.exec(compose)?.[1]).toBe(image.exec(databaseJob)?.[1]);
  });

  it("publishes on this machine only, and keeps its data in memory", () => {
    expect(compose).toContain('ports: ["127.0.0.1::5432"]');
    expect(compose).toContain('tmpfs: ["/var/lib/postgresql/data"]');
    expect(compose).not.toMatch(/^\s*volumes:/m);
  });
});
