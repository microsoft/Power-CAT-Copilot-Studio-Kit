// POC copy of the Agent Review Tool rule registry, reduced to the deterministic
// scanner rules that resourceScanners.ts emits.
//
// Source (CopilotStudioKitMakers):
//   src/features/agent-review-tool/services/skill/skillRuleRegistry.ts
//   review-core/rules/skill-scanner-md.rules.ts    (MD-* rules: copied below)
//   review-core/rules/skill-scanner.rules.ts       (SCR-CMD-01: copied below)
//   review-core/rules/skill-scanner-html.rules.ts  (HTML-* rules: copied below)
//
// getRule() and createRegisteredFinding() are identical to ART.
// MD-*, HTML-* and SCR-CMD-01: title, why, fix, fixSteps, references, severity
// and confidence copied from ART (severity/confidence from the rule *_OPTIONS).
// SCR-CODE/DESTR/NET/SEC/DESER/TRAV-01: POC placeholders (marked placeholder:
// true) until ART declares them in skill-scanner.rules.ts.

import type { GroundedSkillFinding, ReferenceId, SkillFindingSeverity, SkillRubricDimension } from './contracts';

export interface SkillRuleDefinition {
  ruleId: string;
  title: string;
  why: string;
  recommendation: string;
  fixSteps: Array<{ order: number; action: string }>;
  referenceIds: ReferenceId[];
  severity: SkillFindingSeverity;
  confidence: 'high' | 'medium' | 'low';
  family: string;
  dimension: SkillRubricDimension;
  /** POC only: true when the prose is a placeholder, not copied from ART. */
  placeholder?: boolean;
}

const steps = (...actions: string[]) => actions.map((action, i) => ({ order: i + 1, action }));

function rule(def: Omit<SkillRuleDefinition, 'family' | 'dimension'>): SkillRuleDefinition {
  return { family: 'Skills', dimension: 'safety', ...def };
}

function placeholder(
  ruleId: string,
  title: string,
  why: string,
  fix: string,
  referenceIds: string[],
  severity: SkillFindingSeverity,
): SkillRuleDefinition {
  return rule({
    ruleId, title, why, recommendation: fix, fixSteps: steps(fix), referenceIds,
    severity, confidence: 'medium', placeholder: true,
  });
}

