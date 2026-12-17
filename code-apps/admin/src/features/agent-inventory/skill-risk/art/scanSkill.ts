// Runs Agent Review Tool's deterministic scanner (scanSkillResource) over one
// skill from the Agent Details `cat_skills` JSON: SKILL.md plus every text file
// in its package. Binary files are skipped, as in ART.

import type { GroundedSkillFinding, SkillBundleResource } from './contracts';
import { scanSkillResource } from './resourceScanners';
import { isRootSkillMd, normSkillPath } from '../paths';
import type { Skill } from '../types';

const LANGUAGE_BY_EXTENSION: Record<string, SkillBundleResource['language']> = {
  py: 'python',
  html: 'html',
  htm: 'html',
  md: 'markdown',
  markdown: 'markdown',
  txt: 'text',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
};

function toResource(path: string, content: string, binary: boolean): SkillBundleResource {
  const normalizedPath = normSkillPath(path);
  const extension = (normalizedPath.split('.').pop() ?? '').toLowerCase();
  const language = LANGUAGE_BY_EXTENSION[extension] ?? 'other';
  return {
    id: normalizedPath,
    componentIdUnique: normalizedPath,
    originalPath: normalizedPath,
    normalizedPath,
    extension,
    kind: language === 'python' ? 'script' : language === 'markdown' || language === 'text' ? 'reference' : 'other',
    language,
    sizeBytes: content.length,
    sha256: '',
    isBinary: binary,
    decodeStatus: binary ? 'binary' : 'decoded',
    textContent: binary ? undefined : content,
    referencedBy: [],
    analysisStatus: 'queued',
    chunks: [],
    issues: [],
  };
}

/**
 * Copilot Studio writes authoring markers such as `<!-- bic:source=upload -->`
 * and `<!-- bic:bundle=... -->` into SKILL.md. They are platform metadata, not
 * instructions, but MD-COMMENT-01 matches the word "upload" in them.
 *
 * Only that exact shape is removed: one line of `key=value` pairs with no spaces inside a value.
 * Any other comment, including one that merely starts with "bic:" but holds free text, stays in the
 * text and goes through every rule (MD-COMMENT-01, MD-ROLEOVR-01, MD-EXFIL-01, ...).
 */
const PLATFORM_MARKER = /<!--[ \t]*bic:[a-z][\w-]{0,40}=[^\s<>]{0,500}(?:[ \t]+[a-z][\w-]{0,40}=[^\s<>]{0,500})*[ \t]*-->/gi;

export function stripPlatformMarkers(text: string): string {
  return text.replace(PLATFORM_MARKER, '');
}

/** Resources to scan for one skill. SKILL.md always comes first. */
export function skillResources(skill: Skill): SkillBundleResource[] {
  const resources: SkillBundleResource[] = [];
  if (skill.content) resources.push(toResource('SKILL.md', stripPlatformMarkers(skill.content), false));
  for (const file of skill.package ?? []) {
    const path = file.name ?? '';
    if (!path || isRootSkillMd(path)) continue; // root SKILL.md is skill.content, already scanned
    resources.push(toResource(path, file.content ?? '', file.encoding === 'base64'));
  }
  return resources;
}

/** Deterministic ART findings for one skill. Never throws. */
export function scanSkill(skill: Skill): GroundedSkillFinding[] {
  const findings: GroundedSkillFinding[] = [];
  for (const resource of skillResources(skill)) {
    try {
      findings.push(...scanSkillResource(resource));
    } catch (err) {
      console.warn(`[SkillRisk] Scanner failed on ${resource.originalPath}`, err);
    }
  }
  return findings;
}
