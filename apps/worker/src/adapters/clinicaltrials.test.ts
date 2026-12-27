import { readFileSync } from 'node:fs';

import { extractTrialMetadata, studyToCandidate, type Study } from './clinicaltrials.js';

describe('studyToCandidate', () => {
  it('uses the last update post date as publishedOrUpdatedAt', () => {
    const candidate = studyToCandidate({
      protocolSection: {
        identificationModule: { nctId: 'NCT00000001', briefTitle: 'A trial' },
        descriptionModule: { briefSummary: 'Summary.' },
        statusModule: {
          overallStatus: 'RECRUITING',
          studyFirstPostDateStruct: { date: '2026-06-25' },
          lastUpdatePostDateStruct: { date: '2026-08-21' },
        },
        designModule: {
          phases: ['PHASE2', 'NA'],
        },
        eligibilityModule: {
          minimumAge: '18 Years',
          maximumAge: '75 Years',
          sex: 'ALL',
        },
        contactsLocationsModule: {
          locations: [
            { city: 'Boston', country: 'United States' },
            { city: 'New York', country: 'United States' },
            { city: 'Berlin', country: 'Germany' },
          ],
        },
      },
    });
    expect(candidate?.publishedOrUpdatedAt?.toISOString()).toBe('2026-08-21T00:00:00.000Z');
    expect(candidate?.externalIds).toEqual({ nctId: 'NCT00000001' });
    expect(candidate?.originalUrl).toBe('https://clinicaltrials.gov/study/NCT00000001');
    expect(candidate?.trialMetadata).toEqual({
      overallStatus: 'RECRUITING',
      phases: ['PHASE2'],
      countries: ['United States', 'Germany'],
      minimumAge: '18 Years',
      maximumAge: '75 Years',
      sex: 'ALL',
      sites: [
        { city: 'Boston', country: 'United States' },
        { city: 'New York', country: 'United States' },
        { city: 'Berlin', country: 'Germany' },
      ],
      registryUpdatedAt: '2026-08-21T00:00:00.000Z',
    });
  });

  it('falls back to the first post date, and tolerates missing dates', () => {
    const firstPostOnly = studyToCandidate({
      protocolSection: {
        identificationModule: { nctId: 'NCT00000002', briefTitle: 'B' },
        statusModule: { studyFirstPostDateStruct: { date: '2026-06' } },
      },
    });
    expect(firstPostOnly?.publishedOrUpdatedAt?.toISOString()).toBe('2026-06-01T00:00:00.000Z');
    expect(firstPostOnly?.trialMetadata).toBeUndefined();

    const undated = studyToCandidate({
      protocolSection: { identificationModule: { nctId: 'NCT00000003', briefTitle: 'C' } },
    });
    expect(undated?.publishedOrUpdatedAt).toBeUndefined();
  });

  it('skips studies without an NCT id', () => {
    expect(studyToCandidate({ protocolSection: {} })).toBeNull();
  });

  it('returns undefined trialMetadata when protocol modules have no recruitment fields', () => {
    expect(
      extractTrialMetadata({ protocolSection: { designModule: { phases: ['NA'] } } }),
    ).toBeUndefined();
  });
});

describe('cursor key (spec 004)', () => {
  it('is the last-update day, even if only first-post is present for display', () => {
    const withUpdate = studyToCandidate({
      protocolSection: {
        identificationModule: { nctId: 'NCT00000002' },
        statusModule: {
          studyFirstPostDateStruct: { date: '2026-06-25' },
          lastUpdatePostDateStruct: { date: '2026-08-21' },
        },
      },
    });
    expect(withUpdate?.cursorKey).toBe('2026-08-21');

    const firstPostOnly = studyToCandidate({
      protocolSection: {
        identificationModule: { nctId: 'NCT00000003' },
        statusModule: { studyFirstPostDateStruct: { date: '2026-06-25' } },
      },
    });
    expect(firstPostOnly?.publishedOrUpdatedAt).toBeDefined();
    expect(firstPostOnly?.cursorKey).toBeUndefined();
  });
});

