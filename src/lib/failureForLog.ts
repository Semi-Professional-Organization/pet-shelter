/**
 * pg's own fixed texts for a connection it could not get. They arrive as a plain `Error` with no
 * code, so the text is all that names the cause, and it quotes no value.
 *
 * ceiling: matched exactly. A reworded or new one is logged by name alone; add it here.
 */
const CONNECTION_FAILURES = new Set<unknown>([
  "timeout exceeded when trying to connect",
  "Connection terminated due to connection timeout",
  "Connection terminated unexpectedly",
]);

interface AdapterCause {
  originalCode?: unknown;
  constraint?: { fields?: unknown; index?: unknown };
  column?: unknown;
}

/**
 * What identifies a failure, with nothing the failing query was given: no message (but
 * for the fixed ones above), detail or stack.
 *
 * A Prisma validation error's message renders the whole `data` argument, and a Postgres error's
 * message or detail can print the failing row or the refused value, so logging the error itself
 * would copy an applicant's NRIC, phone and address into host logs
 * (`tasks/decisions/2026-10-13-an-nric-is-not-copied-into-the-audit-log.md`). Its name, codes,
 * model and constraint name or columns say what went wrong without them.
 */
export function describeFailureWithoutValues(err: unknown): Record<string, unknown> {
  if (typeof err !== "object" || err === null) return { name: typeof err };
  const { name, message, code, errorCode, meta, cause: ownCause } = err as {
    name?: unknown;
    message?: unknown;
    code?: unknown;
    errorCode?: unknown;
    meta?: {
      modelName?: unknown;
      target?: unknown;
      driverAdapterError?: { cause?: AdapterCause };
    };
    cause?: AdapterCause;
  };
  // The driver's own account, or an adapter error's that reached here unwrapped.
  const cause = meta?.driverAdapterError?.cause ?? ownCause;
  return {
    name,
    reason: CONNECTION_FAILURES.has(message) ? message : undefined,
    // An initialization error carries its code as `errorCode`.
    code: code ?? errorCode,
    modelName: meta?.modelName,
    sqlState: cause?.originalCode,
    // Names only, never values: which unique an insert broke is what tells an `id` collision
    // (#201) from a reference-code one.
    fields: cause?.constraint?.fields ?? meta?.target,
    constraint: cause?.constraint?.index,
    // The column a deploy ahead of its migration is missing.
    column: cause?.column,
  };
}
