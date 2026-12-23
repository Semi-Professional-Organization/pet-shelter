import { ZodError } from "zod";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { isAuthorizationError } from "@/lib/security/rbac";

/**
 * What a failed Server Action may tell the browser: a guard's refusal, or the first problem with the
 * input. Anything else can quote the query it came from, so it is logged by its codes and answered
 * with `fallback`.
 */
export function actionFailureMessage(err: unknown, fallback: string): string {
  if (isAuthorizationError(err)) return err.message;
  // A ZodError's own message is its serialised issues.
  if (err instanceof ZodError) return err.issues[0]?.message ?? fallback;

  console.error("[action]", fallback, describeFailureWithoutValues(err));
  return fallback;
}
