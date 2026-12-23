"use server";

import { sendVolunteerApplicationAlertEmail } from "@/lib/email";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";
import { checkAddressRateLimit } from "@/lib/security/clientAddress";
import { checkSharedRateLimit } from "@/lib/security/sharedRateLimit";
import {
  createVolunteerApplication,
  deleteExpiredVolunteerApplications,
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
 * outage neither stops an application nor undoes one. Applications older than a month go then too.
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

  // Two jobs, so neither failing stops the other.
  scheduleAfterResponse(() => sendVolunteerApplicationAlertEmail(id));
  scheduleAfterResponse(deleteExpiredVolunteerApplications);
  return { success: true };
}
