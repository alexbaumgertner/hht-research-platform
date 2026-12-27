import { LocaleSchema, type Locale } from '@hht/shared';
import { NextResponse } from 'next/server';

import { getIssueList } from '@/lib/issueList';
import { NO_STORE_HEADERS } from '@/lib/publicCache';

type Params = { params: Promise<{ slug: string }> };

function parseLimit(raw: string | null): number | 'invalid' {
  if (raw == null || raw === '') return 100;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1 || value > 100) return 'invalid';
  return value;
}

export async function GET(req: Request, { params }: Params) {
  const { slug } = await params;
  const url = new URL(req.url);
  const localeRaw = url.searchParams.get('locale') || 'en';
  const localeParsed = LocaleSchema.safeParse(localeRaw);
  if (!localeParsed.success) {
    return NextResponse.json({ error: 'Invalid locale' }, { status: 400 });
  }
  const locale: Locale = localeParsed.data;

  const limit = parseLimit(url.searchParams.get('limit'));
  if (limit === 'invalid') {
    return NextResponse.json({ error: 'Invalid limit' }, { status: 400 });
  }

  const docs = await getIssueList(slug, locale, limit);
  if (!docs) {
    return NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE_HEADERS });
  }

  // The data cache above spares Postgres, but the CDN must not keep a hidden or deleted issue
  // visible: a purge of every variant is not possible, so the response stays no-store.
  return NextResponse.json({ docs }, { headers: NO_STORE_HEADERS });
}
