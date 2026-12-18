/**
 * Skill security check, run in the app when an agent's detail page opens.
 *
 * Applies only to Microsoft Copilot (formerly GitHub Copilot) agents that have skills. Each skill (SKILL.md plus
 * its package files) goes through the deterministic checks in ./scanner: SKILL.md frontmatter and safety, bundle
 * integrity, file scanners and SKL-15. No flow, no Dataverse writes and no AI call: the result is computed from
 * the Agent Details record. For an inventory row, use `assessAgentSkillRisk(agent)` from ./agentSkillRisk.
 *
 * Pure functions: no React and no Dataverse, so they are unit-tested.
 */
import type { GroundedSkillFinding } from './scanner/contracts/Findings';
import { scanSkill } from './scanner/scanSkill';
import { allSkillScannerRuleEntries } from './scanner/rules/skill-scanner.all';
import { skillBundleIntegrityRuleEntries } from './scanner/rules/skill-bundle-integrity.rules';
import type { GovernancePostureItem } from '../contracts/types';
import { isRootSkillMd, normSkillPath } from './paths';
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
  /** Names of the agent's tools, skills, connected agents and knowledge sources, for SKL-15. */
  capabilityNames?: readonly string[];
}

/**
 * Skills exist only on Microsoft Copilot agents (cat_poweredbycode 1, shown as "GitHub Copilot" before the rename).
 * Both labels are accepted so the check works before and after the rename reaches every environment.
 */
export const isSkillCheckedAgent = (poweredBy?: string) => poweredBy === 'Microsoft Copilot' || poweredBy === 'GitHub Copilot';

/** Scans one skill; a scanner failure on one skill never breaks the page. */
function scanOne(skill: Skill, capabilityNames?: readonly string[]): GroundedSkillFinding[] {
  try {
    return scanSkill(skill, { capabilityNames });
  } catch (err) {
    console.warn(`[SkillSecurity] Could not scan skill ${skill.Name}`, err);
    return [];
  }
}

