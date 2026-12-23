import { after } from "next/server";
import { describeFailureWithoutValues } from "@/lib/failureForLog";

/**
 * Runs work after the HTTP response has been sent.
 *
 * The pattern already used elsewhere in this codebase — `sendEmail(...).catch(...)`
 * as a floating promise — is not actually safe on a serverless platform: the
 * function instance can be frozen the moment the response is returned, dropping
 * anything still in flight. Next's `after()` (stable since 15.1) hands the
 * promise to the platform's `waitUntil`, which keeps the invocation alive until
 * it settles.
 *
 * Falls back to a floating promise when called outside a request scope, so that
 * unit tests and scripts can exercise the same code paths.
 *
 * @param job Names the work in the log line when it fails. The error's own text is left out,
 *            because it can quote a query, so nothing else there says which work it was.
 */
export function scheduleAfterResponse(work: () => Promise<unknown>, job = "work"): void {
  // ceiling: lifecycle ownership is not durable delivery. Use a transactional
  // outbox if work must survive max-duration expiry or process loss and be retried.
  const guarded = () =>
    Promise.resolve()
      .then(work)
      .catch((err) => {
        console.error(`[Deferred Work] ${job} failed after response:`, describeFailureWithoutValues(err));
      });

  try {
    after(guarded);
  } catch {
    // No request context (tests, scripts, build-time). Run it inline instead.
    void guarded();
  }
}
