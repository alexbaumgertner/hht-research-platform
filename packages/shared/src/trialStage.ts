/** Honest research-stage labels for patients (spec 008, User Story 2 scenario 3). */
export const RESEARCH_STAGES = [
  'preclinical',
  'earlySafety',
  'effectiveness',
  'confirming',
  'approved',
  'observational',
  'unknown',
] as const;
export type ResearchStage = (typeof RESEARCH_STAGES)[number];

const PHASE_STAGE: Array<[RegExp, ResearchStage]> = [
  [/^(EARLY_)?PHASE\s*1$/, 'earlySafety'],
  [/^PHASE\s*2$/, 'effectiveness'],
  [/^PHASE\s*3$/, 'confirming'],
  [/^PHASE\s*4$/, 'approved'],
];

/**
 * Stage of a registered trial from its ClinicalTrials.gov phases. A combined trial
 * (e.g. phase 1/2) gets the earliest stage, so it never looks more advanced than it is.
 * `NA` or an empty list means the registry gives no phase (observational, device, …);
 * a missing list means we do not know.
 */
export function researchStage(phases: readonly string[] | null | undefined): ResearchStage {
  if (!phases) return 'unknown';
  const cleaned = phases.map((p) => p.trim().toUpperCase()).filter((p) => p && p !== 'NA');
  if (cleaned.length === 0) return 'observational';
  for (const [pattern, stage] of PHASE_STAGE) {
    if (cleaned.some((p) => pattern.test(p))) return stage;
  }
  return 'unknown';
}
