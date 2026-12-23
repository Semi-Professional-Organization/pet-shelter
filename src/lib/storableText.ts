/**
 * Drops a NUL or half a surrogate pair, which cutting text to a length can leave. PostgreSQL refuses
 * either in jsonb, and the whole row with it.
 */
export const dropUnstorable = (text: string) => text.replace(/[\0\p{Cs}]/gu, "");
