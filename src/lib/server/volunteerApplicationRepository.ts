import { prisma } from "@/lib/server/prisma";
import { orNullIfMissing } from "@/lib/persistenceMode";
import type { NewVolunteerApplication, VolunteerApplicationRecord } from "@/lib/validations/volunteer";

/** A month, and never less than one: a calendar month before 31 March would be 28 days. */
const RETENTION_MS = 31 * 24 * 60 * 60 * 1000;

/**
 * Stores an application and returns its id. Throws when Postgres did not confirm the write.
 *
 * There is no in-memory copy, not even with no `DATABASE_URL`: a process that restarts would lose an
 * application the shelter had said it received.
 */
export async function createVolunteerApplication(
  application: NewVolunteerApplication
): Promise<{ id: string }> {
  return prisma.volunteerApplication.create({ data: application, select: { id: true } });
}

/**
 * Every stored application, oldest first. Rejects when the database cannot answer, so that an outage
 * never reads as "nobody applied".
 *
 * One past its `expiresAt` is listed too. That is how the coordinator learns that the daily deletion
 * has stopped, and they can delete it by hand.
 *
 * ceiling: no limit on the number, because a cut would hide real people behind junk. A month of the
 * form's own address budgets would make the page slow long before it broke; add pages then.
 */
export async function listVolunteerApplications(): Promise<VolunteerApplicationRecord[]> {
  const rows = await prisma.volunteerApplication.findMany({
    orderBy: { createdAt: "asc" },
    omit: { consentedAt: true },
  });
  return rows.map((row) => ({ ...row, expiresAt: new Date(row.createdAt.getTime() + RETENTION_MS) }));
}

/** Deletes one application. False when it had already gone. */
export async function deleteVolunteerApplication(id: string): Promise<boolean> {
  const deleted = await orNullIfMissing(() =>
    prisma.volunteerApplication.delete({ where: { id }, select: { id: true } })
  );
  return deleted !== null;
}

/** Deletes every application that arrived more than a month ago, contacted or not. */
export async function deleteExpiredVolunteerApplications(): Promise<void> {
  await prisma.volunteerApplication.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - RETENTION_MS) } },
  });
}
