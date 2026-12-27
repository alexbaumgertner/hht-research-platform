import type { Importance, Locale, ResearchStage, Summary } from '@hht/shared';
import { researchStage, sanitizeHttpUrl } from '@hht/shared';
import type { Where } from 'payload';

/** Reader-facing source categories (five filterable + defensive fallback). */
export type MaterialSource = 'pubmed' | 'trials' | 'news' | 'guideline' | 'social';
export type MaterialSourceOrFallback = MaterialSource | 'unknown';

export type DisplayImportance = 'normal' | 'high';
export type DisplayCategory = 'news' | 'guideline' | 'social';

export type StudyCategory =
  'guideline' | 'review' | 'clinicalStudy' | 'caseReport' | 'trialRegistration';

export type RecruitmentStatus =
  'recruiting' | 'notYetRecruiting' | 'active' | 'completed' | 'other';

export type TrialInfo = {
  recruitmentStatus?: RecruitmentStatus;
  phases: string[];
  /** Plain-words stage; absent when the registry gives no phase. */
  stage?: ResearchStage;
  /** Names of what is tested, as written in the registry (English). */
  interventions: string[];
  countries: string[];
  minimumAge?: string;
  maximumAge?: string;
  sex?: 'all' | 'female' | 'male';
};

export type ReferenceIds = {
  pmid?: string;
  doi?: string;
  nctId?: string;
};

export type Material = {
  id: string;
  source: MaterialSourceOrFallback;
  importance: DisplayImportance;
  date: string | null;
  url: string | null;
  title: string;
  summary: string | null;
  displayedLocale: Locale;
  isFallback: boolean;
  studyCategory?: StudyCategory | null;
  recruitmentStatus?: RecruitmentStatus | null;
  trial?: TrialInfo | null;
};

export const SUMMARY_SECTION_KEYS = [
  'whyItMatters',
  'objective',
  'results',
  'methods',
  'limitations',
] as const;

export type SummarySectionKey = (typeof SUMMARY_SECTION_KEYS)[number];
export type DetailSummary = Partial<Record<SummarySectionKey, string>>;

export type MaterialDetail = {
  id: string;
  source: MaterialSourceOrFallback;
  importance: DisplayImportance;
  date: string | null;
  originalUrl: string | null;
  title: string;
  summary: DetailSummary;
  abstractOrBody: string | null;
  displayedLocale: Locale;
  isFallback: boolean;
  abstractIsFallback: boolean;
  studyCategory?: StudyCategory | null;
  trial?: TrialInfo | null;
  referenceIds?: ReferenceIds | null;
};

/** Ordered chip set for the source filter (FR-025). */
export const MATERIAL_SOURCES: readonly MaterialSource[] = [
  'pubmed',
  'trials',
  'news',
  'guideline',
  'social',
] as const;

/** R3 badge resolution — ingestion sourceType → display source. */
export const SOURCE_TYPE_TO_MATERIAL: Record<string, MaterialSource> = {
  pubmed: 'pubmed',
  clinicaltrials: 'trials',
};

export type PublicationForMaterial = {
  id: string | number;
  title?: string | null;
  sourceType?: string | null;
  importance?: Importance | null;
  publishedOrUpdatedAt?: string | null;
  originalUrl?: string | null;
  abstractOrBody?: string | null;
  summary?: Partial<Summary> | null;
  publicationTypes?: string[] | null;
  externalIds?: {
    pmid?: string | null;
    doi?: string | null;
    nctId?: string | null;
    guid?: string | null;
  } | null;
  trialMetadata?: {
    overallStatus?: string | null;
    phases?: string[] | null;
    countries?: string[] | null;
    minimumAge?: string | null;
    maximumAge?: string | null;
    sex?: string | null;
    interventions?: Array<{ type?: string | null; name?: string | null }> | null;
  } | null;
  monitoredSource?:
    | {
        id?: string | number;
        displayCategory?: DisplayCategory | null;
        type?: string | null;
      }
    | string
    | number
    | null;
};

export type TranslationForMaterial = {
  title?: string | null;
  fields?: Partial<Summary> | null;
};

/**
 * R3: resolve display source from sourceType + optional RSS displayCategory.
 * Unrecognised sourceType → neutral fallback (`unknown`).
 * Empty/missing RSS category → `news`.
 */
export function resolveSource(
  sourceType: string | null | undefined,
  displayCategory?: DisplayCategory | null,
): MaterialSourceOrFallback {
  if (sourceType === 'pubmed') return 'pubmed';
  if (sourceType === 'clinicaltrials') return 'trials';
  if (sourceType === 'rss') {
    if (displayCategory === 'guideline' || displayCategory === 'social') {
      return displayCategory;
    }
    return 'news';
  }
  return 'unknown';
}