describe('extended trial metadata (spec 008 FR-001 to FR-003)', () => {
  const base = { identificationModule: { nctId: 'NCT00000009' } };

  it('extracts interventions, dates, sites, sponsor, enrolment, criteria and hasResults', () => {
    const meta = extractTrialMetadata({
      hasResults: false,
      protocolSection: {
        ...base,
        statusModule: {
          overallStatus: 'RECRUITING',
          startDateStruct: { date: '2026-08' },
          primaryCompletionDateStruct: { date: '2028-03-31' },
          lastUpdatePostDateStruct: { date: '2026-12-01' },
        },
        sponsorCollaboratorsModule: { leadSponsor: { name: 'Example Sponsor' } },
        designModule: { phases: ['PHASE3'], enrollmentInfo: { count: 0 } },
        armsInterventionsModule: {
          interventions: [
            { type: 'DRUG', name: ' Drug A ' },
            { name: 'Placebo' },
            { type: 'DEVICE' },
          ],
        },
        eligibilityModule: {
          healthyVolunteers: false,
          eligibilityCriteria: `Inclusion ${'x'.repeat(9000)}`,
        },
        contactsLocationsModule: {
          locations: [
            { facility: 'Clinic', city: 'Paris', country: 'France', status: 'RECRUITING' },
            {},
          ],
        },
      },
    });

    expect(meta).toMatchObject({
      interventions: [{ type: 'DRUG', name: 'Drug A' }, { name: 'Placebo' }],
      startDate: '2026-08',
      primaryCompletionDate: '2028-03-31',
      enrollmentCount: 0,
      sponsor: 'Example Sponsor',
      healthyVolunteers: false,
      sites: [{ facility: 'Clinic', city: 'Paris', country: 'France', status: 'RECRUITING' }],
      hasResults: false,
      registryUpdatedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(meta?.eligibilityCriteria).toHaveLength(8000);
  });

  it('keeps every country (no cap of 10)', () => {
    const locations = Array.from({ length: 14 }, (_, i) => ({ country: `Country ${i}` }));
    const meta = extractTrialMetadata({
      protocolSection: { ...base, contactsLocationsModule: { locations } },
    });
    expect(meta?.countries).toHaveLength(14);
  });

  it('omits missing fields instead of defaulting them', () => {
    expect(
      extractTrialMetadata({
        protocolSection: { ...base, statusModule: { overallStatus: 'COMPLETED' } },
      }),
    ).toEqual({ overallStatus: 'COMPLETED' });
  });
});

describe('real registry responses (spec 008 T001)', () => {
  const load = (id: string) =>
    extractTrialMetadata(
      JSON.parse(
        readFileSync(`src/adapters/__fixtures__/clinicaltrials/${id}.json`, 'utf8'),
      ) as Study,
    );

  it('reads a recruiting phase 3 trial with sites in 11 countries', () => {
    const meta = load('NCT07743671');
    expect(meta).toMatchObject({
      overallStatus: 'RECRUITING',
      phases: ['PHASE3'],
      interventions: [
        { type: 'DRUG', name: 'Engasertib' },
        { type: 'DRUG', name: 'Placebo' },
      ],
      startDate: '2026-11-02',
      primaryCompletionDate: '2028-06',
      enrollmentCount: 240,
      sponsor: 'Vaderis Therapeutics AG',
      healthyVolunteers: false,
      hasResults: false,
      registryUpdatedAt: '2026-12-07T00:00:00.000Z',
    });
    expect(meta?.sites).toHaveLength(24);
    expect(meta?.sites?.[0]).toEqual({
      country: expect.any(String),
      city: expect.any(String),
      facility: expect.any(String),
      status: expect.any(String),
    });
    expect(meta?.countries).toHaveLength(11);
    expect(meta?.eligibilityCriteria).toMatch(/inclusion/i);
  });

  it('keeps both phases of a combined trial', () => {
    expect(load('NCT07601425')?.phases).toEqual(['PHASE1', 'PHASE2']);
  });

  it('omits what an observational study without interventions or sites does not state', () => {
    const meta = load('NCT07886632');
    expect(meta?.overallStatus).toBe('NOT_YET_RECRUITING');
    for (const key of ['phases', 'interventions', 'sites', 'countries', 'maximumAge']) {
      expect(meta).not.toHaveProperty(key);
    }
  });

  it('reads an invitation-only study and a completed one with posted results', () => {
    expect(load('NCT07445347')?.overallStatus).toBe('ENROLLING_BY_INVITATION');
    expect(load('NCT03152019')).toMatchObject({ overallStatus: 'COMPLETED', hasResults: true });
  });
});
