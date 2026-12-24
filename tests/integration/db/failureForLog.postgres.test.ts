import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { inspect } from "node:util";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { requireDatabaseUrl, assertDatabaseReachable } from "./support/database";

/**
 * What the server log keeps of a refused write (#296), against errors a real server raises. The
 * unit tests build theirs by hand, so this is where the shape they assume is observed.
 *
 * Each refusal is provoked by changing the table inside the transaction that then writes to it.
 * The refusal rolls the change back with it.
 */
const applicant = {
  petName: "Probe Pet",
  applicantName: "Probe Applicant",
  email: "probe.failure@example.test",
  phone: "+60 12-345 6789",
  address: "12 Jalan Contoh",
  identification: "900101-14-5678",
  vetClinic: "Probe Clinic",
  housingType: "landed",
};

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
});

afterAll(async () => {
  await disconnectPrisma();
});

async function describeRefusedInsert(alter: (tx: Pick<typeof prisma, "$executeRaw">) => Promise<unknown>) {
  const err = await prisma
    .$transaction(async (tx) => {
      await alter(tx);
      await tx.adoptionApplication.create({ data: applicant });
    })
    .then(
      () => expect.unreachable("the insert should have been refused"),
      (caught: unknown) => caught
    );
  const described = describeFailureWithoutValues(err);
  for (const value of Object.values(applicant)) {
    expect(inspect(described, { depth: null })).not.toContain(value);
  }
  return described;
}

describe("describeFailureWithoutValues reads the error PostgreSQL really raises", () => {
  it("names the missing column when the code is ahead of the database", async () => {
    const described = await describeRefusedInsert(
      (tx) => tx.$executeRaw`ALTER TABLE "adoption_applications" DROP COLUMN "vetClinic"`
    );

    expect(described).toMatchObject({
      code: "P2022",
      modelName: "AdoptionApplication",
      sqlState: "42703",
      column: expect.stringContaining("vetClinic"),
    });
  });

  it("keeps the SQL state of a row a CHECK refuses, whose detail prints the row", async () => {
    const described = await describeRefusedInsert(
      (tx) =>
        tx.$executeRaw`ALTER TABLE "adoption_applications" ADD CONSTRAINT "probe_check" CHECK ("identification" IS NULL) NOT VALID`
    );

    expect(described).toMatchObject({ sqlState: "23514" });
  });
});