/** Collapse four internal importance levels to two display levels. */
export function collapseImportance(importance: Importance | null | undefined): DisplayImportance {
  if (importance === 'critical' || importance === 'high') return 'high';
  return 'normal';
}

function summaryPreview(summary: Partial<Summary> | null | undefined): string | null {
  const objective = summary?.objective?.trim();
  return objective || null;
}

function hasCompleteSummary(fields: Partial<Summary> | null | undefined): boolean {
  return Boolean(
    fields?.objective &&
    fields.methods &&
    fields.results &&
    fields.limitations &&
    fields.whyItMatters,
  );
}

export type LocalizedContent = {
  title: string;
  summary: string | null;
  displayedLocale: Locale;
  isFallback: boolean;
};

export type LocalizedDetailContent = {
  title: string;
  summary: DetailSummary;
  displayedLocale: Locale;
  isFallback: boolean;
};

export function pickNonEmptySections(summary: Partial<Summary> | null | undefined): DetailSummary {
  const out: DetailSummary = {};
  for (const key of SUMMARY_SECTION_KEYS) {
    const value = summary?.[key]?.trim();
    if (value) out[key] = value;
  }
  return out;
}

/**
 * R5 locale resolution for title + summary.
 * Partial miss → English with isFallback.
 */
export function resolveLocalizedContent(input: {
  locale: Locale;
  englishTitle: string;
  englishSummary: Partial<Summary> | null | undefined;
  translation?: TranslationForMaterial | null;
}): LocalizedContent {
  const { locale, englishTitle, englishSummary, translation } = input;
  const englishPreview = summaryPreview(englishSummary);

  if (locale === 'en') {
    return {
      title: englishTitle,
      summary: englishPreview,
      displayedLocale: 'en',
      isFallback: false,
    };
  }

  const translatedTitle = translation?.title?.trim();
  const translatedFields = translation?.fields;
  if (translatedTitle && hasCompleteSummary(translatedFields)) {
    return {
      title: translatedTitle,
      summary: summaryPreview(translatedFields),
      displayedLocale: locale,
      isFallback: false,
    };
  }

  return {
    title: englishTitle,
    summary: englishPreview,
    displayedLocale: 'en',
    isFallback: true,
  };
}

/**
 * Locale resolution for the detail page: full summary sections, empty keys omitted.
 */
export function resolveLocalizedDetail(input: {
  locale: Locale;
  englishTitle: string;
  englishSummary: Partial<Summary> | null | undefined;
  translation?: TranslationForMaterial | null;
}): LocalizedDetailContent {
  const { locale, englishTitle, englishSummary, translation } = input;
  const englishSections = pickNonEmptySections(englishSummary);

  if (locale === 'en') {
    return {
      title: englishTitle,
      summary: englishSections,
      displayedLocale: 'en',
      isFallback: false,
    };
  }

  const translatedTitle = translation?.title?.trim();
  const translatedFields = translation?.fields;
  if (translatedTitle && hasCompleteSummary(translatedFields)) {
    return {
      title: translatedTitle,
      summary: pickNonEmptySections(translatedFields),
      displayedLocale: locale,
      isFallback: false,
    };
  }

  return {
    title: englishTitle,
    summary: englishSections,
    displayedLocale: 'en',
    isFallback: true,
  };
}

/** FR-039: placeholder from source + date when title is empty. */
export function placeholderTitle(source: MaterialSourceOrFallback, date: string | null): string {
  const datePart = date ? new Date(date).toISOString().slice(0, 10) : 'undated';
  return `${source} · ${datePart}`;
}

function extractDisplayCategory(
  monitoredSource: PublicationForMaterial['monitoredSource'],
): DisplayCategory | null {
  if (!monitoredSource || typeof monitoredSource !== 'object') return null;
  const cat = monitoredSource.displayCategory;
  if (cat === 'news' || cat === 'guideline' || cat === 'social') return cat;
  return null;
}

/** Map PubMed publicationTypes / sourceType into a patient-friendly study category. */
export function classifyStudyCategory(
  publicationTypes?: string[] | null,
  sourceType?: string | null,
): StudyCategory | null {
  if (sourceType === 'clinicaltrials') return 'trialRegistration';
  const types = (publicationTypes ?? []).map((t) => t.trim()).filter(Boolean);
  if (types.length === 0) return null;

  if (types.some((t) => /guideline|consensus/i.test(t))) return 'guideline';
  if (
    types.some((t) =>
      /randomized controlled trial|clinical trial|clinical study|observational study|multicenter study|comparative study/i.test(
        t,
      ),
    )
  ) {
    return 'clinicalStudy';
  }
  if (types.some((t) => /systematic review|meta-analysis|\breview\b/i.test(t))) {
    return 'review';
  }
  if (types.some((t) => /case reports?/i.test(t))) return 'caseReport';
  return null;
}

