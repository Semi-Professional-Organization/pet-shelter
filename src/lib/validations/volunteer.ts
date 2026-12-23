import { z } from "zod";

/** The kinds of help the form offers. Stored as text, so adding one needs no migration. */
export const VOLUNTEER_HELP_TYPES = ["shifts", "fostering", "csr"] as const;
export type VolunteerHelpType = (typeof VOLUNTEER_HELP_TYPES)[number];

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/**
 * Typed text as one line, so it cannot start a line of its own in the plain-text email. It also
 * drops NUL, which Postgres refuses, and invisible or direction-changing characters.
 *
 * ceiling: a zero-width joiner goes too, so a joined emoji is stored as its separate emoji.
 */
const oneLine = (text: string) =>
  text
    .replace(/[\p{Cf}\p{Cs}]/gu, "")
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
          .max(100, "Please keep your name to 100 characters or fewer")
      ),
    email: z
      .string("Please enter a valid email address")
      .trim()
      .toLowerCase()
      .max(254, "Please enter a valid email address")
      .email("Please enter a valid email address"),
    phone: z
      .string(PHONE_MESSAGE)
      .transform(oneLine)
      .pipe(
        z
          .string()
          .max(30, PHONE_MESSAGE)
          .regex(/^\+?[\d ().-]+$/, PHONE_MESSAGE)
          .refine((phone) => {
            const digits = phone.replace(/\D/g, "").length;
            return digits >= 8 && digits <= 15;
          }, PHONE_MESSAGE)
      ),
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
