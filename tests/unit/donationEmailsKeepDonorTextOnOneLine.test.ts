import { describe, expect, it, vi } from "vitest";
import {
  sendDonationPledgeEmail,
  sendDonationReceiptEmail,
  sendSponsorshipWelcomeEmail,
} from "@/lib/email";

/**
 * A newline in a value a supporter typed must not start a line of its own in the plain-text half
 * of a donation email, where it can pose as one of the mail's own fields (issue 311).
 *
 * The cases call the senders directly, past the form's schema: rows stored before the schema
 * normalised a field still reach these mails.
 */

const FORGED = "TOTAL RECEIVED: RM 9,999.00";
/** Every character a mail client may break a line on, not only `\n`. */
const LINE_BREAKS = { LF: 0x0a, CR: 0x0d, NEL: 0x85, LS: 0x2028, PS: 0x2029 };
const ANY_BREAK = new RegExp(
  `[${Object.values(LINE_BREAKS).map((code) => String.fromCharCode(code)).join("")}]`
);

const receipt = {
  receiptNumber: "HFS-DON-202612-0001",
  date: "23 Dec 2026, 10:15 AM",
  donorName: "Aina",
  donorEmail: "aina@example.com",
  donorPhone: "012-345 6789",
  tierId: "kibble" as const,
  tierName: "Kibble",
  amountMYR: 30,
  frequency: "one_time" as const,
  paymentMethod: "duitnow_qr" as const,
  targetPetName: "Tuah",
  notes: "Get well soon",
};
const pledge = {
  pledgeRef: "HFS-GFT-20261223-000001",
  donorName: "Aina",
  donorEmail: "aina@example.com",
  tierName: "Kibble",
  amountMYR: 30,
  frequency: "one_time" as const,
  paymentMethod: "duitnow_qr" as const,
  targetPetName: "Tuah",
  reconciliationNotice: "A coordinator matches your transfer.",
};
const welcome = {
  pledgeRef: "HFS-PLG-20261223-000001",
  petName: "Milo",
  sponsorName: "Aina",
  sponsorEmail: "aina@example.com",
  tierName: "Kibble",
  amountMYR: 30,
  frequency: "one_time" as const,
  paymentMethod: "duitnow_qr" as const,
  reconciliationNotice: "A coordinator matches your transfer.",
};

/** The plain-text half, read off the request the mailer makes. */
async function textOf(send: () => Promise<unknown>): Promise<string> {
  vi.stubEnv("RESEND_API_KEY", "test_key");
  const fetchStub = vi.fn<typeof fetch>(async () => Response.json({ id: "resend-msg-test" }));
  vi.stubGlobal("fetch", fetchStub);
  await send();
  return JSON.parse(String(fetchStub.mock.calls[0][1]?.body)).text;
}

const linesOf = (text: string) => text.split(ANY_BREAK);

type Case = [mail: string, field: string, send: (value?: string) => Promise<unknown>];
const cases: Case[] = [
  ...(["general_gift", "sponsorship"] as const).flatMap((lane) =>
    (["donorName", "donorEmail", "donorPhone", "tierName", "targetPetName", "notes"] as const).map(
      (field): Case => [
        `receipt (${lane})`,
        field,
        (value) =>
          sendDonationReceiptEmail({ ...receipt, [field]: value ?? receipt[field] }, lane),
      ]
    )
  ),
  ...(["donorName", "tierName", "targetPetName"] as const).map(
    (field): Case => [
      "pledge",
      field,
      (value) => sendDonationPledgeEmail({ ...pledge, [field]: value ?? pledge[field] }),
    ]
  ),
  ...(["sponsorName", "tierName", "petName"] as const).map(
    (field): Case => [
      "sponsorship welcome",
      field,
      (value) => sendSponsorshipWelcomeEmail({ ...welcome, [field]: value ?? welcome[field] }),
    ]
  ),
];

describe("a supporter's text stays on the line the mail gave it", () => {
  it.each(cases)("%s: %s", async (_mail, _field, send) => {
    const plain = linesOf(await textOf(() => send()));

    for (const [name, code] of Object.entries(LINE_BREAKS)) {
      const text = await textOf(() => send(`Milo${String.fromCharCode(code)}${FORGED}`));
      const lines = linesOf(text);

      // The value did reach the mail, and added no line to it.
      expect(text, name).toMatch(/Milo TOTAL RECEIVED: RM 9,999\.00/i);
      expect(lines, name).toHaveLength(plain.length);
    }
  });

  it("prints no empty field for a value that holds only invisible characters", async () => {
    const zeroWidthSpace = String.fromCharCode(0x200b);
    const blank = { donorPhone: zeroWidthSpace, targetPetName: zeroWidthSpace, notes: zeroWidthSpace };

    const text = await textOf(() =>
      sendDonationReceiptEmail({ ...receipt, ...blank }, "general_gift")
    );

    expect(text).not.toMatch(/- (Phone|Dedication|Donor Message):/);
  });
});
