/**
 * Skill security check, run in the app when an agent's detail page opens.
 *
 * Applies only to Microsoft Copilot (formerly GitHub Copilot) agents that have skills. Each skill (SKILL.md plus
 * its package files) goes through the Agent Review Tool deterministic scanner
 * (art/scanSkill). No flow, no Dataverse writes and no AI call: the result is
 * computed from the Agent Details record already loaded for the page.
 *
 * Pure functions: no React and no Dataverse, so they are unit-tested.
 */
import type { GroundedSkillFinding } from './art/contracts';
import { scanSkill } from './art/scanSkill';
import type { GovernancePostureItem } from '../contracts/types';
import type { Skill } from './types';

export type SkillSeverity = GroundedSkillFinding['severity'];

/** Lower number = worse. `info` findings are shown nowhere and never count as a risk. */
export const SEVERITY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

export const SEVERITY_LABEL: Record<string, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};

type Json = Record<string, unknown>;

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** Reads a property by its current PascalCase name, falling back to the older camelCase name. */
const pick = (o: Json, pascal: string, camel: string): unknown => (o[pascal] !== undefined ? o[pascal] : o[camel]);

const truthy = (v: unknown) => v === true || ['yes', 'true'].includes(str(v).toLowerCase());

/**
 * Parses the Agent Details Skills JSON (`cat_skills`).
 * Current format (PascalCase, matching the other Kit JSON columns):
 *   [{ Name, Description, Content, HasPackage, Package: [{ Name, Encoding, Content, ContentOmitted }] }]
 * Older rows used camelCase (content, hasPackage, package[{name, encoding, content}]) and are still read.
 * Returns [] for no value, and undefined when a value exists but is not a valid JSON array.
 */
export function parseSkills(raw: unknown): Skill[] | undefined {
  const text = str(raw).trim();
  if (!text) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  return parsed
    .filter((s): s is Json => Boolean(s) && typeof s === 'object' && Boolean(pick(s as Json, 'Name', 'name')))
    .map((s) => {
      const files = pick(s, 'Package', 'package');
      return {
        Name: str(pick(s, 'Name', 'name')),
        Description: str(pick(s, 'Description', 'description')),
        content: str(pick(s, 'Content', 'content')),
        hasPackage: truthy(pick(s, 'HasPackage', 'hasPackage')),
        package: Array.isArray(files)
          ? files
              .filter((f): f is Json => Boolean(f) && typeof f === 'object')
              .map((f) => ({
                name: str(pick(f, 'Name', 'name')),
                encoding: str(pick(f, 'Encoding', 'encoding')) || 'text',
                content: str(pick(f, 'Content', 'content')),
                contentOmitted: truthy(pick(f, 'ContentOmitted', 'contentOmitted')),
              }))
          : undefined,
      };
    });
}

const rank = (severity: string | undefined) => SEVERITY_ORDER[severity ?? ''] ?? 9;

/** Worst severity in the list, or undefined for an empty list. */
export function highest(levels: (string | undefined)[]): string | undefined {
  let best: string | undefined;
  for (const level of levels) {
    if (level && (best === undefined || rank(level) < rank(best))) best = level;
  }
  return best;
}

export interface SkillRiskEntry {
  skill: Skill;
  /** Risk findings only (no `info`), worst first. Empty when the skill is clean. */
  findings: GroundedSkillFinding[];
  /** Worst finding severity; undefined when the skill is clean. */
  highest?: SkillSeverity;
}

/**
 * - not-applicable: not a Microsoft Copilot agent, so skills are not checked
 * - no-skills:      Microsoft Copilot agent without skills
 * - unreadable:     the Skills column has a value that is not valid JSON
 * - clean:          skills checked, no security risks
 * - risk:           at least one skill has a security risk
 */
export type SkillSecurityStatus = 'not-applicable' | 'no-skills' | 'unreadable' | 'clean' | 'risk';

export interface SkillSecuritySummary {
  status: SkillSecurityStatus;
  skillsChecked: number;
  /** Every checked skill: risky skills first (worst first), then clean skills in their original order. */
  skills: SkillRiskEntry[];
  /** Only the skills with a security risk, worst first. */
  riskySkills: SkillRiskEntry[];
  findingCount: number;
  highest?: SkillSeverity;
}

export interface SkillSecurityInput {
  poweredBy?: string;
  skillsPayload?: string;
}

/**
 * Skills exist only on Microsoft Copilot agents (cat_poweredbycode 1, shown as "GitHub Copilot" before the rename).
 * Both labels are accepted so the check works before and after the rename reaches every environment.
 */
export const isSkillCheckedAgent = (poweredBy?: string) => poweredBy === 'Microsoft Copilot' || poweredBy === 'GitHub Copilot';

/** Scans one skill; a scanner failure on one skill never breaks the page. */
function scanOne(skill: Skill): GroundedSkillFinding[] {
  try {
    return scanSkill(skill);
  } catch (err) {
    console.warn(`[SkillSecurity] Could not scan skill ${skill.Name}`, err);
    return [];
  }
}

