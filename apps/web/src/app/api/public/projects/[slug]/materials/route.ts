import { getPayload } from 'payload';
import config from '@payload-config';
import { LocaleSchema, type Locale, type Summary } from '@hht/shared';
import { NextResponse } from 'next/server';

import {
  feedQuery,
  sortMaterialsByDateDesc,
  toMaterial,
  type PublicationForMaterial,
  type TranslationForMaterial,
} from '@/lib/materials';
import { cachePublicRead, NO_STORE_HEADERS, PUBLIC_CACHE_HEADERS } from '@/lib/publicCache';

type Params = { params: Promise<{ slug: string }> };

const loadMaterials = cachePublicRead(
  'materials',
  async (slug: string, locale: Locale, recruiting: boolean) => {
    const payload = await getPayload({ config });

    const projects = await payload.find({
      collection: 'research-projects',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    });
    const project = projects.docs[0];
    if (!project) return null;

    const publications = await payload.find({
      collection: 'publications',
      ...feedQuery(project.id, recruiting),
      depth: 1,
      overrideAccess: true,
    });

    const pubIds = publications.docs.map((p) => p.id);
    const translationByPubId = new Map<string, TranslationForMaterial>();

    if (locale !== 'en' && pubIds.length > 0) {
      const translations = await payload.find({
        collection: 'content-translations',
        where: {
          and: [{ publication: { in: pubIds } }, { locale: { equals: locale } }],
        },
        limit: 200,
        depth: 0,
        overrideAccess: true,
      });

      for (const row of translations.docs) {
        const pubRef = row.publication;
        const pubId =
          typeof pubRef === 'object' && pubRef && 'id' in pubRef
            ? String(pubRef.id)
            : String(pubRef);
        translationByPubId.set(pubId, {
          title: row.title ?? null,
          fields: (row.fields as Summary | undefined) ?? null,
        });
      }
    }

    const materials = publications.docs.map((doc) => {
      const publication: PublicationForMaterial = {
        id: doc.id,
        title: doc.title,
        sourceType: doc.sourceType,
        importance: doc.importance ?? null,
        publishedOrUpdatedAt: doc.publishedOrUpdatedAt ?? null,
        originalUrl: doc.originalUrl,
        summary: (doc.summary as Summary | null) ?? null,
        publicationTypes: doc.publicationTypes ?? null,
        externalIds: doc.externalIds ?? null,
        trialMetadata: doc.trialMetadata ?? null,
        monitoredSource: doc.monitoredSource as PublicationForMaterial['monitoredSource'],
      };
      return toMaterial(publication, locale, translationByPubId.get(String(doc.id)) ?? null);
    });

    return sortMaterialsByDateDesc(materials);
  },
);

export async function GET(req: Request, { params }: Params) {
  const { slug } = await params;
  const url = new URL(req.url);
  const localeRaw = url.searchParams.get('locale') || 'en';
  const localeParsed = LocaleSchema.safeParse(localeRaw);
  if (!localeParsed.success) {
    return NextResponse.json({ error: 'Invalid locale' }, { status: 400 });
  }

  const status = url.searchParams.get('status');
  if (status !== null && status !== 'recruiting') {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  }

  const docs = await loadMaterials(slug, localeParsed.data, status === 'recruiting');
  if (!docs) {
    return NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE_HEADERS });
  }
  return NextResponse.json({ docs }, { headers: PUBLIC_CACHE_HEADERS });
}
