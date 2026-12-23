import { deleteExpiredVolunteerApplications } from "@/lib/server/volunteerApplicationRepository";

/**
 * Deletes volunteer applications older than a month. Vercel calls it once a day (`vercel.json`), at
 * about 3am in Malaysia.
 *
 * It asks for no secret, because a stranger who calls it gains nothing: it reads no input, says
 * nothing about the rows, and deletes only what the next run would delete anyway. A secret nobody
 * had set would stop the deletion instead.
 *
 * ceiling: a run that fails is not tried again until the next day, and shows only in Vercel's logs.
 */
export async function GET(): Promise<Response> {
  await deleteExpiredVolunteerApplications();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
