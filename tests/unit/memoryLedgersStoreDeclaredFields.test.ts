import { describe, expect, it } from "vitest";
import { senFromRinggit } from "@/lib/domain/money";
import { issueReceiptInMemory } from "@/lib/server/donationLedger";
import { recordDonationPledge } from "@/lib/server/donationPledgeLedger";
import {
  recordSponsorshipPledge,
  settleSponsorship,
  sponsorshipReceiptNumbers,
} from "@/lib/server/sponsorshipLedger";

/**
 * The offline ledgers store the fields a draft declares and nothing else, as the Postgres branches
 * do. TypeScript lets a variable carry extra keys, so a wider object could otherwise put a value no
 * column holds, such as an old form's NRIC, into the record that a caller reads back.
 */

const SMUGGLED = { taxIdOrIc: "not-a-real-number" };
const NOW = new Date("2026-12-23T04:00:00.000Z");

const gift = {
  donorName: "Aina",
  donorEmail: "aina@example.com",
  donorPhone: "012-345 6789",
  tierId: "kibble" as const,
  tierName: "Kibble",
  amountSen: senFromRinggit(30),
  currency: "MYR",
  frequency: "monthly" as const,
  paymentMethod: "duitnow_qr" as const,
  targetPetName: "Tuah",
  notes: "Get well soon",
};
const sponsorship = {
  petId: "pet-001",
  petName: "Milo",
  sponsorName: "Aina",
  sponsorEmail: "aina@example.com",
  sponsorPhone: "012-345 6789",
  userId: "sponsor-1",
  displayOnWall: true,
  tierId: "kibble",
  tierName: "Kibble",
  frequency: "monthly" as const,
  amountSen: senFromRinggit(30),
  paymentMethod: "duitnow_qr" as const,
  pledgeRef: "HFS-PLG-20261223-000001",
  notes: "Get well soon",
};

// `toEqual` on the whole record, so a declared field that is forgotten fails as an extra one does.
describe("an in-memory ledger stores a draft's declared fields only", () => {
  it("for a gift pledge", async () => {
    const draft = { ...gift, pledgeRef: "HFS-GFT-20261223-000001" };

    expect(await recordDonationPledge({ ...draft, ...SMUGGLED }, { now: NOW })).toEqual({
      ...draft,
      id: "mem-gift-000001",
      status: "PENDING_PAYMENT",
      receiptNumber: null,
      createdAt: NOW.toISOString(),
    });
  });

  it("for a sponsorship pledge", async () => {
    expect(await recordSponsorshipPledge({ ...sponsorship, ...SMUGGLED }, { now: NOW })).toEqual({
      ...sponsorship,
      id: "mem-spn-000001",
      status: "PENDING_PAYMENT",
      receiptNumber: null,
      createdAt: NOW.toISOString(),
    });
  });

  it("for a receipt", () => {
    expect(issueReceiptInMemory({ ...gift, ...SMUGGLED }, NOW)).toEqual({
      ...gift,
      id: "mem-don-000001",
      receiptNumber: "HFS-DON-202612-0001",
      sequenceScope: "HFS-DON-202612",
      sequenceValue: 1,
      issuedAt: NOW.toISOString(),
    });
  });
});

describe("sponsorshipReceiptNumbers", () => {
  it("returns, of the numbers asked about, those a sponsorship was issued", async () => {
    const giftReceipt = issueReceiptInMemory(gift, NOW);
    await recordSponsorshipPledge(sponsorship, { now: NOW });
    const settled = await settleSponsorship(sponsorship.pledgeRef, "coordinator@example.com", {
      now: NOW,
    });
    if (settled.status !== "reconciled") throw new Error(`not reconciled: ${settled.status}`);
    const number = settled.donation.receiptNumber;

    expect(await sponsorshipReceiptNumbers([giftReceipt.receiptNumber, number])).toEqual(
      new Set([number])
    );
    expect(await sponsorshipReceiptNumbers([giftReceipt.receiptNumber])).toEqual(new Set());
  });
});
