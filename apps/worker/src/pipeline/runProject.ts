import { CONTENT_TRANSLATION_LOCALES, dedupeKey, type Summary } from '@hht/shared';
import type { CmsClient, CmsId } from '../cms/client.js';
import { pubmedAdapter } from '../adapters/pubmed.js';
import { clinicalTrialsAdapter } from '../adapters/clinicaltrials.js';
import { rssAdapter } from '../adapters/rss.js';
import type { SourceAdapter } from '../adapters/types.js';
import { classifyRelevance, summarizeAndRank } from './ai.js';
import { translateSummary } from './translate.js';
import {
  formatDigestStepError,
  resolveRunStatus,
  shouldPublishDigest,
  sourceSince,
  statusAfterDigestStepFailure,
} from './publish.js';
import { BACKLOG_ERROR_AFTER_RUNS, selectBatch, type CursorState } from './cursor.js';
import { sendDigestPublishedEmail } from '../notify/digestEmail.js';
import { logError, logInfo } from '../log.js';

const adapters: Record<'pubmed' | 'clinicaltrials' | 'rss', SourceAdapter> = {
  pubmed: pubmedAdapter,
  clinicaltrials: clinicalTrialsAdapter,
  rss: rssAdapter,
};

function shouldTranslateOnPublish(): boolean {
  const raw = process.env.TRANSLATE_ON_PUBLISH;
  if (raw === undefined || raw === '') return true;
  return raw !== '0' && raw.toLowerCase() !== 'false';
}

async function pregenerateTranslations(
  cms: CmsClient,
  publications: Array<{ id: string | number; title: string; summary: Summary }>,
): Promise<void> {
  if (!shouldTranslateOnPublish()) return;

  for (const pub of publications) {
    for (const locale of CONTENT_TRANSLATION_LOCALES) {
      try {
        const { title, ...fields } = await translateSummary(pub.title, pub.summary, locale);
        await cms.createContentTranslation({
          publication: pub.id,
          locale,
          title,
          fields,
        });
      } catch (err) {
        logError('translation failed', err, { publicationId: pub.id, locale });
      }
    }
  }
}

export type ProjectForRun = {
  id: CmsId;
  name: string;
  slug: string;
  keywords: string[];
  lastSuccessfulRunAt: string | null;
  bootstrapLookbackDays: number;
  emailNotificationEnabled: boolean;
  ownerEmail?: string;
  sources: Array<{
    id: CmsId;
    type: 'pubmed' | 'clinicaltrials' | 'rss';
    rssUrl?: string | null;
    enabled: boolean;
    lastSuccessfulFetchAt?: string | null;
    cursorState?: CursorState | null;
  }>;
};

/** Seams for tests; production uses the real adapters and AI calls. */
export type RunProjectDeps = {
  adapters?: Record<'pubmed' | 'clinicaltrials' | 'rss', SourceAdapter>;
  classifyRelevance?: typeof classifyRelevance;
  summarizeAndRank?: typeof summarizeAndRank;
};

