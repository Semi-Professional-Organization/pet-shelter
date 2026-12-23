import { prisma } from "@/lib/server/prisma";
import type { NewVolunteerApplication } from "@/lib/validations/volunteer";

/**
 * Stores an application and returns its id. Throws when Postgres did not confirm the write.
 *
 * There is no in-memory copy, not even with no `DATABASE_URL`: a process that restarts would lose an
 * application the shelter had said it received
 * (`tasks/decisions/2026-12-23-volunteer-applications-are-stored-or-refused.md`).
 */
export async function createVolunteerApplication(
  application: NewVolunteerApplication
): Promise<{ id: string }> {
  return prisma.volunteerApplication.create({ data: application, select: { id: true } });
}
