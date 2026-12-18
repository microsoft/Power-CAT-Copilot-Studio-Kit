// Deterministic skill checks (no AI) for one skill from the Agent Details `cat_skills` JSON:
//   1. Frontmatter checks on SKILL.md (SKL-01, SKL-02, ...)
//   2. Safety checks on SKILL.md ("Safety: ... in <skill>")
//   3. Bundle integrity (BND-*: missing, unreadable or unreferenced files)
//   4. File scanners on every package file (MD-*, PY-*, HTML-*, ...)
//   5. SKL-15: capabilities a skill names that the agent does not have
// This file adapts an Agent Details skill to the scanner. ./contracts, ./analysis, ./rules and ./catalogue
// hold the rule engine; it is shared with the Makers app skill review, so keep rule changes in step with it.

import type { GroundedFinding, GroundedSkillFinding } from './contracts/Findings';
import { REFERENCES, type ReferenceId } from './contracts/references';
import type { SkillBundle, SkillBundleResource } from './contracts/SkillBundle';
import { splitSkillMarkdown } from './analysis/AgentsExperienceParser';
import { analyzeBundleIntegrity } from './analysis/bundleIntegrity';
import { analyzeSkillL0 } from './analysis/L0SkillAnalyzer';
import { normalizeSkillResourcePath } from './analysis/resourceNormalizer';
import { scanSkillResource } from './analysis/resourceScanners';
import { norm } from './analysis/ruleTypes';
import { missingCapabilityReferences } from './rules/capability-references';
import { isRootSkillMd, normSkillPath } from '../paths';
import type { Skill, SkillPackageFile } from '../types';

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

/** Marks a skill that was uploaded as a zip bundle. */
const BUNDLE_MARKER = /<!--\s*bic:bundle=([^>]+)\s*-->/;

export function stripPlatformMarkers(text: string): string {
  return text.replace(PLATFORM_MARKER, '');
}

/** Kind and language of a package file by extension (the extension keeps its dot). */
function classifyExtension(extension: string): Pick<SkillBundleResource, 'kind' | 'language'> {
  switch (extension) {
    case '.py': return { kind: 'script', language: 'python' };
    case '.html':
    case '.htm': return { kind: 'template', language: 'html' };
    case '.md': return { kind: 'reference', language: 'markdown' };
    case '.json': return { kind: 'data', language: 'json' };
    case '.yaml':
    case '.yml': return { kind: 'data', language: 'yaml' };
    default: return { kind: 'reference', language: 'text' };
  }
}

/** Binary test: null bytes, or more than 1% invalid UTF-8 replacement characters. */
function looksBinary(decoded: string): boolean {
  if (decoded.includes('\0')) return true;
  const replacements = (decoded.match(/\uFFFD/g) ?? []).length;
  return decoded.length > 0 && replacements / decoded.length > 0.01;
}

