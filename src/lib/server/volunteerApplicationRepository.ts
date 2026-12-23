import { prisma } from "@/lib/server/prisma";
import type { NewVolunteerApplication } from "@/lib/validations/volunteer";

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
 * Deletes every application that arrived more than a month ago, contacted or not.
 *
 * ceiling: nothing runs this on a timer, so while nobody applies an old application waits for the next
 * one. Add a daily scheduled job if that ever has to be exact.
 */
export async function deleteExpiredVolunteerApplications(): Promise<void> {
  await prisma.volunteerApplication.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - RETENTION_MS) } },
  });
}
