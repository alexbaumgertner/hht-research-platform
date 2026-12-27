import type { Candidate, FetchCandidatesInput, SourceAdapter, TrialMetadata } from './types.js';
import { candidateId, formatYmd, orderByCursor, resolveSinceDate } from './types.js';
import { safeFetch } from '../net/safeFetch.js';

function buildQuery(keywords: string[]): string {
  return keywords.join(' OR ');
}

type DateStruct = { date?: string };

export type Study = {
  hasResults?: boolean;
  protocolSection?: {
    identificationModule?: {
      nctId?: string;
      briefTitle?: string;
      officialTitle?: string;
    };
    descriptionModule?: {
      briefSummary?: string;
    };
    statusModule?: {
      overallStatus?: string;
      studyFirstPostDateStruct?: DateStruct;
      lastUpdatePostDateStruct?: DateStruct;
      startDateStruct?: DateStruct;
      primaryCompletionDateStruct?: DateStruct;
    };
    sponsorCollaboratorsModule?: {
      leadSponsor?: { name?: string };
    };
    designModule?: {
      phases?: string[];
      enrollmentInfo?: { count?: number };
    };
    armsInterventionsModule?: {
      interventions?: Array<{ type?: string; name?: string }>;
    };
    eligibilityModule?: {
      minimumAge?: string;
      maximumAge?: string;
      sex?: string;
      healthyVolunteers?: boolean;
      eligibilityCriteria?: string;
    };
    contactsLocationsModule?: {
      locations?: Array<{
        city?: string;
        country?: string;
        facility?: string;
        status?: string;
      }>;
    };
  };
};

const MAX_CRITERIA_CHARS = 8000;

function text(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

/** Drops undefined values: a field the registry omits stays absent, never defaulted. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

export function extractTrialMetadata(study: Study): TrialMetadata | undefined {
  const section = study.protocolSection;
  if (!section) return undefined;

  const status = section.statusModule;
  const eligibility = section.eligibilityModule;
  const locations = section.contactsLocationsModule?.locations ?? [];

  const phases = (section.designModule?.phases ?? [])
    .map((p) => p.trim())
    .filter((p) => Boolean(p) && p !== 'NA');
  const countries = [
    ...new Set(locations.map((loc) => text(loc.country)).filter((c) => c !== undefined)),
  ];
  const interventions = (section.armsInterventionsModule?.interventions ?? []).flatMap((item) => {
    const name = text(item.name);
    return name ? [compact({ type: text(item.type), name })] : [];
  });
  const sites = locations
    .map((loc) =>
      compact({
        country: text(loc.country),
        city: text(loc.city),
        facility: text(loc.facility),
        status: text(loc.status),
      }),
    )
    .filter((site) => Object.keys(site).length > 0);

  const meta: TrialMetadata = compact({
    overallStatus: text(status?.overallStatus),
    phases: phases.length > 0 ? phases : undefined,
    countries: countries.length > 0 ? countries : undefined,
    minimumAge: text(eligibility?.minimumAge),
    maximumAge: text(eligibility?.maximumAge),
    sex: text(eligibility?.sex),
    interventions: interventions.length > 0 ? interventions : undefined,
    startDate: text(status?.startDateStruct?.date),
    primaryCompletionDate: text(status?.primaryCompletionDateStruct?.date),
    enrollmentCount: section.designModule?.enrollmentInfo?.count,
    sponsor: text(section.sponsorCollaboratorsModule?.leadSponsor?.name),
    healthyVolunteers: eligibility?.healthyVolunteers,
    eligibilityCriteria: text(eligibility?.eligibilityCriteria)?.slice(0, MAX_CRITERIA_CHARS),
    sites: sites.length > 0 ? sites : undefined,
    hasResults: study.hasResults,
    registryUpdatedAt: parseRegistryDate(status?.lastUpdatePostDateStruct?.date)?.toISOString(),
  });

  return Object.keys(meta).length > 0 ? meta : undefined;
}

/** Registry dates are "YYYY-MM-DD" or "YYYY-MM". */
function parseRegistryDate(value: string | undefined): Date | undefined {
  const match = value?.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!match) return undefined;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3] ?? 1)));
}

/** Query key for the cursor: the last-update day the API filters and sorts on (never the first-post fallback). */
function lastUpdateKey(value: string | undefined): string | undefined {
  const date = parseRegistryDate(value);
  return date ? formatYmd(date) : undefined;
}

export function studyToCandidate(study: Study): Candidate | null {
  const section = study.protocolSection;
  const id = section?.identificationModule?.nctId;
  if (!id) return null;
  const status = section?.statusModule;
  const trialMetadata = extractTrialMetadata(study);
  const cursorKey = lastUpdateKey(status?.lastUpdatePostDateStruct?.date);
  return {
    externalIds: { nctId: id },
    title:
      section?.identificationModule?.briefTitle ||
      section?.identificationModule?.officialTitle ||
      'Untitled',
    abstractOrBody: section?.descriptionModule?.briefSummary,
    originalUrl: `https://clinicaltrials.gov/study/${id}`,
    publishedOrUpdatedAt:
      parseRegistryDate(status?.lastUpdatePostDateStruct?.date) ??
      parseRegistryDate(status?.studyFirstPostDateStruct?.date),
    ...(trialMetadata ? { trialMetadata } : {}),
    sourceType: 'clinicaltrials',
    ...(cursorKey ? { cursorKey } : {}),
  };
}

export async function fetchStudy(nctId: string): Promise<Study> {
  const res = await safeFetch(`https://clinicaltrials.gov/api/v2/studies/${nctId}?format=json`);
  if (!res.ok) {
    throw new Error(`ClinicalTrials.gov study ${nctId} failed: ${res.status}`);
  }
  return (await res.json()) as Study;
}

const MAX_PAGE_SIZE = 1000;

export const clinicalTrialsAdapter: SourceAdapter = {
  /**
   * Sorted by last update ascending so the oldest unprocessed studies come first. The page is
   * widened by the number of excluded ids (all on the boundary day, hence at the start of the
   * order) so excluded studies never eat into `limit`. The result is re-ordered locally anyway.
   */
  async fetchCandidates(input: FetchCandidatesInput): Promise<Candidate[]> {
    const since = resolveSinceDate(input.since, input.bootstrapLookbackDays);
    const sinceYmd = formatYmd(since);
    const excluded = new Set(input.excludeIds ?? []);
    const params = new URLSearchParams({
      'query.term': buildQuery(input.keywords),
      'filter.advanced': `AREA[LastUpdatePostDate]RANGE[${sinceYmd},MAX]`,
      sort: 'LastUpdatePostDate:asc',
      pageSize: String(Math.min(MAX_PAGE_SIZE, input.limit + excluded.size)),
      format: 'json',
    });

    const res = await safeFetch(`https://clinicaltrials.gov/api/v2/studies?${params.toString()}`);
    if (!res.ok) {
      throw new Error(`ClinicalTrials.gov failed: ${res.status}`);
    }
    const json = (await res.json()) as { studies?: Study[] };
    const studies = json.studies ?? [];

    const candidates = studies
      .map(studyToCandidate)
      .filter((c): c is Candidate => c !== null)
      .filter((c) => !excluded.has(candidateId(c) ?? ''));
    return orderByCursor(candidates).slice(0, input.limit);
  },
};
