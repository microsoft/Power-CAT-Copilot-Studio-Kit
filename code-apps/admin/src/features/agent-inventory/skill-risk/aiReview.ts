/**
 * POC: AI review of one skill with the AI Builder prompt
 * "ART - P2-S Skill Safety Evidence Evaluator", called straight from the app (no flow).
 *
 * Pure functions only (no React, no connector), so they are unit-tested:
 *  - buildPromptInputs: the five prompt inputs from a skill and its scanner findings
 *  - parseAiReview:     the prompt's JSON answer, from whatever shape the Predict response has
 *  - groundAiFindings:  drops AI findings whose evidence is not in the skill (no made-up findings)
 *  - mergeFindings:     scanner + AI findings, de-duplicated, worst first
 */
import type { GroundedSkillFinding, SkillFindingSeverity } from './art/contracts';
import { isRootSkillMd, normSkillPath } from './paths';
import { SEVERITY_ORDER } from './skillRiskLogic';
import type { SkillRiskEntry, SkillSecuritySummary } from './skillRiskLogic';
import type { Skill } from './types';

export interface AiEndpoint { value: string; evidence: string; resourcePath: string }
export interface AiUnreviewed { resourcePath: string; reason: string }

export interface AiReviewResult {
  riskLevel: string;
  summary: string;
  findings: GroundedSkillFinding[];
  /** AI findings removed because their evidence was not found in the skill. */
  droppedCount: number;
  externalEndpoints: AiEndpoint[];
  unreviewedResources: AiUnreviewed[];
  reviewedOn: string;
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => Boolean(x) && typeof x === 'object') : []);
const normPath = normSkillPath;

/** Inputs for the prompt; names match the prompt's input variables exactly. */
export function buildPromptInputs(skill: Skill, scannerFindings: GroundedSkillFinding[]): Record<string, string> {
  const files = (skill.package ?? [])
    .filter((f) => f.name && !isRootSkillMd(f.name))
    .map((f) => ({
      path: normPath(f.name),
      encoding: f.encoding || 'text',
      content: f.encoding === 'base64' || f.contentOmitted ? '' : f.content ?? '',
    }));
  return {
    skill_name: skill.Name,
    skill_description: skill.Description,
    skill_markdown: skill.content,
    resource_files_json: JSON.stringify(files),
    deterministic_findings_json: JSON.stringify(
      scannerFindings.map(({ ruleId, severity, title, resourcePath, evidence }) => ({ ruleId, severity, title, resourcePath, evidence })),
    ),
  };
}

/**
 * The Predict response nests the prompt answer differently by API version and output type.
 * Accepts the parsed answer itself, a JSON string, or the response wrappers around it.
 */
export function extractPromptAnswer(response: unknown): Json | undefined {
  let value: unknown = response;
  for (let i = 0; i < 6 && value !== undefined; i += 1) {
    if (typeof value === 'string') {
      const text = value.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
      try {
        value = JSON.parse(text);
        continue;
      } catch {
        return undefined;
      }
    }
    if (!value || typeof value !== 'object') return undefined;
    const o = value as Json;
    if (Array.isArray(o.findings) || 'riskLevel' in o) return o;
    value = o.responsev2 ?? o.predictionOutput ?? o.structuredOutput ?? o.text ?? o.data ?? undefined;
  }
  return undefined;
}

const SEVERITIES: SkillFindingSeverity[] = ['critical', 'high', 'medium', 'low', 'info'];
const severityOf = (v: unknown): SkillFindingSeverity => {
  const s = str(v).toLowerCase() as SkillFindingSeverity;
  return SEVERITIES.includes(s) ? s : 'medium';
};

function toFinding(f: Json): GroundedSkillFinding {
  const ruleId = str(f.ruleId) || 'AI-SAFETY';
  const resourcePath = normPath(str(f.resourcePath) || 'SKILL.md');
  const refs = arr(f.referenceIds).map((r) => str(r.item)).filter(Boolean);
  const steps = arr(f.fixSteps)
    .map((s, i) => ({ order: Number(s.order) || i + 1, action: str(s.action) }))
    .filter((s) => s.action);
  const fix = str(f.fix) || str(f.recommendation);
  return {
    id: `AI:${ruleId}:${resourcePath}:${str(f.evidence).slice(0, 40)}`,
    family: 'Skills',
    severity: severityOf(f.severity),
    title: str(f.title) || ruleId,
    fact: str(f.fact) || str(f.evidence),
    why: str(f.why),
    fix,
    referenceId: refs[0] ?? str(f.referenceId),
    ai: true,
    ruleId,
    resourcePath,
    evidence: str(f.evidence),
    recommendation: str(f.recommendation) || fix,
    fixSteps: steps.length > 0 ? steps : fix ? [{ order: 1, action: fix }] : [],
    referenceIds: refs.length > 0 ? refs : str(f.referenceId) ? [str(f.referenceId)] : [],
    confidence: (['high', 'medium', 'low'].includes(str(f.confidence)) ? str(f.confidence) : 'medium') as GroundedSkillFinding['confidence'],
    dimension: 'safety',
  };
}

