import { researchStage } from './trialStage.js';

describe('researchStage (spec 008)', () => {
  it.each([
    [['EARLY_PHASE1'], 'earlySafety'],
    [['PHASE1'], 'earlySafety'],
    [['PHASE2'], 'effectiveness'],
    [['PHASE3'], 'confirming'],
    [['PHASE4'], 'approved'],
    [['NA'], 'observational'],
    [[], 'observational'],
    [['SOMETHING_NEW'], 'unknown'],
    [null, 'unknown'],
    [undefined, 'unknown'],
  ])('maps %j to %s', (phases, stage) => {
    expect(researchStage(phases)).toBe(stage);
  });

  it('labels a combined trial by its earliest phase', () => {
    expect(researchStage(['PHASE2', 'PHASE1'])).toBe('earlySafety');
    expect(researchStage(['PHASE2', 'PHASE3'])).toBe('effectiveness');
  });
});
