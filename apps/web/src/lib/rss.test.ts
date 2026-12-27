import { buildRss, type RssChannel } from './rss';

const channel: RssChannel = {
  title: 'HHT · Research',
  description: 'Weekly updates',
  link: 'https://site.test/en/projects/hht/issues',
  feedUrl: 'https://site.test/en/projects/hht/issues/rss.xml',
  language: 'en',
  items: [],
};

describe('buildRss', () => {
  it('writes the channel and its self link', () => {
    const xml = buildRss(channel);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<title>HHT · Research</title>');
    expect(xml).toContain(
      '<atom:link href="https://site.test/en/projects/hht/issues/rss.xml" rel="self" type="application/rss+xml"/>',
    );
    expect(xml).not.toContain('<item>');
  });

  it('writes items with a permalink, an RFC 822 date and escaped text', () => {
    const xml = buildRss({
      ...channel,
      items: [
        {
          title: 'Dose <5 mg & "safe"\u0000',
          link: 'https://site.test/en/projects/hht/issues/27',
          description: '3 materials',
          date: '2026-12-21T06:01:49.875Z',
        },
      ],
    });
    expect(xml).toContain('<title>Dose &lt;5 mg &amp; &quot;safe&quot;</title>');
    expect(xml).toContain(
      '<guid isPermaLink="true">https://site.test/en/projects/hht/issues/27</guid>',
    );
    expect(xml).toContain('<description>3 materials</description>');
    expect(xml).toContain('<pubDate>Mon, 21 Dec 2026 06:01:49 GMT</pubDate>');
  });
});
