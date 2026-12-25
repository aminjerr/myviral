/**
 * MyViral Viral Signal Research — client helpers.
 * Research and source collection are performed by the Cloudflare Worker.
 */
export function normalizeViralQuery(query, type = 'keyword') {
  const value = String(query || '').trim();
  if (!value) return '';
  if (type === 'hashtag') return `#${value.replace(/^#+/, '').replace(/\s+/g, '')}`;
  return value;
}

export function formatResearchDate(value) {
  if (!value) return 'Tarikh tidak tersedia';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('ms-MY', { dateStyle: 'medium', timeStyle: 'short' });
}

// Backward-compatible helper retained for existing integrations/tests.
// These links are optional references only; the Research Agent no longer relies on them.
const LEGACY_SEARCH_TARGETS = {
  news: { label: 'Google News', build: (q) => `https://news.google.com/search?q=${encodeURIComponent(q)}` },
  trends: { label: 'Google Trends', build: (q) => `https://trends.google.com/trends/explore?q=${encodeURIComponent(q)}&geo=MY` },
  youtube: { label: 'YouTube', build: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
  reddit: { label: 'Reddit', build: (q) => `https://www.reddit.com/search/?q=${encodeURIComponent(q)}` },
  threads: { label: 'Threads', build: (q) => `https://www.threads.net/search?q=${encodeURIComponent(q)}` },
  x: { label: 'X', build: (q) => `https://x.com/search?q=${encodeURIComponent(q)}` },
  tiktok: { label: 'TikTok', build: (q) => `https://www.tiktok.com/search?q=${encodeURIComponent(q)}` },
};
export function buildViralSearchLinks(query, type = 'keyword', platform = 'all') {
  const q = normalizeViralQuery(query, type);
  if (!q) return [];
  const keys = platform === 'all' ? Object.keys(LEGACY_SEARCH_TARGETS) : [platform];
  return keys.filter((key) => LEGACY_SEARCH_TARGETS[key]).map((key) => ({
    id: key, label: LEGACY_SEARCH_TARGETS[key].label,
    url: LEGACY_SEARCH_TARGETS[key].build(q), query: q,
  }));
}