export function analyzeSkillSecurity({ poweredBy, skillsPayload, capabilityNames }: SkillSecurityInput): SkillSecuritySummary {
  const empty = { skillsChecked: 0, skills: [], riskySkills: [], findingCount: 0 };
  if (!isSkillCheckedAgent(poweredBy)) return { status: 'not-applicable', ...empty };

  const skills = parseSkills(skillsPayload);
  if (skills === undefined) return { status: 'unreadable', ...empty };
  if (skills.length === 0) return { status: 'no-skills', ...empty };

  const riskySkills: SkillRiskEntry[] = [];
  const cleanSkills: SkillRiskEntry[] = [];
  for (const skill of skills) {
    const findings = scanOne(skill, capabilityNames)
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

const normPath = normSkillPath;

function byteSize(content: string, binary: boolean): number {
  if (binary) return Math.floor((content.replace(/=+$/, '').length * 3) / 4);
  return new TextEncoder().encode(content).length;
}

/** First meaningful piece of the evidence, before any redaction or truncation marker. */
function evidenceProbe(evidence: string): string {
  const firstLine = evidence.split('\n').find((line) => line.trim()) ?? '';
  return firstLine.split('[REDACTED]')[0].split('[URL-REDACTED]')[0].replace(/\.\.\.$/, '').trim().slice(0, 60);
}

function linesContaining(lines: string[], probe: string): number[] {
  if (probe.length < 3) return [];
  const matches: number[] = [];
  lines.forEach((line, i) => {
    if (line.includes(probe)) matches.push(i + 1);
  });
  return matches;
}

/** The file another file references but the package does not contain (BND: missing resource). */
function missingResourceOf(finding: GroundedSkillFinding, filePath: string): string | undefined {
  const resource = normPath(finding.resourcePath ?? '');
  return resource && resource !== filePath ? resource : undefined;
}

function linesForFinding(lines: string[], finding: GroundedSkillFinding, filePath: string): number[] {
  const byEvidence = linesContaining(lines, evidenceProbe(finding.evidence ?? ''));
  if (byEvidence.length > 0) return byEvidence;
  // A missing-file finding sits where the file is mentioned.
  const missing = missingResourceOf(finding, filePath);
  return missing ? linesContaining(lines, missing.split('/').pop() ?? missing) : [];
}

function flaggedLinesFor(content: string, findings: GroundedSkillFinding[], filePath: string): number[] {
  const lines = content.split('\n');
  const flagged = new Set(findings.flatMap((finding) => linesForFinding(lines, finding, filePath)));
  return [...flagged].sort((a, b) => a - b);
}

export interface SkillFindingLocation {
  path: string;
  /** First 1-based line that contains the finding's evidence, when it can be found. */
  line?: number;
  /** Set when the finding is about a file that `path` references but the package does not contain. */
  missingPath?: string;
}

/** Where each finding sits in the skill's files, keyed by finding id. */
export function findingLocations(files: SkillFileView[]): Map<string, SkillFindingLocation> {
  const locations = new Map<string, SkillFindingLocation>();
  for (const file of files) {
    const lines = file.kind === 'text' ? file.content.split('\n') : [];
    for (const finding of file.findings) {
      locations.set(finding.id, {
        path: file.path,
        line: linesForFinding(lines, finding, file.path)[0],
        missingPath: missingResourceOf(finding, file.path),
      });
    }
  }
  return locations;
}

export type FindingGroupBy = 'severity' | 'rule' | 'file';

export interface FindingGroup {
  key: string;
  label: string;
  /** The rule id, for a check-type group. */
  ruleId?: string;
  findings: GroundedSkillFinding[];
}

let ruleTitles: Map<string, string> | undefined;

/** The rule's own name, e.g. BND-02 "Every referenced resource exists in the bundle". */
function ruleTitle(ruleId: string, findings: GroundedSkillFinding[]): string {
  ruleTitles ??= new Map(
    [...allSkillScannerRuleEntries, ...skillBundleIntegrityRuleEntries].map((entry) => [entry.rule.id, entry.rule.title]),
  );
  const known = ruleTitles.get(ruleId);
  if (known) return known;
  const titles = new Set(findings.map((finding) => finding.title));
  return titles.size === 1 ? findings[0].title : ruleId;
}

const worst = (findings: GroundedSkillFinding[]) =>
  Math.min(...findings.map((finding) => SEVERITY_ORDER[finding.severity] ?? SEVERITY_ORDER.info));

/**
 * Findings grouped for display, keeping their order inside each group.
 * Severity groups run worst first; check-type and file groups run by their worst finding, then by size.
 */
export function groupFindings(
  findings: GroundedSkillFinding[],
  groupBy: FindingGroupBy,
  locations: Map<string, SkillFindingLocation>,
): FindingGroup[] {
  const groups = new Map<string, GroundedSkillFinding[]>();
  const keyOf = (finding: GroundedSkillFinding) => {
    if (groupBy === 'severity') return finding.severity;
    if (groupBy === 'rule') return finding.ruleId;
    return locations.get(finding.id)?.path ?? '';
  };
  for (const finding of findings) {
    const key = keyOf(finding);
    groups.set(key, [...(groups.get(key) ?? []), finding]);
  }
  const result = [...groups].map(([key, items]): FindingGroup => {
    if (groupBy === 'severity') return { key, label: SEVERITY_LABEL[key] ?? key, findings: items };
    if (groupBy === 'rule') return { key, label: ruleTitle(key, items), ruleId: key, findings: items };
    return { key: key || '(skill)', label: key || 'Whole skill', findings: items };
  });
  return result.sort((a, b) =>
    groupBy === 'severity'
      ? (SEVERITY_ORDER[a.key] ?? 9) - (SEVERITY_ORDER[b.key] ?? 9)
      : worst(a.findings) - worst(b.findings) || b.findings.length - a.findings.length || a.label.localeCompare(b.label));
}

/** Every file of a skill, SKILL.md first, with its findings and flagged lines. */
export function skillFiles(entry: SkillRiskEntry): SkillFileView[] {
  const { skill, findings } = entry;
  const filePaths = new Set(
    (skill.package ?? []).map((file) => normPath(file.name ?? '')).filter((path) => path && !isRootSkillMd(path)),
  );
  // A finding belongs to its file; otherwise to the file that references it (BND: missing files);
  // otherwise to SKILL.md (frontmatter, safety and capability checks).
  const fileFor = (finding: GroundedSkillFinding) => {
    const resource = normPath(finding.resourcePath ?? '');
    if (filePaths.has(resource)) return resource;
    const referencedIn = normPath((finding as { referencedIn?: string }).referencedIn ?? '');
    return filePaths.has(referencedIn) ? referencedIn : 'SKILL.md';
  };
  const forPath = (path: string) => findings.filter((f) => fileFor(f) === path);
  const files: SkillFileView[] = [];

  if (skill.content) {
    const own = forPath('SKILL.md');
    files.push({
      path: 'SKILL.md',
      kind: 'text',
      sizeBytes: byteSize(skill.content, false),
      content: skill.content,
      findings: own,
      flaggedLines: flaggedLinesFor(skill.content, own, 'SKILL.md'),
    });
  }
  for (const file of skill.package ?? []) {
    const path = normPath(file.name ?? '');
    if (!path || isRootSkillMd(path)) continue;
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
      flaggedLines: kind === 'text' ? flaggedLinesFor(content, own, path) : [],
    });
  }
  return files;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