export async function runProject(
  cms: CmsClient,
  project: ProjectForRun,
  triggeredBy: 'schedule' | 'manual' = 'schedule',
  deps: RunProjectDeps = {},
): Promise<void> {
  const sourceAdapters = deps.adapters ?? adapters;
  const classify = deps.classifyRelevance ?? classifyRelevance;
  const summarize = deps.summarizeAndRank ?? summarizeAndRank;
  // Watermarks use the run start: items indexed while the run is in progress
  // are picked up next time instead of falling into a gap.
  const startedAt = new Date().toISOString();
  const created = await cms.createRun(project.id, triggeredBy);
  const runId = created.doc.id;

  const sourceResults: Array<{
    sourceId: string;
    status: 'success' | 'failure';
    error?: string;
    fetchedCount: number;
    acceptedCount: number;
    remainingCount: number;
  }> = [];

  const stats = {
    candidates: 0,
    deduped: 0,
    irrelevant: 0,
    summarized: 0,
    published: 0,
  };

  const qualifying: Array<{ id: string | number; title: string; summary: Summary }> = [];

  for (const source of project.sources.filter((s) => s.enabled)) {
    try {
      const adapter = sourceAdapters[source.type];
      const prevState = source.cursorState ?? null;
      // batchSize + 1 reveals whether anything is left over after this run's batch.
      const fetched = await adapter.fetchCandidates({
        keywords: project.keywords,
        since: sourceSince(source, project),
        bootstrapLookbackDays: project.bootstrapLookbackDays,
        limit: cms.batchSize + 1,
        excludeIds: prevState?.processedIds,
        rssUrl: source.rssUrl || undefined,
      });
      const selection = selectBatch(fetched, cms.batchSize, prevState, startedAt);
      const batch = selection.batch;
      stats.candidates += batch.length;
      let accepted = 0;

      for (const candidate of batch) {
        const key = dedupeKey(candidate.externalIds, candidate.title, candidate.sourceType);
        const existing = await cms.findPublicationByDedupe(project.id, key);
        if (existing) {
          if (candidate.trialMetadata) {
            try {
              await cms.updatePublication(existing.id, {
                trialMetadata: candidate.trialMetadata,
                ...(candidate.publishedOrUpdatedAt
                  ? { publishedOrUpdatedAt: candidate.publishedOrUpdatedAt.toISOString() }
                  : {}),
              });
            } catch (err) {
              logError('trial metadata refresh failed', err, {
                projectId: project.id,
                publicationId: existing.id,
              });
            }
          }
          stats.deduped += 1;
          continue;
        }

        const relevant = await classify({
          title: candidate.title,
          abstractOrBody: candidate.abstractOrBody,
          keywords: project.keywords,
        });

        if (!relevant) {
          stats.irrelevant += 1;
          await cms.createPublication({
            project: project.id,
            externalIds: candidate.externalIds,
            dedupeKey: key,
            title: candidate.title,
            abstractOrBody: candidate.abstractOrBody,
            sourceType: candidate.sourceType,
            originalUrl: candidate.originalUrl,
            publishedOrUpdatedAt: candidate.publishedOrUpdatedAt?.toISOString(),
            publicationTypes: candidate.publicationTypes,
            ...(candidate.trialMetadata ? { trialMetadata: candidate.trialMetadata } : {}),
            relevance: 'irrelevant',
            firstSeenRun: runId,
            monitoredSource: source.id,
          });
          continue;
        }

        const { importance, summary } = await summarize({
          title: candidate.title,
          abstractOrBody: candidate.abstractOrBody,
          keywords: project.keywords,
          sourceType: candidate.sourceType,
          publicationTypes: candidate.publicationTypes,
          trialOverallStatus: candidate.trialMetadata?.overallStatus,
        });
        stats.summarized += 1;

        const createdPub = await cms.createPublication({
          project: project.id,
          externalIds: candidate.externalIds,
          dedupeKey: key,
          title: candidate.title,
          abstractOrBody: candidate.abstractOrBody,
          sourceType: candidate.sourceType,
          originalUrl: candidate.originalUrl,
          publishedOrUpdatedAt: candidate.publishedOrUpdatedAt?.toISOString(),
          publicationTypes: candidate.publicationTypes,
          ...(candidate.trialMetadata ? { trialMetadata: candidate.trialMetadata } : {}),
          relevance: 'relevant',
          importance,
          summary,
          firstSeenRun: runId,
          monitoredSource: source.id,
        });
        qualifying.push({ id: createdPub.doc.id, title: candidate.title, summary });
        accepted += 1;
      }

      sourceResults.push({
        sourceId: String(source.id),
        status: 'success',
        fetchedCount: batch.length,
        acceptedCount: accepted,
        remainingCount: selection.remainingCount,
      });

      if (selection.cursorState && selection.cursorState.overflowRuns >= BACKLOG_ERROR_AFTER_RUNS) {
        logError('source backlog persists', undefined, {
          projectId: project.id,
          projectSlug: project.slug,
          sourceId: source.id,
          sourceType: source.type,
          remainingCount: selection.remainingCount,
          consecutiveRuns: selection.cursorState.overflowRuns,
        });
      }

      try {
        // Overflow: stop at the newest processed key, never at the run start (spec 004 G1).
        const watermark = selection.watermark.kind === 'at' ? selection.watermark.iso : startedAt;
        await cms.patchSourceWatermark(source.id, watermark, selection.cursorState);
      } catch (err) {
        // Non-fatal: the source re-fetches the same window next run (deduped).
        logError('source watermark update failed', err, {
          projectId: project.id,
          sourceId: source.id,
        });
      }
    } catch (err) {
      logError('source failed', err, {
        projectId: project.id,
        projectSlug: project.slug,
        sourceId: source.id,
        sourceType: source.type,
      });
      sourceResults.push({
        sourceId: String(source.id),
        status: 'failure',
        error: err instanceof Error ? err.message : String(err),
        fetchedCount: 0,
        acceptedCount: 0,
        remainingCount: 0,
      });
    }
  }

  const outcomes = sourceResults.map((r) => r.status);
  const resolved = resolveRunStatus(outcomes);
  let status = resolved.status;
  const { advanceWatermark } = resolved;
  const finishedAt = new Date().toISOString();
  let digestId: string | number | undefined;
  let errorSummary: string | undefined =
    status === 'failed' ? 'No sources processed successfully' : undefined;

  if (shouldPublishDigest({ qualifyingCount: qualifying.length })) {
    try {
      const digest = await cms.createDigest({
        project: project.id,
        run: runId,
        publishedAt: finishedAt,
        publications: qualifying.map((q) => q.id),
        issueTextStatus: 'pending',
      });
      digestId = digest.doc.id;
      stats.published = qualifying.length;

      await pregenerateTranslations(cms, qualifying);

      if (project.emailNotificationEnabled && project.ownerEmail) {
        await sendDigestPublishedEmail({
          to: project.ownerEmail,
          projectName: project.name,
          projectSlug: project.slug,
          projectId: String(project.id),
        });
      }
    } catch (err) {
      logError('digest publish step failed', err, {
        projectId: project.id,
        projectSlug: project.slug,
      });
      errorSummary = formatDigestStepError(err);
      status = statusAfterDigestStepFailure(status);
    }
  }

  await cms.updateRun(runId, {
    status,
    finishedAt,
    sourceResults,
    stats,
    digest: digestId,
    errorSummary,
  });

  if (advanceWatermark) {
    await cms.patchProjectWatermark(project.id, startedAt);
  }

  const summary = { projectId: project.id, projectSlug: project.slug, status, stats, digestId };
  if (status === 'failed') {
    logError('run failed', undefined, { ...summary, errorSummary });
  } else {
    logInfo('run finished', summary);
  }
}
