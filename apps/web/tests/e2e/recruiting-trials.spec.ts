import { test, expect, type Page } from '@playwright/test';

const PROJECT = '/projects/hht-research';
const RECRUITING_TITLE = 'Phase II trial of anti-angiogenic therapy in HHT';
const COMPLETED_TITLE = 'Trial protocol with summary but no stored abstract';

async function seeded(page: Page): Promise<boolean> {
  const res = await page.request.get('/api/public/projects/hht-research/materials?locale=en');
  return res.ok() && ((await res.json()) as { docs: unknown[] }).docs.length > 0;
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('recruiting trials (spec 008 US1)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!(await seeded(page)), 'Seed data required');
  });

  test('API returns only trials that are open to join', async ({ page }) => {
    const res = await page.request.get(
      '/api/public/projects/hht-research/materials?locale=en&status=recruiting',
    );
    const { docs } = (await res.json()) as {
      docs: Array<{ title: string; recruitmentStatus: string }>;
    };
    expect(docs.map((d) => d.title)).toContain(RECRUITING_TITLE);
    for (const doc of docs) {
      expect(['recruiting', 'notYetRecruiting']).toContain(doc.recruitmentStatus);
    }

    const bad = await page.request.get(
      '/api/public/projects/hht-research/materials?locale=en&status=nope',
    );
    expect(bad.status()).toBe(400);
  });

  test('feed switch lists only recruiting trials, with facts and the registry link', async ({
    page,
  }) => {
    await page.goto(`/en${PROJECT}`);
    await expect(page.getByRole('link', { name: COMPLETED_TITLE })).toBeVisible();

    // Mantine Switch keeps the native input visually hidden: click the label.
    await page
      .locator('label')
      .filter({ hasText: /^Recruiting now$/ })
      .click();
    await expect(page).toHaveURL(/recruiting=1/);
    await expect(page.getByRole('link', { name: COMPLETED_TITLE })).toHaveCount(0);

    const card = page.locator('article').filter({ hasText: RECRUITING_TITLE });
    await expect(card).toContainText('Seed antiangiogenic drug');
    await expect(card).toContainText('Tests whether it works (Phase 2)');
    await expect(card).toContainText('18 years – 75 years · All sexes');
    await expect(card).toContainText('United States, Germany');
    await expect(card.getByRole('link', { name: /official registry entry/i })).toHaveAttribute(
      'href',
      'https://clinicaltrials.gov/study/NCTSEED',
    );
  });

  test('issue shows recruiting trials in their own group before the rest', async ({ page }) => {
    const res = await page.request.get(
      '/api/public/projects/hht-research/issues?limit=10&locale=en',
    );
    const { docs } = (await res.json()) as { docs: Array<{ id: string; excerpt: string | null }> };
    const issue = docs.find((d) => d.excerpt != null);
    test.skip(!issue, 'Ready issue seed required');

    await page.goto(`/en${PROJECT}/issues/${issue!.id}`);
    const group = page.locator('section[aria-labelledby="issue-recruiting-heading"]');
    const rest = page.locator('section[aria-labelledby="issue-items-heading"]');
    await expect(group.getByRole('link', { name: RECRUITING_TITLE })).toBeVisible();
    await expect(rest.getByRole('link', { name: RECRUITING_TITLE })).toHaveCount(0);

    const groupCount = await group.locator('li').count();
    await expect(rest.locator('ol')).toHaveAttribute('start', String(groupCount + 1));
    expect((await group.boundingBox())!.y).toBeLessThan((await rest.boundingBox())!.y);
  });

  test.describe('360 px', () => {
    test.use({ viewport: { width: 360, height: 800 } });

    test('no horizontal scroll on the filtered feed in Russian', async ({ page }) => {
      await page.goto(`/ru${PROJECT}?recruiting=1`);
      const card = page.locator('article').filter({ hasText: RECRUITING_TITLE });
      await expect(card).toContainText('18 лет – 75 лет');
      await expect(card.getByRole('link', { name: /официальном реестре/ })).toBeVisible();
      await expectNoHorizontalScroll(page);
    });
  });
});
