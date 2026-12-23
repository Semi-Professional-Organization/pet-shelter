import { inspect } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handlePersistenceError } from "@/lib/persistenceMode";

/**
 * #296: a write `handlePersistenceError` does not rethrow is logged, and the error's own text can
 * quote the row that was refused.
 */
const NRIC = "900101-14-5678";
const PHONE = "+60 12-345 6789";
const ADDRESS = "12 Jalan Contoh, 46000 Petaling Jaya";

const applicant = {
  petName: "Milo",
  applicantName: "Aminah Contoh",
  email: "aminah@example.com",
  phone: PHONE,
  address: ADDRESS,
  identification: NRIC,
};

/**
 * A real refusal, not a hand-written one: the client checks the arguments before it opens a
 * connection, and the harness would fail the test if it tried to.
 */
async function refusedInsert(): Promise<unknown> {
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: "postgresql://nobody@127.0.0.1:1/none" }),
  });
  return client.adoptionApplication
    // @ts-expect-error `housingType` is required, which is what the client refuses.
    .create({ data: applicant })
    .then(
      () => expect.unreachable("the insert should have been refused"),
      (err: unknown) => err
    );
}

describe("handlePersistenceError's log line", () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  /** What a host log would hold: every argument, printed in full. */
  const logged = () =>
    warn.mock.calls
      .flat()
      .map((arg: unknown) => (typeof arg === "string" ? arg : inspect(arg, { depth: null })))
      .join(" ");

  const expectNoApplicantDetails = () => {
    for (const value of Object.values(applicant)) expect(logged()).not.toContain(value);
  };

  it("names a refused insert without the row it refused", async () => {
    const err = await refusedInsert();
    // The premise: Prisma's message really does quote the row.
    for (const value of [NRIC, PHONE, ADDRESS]) expect((err as Error).message).toContain(value);

    handlePersistenceError("Prisma application creation", err, "write");

    expect(warn).toHaveBeenCalledTimes(1);
    expect(logged()).toContain("Prisma application creation");
    expect(logged()).toContain("PrismaClientValidationError");
    expectNoApplicantDetails();
  });

  // Not captured from Postgres: the shape follows the P2002 recorded in
  // src/lib/server/uniqueViolation.ts, with the detail a CHECK or NOT NULL refusal prints.
  it("keeps the codes and model of a database refusal, not the row in its detail", () => {
    const row = Object.values(applicant).join(", ");
    const err = Object.assign(new Error(`Failing row contains (${row}).`), {
      name: "PrismaClientKnownRequestError",
      code: "P2011",
      meta: {
        modelName: "AdoptionApplication",
        driverAdapterError: { cause: { originalCode: "23502", originalMessage: row } },
      },
    });

    handlePersistenceError("Prisma application creation", err, "write");

    expect(logged()).toContain("P2011");
    expect(logged()).toContain("23502");
    expect(logged()).toContain("AdoptionApplication");
    expectNoApplicantDetails();
  });

  // tests/integration/db/failureForLog.postgres.test.ts checks this shape against a real server.
  it("names the column a deploy ahead of its migration is missing", () => {
    const err = Object.assign(new Error("The column `vetClinic` does not exist"), {
      name: "PrismaClientKnownRequestError",
      code: "P2022",
      meta: {
        modelName: "AdoptionApplication",
        driverAdapterError: {
          cause: { originalCode: "42703", kind: "ColumnNotFound", column: "vetClinic" },
        },
      },
    });

    handlePersistenceError("Prisma application creation", err, "write");

    expect(logged()).toContain("vetClinic");
  });

  it("logs neither a bare string nor a plain Error's text", () => {
    handlePersistenceError("Prisma application creation", `refused ${NRIC}`, "write");
    handlePersistenceError("Prisma application creation", new Error(`refused ${NRIC}`), "write");

    expect(warn).toHaveBeenCalledTimes(2);
    expect(logged()).toContain("Error");
    expectNoApplicantDetails();
  });

  it("still says why a connection could not be made", () => {
    const reason = "Connection terminated unexpectedly";
    handlePersistenceError("Prisma application creation", new Error(reason), "write");
    expect(logged()).toContain(reason);
  });
});
