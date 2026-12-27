export type RssItem = {
  title: string;
  /** Absolute URL. Also the item's permanent id. */
  link: string;
  description?: string;
  /** ISO 8601 */
  date: string;
};

export type RssChannel = {
  title: string;
  description: string;
  /** Absolute URL of the page that the feed mirrors. */
  link: string;
  /** Absolute URL of the feed itself. */
  feedUrl: string;
  language: string;
  items: RssItem[];
};

const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Escapes markup and drops the characters XML 1.0 forbids, which would break the whole feed. */
function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"']/g, (char) => XML_ENTITIES[char]);
}

function element(name: string, value: string): string {
  return `<${name}>${escapeXml(value)}</${name}>`;
}

export function buildRss(channel: RssChannel): string {
  const items = channel.items.map((item) =>
    [
      '<item>',
      element('title', item.title),
      element('link', item.link),
      `<guid isPermaLink="true">${escapeXml(item.link)}</guid>`,
      ...(item.description ? [element('description', item.description)] : []),
      element('pubDate', new Date(item.date).toUTCString()),
      '</item>',
    ].join(''),
  );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>',
    element('title', channel.title),
    element('link', channel.link),
    element('description', channel.description),
    element('language', channel.language),
    `<atom:link href="${escapeXml(channel.feedUrl)}" rel="self" type="application/rss+xml"/>`,
    ...items,
    '</channel></rss>',
    '',
  ].join('\n');
}
