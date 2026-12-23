/**
 * Shared by the skill mirror gate and the skill frontmatter gate.
 *
 * The three trees hold the same shared skills. `PER_RUNTIME` lists the skills whose bodies are
 * owned by one runtime and deliberately differ, so the mirror gate and the frontmatter gate must
 * not compare their content across trees. Keep this file ASCII-clean.
 */
export const CANONICAL = ".agents/skills";
export const MIRRORS = [".claude/skills", ".github/skills"];
export const PER_RUNTIME = new Set(["midwife"]);
