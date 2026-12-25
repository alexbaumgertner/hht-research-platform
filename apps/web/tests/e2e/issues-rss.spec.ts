import { test, expect } from '@playwright/test';

const FEED = '/ru/projects/hht-research/issues/rss.xml';

test.describe('issues RSS feed', () => {
  test('lists the published issues with links to their pages', async ({ request }) => {
    const list = await request.get('/api/public/projects/hht-research/issues?limit=20&locale=ru');
    expect(list.status()).toBe(200);
    const { docs } = (await list.json()) as { docs: Array<{ id: string }> };

    const res = await request.get(FEED);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('application/rss+xml; charset=utf-8');
    const xml = await res.text();
    expect(xml.match(/<item>/g) ?? []).toHaveLength(docs.length);
    for (const { id } of docs) {
      expect(xml).toContain(`/ru/projects/hht-research/issues/${id}</link>`);
    }
  });

  test('is discoverable from the project page', async ({ request }) => {
    const html = await (await request.get('/ru/projects/hht-research')).text();
    const link = html.match(/<link[^>]*type="application\/rss\+xml"[^>]*>/)?.[0];
    expect(link).toContain(FEED);
  });

  test('returns 404 for an unknown project', async ({ request }) => {
    expect((await request.get('/en/projects/no-such-project/issues/rss.xml')).status()).toBe(404);
  });
});
