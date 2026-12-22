/**
 * What identifies a failure, with nothing the failing query was given: no message, detail or stack.
 *
 * A Prisma validation error's message renders the whole `data` argument, and a Postgres error's
 * message or detail can print the failing row or the refused value, so logging the error itself
 * would copy an applicant's NRIC, phone and address into host logs
 * (`tasks/decisions/2026-10-13-an-nric-is-not-copied-into-the-audit-log.md`). Its name, codes,
 * model and constraint name or columns say what went wrong without them.
 */
export function describeFailureWithoutValues(err: unknown): Record<string, unknown> {
  if (typeof err !== "object" || err === null) return { name: typeof err };
  const { name, code, errorCode, meta } = err as {
    name?: unknown;
    code?: unknown;
    errorCode?: unknown;
    meta?: {
      modelName?: unknown;
      target?: unknown;
      driverAdapterError?: {
        cause?: { originalCode?: unknown; constraint?: { fields?: unknown; index?: unknown } };
      };
    };
  };
  const cause = meta?.driverAdapterError?.cause;
  return {
    name,
    // An initialization error carries its code as `errorCode`.
    code: code ?? errorCode,
    modelName: meta?.modelName,
    sqlState: cause?.originalCode,
    // Names only, never values: which unique an insert broke is what tells an `id` collision
    // (#201) from a reference-code one.
    fields: cause?.constraint?.fields ?? meta?.target,
    constraint: cause?.constraint?.index,
  };
}
