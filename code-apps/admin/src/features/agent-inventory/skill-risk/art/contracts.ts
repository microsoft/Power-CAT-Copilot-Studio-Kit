// Subset of Agent Review Tool contracts needed by resourceScanners.ts.
// Source (CopilotStudioKitMakers):
//   src/features/agent-review-tool/contracts/Findings.ts
//   src/features/agent-review-tool/contracts/SkillBundle.ts
// Field names and meanings are unchanged. ReferenceId is widened to string
// because the reference catalogue (contracts/references.ts) is not ported.

export type ReferenceId = string;

/** Product treatment for a detected skill-security risk. */
export type SkillSafetyDisposition = 'advisory' | 'blocking';

/** Whether equivalent Copilot Studio runtime mitigation has been directly observed. */
export type PlatformOverlapState = 'observed' | 'unverified';

export type SkillRubricDimension = 'quality' | 'integrity' | 'safety' | 'readiness';

/** Severity scale for skill-specific findings (Task-4 contract). */
export type SkillFindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface GroundedSkillFinding {
  id: string;
  family: string;
  severity: SkillFindingSeverity;
  title: string;
  fact: string;
  why: string;
  fix: string;
  referenceId: ReferenceId;
  ai: boolean;
  safetyDisposition?: SkillSafetyDisposition;
  platformOverlap?: PlatformOverlapState;
  skipAiEvaluation?: boolean;
  ruleId: string;
  resourcePath?: string;
  chunkIds?: string[];
  evidence: string;
  recommendation: string;
  fixSteps: Array<{ order: number; action: string }>;
  referenceIds: ReferenceId[];
  confidence: 'high' | 'medium' | 'low';
  dimension?: SkillRubricDimension;
}

export interface SkillBundleResource {
  id: string;
  componentIdUnique: string;
  originalPath: string;
  normalizedPath: string;
  extension: string;
  kind: 'script' | 'reference' | 'template' | 'asset' | 'data' | 'other';
  language?: 'python' | 'html' | 'markdown' | 'text' | 'json' | 'yaml' | 'other';
  sizeBytes: number;
  sha256: string;
  isBinary: boolean;
  decodeStatus: 'decoded' | 'binary' | 'failed';
  textContent?: string;
  referencedBy: string[];
  analysisStatus: string;
  chunks: unknown[];
  issues: unknown[];
}
