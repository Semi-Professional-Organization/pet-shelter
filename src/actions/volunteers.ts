"use server";

import { revalidatePath } from "next/cache";

import { recordAuditLog } from "@/lib/domain/auditLog";
import { sendVolunteerApplicationAlertEmail } from "@/lib/email";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";
import { checkAddressRateLimit } from "@/lib/security/clientAddress";
import { requirePermission } from "@/lib/security/dal";
import { isAuthorizationError, PERMISSIONS } from "@/lib/security/rbac";
import { checkSharedRateLimit } from "@/lib/security/sharedRateLimit";
import {
  createVolunteerApplication,
  deleteVolunteerApplication,
} from "@/lib/server/volunteerApplicationRepository";
import { volunteerApplicationSchema, type VolunteerApplicationInput } from "@/lib/validations/volunteer";

type VolunteerApplicationResult = { success: true } | { success: false; error: string };

const RATE_WINDOW_MS = 10 * 60 * 1000;

function rateLimitRefusal(
  limit: { retryAfterSeconds: number } | { unavailable: true }
): VolunteerApplicationResult {
  return {
    success: false,
    error:
      "unavailable" in limit
        ? "Volunteer applications are temporarily unavailable. Nothing was submitted; please try again in a few minutes."
        : `Too many applications. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
  };
}

/**
 * Stores a volunteer application from the public form and tells the shelter's staff inbox (#263).
 *
 * `success: true` means Postgres confirmed the row. The email goes out after the answer, so a mail
 * outage neither stops an application nor undoes one.
 *
 * ceiling: every stored application sends one email, and no budget covers a day. One address that
 * keeps changing its email can send 120 an hour, which can fill the inbox and spend the mail
 * provider's daily limit, as the adoption form's budgets also allow. Send one "applications are
 * waiting" alert per window, as `alertSuperAdmins` does, if that ever happens.
 *
 * ceiling: a repeat is stored again, for example after an answer that was lost on the way. The email
 * budget bounds it, and the coordinator sees the same person twice rather than not at all.
 *
 * ceiling: a failed email is not sent again, and the application is deleted after a month whether
 * anybody read it or not.
 */
export async function submitVolunteerApplicationAction(
  input: VolunteerApplicationInput
): Promise<VolunteerApplicationResult> {
  const parsed = volunteerApplicationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Please check your details and try again.",
    };
  }
  const { name, email, phone, helpTypes, availableDays, notes } = parsed.data;

  // Two separate budgets, the same size as the adoption form's. The address is not chosen by the
  // caller, so it is the one that bounds them.
  const addressLimit = await checkAddressRateLimit("volunteer", 20, RATE_WINDOW_MS, { shared: true });
  if (addressLimit.limited) return rateLimitRefusal(addressLimit);
  const emailLimit = await checkSharedRateLimit(`volunteer:email:${email}`, 10, RATE_WINDOW_MS);
  if (!emailLimit.success) return rateLimitRefusal(emailLimit);

  let id: string;
  try {
    ({ id } = await createVolunteerApplication({
      name,
      email,
      phone,
      helpTypes,
      availableDays,
      notes: notes || null,
      consentedAt: new Date(),
    }));
  } catch (err) {
    console.error("[volunteers] An application could not be stored:", describeFailureWithoutValues(err));
    // A connection lost after the commit lands here too, so this does not claim nothing was saved.
    return {
      success: false,
      error:
        "We could not confirm that your application was saved. Please try again in a few minutes, or contact the shelter.",
    };
  }

  scheduleAfterResponse(() => sendVolunteerApplicationAlertEmail(id));
  return { success: true };
}

/**
 * Deletes one volunteer application for good (#264).
 *
 * REVIEW_APPLICATIONS, not DELETE_APPLICATIONS: the coordinator answers the people who ask for their
 * details to be removed. The audit entry holds the id and nothing the applicant typed.
 */
export async function deleteVolunteerApplicationAction(id: string): Promise<VolunteerApplicationResult> {
  try {
    const session = await requirePermission(PERMISSIONS.REVIEW_APPLICATIONS);
    // The id comes from the browser, whatever its type here says.
    if (typeof id !== "string" || id === "") {
      return { success: false, error: "This application could not be deleted. Reload the page and try again." };
    }

    const deleted = await deleteVolunteerApplication(id);
    revalidatePath("/admin/volunteers");
    if (!deleted) return { success: false, error: "This application has already been deleted." };

    recordAuditLog({
      actorId: session.id,
      actorEmail: session.email,
      actorRole: session.role,
      action: "VOLUNTEER_APPLICATION_DELETED",
      entity: "VolunteerApplication",
      entityId: id,
    });
    return { success: true };
  } catch (err) {
    if (isAuthorizationError(err)) return { success: false, error: err.message };
    console.error("[volunteers] An application could not be deleted:", describeFailureWithoutValues(err));
    return {
      success: false,
      error: "We could not confirm that this application was deleted. Try again in a few minutes.",
    };
  }
}