export function analyzeSkillSecurity({ poweredBy, skillsPayload }: SkillSecurityInput): SkillSecuritySummary {
  const empty = { skillsChecked: 0, skills: [], riskySkills: [], findingCount: 0 };
  if (!isSkillCheckedAgent(poweredBy)) return { status: 'not-applicable', ...empty };

  const skills = parseSkills(skillsPayload);
  if (skills === undefined) return { status: 'unreadable', ...empty };
  if (skills.length === 0) return { status: 'no-skills', ...empty };

  const riskySkills: SkillRiskEntry[] = [];
  const cleanSkills: SkillRiskEntry[] = [];
  for (const skill of skills) {
    const findings = scanOne(skill)
      .filter((f) => f.severity !== 'info')
      .sort((a, b) => rank(a.severity) - rank(b.severity));
    if (findings.length > 0) riskySkills.push({ skill, findings, highest: findings[0].severity });
    else cleanSkills.push({ skill, findings: [] });
  }
  riskySkills.sort((a, b) => rank(a.highest) - rank(b.highest) || b.findings.length - a.findings.length);

  return {
    status: riskySkills.length > 0 ? 'risk' : 'clean',
    skillsChecked: skills.length,
    skills: [...riskySkills, ...cleanSkills],
    riskySkills,
    findingCount: riskySkills.reduce((sum, entry) => sum + entry.findings.length, 0),
    highest: riskySkills[0]?.highest,
  };
}

/** The Skill security tab is shown whenever the agent has skills that were checked. */
export const hasCheckedSkills = (summary: SkillSecuritySummary) =>
  summary.status === 'risk' || summary.status === 'clean';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Governance posture row for the Overview tab. A risk counts towards "Needs review". */
export function skillSecurityGovernanceItem(summary: SkillSecuritySummary): GovernancePostureItem {
  const label = 'Skill risk review';
  switch (summary.status) {
    case 'risk':
      return {
        label,
        description: `${summary.riskySkills.length} of ${plural(summary.skillsChecked, 'skill')} flagged (highest: ${SEVERITY_LABEL[summary.highest ?? ''] ?? summary.highest})`,
        state: 'review',
        badge: 'Risk found',
      };
    case 'clean':
      return {
        label,
        description: `No security risks found in ${plural(summary.skillsChecked, 'skill')}`,
        state: 'healthy',
        badge: 'Healthy',
      };
    case 'unreadable':
      return { label, description: 'Skills data could not be read', state: 'informative', badge: 'Unknown' };
    case 'no-skills':
      return { label, description: 'No skills configured', state: 'informative', badge: 'No skills' };
    default:
      return { label, description: 'Checked for Microsoft Copilot agents with skills', state: 'informative', badge: 'Not applicable' };
  }
}

// ---------------------------------------------------------------------------
// Skill files (SKILL.md + package files) for the Files view
// ---------------------------------------------------------------------------

export interface SkillFileView {
  /** Path as the scanner reports it (leading "./" removed). */
  path: string;
  kind: 'text' | 'binary' | 'omitted';
  /** Approximate size in bytes. */
  sizeBytes: number;
  content: string;
  findings: GroundedSkillFinding[];
  /** 1-based line numbers that contain a finding's evidence. */
  flaggedLines: number[];
}

const normPath = (path: string) => path.replace(/\\/g, '/').replace(/^\.\//, '');

function byteSize(content: string, binary: boolean): number {
  if (binary) return Math.floor((content.replace(/=+$/, '').length * 3) / 4);
  return new TextEncoder().encode(content).length;
}

/** First meaningful piece of the evidence, before any redaction or truncation marker. */
function evidenceProbe(evidence: string): string {
  const firstLine = evidence.split('\n').find((line) => line.trim()) ?? '';
  return firstLine.split('[REDACTED]')[0].split('[URL-REDACTED]')[0].replace(/\.\.\.$/, '').trim().slice(0, 60);
}

function flaggedLinesFor(content: string, findings: GroundedSkillFinding[]): number[] {
  const lines = content.split('\n');
  const flagged = new Set<number>();
  for (const finding of findings) {
    const probe = evidenceProbe(finding.evidence ?? '');
    if (probe.length < 3) continue;
    lines.forEach((line, i) => {
      if (line.includes(probe)) flagged.add(i + 1);
    });
  }
  return [...flagged].sort((a, b) => a - b);
}

/** Every file of a skill, SKILL.md first, with its findings and flagged lines. */
export function skillFiles(entry: SkillRiskEntry): SkillFileView[] {
  const { skill, findings } = entry;
  const forPath = (path: string) => findings.filter((f) => normPath(f.resourcePath ?? '') === path);
  const files: SkillFileView[] = [];

  if (skill.content) {
    const own = forPath('SKILL.md');
    files.push({
      path: 'SKILL.md',
      kind: 'text',
      sizeBytes: byteSize(skill.content, false),
      content: skill.content,
      findings: own,
      flaggedLines: flaggedLinesFor(skill.content, own),
    });
  }
  for (const file of skill.package ?? []) {
    const path = normPath(file.name ?? '');
    if (!path || /(^|\/)SKILL\.md$/i.test(path)) continue;
    const content = file.content ?? '';
    const kind: SkillFileView['kind'] = file.contentOmitted
      ? 'omitted'
      : file.encoding === 'base64' ? 'binary' : 'text';
    const own = forPath(path);
    files.push({
      path,
      kind,
      sizeBytes: byteSize(content, kind === 'binary'),
      content: kind === 'text' ? content : '',
      findings: own,
      flaggedLines: kind === 'text' ? flaggedLinesFor(content, own) : [],
    });
  }
  return files;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