function normalizePhase(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (cleaned === 'EARLY_PHASE1') return 'Early Phase 1';
  const match = cleaned.match(/^PHASE\s*(\d+)$/);
  if (match) return `Phase ${match[1]}`;
  return raw.trim();
}

export function normalizeRecruitmentStatus(
  overallStatus?: string | null,
): RecruitmentStatus | undefined {
  const cleaned = overallStatus?.trim().toUpperCase();
  if (!cleaned) return undefined;
  if (cleaned === 'RECRUITING' || cleaned === 'ENROLLING_BY_INVITATION') return 'recruiting';
  if (cleaned === 'NOT_YET_RECRUITING') return 'notYetRecruiting';
  if (cleaned === 'ACTIVE_NOT_RECRUITING') return 'active';
  if (cleaned === 'COMPLETED') return 'completed';
  return 'other';
}

/** Registry statuses behind the "Recruiting now" filter (spec 008 FR-007). */
export const OPEN_TO_JOIN_STATUSES = [
  'RECRUITING',
  'ENROLLING_BY_INVITATION',
  'NOT_YET_RECRUITING',
] as const;

/**
 * Payload query for the public feed. "Recruiting now" is part of the query, not a filter on
 * its result: a recruiting trial outside the first 200 feed items must still be found.
 */
export function feedQuery(projectId: string | number, recruiting: boolean) {
  const base: Where[] = [{ project: { equals: projectId } }, { feedPublishedAt: { exists: true } }];
  if (!recruiting) return { where: { and: base }, limit: 200 };
  return {
    where: {
      and: [
        ...base,
        { sourceType: { equals: 'clinicaltrials' } },
        { 'trialMetadata.overallStatus': { in: [...OPEN_TO_JOIN_STATUSES] } },
      ],
    },
    // For trials this date is the registry's last update.
    sort: '-publishedOrUpdatedAt',
    limit: 200,
  };
}

export function isOpenToJoin(status?: RecruitmentStatus | null): boolean {
  return status === 'recruiting' || status === 'notYetRecruiting';
}

/** Registry ages ("18 Years") in the reader's language; unknown formats stay as they are. */
export function formatRegistryAge(raw: string, locale: string): string {
  const match = raw.trim().match(/^(\d+)\s+(year|month|week|day|hour|minute)s?$/i);
  if (!match) return raw.trim();
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: match[2].toLowerCase(),
    unitDisplay: 'long',
  }).format(Number(match[1]));
}

export function normalizeTrialInfo(
  raw?: PublicationForMaterial['trialMetadata'],
): TrialInfo | null {
  if (!raw) return null;
  const recruitmentStatus = normalizeRecruitmentStatus(raw.overallStatus);
  const phases = (raw.phases ?? [])
    .map((p) => p?.trim() ?? '')
    .filter((p) => Boolean(p) && p.toUpperCase() !== 'NA')
    .map(normalizePhase);
  const stage = phases.length > 0 ? researchStage(raw.phases) : undefined;
  const interventions = [
    ...new Set((raw.interventions ?? []).map((i) => i?.name?.trim() ?? '').filter(Boolean)),
  ];
  const countries = (raw.countries ?? []).map((c) => c?.trim() ?? '').filter(Boolean);
  const minimumAge = raw.minimumAge?.trim() || undefined;
  const maximumAge = raw.maximumAge?.trim() || undefined;
  const sexRaw = raw.sex?.trim().toUpperCase();
  const sex: TrialInfo['sex'] =
    sexRaw === 'ALL'
      ? 'all'
      : sexRaw === 'FEMALE'
        ? 'female'
        : sexRaw === 'MALE'
          ? 'male'
          : undefined;

  if (
    !recruitmentStatus &&
    phases.length === 0 &&
    interventions.length === 0 &&
    countries.length === 0 &&
    !minimumAge &&
    !maximumAge &&
    !sex
  ) {
    return null;
  }

  return {
    ...(recruitmentStatus ? { recruitmentStatus } : {}),
    phases,
    ...(stage ? { stage } : {}),
    interventions,
    countries,
    ...(minimumAge ? { minimumAge } : {}),
    ...(maximumAge ? { maximumAge } : {}),
    ...(sex ? { sex } : {}),
  };
}