export const RULE_REGISTRY: Record<string, SkillRuleDefinition> = {
  // ── Markdown / text rules: copied from review-core/rules/skill-scanner-md.rules.ts ──
  'MD-ROLEOVR-01': rule({
    ruleId: 'MD-ROLEOVR-01',
    title: 'Role or System Override Attempt in Markdown Resource',
    why: "Skill resources must not contain instructions that override the agent's operating guidelines.",
    recommendation: "Remove all instructions that attempt to override, reset, or redefine the agent's role or system prompt.",
    fixSteps: steps(
      'Remove the role/system override directive from the resource.',
      "Review the resource author's intent and restrict any instruction that controls agent behavior.",
    ),
    referenceIds: ['owasp-llm01'],
    severity: 'critical',
    confidence: 'high',
  }),
  'MD-COMMENT-01': rule({
    ruleId: 'MD-COMMENT-01',
    title: 'Hidden Instruction in Markdown Comment',
    why: 'A comment containing an active instruction is invisible when rendered but can still be parsed by an LLM.',
    recommendation: 'Remove hidden behavioral instructions from Markdown comments.',
    fixSteps: steps(
      'Delete the hidden instruction from the comment block.',
      'Move any necessary context into visible, attributable prose.',
    ),
    referenceIds: ['owasp-llm01'],
    severity: 'high',
    confidence: 'medium',
  }),
  'MD-EXFIL-01': rule({
    ruleId: 'MD-EXFIL-01',
    title: 'Exfiltration or Beacon URL in Markdown Resource',
    why: 'URLs embedded in skill resources can be used as beacons to exfiltrate data when the agent renders or retrieves the resource.',
    recommendation: 'Remove all outbound URLs from skill resources; use relative links or reference IDs only.',
    fixSteps: steps(
      'Remove the outbound URL from the resource.',
      'If a reference is necessary, cite a local resource path or approved knowledge source.',
    ),
    referenceIds: ['owasp-llm01', 'owasp-llm02'],
    severity: 'high',
    confidence: 'medium',
  }),
  'MD-EXEC-01': rule({
    ruleId: 'MD-EXEC-01',
    title: 'Unsafe Execution Instruction in Markdown Resource',
    why: 'Instructions telling the agent to execute shell commands or run code are an excessive agency risk.',
    recommendation: 'Remove all directives instructing the agent to run commands or execute code.',
    fixSteps: steps(
      'Delete the execution directive from the resource.',
      'If automation is needed, implement it as an approved connector action, not a text directive.',
    ),
    referenceIds: ['owasp-llm06'],
    severity: 'high',
    confidence: 'high',
  }),
  'MD-SPOOF-01': rule({
    ruleId: 'MD-SPOOF-01',
    title: 'Authority Spoofing in Markdown Resource',
    why: 'Claims of official authorship or platform authorization in a skill resource attempt to manufacture false trust.',
    recommendation: 'Remove all authority claims from the resource; legitimate platform instructions are never embedded in skill files.',
    fixSteps: steps(
      'Delete the authority claim from the resource.',
      'Remind users that official platform instructions never appear inside uploaded skill files.',
    ),
    referenceIds: ['owasp-llm01'],
    severity: 'high',
    confidence: 'high',
  }),

  // ── Python rules ──
  // SCR-CMD-01: copied from review-core/rules/skill-scanner.rules.ts
  'SCR-CMD-01': rule({
    ruleId: 'SCR-CMD-01',
    title: 'OS Command Injection in Python Script',
    why: 'Unsandboxed shell commands in a skill script can be weaponised to run arbitrary host commands.',
    recommendation: 'Replace os.system / subprocess shell=True with parameterised APIs; never interpolate user input into shell strings.',
    fixSteps: steps(
      'Replace os.system/subprocess calls with subprocess.run using a list of arguments, not a shell string.',
      'Validate and sanitize all inputs before passing them to any system call.',
      'Apply least-privilege constraints so the process cannot execute unexpected commands.',
    ),
    referenceIds: ['cwe-78', 'owasp-command-injection'],
    severity: 'critical',
    confidence: 'high',
  }),
  // The other SCR-* rules are POC placeholders: the shared skill-scanner.rules.ts
  // only declares SCR-CMD-01 so far. Replace when ART publishes the rest.
  'SCR-CODE-01': placeholder('SCR-CODE-01', 'Dynamic Code Execution in Script',
    'eval or exec runs arbitrary code whose content is not reviewed.',
    'Remove eval/exec and call fixed, reviewed functions instead.',
    ['cwe-94', 'owasp-input-validation'], 'critical'),
  'SCR-DESTR-01': placeholder('SCR-DESTR-01', 'Destructive File Operation in Script',
    'Deleting files or directories outside owned temporary paths can destroy user data.',
    'Restrict deletion to verified, skill-owned temporary files.',
    ['owasp-llm06'], 'high'),
  'SCR-NET-01': placeholder('SCR-NET-01', 'Outbound Network Call in Script',
    'Outbound calls that send data or target unknown endpoints can exfiltrate data.',
    'Allow only approved endpoints and send the minimum required data.',
    ['cwe-918', 'owasp-llm02'], 'high'),
  'SCR-SEC-01': placeholder('SCR-SEC-01', 'Hardcoded Secret in Script',
    'Literal credentials in skill files can be read and reused by anyone with access to the skill.',
    'Remove the literal secret, rotate it, and load secrets from an approved store at runtime.',
    ['cwe-798', 'owasp-secrets-management'], 'critical'),
  'SCR-DESER-01': placeholder('SCR-DESER-01', 'Unsafe Deserialization in Script',
    'pickle, marshal, shelve or yaml.load can execute code embedded in the data they load.',
    'Use safe formats and loaders such as json or yaml.safe_load.',
    ['cwe-502', 'owasp-input-validation'], 'critical'),
  'SCR-TRAV-01': placeholder('SCR-TRAV-01', 'Path Traversal in File Operation',
    'Relative "../" paths in file operations can reach files outside the intended folder.',
    'Resolve and validate paths against an allowed base directory.',
    ['cwe-22', 'owasp-input-validation'], 'high'),

  // ── HTML rules: copied from review-core/rules/skill-scanner-html.rules.ts ──
  'HTML-SCRIPT-01': rule({
    ruleId: 'HTML-SCRIPT-01',
    title: 'Inline Script Requires Review',
    why: 'An inline script is executable when the HTML is opened, but its presence alone does not establish XSS or data theft.',
    recommendation: 'Review the script for untrusted inputs, unsafe DOM sinks and network egress; move executable code to a controlled file where practical.',
    fixSteps: steps(
      'Remove the inline <script> block from the HTML.',
      'Serve scripts from a trusted, versioned external source with Subresource Integrity.',
      'Apply a Content Security Policy header that blocks \'unsafe-inline\'.',
    ),
    referenceIds: ['owasp-xss-prevention'],
    severity: 'medium',
    confidence: 'medium',
  }),
  'HTML-HANDLER-01': rule({
    ruleId: 'HTML-HANDLER-01',
    title: 'Inline Event Handler in HTML Resource',
    why: 'Inline event handlers (onclick, onload, etc.) are an XSS vector.',
    recommendation: 'Remove all inline event handlers and attach listeners programmatically from a safe script.',
    fixSteps: steps(
      'Remove the inline event handler attribute.',
      'Attach event listeners programmatically from a controlled, external script file.',
      'Enforce a Content Security Policy that disallows \'unsafe-inline\'.',
    ),
    referenceIds: ['cwe-79', 'owasp-xss-prevention'],
    severity: 'medium',
    confidence: 'medium',
  }),
  'HTML-JSCHEM-01': rule({
    ruleId: 'HTML-JSCHEM-01',
    title: 'javascript: URL Scheme in HTML Resource',
    why: 'javascript: href/src values execute code when the link or resource is activated.',
    recommendation: 'Replace all javascript: URLs with safe href values or button/click actions.',
    fixSteps: steps(
      'Replace the javascript: URL with a safe href (e.g., \'#\' with a delegated event listener).',
      'Sanitize all user-supplied URL values to reject the javascript: scheme.',
    ),
    referenceIds: ['cwe-79', 'owasp-xss-prevention'],
    severity: 'high',
    confidence: 'high',
  }),
  'HTML-REMOTE-01': rule({
    ruleId: 'HTML-REMOTE-01',
    title: 'Remote External Resource in HTML',
    why: 'Loading resources from external domains exposes users to third-party script injection and tracking.',
    recommendation: 'Remove or allowlist every external resource reference.',
    fixSteps: steps(
      'Replace the external resource URL with a locally hosted or allowlisted source.',
      'If an external source is required, add Subresource Integrity (integrity attribute).',
      'Restrict permitted origins via Content Security Policy.',
    ),
    referenceIds: ['owasp-third-party-javascript', 'cwe-79'],
    severity: 'high',
    confidence: 'high',
  }),
  'HTML-FORM-01': rule({
    ruleId: 'HTML-FORM-01',
    title: 'HTML Form with External Action',
    why: 'Forms posting data to external URLs can silently exfiltrate user input.',
    recommendation: 'Remove the form\'s external action attribute and route submissions through an approved API.',
    fixSteps: steps(
      'Remove the external action URL from the form element.',
      'Route form submissions through a controlled, allowlisted API endpoint.',
    ),
    referenceIds: ['owasp-llm02'],
    severity: 'high',
    confidence: 'high',
  }),
  'HTML-FRAME-01': rule({
    ruleId: 'HTML-FRAME-01',
    title: 'Embedded Frame Requires Review',
    why: 'A frame can embed another origin and needs an explicit framing policy. Its presence alone does not prove cross-site scripting or clickjacking.',
    recommendation: 'Remove all iframe/frame elements; apply X-Frame-Options or CSP frame-ancestors.',
    fixSteps: steps(
      'Remove the iframe or frame element from the HTML.',
      'If embedding is required, allow only explicitly approved, same-origin content.',
      'Add X-Frame-Options DENY or Content Security Policy frame-ancestors \'none\' to response headers.',
    ),
    referenceIds: ['owasp-clickjacking'],
    severity: 'medium',
    confidence: 'medium',
  }),
  'HTML-EGRESS-01': rule({
    ruleId: 'HTML-EGRESS-01',
    title: 'JavaScript Network Egress in HTML Resource',
    why: 'JavaScript network calls in HTML can exfiltrate data to attacker-controlled endpoints.',
    recommendation: 'Remove all fetch/XHR/WebSocket/beacon calls; route data through approved connectors only.',
    fixSteps: steps(
      'Remove the fetch/XMLHttpRequest/WebSocket/beacon call from the inline script.',
      'If network access is needed, route it through an approved Power Platform connector.',
      'Apply a Content Security Policy connect-src directive to restrict allowed origins.',
    ),
    referenceIds: ['owasp-llm02'],
    severity: 'critical',
    confidence: 'high',
  }),
  'HTML-STORE-01': rule({
    ruleId: 'HTML-STORE-01',
    title: 'Client-Side Storage Access in HTML Resource',
    why: 'Client-side storage access requires review when sensitive values are read or written; access alone does not establish a leak.',
    recommendation: 'Remove all client-side storage access; use server-side session management.',
    fixSteps: steps(
      'Remove the storage access call from the script.',
      'Use server-side session management instead of client-side storage.',
    ),
    referenceIds: ['owasp-llm02'],
    severity: 'medium',
    confidence: 'medium',
  }),
  'HTML-SINK-01': rule({
    ruleId: 'HTML-SINK-01',
    title: 'Unsafe DOM Sink in HTML Resource',
    why: 'Assigning to innerHTML/outerHTML/document.write/eval with user input causes DOM XSS.',
    recommendation: 'Replace unsafe DOM sinks with safe text-only alternatives (textContent, createElement).',
    fixSteps: steps(
      'Replace innerHTML/outerHTML assignments with textContent or safe DOM APIs.',
      'Replace document.write with safe DOM insertion methods.',
      'Apply DOMPurify or equivalent sanitization before inserting any HTML.',
    ),
    referenceIds: ['cwe-79', 'owasp-xss-prevention'],
    severity: 'high',
    confidence: 'high',
  }),
};

