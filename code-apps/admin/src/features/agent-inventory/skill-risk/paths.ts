/** Path helpers shared by the scanner, the AI review and the file viewer. */

/** Normalised package path: forward slashes, no leading "./". */
export function normSkillPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * True only for the package's ROOT SKILL.md, which duplicates the skill's `content` and is scanned as
 * SKILL.md. A nested file such as references/SKILL.md is a separate file and must be scanned too.
 */
export function isRootSkillMd(path: string): boolean {
  return normSkillPath(path).toLowerCase() === 'skill.md';
}
