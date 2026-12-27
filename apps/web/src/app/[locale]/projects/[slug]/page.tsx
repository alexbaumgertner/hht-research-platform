import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Stack, Text, Title } from '@mantine/core';
import { Suspense, cache } from 'react';

import { LatestIssueCard } from '@/components/LatestIssueCard';
import { MaterialsFeed } from '@/components/MaterialsFeed';
import { SubscribeForm } from '@/components/SubscribeForm';
import { TextLink } from '@/components/TextLink';
import type { IssueSummaryListItem } from '@/lib/issues';
import type { Material } from '@/lib/materials';
import { buildPageMetadata, issuesFeedPath, shareImagePath, toLocale } from '@/lib/metadata';
import { getPublicSiteUrl } from '@/lib/siteUrl';

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const fetchProject = cache(async (baseUrl: string, slug: string) => {
  const res = await fetch(`${baseUrl}/api/public/projects/${slug}`, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Failed to load project');
  return res.json() as Promise<{
    name: string;
    description: string | null;
    slug: string;
    lastSuccessfulRunAt: string | null;
    lastCheckedAt?: string | null;
  }>;
});

async function fetchMaterials(baseUrl: string, slug: string, locale: string, recruiting: boolean) {
  const params = new URLSearchParams({ locale, ...(recruiting ? { status: 'recruiting' } : {}) });
  const res = await fetch(`${baseUrl}/api/public/projects/${slug}/materials?${params}`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Failed to load materials');
  return res.json() as Promise<{ docs: Material[] }>;
}

async function fetchLatestIssue(
  baseUrl: string,
  slug: string,
  locale: string,
): Promise<IssueSummaryListItem | null> {
  const res = await fetch(
    `${baseUrl}/api/public/projects/${slug}/issues?limit=1&locale=${encodeURIComponent(locale)}`,
    { cache: 'no-store' },
  );
  if (!res.ok) return null;
  const body = (await res.json()) as { docs: IssueSummaryListItem[] };
  return body.docs[0] ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = toLocale(rawLocale);
  const project = await fetchProject(getPublicSiteUrl(), slug);
  if (!project) {
    const t = await getTranslations({ locale, namespace: 'Project' });
    return { title: t('notFound') };
  }

  const t = await getTranslations({ locale, namespace: 'Project' });
  return buildPageMetadata({
    locale,
    path: `/projects/${slug}`,
    title: project.name,
    description: t('metaDescription', { projectName: project.name }),
    type: 'website',
    feedPath: issuesFeedPath(locale, slug),
    image: {
      url: shareImagePath.project(locale, slug),
      alt: t('imageAlt', { projectName: project.name }),
    },
  });
}

export default async function ProjectFeedPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  const query = await searchParams;
  const notice = typeof query.notice === 'string' ? query.notice : null;
  const recruiting = query.recruiting === '1';
  const t = await getTranslations('Project');
  const baseUrl = getPublicSiteUrl();

  const project = await fetchProject(baseUrl, slug);
  if (!project) {
    notFound();
  }

  // Newest of the daily source check and the last successful run (spec 004).
  const lastChecked = [project.lastCheckedAt, project.lastSuccessfulRunAt]
    .filter((v): v is string => Boolean(v))
    .sort()
    .at(-1);

  const [{ docs }, latestIssue] = await Promise.all([
    fetchMaterials(baseUrl, slug, locale, recruiting),
    fetchLatestIssue(baseUrl, slug, locale),
  ]);

  return (
    <Stack gap="lg" maw={720} mx="auto" w="100%">
      <div>
        <TextLink href="/" size="sm">
          {t('backHome')}
        </TextLink>
        <Title order={1} mt="xs">
          {project.name}
        </Title>
        {project.description ? <Text c="dimmed">{project.description}</Text> : null}
        {lastChecked ? (
          <Text size="xs" c="dimmed" mt="xs">
            {t('lastChecked', {
              date: new Date(lastChecked).toLocaleDateString(locale, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              }),
            })}
          </Text>
        ) : null}
      </div>

      {latestIssue ? (
        <LatestIssueCard issue={latestIssue} projectSlug={slug} locale={locale} />
      ) : (
        <Text>{t('noIssuesYet')}</Text>
      )}

      <div>
        <Text fw={500}>{t('feedTitle')}</Text>
        <Suspense fallback={null}>
          <MaterialsFeed materials={docs} locale={locale} slug={slug} />
        </Suspense>
      </div>

      <SubscribeForm
        projectName={project.name}
        projectSlug={slug}
        locale={locale}
        notice={notice}
      />
    </Stack>
  );
}