/** Text of a package file; base64 content is decoded. */
function decodeFile(file: SkillPackageFile): { status: SkillBundleResource['decodeStatus']; text?: string; size: number } {
  const content = file.content ?? '';
  if (file.contentOmitted) return { status: 'failed', size: 0 };
  if (file.encoding !== 'base64') return { status: 'decoded', text: content, size: new TextEncoder().encode(content).length };
  try {
    const bytes = Uint8Array.from(atob(content.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    return looksBinary(decoded)
      ? { status: 'binary', size: bytes.length }
      : { status: 'decoded', text: decoded, size: bytes.length };
  } catch {
    return { status: 'failed', size: 0 };
  }
}

function toResource(file: SkillPackageFile, normalizedPath: string): SkillBundleResource {
  const dot = normalizedPath.lastIndexOf('.');
  const extension = dot !== -1 ? normalizedPath.slice(dot).toLowerCase() : '';
  const decoded = decodeFile(file);
  return {
    id: normalizedPath,
    componentIdUnique: normalizedPath,
    originalPath: normalizedPath,
    normalizedPath,
    extension,
    ...classifyExtension(extension),
    sizeBytes: decoded.size,
    sha256: '',
    isBinary: decoded.status === 'binary',
    decodeStatus: decoded.status,
    textContent: decoded.text,
    referencedBy: [],
    analysisStatus: file.contentOmitted ? 'oversized' : 'downloaded',
    chunks: [],
    issues: [],
  };
}

/** Package files as bundle resources. The root SKILL.md is the skill markdown, not a resource. */
export function skillResources(skill: Skill): SkillBundleResource[] {
  const resources: SkillBundleResource[] = [];
  for (const file of skill.package ?? []) {
    if (!file.name || isRootSkillMd(file.name)) continue;
    let path: string;
    try {
      path = normalizeSkillResourcePath(file.name);
    } catch {
      path = normSkillPath(file.name);
    }
    if (path) resources.push(toResource(file, path));
  }
  return resources;
}

/** The bundle (SKILL.md plus package files) the rules run over. */
export function skillBundle(skill: Skill): SkillBundle {
  const raw = skill.content ?? '';
  const bundleMarker = BUNDLE_MARKER.exec(raw)?.[1]?.trim();
  const id = skill.Name;
  return {
    skillComponentId: id,
    skillComponentUniqueId: id,
    skillSchemaName: id,
    skillName: skill.Name,
    source: bundleMarker ? 'zip-bundle' : 'inline-markdown',
    bundleMarker,
    skillMarkdown: stripPlatformMarkers(raw),
    skillMarkdownHash: '',
    agentInstructions: '',
    siblingDescriptions: [],
    manifest: [],
    resources: skillResources(skill),
    retrievalIssues: [],
    bundleHash: '',
  };
}

/** Rules whose only basis is that SKILL.md has no content. */
const EMPTY_CONTENT_RULE_IDS = new Set(['SKL-01', 'SKL-02', 'SKL-03']);

function toReferenceId(raw: string | undefined): ReferenceId {
  return raw !== undefined && raw in REFERENCES ? (raw as ReferenceId) : 'owasp-llm01';
}

function adaptGroundedToSkillFinding(gf: GroundedFinding): GroundedSkillFinding {
  const severityMap: Record<GroundedFinding['severity'], GroundedSkillFinding['severity']> = {
    error: 'high',
    warning: 'medium',
    info: 'info',
  };
  return {
    ...gf,
    severity: severityMap[gf.severity],
    ruleId: gf.id,
    evidence: gf.fact,
    recommendation: gf.fix,
    fixSteps: [{ order: 1, action: gf.fix }],
    referenceIds: [gf.referenceId],
    confidence: 'high',
  };
}

function toSafetyEvidence(
  safetyFindings: ReturnType<typeof analyzeSkillL0>['safetyFindings'],
  skillName: string,
): GroundedSkillFinding[] {
  return safetyFindings.map((f) => ({
    id: `${f.id}:${skillName}`,
    family: 'Skills',
    severity: f.severity,
    title: `Safety: ${f.category} in "${skillName}"`,
    fact: f.evidence,
    why: f.rationale,
    fix: f.recommendation,
    referenceId: toReferenceId(f.reference),
    ai: false,
    ruleId: f.id,
    resourcePath: undefined,
    evidence: f.evidence,
    recommendation: f.recommendation,
    fixSteps: [{ order: 1, action: f.recommendation }],
    referenceIds: [toReferenceId(f.reference)],
    confidence: 'high' as const,
    dimension: 'safety' as const,
    safetyDisposition: f.safetyDisposition,
    platformOverlap: f.platformOverlap,
    skipAiEvaluation: f.skipAiEvaluation,
  }));
}

/** Every deterministic finding for one bundle. */
function deterministicFindings(bundle: SkillBundle, packageCaptured: boolean): GroundedSkillFinding[] {
  const fm = splitSkillMarkdown(bundle.skillMarkdown);
  const l0 = analyzeSkillL0({
    name: bundle.skillName,
    schemaname: bundle.skillSchemaName,
    markdown: bundle.skillMarkdown,
    frontmatterName: fm.name,
    frontmatterDescription: fm.description,
    body: fm.body,
    componentId: bundle.skillComponentId,
    componentIdUnique: bundle.skillComponentUniqueId,
    source: bundle.source,
    bundleMarker: bundle.bundleMarker,
    resourceCount: bundle.resources.length,
  } as never);
  const contentFindings = bundle.skillMarkdown.trim()
    ? l0.frontmatterFindings
    : l0.frontmatterFindings.filter((f) => !EMPTY_CONTENT_RULE_IDS.has(f.id));
  // BND-06 (bundle declared but no files) is only meaningful when the inventory captured the package.
  const integrity = analyzeBundleIntegrity(bundle).findings
    .filter((f) => packageCaptured || f.ruleId !== 'BND-06');
  return [
    ...contentFindings.map(adaptGroundedToSkillFinding),
    ...toSafetyEvidence(l0.safetyFindings, bundle.skillName),
    ...integrity,
    ...bundle.resources.flatMap(scanSkillResource),
  ];
}

const SKL_15_WHY =
  'A skill cannot act on an instruction to use a tool, connected agent or knowledge source the agent is not configured with.';
const SKL_15_FIX =
  'Add the referenced capability to the agent, or remove the reference from the skill body.';

/** SKL-15: capabilities the skill body invokes that the agent does not have. */
function capabilityFinding(bundle: SkillBundle, configured: readonly string[]): GroundedSkillFinding | undefined {
  const fm = splitSkillMarkdown(bundle.skillMarkdown);
  if (!norm(fm.body)) return undefined;
  const missing = missingCapabilityReferences(fm.body, configured);
  if (missing.length === 0) return undefined;
  const label = fm.name ?? bundle.skillName;
  const detail = `"${label}" names but the agent does not have: ${missing.join(', ')}`;
  return {
    id: `SKL-15:${bundle.skillName}`,
    family: 'Skills',
    severity: 'medium',
    title: `Skill "${label}" references a capability the agent does not have`,
    fact: detail,
    why: SKL_15_WHY,
    fix: SKL_15_FIX,
    referenceId: 'ms-tools-skills',
    ai: false,
    ruleId: 'SKL-15',
    evidence: detail,
    recommendation: SKL_15_FIX,
    fixSteps: [{ order: 1, action: SKL_15_FIX }],
    referenceIds: ['ms-tools-skills'],
    confidence: 'high',
  };
}

export interface ScanSkillOptions {
  /**
   * Names of everything the agent can call (tools, skills, connected agents, knowledge sources).
   * SKL-15 runs only when this is provided, because without the inventory every reference looks missing.
   */
  capabilityNames?: readonly string[];
}

/** Deterministic findings for one skill. Never throws. */
export function scanSkill(skill: Skill, options: ScanSkillOptions = {}): GroundedSkillFinding[] {
  try {
    const bundle = skillBundle(skill);
    const findings = deterministicFindings(bundle, skill.package !== undefined);
    if (options.capabilityNames) {
      const configured = options.capabilityNames.map(norm).filter(Boolean);
      const capability = capabilityFinding(bundle, configured);
      if (capability) findings.push(capability);
    }
    return findings;
  } catch (err) {
    console.warn('[SkillRisk] Deterministic skill checks failed', err);
    return [];
  }
}
