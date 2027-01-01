import { deleteExpiredAccessRequests } from "@/lib/server/memberStore";

/**
 * Deletes staff access requests that lapsed or were declined more than 31 days ago. Vercel calls it
 * once a day (`vercel.json`), between 3 and 4am in Malaysia.
 *
 * Separate from the volunteer deletion beside it, so that one failing does not stop the other. It
 * asks for no secret for the same reason: it reads no input, says nothing about the rows, and
 * deletes only what the next run would delete anyway.
 *
 * ceiling: a run that fails is not tried again until the next day, and shows only in Vercel's logs.
 */
export async function GET(): Promise<Response> {
  await deleteExpiredAccessRequests();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
