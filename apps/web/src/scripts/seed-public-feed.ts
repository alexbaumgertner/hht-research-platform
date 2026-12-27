/**
 * Seed hht-research with materials across all five source categories,
 * both importance levels, missing summary/date, and partial translations.
 *
 * Local databases only (see lib/databaseTarget.ts); the demo project is created paused.
 *
 * Usage: DATABASE_URL=... PAYLOAD_SECRET=... pnpm --filter @hht/web seed:public-feed
 */
import { getPayload } from 'payload';
import config from '@payload-config';
import { unsubscribeTokenFor } from '@hht/shared';

import { assertLocalDatabaseForScript } from '../lib/databaseTarget';

async function seed() {
  assertLocalDatabaseForScript('seed:public-feed');
  const payload = await getPayload({ config });

  const existingUsers = await payload.find({
    collection: 'users',
    limit: 1,
    overrideAccess: true,
  });

  let ownerId = existingUsers.docs[0]?.id;
  if (!ownerId) {
    const owner = await payload.create({
      collection: 'users',
      data: {
        email: process.env.SEED_OWNER_EMAIL || 'owner@example.com',
        password: process.env.SEED_OWNER_PASSWORD || 'ChangeMe123!',
        roles: ['admin'],
      },
      overrideAccess: true,
    });
    ownerId = owner.id;
  }

  const slug = 'hht-research';
  const existing = await payload.find({
    collection: 'research-projects',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: true,
  });

  let projectId = existing.docs[0]?.id;
  if (!projectId) {
    const project = await payload.create({
      collection: 'research-projects',
      data: {
        name: 'HHT Research',
        slug,
        description: 'Monitoring materials related to Hereditary Hemorrhagic Telangiectasia.',
        keywords: [{ value: 'HHT' }, { value: 'hereditary hemorrhagic telangiectasia' }],
        schedule: 'daily',
        // Demo data must never be picked up by the monitoring worker.
        monitoringStatus: 'paused',
        emailNotificationEnabled: false,
        owner: ownerId,
        hasPublishedDigest: false,
      },
      overrideAccess: true,
    });
    projectId = project.id;
  }

  // Embed partner for e2e (spec 014). Idempotent: always overwrites the same single row.
  await payload.update({
    collection: 'research-projects',
    id: projectId,
    data: {
      embedPartners: [
        {
          name: 'E2E partner',
          key: 'e2e-partner',
          origins: [{ origin: 'http://127.0.0.1:4310' }, { origin: 'http://partner.test' }],
        },
      ],
    },
    overrideAccess: true,
  });

  // A project with no issue, to test the widget's "first issue is coming" state (spec 014 US1 #7).
  const emptySlug = 'embed-empty';
  const emptyPartners = [
    { name: 'E2E partner', key: 'e2e-partner', origins: [{ origin: 'http://127.0.0.1:4310' }] },
  ];
  const emptyExisting = await payload.find({
    collection: 'research-projects',
    where: { slug: { equals: emptySlug } },
    limit: 1,
    overrideAccess: true,
  });
  if (emptyExisting.docs[0]) {
    await payload.update({
      collection: 'research-projects',
      id: emptyExisting.docs[0].id,
      data: { embedPartners: emptyPartners },
      overrideAccess: true,
    });
  } else {
    await payload.create({
      collection: 'research-projects',
      data: {
        name: 'Embed Empty',
        slug: emptySlug,
        description: 'Fixture project without issues.',
        keywords: [{ value: 'empty' }],
        schedule: 'daily',
        monitoringStatus: 'paused',
        emailNotificationEnabled: false,
        owner: ownerId,
        hasPublishedDigest: false,
        embedPartners: emptyPartners,
      },
      overrideAccess: true,
    });
  }

  async function ensureSource(input: {
    type: 'pubmed' | 'clinicaltrials' | 'rss';
    label: string;
    displayCategory?: 'news' | 'guideline' | 'social';
    rssUrl?: string;
  }) {
    const found = await payload.find({
      collection: 'monitored-sources',
      where: {
        and: [{ project: { equals: projectId } }, { label: { equals: input.label } }],
      },
      limit: 1,
      overrideAccess: true,
    });
    if (found.docs[0]) return found.docs[0].id as number;

    const created = await payload.create({
      collection: 'monitored-sources',
      data: {
        project: projectId!,
        type: input.type,
        label: input.label,
        enabled: true,
        ...(input.displayCategory ? { displayCategory: input.displayCategory } : {}),
        ...(input.rssUrl ? { rssUrl: input.rssUrl } : {}),
      },
      overrideAccess: true,
    });
    return created.id as number;
  }

  const pubmedSource = await ensureSource({ type: 'pubmed', label: 'PubMed HHT' });
  const trialsSource = await ensureSource({
    type: 'clinicaltrials',
    label: 'ClinicalTrials HHT',
  });
  const newsSource = await ensureSource({
    type: 'rss',
    label: 'HHT News RSS',
    displayCategory: 'news',
    rssUrl: 'https://example.com/hht-news.rss',
  });
  const guidelineSource = await ensureSource({
    type: 'rss',
    label: 'HHT Guidelines RSS',
    displayCategory: 'guideline',
    rssUrl: 'https://example.com/hht-guidelines.rss',
  });
  const socialSource = await ensureSource({
    type: 'rss',
    label: 'HHT Social RSS',
    displayCategory: 'social',
    rssUrl: 'https://example.com/hht-social.rss',
  });

  const run = await payload.create({
    collection: 'monitoring-runs',
    data: {
      project: projectId,
      status: 'completed',
      triggeredBy: 'manual',
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      stats: {
        candidates: 8,
        deduped: 0,
        irrelevant: 0,
        summarized: 8,
        published: 8,
      },
    },
    overrideAccess: true,
  });

  const samples: Array<{
    key: string;
    title: string;
    importance: 'critical' | 'high' | 'medium' | 'low';
    sourceType: 'pubmed' | 'clinicaltrials' | 'rss';
    monitoredSource: number;
    objective?: string;
    publishedOrUpdatedAt?: string | null;
    url: string;
    translateDe?: boolean;
    includeAbstract?: boolean;
    publicationTypes?: string[];
    trialMetadata?: {
      overallStatus?: string;
      phases?: string[];
      countries?: string[];
      minimumAge?: string;
      maximumAge?: string;
      sex?: string;
      interventions?: Array<{ type?: string; name: string }>;
      hasResults?: boolean;
    };
  }> = [
    {
      key: 'pubmed-high',
      title: 'Bevacizumab for severe HHT-related epistaxis',
      importance: 'critical',
      sourceType: 'pubmed',
      monitoredSource: pubmedSource,
      objective: 'Evaluate systemic bevacizumab for refractory epistaxis in HHT.',
      publishedOrUpdatedAt: '2026-08-20T10:00:00.000Z',
      url: 'https://pubmed.ncbi.nlm.nih.gov/seed-pubmed/',
      translateDe: true,
      publicationTypes: ['Clinical Trial'],
    },
    {
      key: 'trials',
      title: 'Phase II trial of anti-angiogenic therapy in HHT',
      importance: 'high',
      sourceType: 'clinicaltrials',
      monitoredSource: trialsSource,
      objective: 'Assess safety of anti-angiogenic therapy.',
      publishedOrUpdatedAt: '2026-08-18T10:00:00.000Z',
      url: 'https://clinicaltrials.gov/study/NCTSEED',
      trialMetadata: {
        overallStatus: 'RECRUITING',
        phases: ['PHASE2'],
        countries: ['United States', 'Germany'],
        minimumAge: '18 Years',
        maximumAge: '75 Years',
        sex: 'ALL',
        interventions: [{ type: 'DRUG', name: 'Seed antiangiogenic drug' }],
        hasResults: false,
      },
    },
    {
      key: 'news',
      title: 'New screening clinic opens for HHT families',
      importance: 'medium',
      sourceType: 'rss',
      monitoredSource: newsSource,
      objective: 'Clinic opening announcement covering pulmonary AVM screening.',
      publishedOrUpdatedAt: '2026-08-15T10:00:00.000Z',
      url: 'https://example.com/news/hht-clinic',
    },
    {
      key: 'guideline',
      title: 'Updated international guidelines for HHT management',
      importance: 'high',
      sourceType: 'rss',
      monitoredSource: guidelineSource,
      objective: 'Consensus recommendations for diagnosis and treatment.',
      publishedOrUpdatedAt: '2026-08-12T10:00:00.000Z',
      url: 'https://example.com/guidelines/hht-2026',
    },
    {
      key: 'social',
      title: 'Patient community thread on epistaxis care',
      importance: 'low',
      sourceType: 'rss',
      monitoredSource: socialSource,
      objective: 'Community discussion of home care strategies.',
      publishedOrUpdatedAt: '2026-08-10T10:00:00.000Z',
      url: 'https://example.com/social/hht-thread',
    },
    {
      key: 'no-summary',
      title: 'Brief note without structured summary',
      importance: 'medium',
      sourceType: 'pubmed',
      monitoredSource: pubmedSource,
      publishedOrUpdatedAt: '2026-08-08T10:00:00.000Z',
      url: 'https://pubmed.ncbi.nlm.nih.gov/seed-nosummary/',
    },
    {
      key: 'no-date',
      title: 'Undated registry entry for hepatic AVM',
      importance: 'low',
      sourceType: 'clinicaltrials',
      monitoredSource: trialsSource,
      objective: 'Registry entry missing a source publish date.',
      publishedOrUpdatedAt: null,
      url: 'https://clinicaltrials.gov/study/NCTSEEDNODATE',
    },
    {
      key: 'no-abstract',
      title: 'Trial protocol with summary but no stored abstract',
      importance: 'medium',
      sourceType: 'clinicaltrials',
      monitoredSource: trialsSource,
      objective: 'Protocol summary without collected abstract text.',
      publishedOrUpdatedAt: '2026-08-06T10:00:00.000Z',
      url: 'https://clinicaltrials.gov/study/NCTSEEDNOABS',
      includeAbstract: false,
      trialMetadata: { overallStatus: 'COMPLETED', phases: ['PHASE1'] },
    },
  ];

  const publicationIdsByKey = new Map<string, string | number>();

  for (const sample of samples) {
    const existingPub = await payload.find({
      collection: 'publications',
      where: {
        and: [
          { project: { equals: projectId } },
          { dedupeKey: { equals: `seed:${slug}:${sample.key}` } },
        ],
      },
      limit: 1,
      overrideAccess: true,
    });

    let pubId = existingPub.docs[0]?.id;
    if (!pubId) {
      const pub = await payload.create({
        collection: 'publications',
        data: {
          project: projectId,
          dedupeKey: `seed:${slug}:${sample.key}`,
          title: sample.title,
          ...(sample.includeAbstract === false
            ? {}
            : { abstractOrBody: sample.objective || sample.title }),
          sourceType: sample.sourceType,
          originalUrl: sample.url,
          relevance: 'relevant',
          importance: sample.importance,
          ...(sample.objective
            ? {
                summary: {
                  objective: sample.objective,
                  methods: 'Narrative methods for seed data.',
                  results: 'Illustrative results for public feed testing.',
                  limitations: 'Seed data is not a real study.',
                  whyItMatters: 'Provides mixed materials for UI verification.',
                },
              }
            : {}),
          ...(sample.publishedOrUpdatedAt
            ? { publishedOrUpdatedAt: sample.publishedOrUpdatedAt }
            : {}),
          ...(sample.publicationTypes ? { publicationTypes: sample.publicationTypes } : {}),
          ...(sample.trialMetadata ? { trialMetadata: sample.trialMetadata } : {}),
          firstSeenRun: run.id,
          monitoredSource: sample.monitoredSource,
          externalIds:
            sample.sourceType === 'clinicaltrials'
              ? { nctId: `NCT-${sample.key.toUpperCase()}` }
              : { pmid: `SEED-${sample.key}` },
        },
        overrideAccess: true,
      });
      pubId = pub.id;
    }
    publicationIdsByKey.set(sample.key, pubId);

    if (sample.translateDe) {
      const existingTr = await payload.find({
        collection: 'content-translations',
        where: {
          and: [{ publication: { equals: pubId } }, { locale: { equals: 'de' } }],
        },
        limit: 1,
        overrideAccess: true,
      });
      if (!existingTr.docs[0]) {
        await payload.create({
          collection: 'content-translations',
          data: {
            publication: pubId,
            locale: 'de',
            title: 'Bevacizumab bei schwerer HHT-bedingter Epistaxis',
            fields: {
              objective:
                'Bewertung von systemischem Bevacizumab bei therapierefraktärer Epistaxis bei HHT.',
              methods: 'Narrative Methoden für Seed-Daten.',
              results: 'Illustrative Ergebnisse für die öffentliche Feed-Prüfung.',
              limitations: 'Seed-Daten sind keine echte Studie.',
              whyItMatters: 'Stellt gemischte Materialien für die UI-Prüfung bereit.',
            },
          },
          overrideAccess: true,
        });
      }
    }
  }

  const pub = (key: string) => {
    const id = publicationIdsByKey.get(key);
    if (id == null) throw new Error(`Missing seed publication: ${key}`);
    // Postgres ids are numeric; the generated Payload types require `number`.
    return id as number;
  };

  async function ensureDigest(input: {
    publishedAt: string;
    publicationKeys: string[];
    matchPublicationKeys?: boolean;
    issueTextStatus?: 'pending' | 'ready' | 'failed';
    hiddenFromPublic?: boolean;
    issueSummaryPoints?: Array<{ text: string; items: number[] }>;
    issueItemSentences?: Array<{ publication: number; sentence: string }>;
  }) {
    const publications = input.publicationKeys.map(pub);
    const existing = await payload.find({
      collection: 'digests',
      where: {
        and: [{ project: { equals: projectId } }, { publishedAt: { equals: input.publishedAt } }],
      },
      limit: 1,
      overrideAccess: true,
    });
    let existingDigest: (typeof existing.docs)[number] | undefined = existing.docs[0];
    if (!existingDigest && input.matchPublicationKeys) {
      // Keep the rolling demo issue idempotent across days, preserving its
      // translations and avoiding a new issue on every seed run.
      const candidates = await payload.find({
        collection: 'digests',
        where: {
          and: [
            { project: { equals: projectId } },
            { issueTextStatus: { equals: 'ready' } },
            { hiddenFromPublic: { not_equals: true } },
          ],
        },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      });
      const expected = publications.map(String).sort().join(',');
      existingDigest = candidates.docs.find(
        (digest) =>
          (digest.publications ?? [])
            .map((publication: unknown) =>
              String(
                typeof publication === 'object' && publication !== null && 'id' in publication
                  ? publication.id
                  : publication,
              ),
            )
            .sort()
            .join(',') === expected,
      );
    }

    const data = {
      project: projectId,
      run: run.id,
      publishedAt: input.publishedAt,
      publications,
      ...(input.hiddenFromPublic ? { hiddenFromPublic: true } : {}),
      ...(input.issueTextStatus ? { issueTextStatus: input.issueTextStatus } : {}),
      ...(input.issueSummaryPoints ? { issueSummaryPoints: input.issueSummaryPoints } : {}),
      ...(input.issueItemSentences ? { issueItemSentences: input.issueItemSentences } : {}),
    };

    if (existingDigest) {
      await payload.update({
        collection: 'digests',
        id: existingDigest.id,
        data,
        overrideAccess: true,
      });
      return existingDigest.id;
    }

    const created = await payload.create({
      collection: 'digests',
      data,
      overrideAccess: true,
    });
    return created.id;
  }

  const readyPubKeys = ['pubmed-high', 'trials', 'news', 'guideline'] as const;
  const recentIssueDate = new Date();
  recentIssueDate.setUTCDate(recentIssueDate.getUTCDate() - 1);
  recentIssueDate.setUTCHours(12, 0, 0, 0);
  const readyIssueId = await ensureDigest({
    publishedAt: recentIssueDate.toISOString(),
    publicationKeys: [...readyPubKeys],
    matchPublicationKeys: true,
    issueTextStatus: 'ready',
    issueSummaryPoints: [
      {
        text: 'Researchers are exploring new treatment options for severe nosebleeds.',
        items: [pub('pubmed-high'), pub('news')],
      },
      {
        text: 'A new clinical study is recruiting participants.',
        items: [pub('trials')],
      },
      {
        text: 'Updated care guidelines were published for families.',
        items: [pub('guideline')],
      },
    ],
    issueItemSentences: [
      {
        publication: pub('pubmed-high'),
        sentence:
          'A study looked at a medicine that may help with severe nosebleeds in people with HHT.',
      },
      {
        publication: pub('trials'),
        sentence:
          'Researchers registered a phase II study; no results are available yet because the study is still recruiting.',
      },
      {
        publication: pub('news'),
        sentence: 'A new screening clinic opened to help families get checked earlier.',
      },
      {
        publication: pub('guideline'),
        sentence: 'Experts published updated recommendations for day-to-day care.',
      },
    ],
  });

  const pendingIssueId = await ensureDigest({
    publishedAt: '2026-09-21T12:00:00.000Z',
    publicationKeys: ['no-summary', 'no-abstract'],
    issueTextStatus: 'pending',
  });

  const hiddenIssueId = await ensureDigest({
    publishedAt: '2026-09-14T12:00:00.000Z',
    publicationKeys: ['social', 'no-date'],
    issueTextStatus: 'ready',
    hiddenFromPublic: true,
    issueSummaryPoints: [
      {
        text: 'This hidden issue should not appear in the public archive.',
        items: [pub('social')],
      },
    ],
    issueItemSentences: [
      {
        publication: pub('social'),
        sentence: 'Patients shared practical tips for managing nosebleeds at home.',
      },
      {
        publication: pub('no-date'),
        sentence: 'A registry entry was added without a published date.',
      },
    ],
  });

  const singleFlightIssueId = await ensureDigest({
    publishedAt: '2026-09-07T12:00:00.000Z',
    publicationKeys: ['pubmed-high', 'trials'],
    issueTextStatus: 'ready',
    issueSummaryPoints: [
      {
        text: 'Reserved for translation single-flight tests.',
        items: [pub('pubmed-high'), pub('trials')],
      },
    ],
    issueItemSentences: [
      {
        publication: pub('pubmed-high'),
        sentence: 'A medicine may help with severe nosebleeds.',
      },
      {
        publication: pub('trials'),
        sentence: 'A study is recruiting; no results are available yet.',
      },
    ],
  });

  const unpublishedExisting = await payload.find({
    collection: 'publications',
    where: {
      and: [
        { project: { equals: projectId } },
        { dedupeKey: { equals: `seed:${slug}:unpublished` } },
      ],
    },
    limit: 1,
    overrideAccess: true,
  });
  let unpublishedId = unpublishedExisting.docs[0]?.id;
  if (!unpublishedId) {
    const unpublished = await payload.create({
      collection: 'publications',
      data: {
        project: projectId,
        dedupeKey: `seed:${slug}:unpublished`,
        title: 'Unpublished item that must not appear publicly',
        abstractOrBody: 'Secret abstract that must not leak.',
        sourceType: 'pubmed',
        originalUrl: 'https://example.com/unpublished',
        relevance: 'relevant',
        importance: 'high',
        firstSeenRun: run.id,
        monitoredSource: pubmedSource,
        externalIds: { pmid: 'SEED-unpublished' },
      },
      overrideAccess: true,
    });
    unpublishedId = unpublished.id;
  }

  const secret = process.env.PAYLOAD_SECRET || 'dev-secret-change-me';
  for (const subscriber of [
    { email: 'subscriber-en@example.com', language: 'en' as const },
    { email: 'subscriber-ru@example.com', language: 'ru' as const },
  ]) {
    const existingSubscriber = await payload.find({
      collection: 'subscribers',
      where: {
        and: [{ project: { equals: projectId } }, { email: { equals: subscriber.email } }],
      },
      limit: 1,
      overrideAccess: true,
    });
    if (existingSubscriber.docs[0]) continue;
    const created = await payload.create({
      collection: 'subscribers',
      data: {
        project: projectId,
        email: subscriber.email,
        language: subscriber.language,
        source: 'other',
        status: 'confirmed',
        consentAt: new Date().toISOString(),
        unsubscribeTokenHash: `seed-${subscriber.language}`,
      },
      overrideAccess: true,
    });
    const token = unsubscribeTokenFor(created.id, secret);
    await payload.update({
      collection: 'subscribers',
      id: created.id,
      data: { unsubscribeTokenHash: token.hash },
      overrideAccess: true,
    });
  }

  console.log(`Seeded project "${slug}" with ${publicationIdsByKey.size} materials.`);
  console.log(`Unpublished id for not-found check: ${unpublishedId}`);
  console.log(`Ready issue id: ${readyIssueId}`);
  console.log(`Pending issue id: ${pendingIssueId}`);
  console.log(`Hidden issue id: ${hiddenIssueId}`);
  console.log(`Single-flight issue id: ${singleFlightIssueId}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
