import { z } from "zod";

/**
 * The kinds of help the form offers. Stored as text, so adding one needs no migration. Fostering is
 * not one: it goes through the adoption application.
 */
export const VOLUNTEER_HELP_TYPES = ["shifts", "projects"] as const;
export type VolunteerHelpType = (typeof VOLUNTEER_HELP_TYPES)[number];

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/**
 * Typed text as one line, without NUL, which Postgres refuses, or the marks that turn text round on
 * the screen.
 */
const oneLine = (text: string) =>
  text
    .replace(/\p{Bidi_Control}/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();

const HELP_MESSAGE = "Please choose at least one way to help";
const DAY_MESSAGE = "Please choose the days you could come, from Monday to Sunday";
const PHONE_MESSAGE = "Please enter a phone number we can call, such as 012-345 6789";

/**
 * A volunteer application, as the public form sends it (#263).
 *
 * Availability is weekdays plus the applicant's own words. The shelter has not said when its shifts
 * start or end, so there are no time slots to choose from here.
 */
export const volunteerApplicationSchema = z
  .object({
    name: z
      .string("Please enter your full name")
      .transform(oneLine)
      .pipe(
        z
          .string()
          .min(2, "Please enter your full name")
          .regex(/\p{L}/u, "Please enter your full name")
          .max(100, "Please keep your name to 100 characters or fewer")
      ),
    email: z
      .string("Please enter a valid email address")
      .trim()
      .toLowerCase()
      .max(254, "Please enter a valid email address")
      .email("Please enter a valid email address"),
    // Only the digits are judged. People write the rest in many ways, and a person dials it.
    // ceiling: a digit is 0 to 9, so a number typed in full-width digits is refused, and so are two
    // numbers in one box. The message shows the form to use.
    phone: z
      .string(PHONE_MESSAGE)
      .transform(oneLine)
      .refine((phone) => {
        const digits = phone.replace(/\D/g, "").length;
        return phone.length <= 30 && digits >= 8 && digits <= 15;
      }, PHONE_MESSAGE),
    // Rebuilt from the list, which drops repeats and stores one order.
    helpTypes: z
      .array(z.enum(VOLUNTEER_HELP_TYPES, HELP_MESSAGE), HELP_MESSAGE)
      .min(1, HELP_MESSAGE)
      .transform((chosen) => VOLUNTEER_HELP_TYPES.filter((type) => chosen.includes(type))),
    availableDays: z
      .array(z.enum(WEEKDAYS, DAY_MESSAGE), DAY_MESSAGE)
      .default([])
      .transform((chosen) => WEEKDAYS.filter((day) => chosen.includes(day))),
    notes: z
      .string("Please write your note as text")
      .transform(oneLine)
      .pipe(z.string().max(500, "Please keep your note to 500 characters or fewer"))
      .optional(),
    // Only a real `true`. A missing or merely truthy value is not consent.
    consent: z.literal(true, "We need your consent to keep your details and contact you"),
  })
  .refine(({ helpTypes, availableDays }) => !helpTypes.includes("shifts") || availableDays.length > 0, {
    message: DAY_MESSAGE,
    path: ["availableDays"],
    // By default zod skips this while any other field is wrong, so the form would ask for the days
    // only after everything else was put right.
    when: ({ value }) => {
      const form = value as { helpTypes?: unknown; availableDays?: unknown } | undefined;
      return Array.isArray(form?.helpTypes) && Array.isArray(form?.availableDays);
    },
  });

export type VolunteerApplicationInput = z.input<typeof volunteerApplicationSchema>;

/** An application as it is stored. The database adds the id and `createdAt`. */
export interface NewVolunteerApplication {
  name: string;
  email: string;
  phone: string;
  helpTypes: VolunteerHelpType[];
  availableDays: Weekday[];
  notes: string | null;
  consentedAt: Date;
}

/** An application as the coordinator reads it. The database holds the choices as text. */
export interface VolunteerApplicationRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  helpTypes: string[];
  availableDays: string[];
  notes: string | null;
  createdAt: Date;
  /** From here on the daily clean-up may delete it. */
  expiresAt: Date;
}