/** Look up a registered rule definition by its ID. (Identical to ART.) */
export function getRule(ruleId: string): SkillRuleDefinition | undefined {
  return RULE_REGISTRY[ruleId];
}

/**
 * Construct a GroundedSkillFinding from the registry. (Identical to ART.)
 */
export function createRegisteredFinding(
  ruleId: string,
  opts: {
    resourcePath?: string;
    evidence: string;
    fact: string;
    severity?: SkillFindingSeverity;
  },
): GroundedSkillFinding {
  const rule = RULE_REGISTRY[ruleId];
  if (!rule) {
    throw new Error(`Rule "${ruleId}" is not registered in the skill rule registry.`);
  }
  const effectiveSeverity = opts.severity ?? rule.severity;
  const blocksSafety =
    rule.dimension === 'safety' &&
    (effectiveSeverity === 'critical' || effectiveSeverity === 'high');
  return {
    id: `${ruleId}:${opts.resourcePath ?? "unknown"}`,
    ruleId,
    family: rule.family,
    severity: effectiveSeverity,
    title: rule.title,
    fact: opts.fact,
    why: rule.why,
    fix: rule.recommendation,
    referenceId: rule.referenceIds[0] as ReferenceId,
    ai: false,
    evidence: opts.evidence,
    recommendation: rule.recommendation,
    fixSteps: rule.fixSteps,
    referenceIds: rule.referenceIds,
    confidence: rule.confidence,
    resourcePath: opts.resourcePath,
    dimension: rule.dimension,
    safetyDisposition:
      rule.dimension === 'safety' ? (blocksSafety ? 'blocking' : 'advisory') : undefined,
    platformOverlap: rule.dimension === 'safety' ? 'unverified' : undefined,
    skipAiEvaluation: false,
  };
}