/** All text of the skill, by path, to check AI evidence against. */
function skillTexts(skill: Skill): Map<string, string> {
  const texts = new Map<string, string>([['SKILL.md', skill.content]]);
  for (const f of skill.package ?? []) {
    if (f.name && f.encoding !== 'base64' && !isRootSkillMd(f.name)) texts.set(normPath(f.name), f.content ?? '');
  }
  return texts;
}

/**
 * Keeps only AI findings whose evidence is an exact quote from the file they name (the prompt is told to
 * quote exactly). A quote found only in another file, or a file that does not exist, is not accepted, so the
 * file viewer can always highlight the evidence where the finding says it is.
 */
export function groundAiFindings(skill: Skill, findings: GroundedSkillFinding[]) {
  const texts = skillTexts(skill);
  const kept: GroundedSkillFinding[] = [];
  let dropped = 0;
  for (const f of findings) {
    const quote = f.evidence.trim();
    const source = texts.get(f.resourcePath || 'SKILL.md');
    if (quote.length >= 3 && source?.includes(quote)) kept.push(f);
    else dropped += 1;
  }
  return { kept, dropped };
}

export function parseAiReview(skill: Skill, response: unknown, now = new Date()): AiReviewResult | undefined {
  const answer = extractPromptAnswer(response);
  if (!answer) return undefined;
  const { kept, dropped } = groundAiFindings(skill, arr(answer.findings).map(toFinding));
  return {
    riskLevel: str(answer.riskLevel).toLowerCase() || 'none',
    summary: str(answer.summary),
    findings: kept,
    droppedCount: dropped,
    externalEndpoints: arr(answer.externalEndpoints).map((e) => ({
      value: str(e.value), evidence: str(e.evidence), resourcePath: normPath(str(e.resourcePath)),
    })),
    unreviewedResources: arr(answer.unreviewedResources).map((u) => ({
      resourcePath: normPath(str(u.resourcePath)), reason: str(u.reason),
    })),
    reviewedOn: now.toISOString(),
  };
}

const rank = (s: string) => SEVERITY_ORDER[s] ?? 9;

/** Scanner findings stay as they are; AI findings for the same rule and file are dropped as duplicates. */
export function mergeFindings(scanner: GroundedSkillFinding[], ai: GroundedSkillFinding[]): GroundedSkillFinding[] {
  const seen = new Set(scanner.map((f) => `${f.ruleId}|${normPath(f.resourcePath ?? '')}`));
  const extra = ai.filter((f) => f.severity !== 'info' && !seen.has(`${f.ruleId}|${normPath(f.resourcePath ?? '')}`));
  return [...scanner, ...extra].sort((a, b) => rank(a.severity) - rank(b.severity));
}

/**
 * The skill risk summary after the AI reviews that were run this session: every skill keeps its scanner
 * findings and gains its AI findings, so the skill badges, the summary card, the alert and the governance
 * row all reflect the completed review. Skills without an AI review are unchanged.
 */
export function applyAiReviews(
  summary: SkillSecuritySummary,
  reviews: ReadonlyMap<string, AiReviewResult | undefined>,
): SkillSecuritySummary {
  if (summary.status !== 'risk' && summary.status !== 'clean') return summary;
  if (![...reviews.values()].some(Boolean)) return summary;

  const entries: SkillRiskEntry[] = summary.skills.map((entry) => {
    const review = reviews.get(entry.skill.Name);
    if (!review) return entry;
    const findings = mergeFindings(entry.findings.filter((f) => !f.ai), review.findings);
    return { ...entry, findings, highest: findings[0]?.severity };
  });
  const riskySkills = entries
    .filter((entry) => entry.findings.length > 0)
    .sort((a, b) => rank(a.highest ?? '') - rank(b.highest ?? '') || b.findings.length - a.findings.length);
  const cleanSkills = entries.filter((entry) => entry.findings.length === 0);

  return {
    ...summary,
    status: riskySkills.length > 0 ? 'risk' : 'clean',
    skills: [...riskySkills, ...cleanSkills],
    riskySkills,
    findingCount: riskySkills.reduce((sum, entry) => sum + entry.findings.length, 0),
    highest: riskySkills[0]?.highest,
  };
}