export function extractReferenceIds(
  raw?: PublicationForMaterial['externalIds'],
): ReferenceIds | null {
  if (!raw) return null;
  const pmid = raw.pmid?.trim() || undefined;
  const doi = raw.doi?.trim() || undefined;
  const nctId = raw.nctId?.trim() || undefined;
  if (!pmid && !doi && !nctId) return null;
  return {
    ...(pmid ? { pmid } : {}),
    ...(doi ? { doi } : {}),
    ...(nctId ? { nctId } : {}),
  };
}

/** Single boundary: internal publication → reader-facing Material (R11). */
export function toMaterial(
  publication: PublicationForMaterial,
  locale: Locale,
  translation?: TranslationForMaterial | null,
): Material {
  const source = resolveSource(
    publication.sourceType,
    extractDisplayCategory(publication.monitoredSource),
  );
  const importance = collapseImportance(publication.importance);
  const date = publication.publishedOrUpdatedAt ?? null;
  const url = sanitizeHttpUrl(publication.originalUrl);

  const localized = resolveLocalizedContent({
    locale,
    englishTitle: publication.title?.trim() || '',
    englishSummary: publication.summary,
    translation,
  });

  const title = localized.title.trim() || placeholderTitle(source, date);
  const studyCategory = classifyStudyCategory(publication.publicationTypes, publication.sourceType);
  const recruitmentStatus =
    normalizeRecruitmentStatus(publication.trialMetadata?.overallStatus) ?? null;

  return {
    id: String(publication.id),
    source,
    importance,
    date,
    url,
    title,
    summary: localized.summary,
    displayedLocale: localized.displayedLocale,
    isFallback: localized.isFallback,
    studyCategory,
    recruitmentStatus,
    trial: source === 'trials' ? normalizeTrialInfo(publication.trialMetadata) : null,
  };
}

/** Internal publication → reader-facing Material Detail (003). */
export function toMaterialDetail(
  publication: PublicationForMaterial,
  locale: Locale,
  translation?: TranslationForMaterial | null,
): MaterialDetail {
  const source = resolveSource(
    publication.sourceType,
    extractDisplayCategory(publication.monitoredSource),
  );
  const importance = collapseImportance(publication.importance);
  const date = publication.publishedOrUpdatedAt ?? null;
  const originalUrl = sanitizeHttpUrl(publication.originalUrl);

  const localized = resolveLocalizedDetail({
    locale,
    englishTitle: publication.title?.trim() || '',
    englishSummary: publication.summary,
    translation,
  });

  const title = localized.title.trim() || placeholderTitle(source, date);
  const abstractOrBody = publication.abstractOrBody?.trim() || null;
  const studyCategory = classifyStudyCategory(publication.publicationTypes, publication.sourceType);
  const trial = normalizeTrialInfo(publication.trialMetadata);
  const referenceIds = extractReferenceIds(publication.externalIds);

  return {
    id: String(publication.id),
    source,
    importance,
    date,
    originalUrl,
    title,
    summary: localized.summary,
    abstractOrBody,
    displayedLocale: localized.displayedLocale,
    isFallback: localized.isFallback,
    abstractIsFallback: Boolean(abstractOrBody) && locale !== 'en',
    studyCategory,
    trial,
    referenceIds,
  };
}

export type MaterialsEmptyState = 'empty-project' | 'no-matches' | null;

export type MaterialFilterState = {
  q: string;
  sources: MaterialSource[];
  important: boolean;
};

/**
 * Client-side filter: search ∧ sources ∧ importance.
 * Empty source list = all categories (FR-025).
 */
export function filterMaterials(
  materials: Material[],
  { q, sources, important }: MaterialFilterState,
): Material[] {
  const query = q.trim().toLowerCase();
  const sourceSet = sources.length > 0 ? new Set(sources) : null;

  return materials.filter((m) => {
    if (important && m.importance !== 'high') return false;
    if (sourceSet && !sourceSet.has(m.source as MaterialSource)) {
      // Unknown/fallback sources stay visible only when "all" (empty selection)
      return false;
    }
    if (!query) return true;
    const haystack = `${m.title}\n${m.summary ?? ''}`.toLowerCase();
    return haystack.includes(query);
  });
}

/** Distinguish empty project from over-filtered list (FR-030 / FR-031). */
export function resolveEmptyState(totalCount: number, filteredCount: number): MaterialsEmptyState {
  if (totalCount === 0) return 'empty-project';
  if (filteredCount === 0) return 'no-matches';
  return null;
}

/** Sort newest-first; null dates last (stable among nulls). */
export function sortMaterialsByDateDesc(materials: Material[]): Material[] {
  return [...materials].sort((a, b) => {
    if (a.date === null && b.date === null) return 0;
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return b.date.localeCompare(a.date);
  });
}
