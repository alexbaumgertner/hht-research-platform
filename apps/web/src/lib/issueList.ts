import type { Locale } from '@hht/shared';

import { findProjectBySlug, listVisibleIssues, loadIssueSummary } from '@/lib/issueQueries';
import { findReadyIssueTranslations } from '@/lib/issueTranslationStore';
import { toIssueSummaryListItem, type IssueSummaryListItem } from '@/lib/issues';
import { cachePublicRead } from '@/lib/publicCache';

// Non-English lists show translations that land without a content hook, so refresh sooner.
const TRANSLATED_LIST_REVALIDATE_SECONDS = 300;

async function loadIssueList(slug: string, locale: Locale, limit: number) {
  const project = await findProjectBySlug(slug);
  if (!project) return null;

  const digests = await listVisibleIssues(project.id, limit);
  const [loadedIssues, translations] = await Promise.all([
    Promise.all(digests.map((digest) => loadIssueSummary(digest, project, locale))),
    locale === 'en'
      ? Promise.resolve(new Map<string, never>())
      : findReadyIssueTranslations(digests, locale),
  ]);

  const docs = loadedIssues.map((loaded) =>
    toIssueSummaryListItem(
      loaded.digest,
      loaded.publications,
      locale,
      translations.get(String(loaded.digest.id))?.summaryPoints[0] ?? null,
    ),
  );

  docs.sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    return b.id.localeCompare(a.id);
  });

  return docs;
}

const loadIssueListEn = cachePublicRead('issues', loadIssueList);
const loadIssueListTranslated = cachePublicRead(
  'issues-translated',
  loadIssueList,
  TRANSLATED_LIST_REVALIDATE_SECONDS,
);

/** Published issues of a project, newest first, or null when the project does not exist. */
export function getIssueList(
  slug: string,
  locale: Locale,
  limit: number,
): Promise<IssueSummaryListItem[] | null> {
  const load = locale === 'en' ? loadIssueListEn : loadIssueListTranslated;
  return load(slug, locale, limit);
}
