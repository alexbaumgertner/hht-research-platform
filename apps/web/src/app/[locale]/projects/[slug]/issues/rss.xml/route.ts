import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { routing } from '@/i18n/routing';
import { getIssueList } from '@/lib/issueList';
import { findProjectBySlug } from '@/lib/issueQueries';
import { issuesFeedPath } from '@/lib/metadata';
import { cachePublicRead, NO_STORE_HEADERS } from '@/lib/publicCache';
import { buildRss } from '@/lib/rss';
import { getPublicSiteUrl } from '@/lib/siteUrl';

type Params = { params: Promise<{ locale: string; slug: string }> };

const FEED_ISSUES = 20;

const loadProjectName = cachePublicRead(
  'project-name',
  async (slug: string) => (await findProjectBySlug(slug))?.name ?? null,
);

/** RSS 2.0 feed of a project's issues, one item per issue, titled with its first summary point. */
export async function GET(_req: Request, { params }: Params) {
  const { locale, slug } = await params;
  const notFound = () => new Response('Not found', { status: 404, headers: NO_STORE_HEADERS });
  if (!hasLocale(routing.locales, locale)) return notFound();

  const [projectName, issues] = await Promise.all([
    loadProjectName(slug),
    getIssueList(slug, locale, FEED_ISSUES),
  ]);
  if (!projectName || !issues) return notFound();

  const [tIssue, tProject] = await Promise.all([
    getTranslations({ locale, namespace: 'Issue' }),
    getTranslations({ locale, namespace: 'Project' }),
  ]);
  const site = getPublicSiteUrl();
  const archiveUrl = `${site}/${locale}/projects/${slug}/issues`;

  const xml = buildRss({
    title: tIssue('archiveMetaTitle', { projectName }),
    description: tProject('metaDescription', { projectName }),
    link: archiveUrl,
    feedUrl: `${site}${issuesFeedPath(locale, slug)}`,
    language: locale,
    items: issues.map((issue) => ({
      title:
        issue.excerpt ??
        tIssue('metaTitle', {
          projectName,
          date: new Date(issue.date).toLocaleDateString(locale, {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            timeZone: 'UTC',
          }),
        }),
      link: `${archiveUrl}/${issue.id}`,
      description: tIssue('itemCount', { count: issue.itemCount }),
      date: issue.date,
    })),
  });

  // Same policy as the issue list API: a hidden or deleted issue must disappear at once.
  return new Response(xml, {
    headers: { ...NO_STORE_HEADERS, 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
