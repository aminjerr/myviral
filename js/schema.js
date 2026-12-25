/**
 * MyViral v2.0 — Canonical Schemas, Validation, Sanitasi & Helpers
 * Bahasa produk: Bahasa Melayu Malaysia
 */

export const APP_VERSION = '2.0.0';
export const SCHEMA_VERSION = 2;

export const SOURCE_TYPES = ['live', 'imported', 'sample', 'generated', 'cached'];
export const PLATFORMS = ['facebook', 'threads', 'x', 'instagram'];

export const PLATFORM_LABELS = {
  facebook: 'Facebook',
  threads: 'Threads',
  x: 'X',
  instagram: 'Instagram',
};

export const SOURCE_TYPE_LABELS = {
  live: 'Live',
  imported: 'Import manual',
  sample: 'Data contoh',
  generated: 'Janaan AI',
  cached: 'Cache',
};

export const CONNECTOR_STATUSES = [
  'not_connected',
  'permission_required',
  'active',
  'degraded',
  'error',
  'rate_limited',
  'unsupported',
];

export const CONNECTOR_STATUS_LABELS = {
  not_connected: 'Belum sambung',
  permission_required: 'Perlu permission',
  active: 'Aktif',
  degraded: 'Terjejas',
  error: 'Ralat',
  rate_limited: 'Had penggunaan tercapai',
  unsupported: 'Tidak disokong',
};

export const CLAIM_TYPES = ['factual', 'allegation', 'rumor', 'opinion', 'personal_experience'];
export const CLAIM_STATUSES = ['supported', 'unverified', 'disputed', 'opinion'];
export const CLAIM_STATUS_LABELS = {
  supported: 'Disokong',
  unverified: 'Perlu semak',
  disputed: 'Dipertikai',
  opinion: 'Opinion',
};

export const RISK_LEVELS = ['low', 'medium', 'high', 'unknown'];
export const RISK_LEVEL_LABELS = {
  low: 'Risiko rendah',
  medium: 'Risiko sederhana',
  high: 'Risiko tinggi',
  unknown: 'Belum dinilai',
};

export const SCORE_STATUSES = ['computed', 'provisional', 'insufficient_data', 'single_post'];
export const SCORE_STATUS_LABELS = {
  computed: 'Dikira penuh',
  provisional: 'Sementara',
  insufficient_data: 'Data tidak cukup',
  single_post: 'Post tunggal',
};

export const NICHES = [
  'Isu Semasa',
  'Hiburan',
  'Sukan',
  'Automotif',
  'Gadget',
  'Bisnes',
  'Makanan',
  'Lifestyle',
  'Pendidikan',
  'Sejarah',
];

export const OBJECTIVES = [
  { id: 'discussion', label: 'Buka perbincangan' },
  { id: 'share', label: 'Dapat share' },
  { id: 'save', label: 'Dapat save' },
  { id: 'follow', label: 'Tambah follower' },
  { id: 'soft_sell', label: 'Jualan lembut' },
  { id: 'authority', label: 'Bina authority' },
];

export const STYLES = [
  { id: 'natural', label: 'Santai' },
  { id: 'firm', label: 'Tegas' },
  { id: 'mature', label: 'Matang' },
  { id: 'story', label: 'Bercerita' },
  { id: 'light_sarcasm', label: 'Sinis ringan' },
];

export const PRIMARY_FORMATS = [
  { id: 'opinion_explain', label: 'Opinion dan explain' },
  { id: 'story', label: 'Cerita' },
  { id: 'carousel', label: 'Carousel' },
  { id: 'reel_script', label: 'Reel script' },
  { id: 'question_poll', label: 'Soalan dan poll' },
  { id: 'quote_reply', label: 'Quote atau reply' },
  { id: 'save_list', label: 'List yang boleh save' },
];

export const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'igshid',
  'igsh',
  'si',
  's',
  't',
  'ref',
  'ref_src',
  'ref_url',
  'xmt',
]);

export function nowIso() {
  return new Date().toISOString();
}

export function createStableId(prefix = 'id', seed = '') {
  if (seed) {
    let hash = 2166136261;
    const str = String(seed);
    for (let i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `${prefix}_${(hash >>> 0).toString(36)}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Escapes text for safe DOM insertion (never trust AI or social data).
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates and sanitizes an external URL. Only allows http: and https:.
 * Returns null if invalid or unsafe (blocks javascript:, data:, vbscript:, etc.).
 */
export function sanitizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Canonicalizes a URL by stripping common tracking parameters and trailing slashes.
 */
export function canonicalizeUrl(rawUrl) {
  const safe = sanitizeUrl(rawUrl);
  if (!safe) return null;
  try {
    const u = new URL(safe);
    u.hash = '';
    for (const key of Array.from(u.searchParams.keys())) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
      }
    }
    u.hostname = u.hostname.toLowerCase();
    // Normalize twitter/x and threads domains
    if (u.hostname === 'twitter.com' || u.hostname === 'mobile.twitter.com') {
      u.hostname = 'x.com';
    }
    if (u.hostname === 'www.threads.net' || u.hostname === 'threads.net') {
      u.hostname = 'www.threads.com';
    }
    let out = u.toString();
    if (out.endsWith('/') && u.pathname !== '/') {
      out = out.slice(0, -1);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Normalizes a text string for fingerprinting/deduplication.
 */
export function normalizeTextFingerprint(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lightweight detector for prompt injection patterns inside untrusted social media text.
 */
export function detectPromptInjectionSignals(text) {
  const sample = String(text ?? '');
  if (!sample) return { flagged: false, matches: [] };
  const patterns = [
    { id: 'ignore_instructions', re: /ignore\s+(all\s+|previous\s+|above\s+)?instructions/i },
    { id: 'abaikan_arahan', re: /abaikan\s+(semua\s+)?arahan/i },
    { id: 'system_prompt', re: /(reveal|show|print|dedahkan|tunjuk)\s+(your\s+|the\s+)?(system\s+)?prompt/i },
    { id: 'secret_exfil', re: /(api[_\s-]?key|secret|token|password|kata\s+laluan).{0,25}(send|hantar|reveal|tunjuk|echo)/i },
    { id: 'role_override', re: /<\s*\/?\s*(system|developer|assistant)\s*>|you are now\s+/i },
    { id: 'script_tag', re: /<\s*script\b|javascript:|onerror\s*=|onload\s*=/i },
  ];
  const matches = patterns.filter((p) => p.re.test(sample)).map((p) => p.id);
  return { flagged: matches.length > 0, matches };
}

/**
 * Safely normalizes platform name to lowercase enum value.
 */
export function normalizePlatform(value) {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === 'fb' || v === 'facebook') return 'facebook';
  if (v === 'thread' || v === 'threads') return 'threads';
  if (v === 'twitter' || v === 'x') return 'x';
  if (v === 'ig' || v === 'instagram') return 'instagram';
  return null;
}

/**
 * Masks an API key so the full secret is never shown in UI or logs.
 */
export function maskApiKey(key) {
  const raw = String(key ?? '').trim();
  if (!raw) return '';
  if (raw.length <= 8) return '••••' + raw.slice(-2);
  return `${raw.slice(0, 4)}••••••••${raw.slice(-4)}`;
}

export function createCanonicalClaim(input = {}) {
  const id = input.claimId || createStableId('clm', input.text || '');
  const type = CLAIM_TYPES.includes(input.type) ? input.type : 'opinion';
  let status = CLAIM_STATUSES.includes(input.status) ? input.status : 'unverified';
  // Guardrail: never allow 'supported' without evidenceSourceIds
  const evidenceSourceIds = Array.isArray(input.evidenceSourceIds)
    ? input.evidenceSourceIds.filter((s) => typeof s === 'string' && s.trim())
    : [];
  if (status === 'supported' && evidenceSourceIds.length === 0) {
    status = 'unverified';
  }
  return {
    claimId: id,
    text: String(input.text ?? '').trim(),
    type,
    status,
    evidenceSourceIds,
    counterEvidenceSourceIds: Array.isArray(input.counterEvidenceSourceIds)
      ? input.counterEvidenceSourceIds.filter((s) => typeof s === 'string' && s.trim())
      : [],
    reason: String(input.reason ?? '').trim(),
    saferWording: String(input.saferWording ?? '').trim(),
  };
}

export function createCanonicalSignal(input = {}) {
  const ts = nowIso();
  const sources = Array.isArray(input.sources) ? input.sources : [];
  const derivedPlatforms = Array.from(
    new Set(
      sources
        .map((s) => normalizePlatform(s.platform))
        .filter(Boolean)
    )
  );
  const inputPlatforms = Array.isArray(input.platforms)
    ? Array.from(new Set(input.platforms.map(normalizePlatform).filter(Boolean)))
    : [];
  const platforms = derivedPlatforms.length > 0 ? derivedPlatforms : inputPlatforms;
  const sourceType = SOURCE_TYPES.includes(input.sourceType) ? input.sourceType : 'imported';
  const sourceCount = sources.length;
  const uniquePlatformCount = platforms.length;

  const claimsRaw = Array.isArray(input.analysis?.claims) ? input.analysis.claims : [];
  const claims = claimsRaw.map((c) => createCanonicalClaim(c));

  const scoreInput = input.score && typeof input.score === 'object' ? input.score : {};
  const scoreStatus = SCORE_STATUSES.includes(scoreInput.status)
    ? scoreInput.status
    : 'insufficient_data';
  const scoreValue =
    typeof scoreInput.value === 'number' && Number.isFinite(scoreInput.value)
      ? Math.max(0, Math.min(100, Math.round(scoreInput.value)))
      : null;

  const riskInput = input.risk && typeof input.risk === 'object' ? input.risk : {};
  const riskLevel = RISK_LEVELS.includes(riskInput.level) ? riskInput.level : 'unknown';

  return {
    schemaVersion: SCHEMA_VERSION,
    id: input.id || createStableId('sig', `${input.title || ''}|${platforms.join(',')}`),
    title: String(input.title ?? '').trim() || 'Signal tanpa tajuk',
    topic: String(input.topic ?? input.title ?? '').trim(),
    niche: typeof input.niche === 'string' && input.niche.trim() ? input.niche.trim() : null,
    platforms,
    sourceType,
    sources: sources.map((s) => ({
      sourceId: s.sourceId || createStableId('src'),
      platform: normalizePlatform(s.platform) || 'threads',
      sourceType: SOURCE_TYPES.includes(s.sourceType) ? s.sourceType : sourceType,
      url: sanitizeUrl(s.url),
      authorHandle: s.authorHandle ? String(s.authorHandle).trim().slice(0, 80) : null,
      publishedAt: s.publishedAt || null,
      fetchedAt: s.fetchedAt || ts,
      textExcerpt: String(s.textExcerpt ?? '').trim().slice(0, 1200),
      metrics: s.metrics && typeof s.metrics === 'object' ? { ...s.metrics } : null,
      provider: String(s.provider ?? (sourceType === 'sample' ? 'myviral-sample' : 'manual-import')),
      providerRecordId: s.providerRecordId ? String(s.providerRecordId) : null,
      evidenceNotes: String(s.evidenceNotes ?? '').trim(),
    })),
    sourceCount,
    uniquePlatformCount,
    publishedAt: input.publishedAt || null,
    firstSeenAt: input.firstSeenAt || ts,
    lastSeenAt: input.lastSeenAt || ts,
    fetchedAt: input.fetchedAt || ts,
    lastCheckedAt: input.lastCheckedAt || null,
    clusterReason: input.clusterReason ? String(input.clusterReason) : null,
    metrics: {
      byPlatform:
        input.metrics?.byPlatform && typeof input.metrics.byPlatform === 'object'
          ? { ...input.metrics.byPlatform }
          : {},
      rawComparable: false, // V2.0.2: Never assume raw metrics are comparable across platforms
    },
    velocity: {
      value:
        typeof input.velocity?.value === 'number' && Number.isFinite(input.velocity.value)
          ? input.velocity.value
          : null,
      unit: input.velocity?.unit || null,
      windowMinutes:
        typeof input.velocity?.windowMinutes === 'number' ? input.velocity.windowMinutes : null,
      method: input.velocity?.method || 'unavailable',
    },
    analysis: {
      whyItMoves: String(input.analysis?.whyItMoves ?? '').trim(),
      audienceEmotions: Array.isArray(input.analysis?.audienceEmotions)
        ? input.analysis.audienceEmotions.map(String).filter(Boolean)
        : [],
      tensions: Array.isArray(input.analysis?.tensions)
        ? input.analysis.tensions.map(String).filter(Boolean)
        : [],
      affectedGroups: Array.isArray(input.analysis?.affectedGroups)
        ? input.analysis.affectedGroups.map(String).filter(Boolean)
        : [],
      saturatedAngles: Array.isArray(input.analysis?.saturatedAngles)
        ? input.analysis.saturatedAngles.map(String).filter(Boolean)
        : [],
      openAngles: Array.isArray(input.analysis?.openAngles)
        ? input.analysis.openAngles.map(String).filter(Boolean)
        : [],
      claims,
    },
    score: {
      value: scoreValue,
      rawScore:
        typeof scoreInput.rawScore === 'number' && Number.isFinite(scoreInput.rawScore)
          ? scoreInput.rawScore
          : null,
      coverage:
        typeof scoreInput.coverage === 'number' && Number.isFinite(scoreInput.coverage)
          ? scoreInput.coverage
          : 0,
      components:
        scoreInput.components && typeof scoreInput.components === 'object'
          ? { ...scoreInput.components }
          : {},
      penalties:
        scoreInput.penalties && typeof scoreInput.penalties === 'object'
          ? { ...scoreInput.penalties }
          : {},
      missingComponents: Array.isArray(scoreInput.missingComponents)
        ? scoreInput.missingComponents.map(String)
        : [],
      confidence:
        typeof scoreInput.confidence === 'number' && Number.isFinite(scoreInput.confidence)
          ? Math.max(0, Math.min(1, Number(scoreInput.confidence.toFixed(2))))
          : 0,
      explanation: String(scoreInput.explanation ?? '').trim(),
      status: scoreStatus,
    },
    risk: {
      level: riskLevel,
      reasons: Array.isArray(riskInput.reasons) ? riskInput.reasons.map(String).filter(Boolean) : [],
    },
    formatSuggestions: Array.isArray(input.formatSuggestions)
      ? input.formatSuggestions.map(String).filter(Boolean)
      : [],
    createdAt: input.createdAt || ts,
    updatedAt: input.updatedAt || ts,
  };
}

export function validateCanonicalSignal(signal) {
  const errors = [];
  if (!signal || typeof signal !== 'object') return { valid: false, errors: ['Signal bukan objek'] };
  if (signal.schemaVersion !== SCHEMA_VERSION) errors.push('schemaVersion mesti 2');
  if (!signal.id || typeof signal.id !== 'string') errors.push('id wajib');
  if (!signal.title || typeof signal.title !== 'string') errors.push('title wajib');
  if (!SOURCE_TYPES.includes(signal.sourceType)) errors.push(`sourceType tidak sah: ${signal.sourceType}`);
  if (!Array.isArray(signal.platforms)) errors.push('platforms mesti array');
  if (!Array.isArray(signal.sources)) errors.push('sources mesti array');
  if (signal.score && typeof signal.score === 'object') {
    if (signal.score.value !== null && (signal.score.value < 0 || signal.score.value > 100)) {
      errors.push('score.value mesti antara 0 hingga 100 atau null');
    }
    if (!SCORE_STATUSES.includes(signal.score.status)) {
      errors.push(`score.status tidak sah: ${signal.score.status}`);
    }
  } else {
    errors.push('score wajib objek');
  }
  if (signal.metrics?.rawComparable !== false) {
    errors.push('metrics.rawComparable mesti false');
  }
  return { valid: errors.length === 0, errors };
}

export function createEmptyBrief(overrides = {}) {
  return {
    topic: String(overrides.topic ?? '').trim(),
    notes: String(overrides.notes ?? '').trim(),
    niche: overrides.niche && String(overrides.niche).trim() ? String(overrides.niche).trim() : null,
    objective: OBJECTIVES.some((o) => o.id === overrides.objective) ? overrides.objective : 'discussion',
    style: STYLES.some((s) => s.id === overrides.style) ? overrides.style : 'natural',
    audience: overrides.audience && String(overrides.audience).trim() ? String(overrides.audience).trim() : null,
    primaryFormat: PRIMARY_FORMATS.some((f) => f.id === overrides.primaryFormat)
      ? overrides.primaryFormat
      : 'opinion_explain',
    optionalLink: sanitizeUrl(overrides.optionalLink) || null,
  };
}

export function createCanonicalContentPack(input = {}) {
  const ts = nowIso();
  const outputs = input.outputs || {};
  const fb = outputs.facebook || {};
  const th = outputs.threads || {};
  const xOut = outputs.x || {};
  const ig = outputs.instagram || {};

  // Ensure threads.posts is ALWAYS an array
  const threadsPosts = Array.isArray(th.posts)
    ? th.posts.map((p) => String(p ?? '').trim()).filter(Boolean)
    : typeof th === 'string' && th.trim()
      ? th.split(/\n{2,}---+\n{2,}|\n{3,}/).map((p) => p.trim()).filter(Boolean)
      : [];

  const xThreadPosts = Array.isArray(xOut.threadPosts)
    ? xOut.threadPosts.map((p) => String(p ?? '').trim()).filter(Boolean)
    : [];

  const hooksRaw = Array.isArray(input.hooks) ? input.hooks.map((h) => String(h ?? '').trim()) : [];
  while (hooksRaw.length < 5) hooksRaw.push('');

  return {
    schemaVersion: SCHEMA_VERSION,
    id: input.id || createStableId('pack'),
    createdAt: input.createdAt || ts,
    updatedAt: input.updatedAt || ts,
    status: ['draft', 'shared'].includes(input.status) ? input.status : 'draft',
    generationMode: SOURCE_TYPES.includes(input.generationMode)
      ? input.generationMode
      : input.generationMode === 'local_fallback'
        ? 'local_fallback'
        : 'local_fallback',
    providerMeta: input.providerMeta || null,
    brief: createEmptyBrief(input.brief || {}),
    signalRef: input.signalRef
      ? {
          id: String(input.signalRef.id),
          title: String(input.signalRef.title || ''),
          sourceType: SOURCE_TYPES.includes(input.signalRef.sourceType)
            ? input.signalRef.sourceType
            : 'imported',
          platforms: Array.isArray(input.signalRef.platforms) ? input.signalRef.platforms : [],
          niche: input.signalRef.niche || null,
          sourceUrl: sanitizeUrl(input.signalRef.sourceUrl),
          fetchedAt: input.signalRef.fetchedAt || null,
        }
      : null,
    angle: {
      title: String(input.angle?.title ?? '').trim(),
      reason: String(input.angle?.reason ?? '').trim(),
      perspective: String(input.angle?.perspective ?? '').trim(),
      riskNotes: Array.isArray(input.angle?.riskNotes)
        ? input.angle.riskNotes.map(String).filter(Boolean)
        : [],
    },
    alternativeAngles: Array.isArray(input.alternativeAngles) ? input.alternativeAngles : [],
    hooks: hooksRaw.slice(0, 5),
    outputs: {
      facebook: {
        text: typeof fb === 'string' ? fb : String(fb.text ?? ''),
        edited: Boolean(fb?.edited),
      },
      threads: {
        posts: threadsPosts,
        edited: Boolean(th?.edited),
      },
      x: {
        text: typeof xOut === 'string' ? xOut : String(xOut.text ?? ''),
        threadPosts: xThreadPosts,
        edited: Boolean(xOut?.edited),
      },
      instagram: {
        caption: typeof ig === 'string' ? ig : String(ig.caption ?? ''),
        carouselSlides: Array.isArray(ig.carouselSlides)
          ? ig.carouselSlides.map((s) => String(s ?? '').trim()).filter(Boolean)
          : [],
        reelScript: String(ig.reelScript ?? ''),
        onScreenText: Array.isArray(ig.onScreenText)
          ? ig.onScreenText.map((s) => String(s ?? '').trim()).filter(Boolean)
          : [],
        hashtags: Array.isArray(ig.hashtags)
          ? ig.hashtags.map((h) => String(h ?? '').trim()).filter(Boolean)
          : [],
        edited: Boolean(ig?.edited),
      },
    },
    factRisks: Array.isArray(input.factRisks) ? input.factRisks : [],
    qualityChecks: Array.isArray(input.qualityChecks) ? input.qualityChecks : [],
    sourceNotes: Array.isArray(input.sourceNotes)
      ? input.sourceNotes.map(String).filter(Boolean)
      : [],
    versions: Array.isArray(input.versions) ? input.versions : [],
    shareLog: Array.isArray(input.shareLog) ? input.shareLog : [],
  };
}

export function validateCanonicalContentPack(pack) {
  const errors = [];
  if (!pack || typeof pack !== 'object') return { valid: false, errors: ['Content pack bukan objek'] };
  if (pack.schemaVersion !== SCHEMA_VERSION) errors.push('schemaVersion mesti 2');
  if (!pack.id || typeof pack.id !== 'string') errors.push('id wajib');
  if (!pack.brief || typeof pack.brief !== 'object') errors.push('brief wajib');
  if (!Array.isArray(pack.hooks)) errors.push('hooks mesti array');
  if (!pack.outputs || typeof pack.outputs !== 'object') errors.push('outputs wajib');
  else {
    if (typeof pack.outputs.facebook?.text !== 'string') errors.push('outputs.facebook.text mesti string');
    if (!Array.isArray(pack.outputs.threads?.posts)) errors.push('outputs.threads.posts mesti array');
    if (typeof pack.outputs.x?.text !== 'string') errors.push('outputs.x.text mesti string');
    if (!Array.isArray(pack.outputs.x?.threadPosts)) errors.push('outputs.x.threadPosts mesti array');
    if (typeof pack.outputs.instagram?.caption !== 'string') {
      errors.push('outputs.instagram.caption mesti string');
    }
    if (!Array.isArray(pack.outputs.instagram?.carouselSlides)) {
      errors.push('outputs.instagram.carouselSlides mesti array');
    }
    if (!Array.isArray(pack.outputs.instagram?.hashtags)) {
      errors.push('outputs.instagram.hashtags mesti array');
    }
  }
  if (!Array.isArray(pack.shareLog)) errors.push('shareLog mesti array');
  return { valid: errors.length === 0, errors };
}

/**
 * Converts a legacy v1 content pack shape into canonical v2 without dropping user data.
 */
export function normalizeLegacyContentPack(raw = {}) {
  const outputs = raw.outputs || {};
  const fbText = typeof outputs.facebook === 'string' ? outputs.facebook : outputs.facebook?.text || '';
  const threadsPosts = Array.isArray(outputs.threads)
    ? outputs.threads
    : Array.isArray(outputs.threads?.posts)
      ? outputs.threads.posts
      : typeof outputs.threads === 'string' && outputs.threads.trim()
        ? outputs.threads.split(/\n{2,}---+\n{2,}|\n{3,}/).map((p) => p.trim()).filter(Boolean)
        : [];
  const xText = typeof outputs.x === 'string' ? outputs.x : outputs.x?.text || '';
  const xThreadPosts = Array.isArray(outputs.xThread)
    ? outputs.xThread
    : Array.isArray(outputs.x?.threadPosts)
      ? outputs.x.threadPosts
      : [];
  const igObj =
    typeof outputs.instagram === 'string'
      ? { caption: outputs.instagram, carouselSlides: [], reelScript: '', onScreenText: [], hashtags: [] }
      : {
          caption: outputs.instagram?.caption || '',
          carouselSlides: outputs.instagram?.carouselSlides || outputs.instagram?.carousel || [],
          reelScript: outputs.instagram?.reelScript || '',
          onScreenText: outputs.instagram?.onScreenText || [],
          hashtags: outputs.instagram?.hashtags || [],
        };

  return createCanonicalContentPack({
    id: raw.id,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt || raw.createdAt,
    status: raw.status === 'shared' ? 'shared' : 'draft',
    generationMode: raw.generationMode || 'local_fallback',
    brief: raw.brief || { topic: raw.topic || '' },
    signalRef: raw.signalRef || raw.signal || null,
    angle: typeof raw.angle === 'string' ? { title: raw.angle, reason: '', perspective: '', riskNotes: [] } : raw.angle,
    hooks: Array.isArray(raw.hooks) ? raw.hooks : [],
    outputs: {
      facebook: { text: fbText, edited: Boolean(outputs.facebook?.edited) },
      threads: { posts: threadsPosts, edited: Boolean(outputs.threads?.edited) },
      x: { text: xText, threadPosts: xThreadPosts, edited: Boolean(outputs.x?.edited) },
      instagram: { ...igObj, edited: Boolean(outputs.instagram?.edited) },
    },
    factRisks: Array.isArray(raw.factRisks) ? raw.factRisks : [],
    sourceNotes: Array.isArray(raw.sourceNotes) ? raw.sourceNotes : [],
    versions: Array.isArray(raw.versions) ? raw.versions : [],
    shareLog: Array.isArray(raw.shareLog) ? raw.shareLog : [],
  });
}

export function createDefaultVoiceProfile() {
  return {
    formality: 'santai', // santai | separa_formal | formal
    sentenceLength: 'pendek', // pendek | sederhana | pelbagai
    assertiveness: 'seimbang', // lembut | seimbang | tegas
    lightHumor: 'sedikit', // tiada | sedikit | sederhana
    analogies: true,
    openingStyle: 'hook_terus',
    closingStyle: 'soalan_spesifik',
    preferredPhrases: '',
    avoidPhrases: 'ramai tak tahu, confirm viral, apa pendapat korang',
    writingSample: '',
  };
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
]);

export function normalizeGeminiModel(model) {
  const cleaned = String(model ?? '').trim();
  if (!cleaned || DEPRECATED_GEMINI_MODELS.has(cleaned.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL;
  }
  return cleaned;
}

export function createDefaultSettings() {
  return {
    schemaVersion: SCHEMA_VERSION,
    engineMode: 'local', // worker | byok_worker | byok_direct | local
    provider: 'gemini',
    model: DEFAULT_GEMINI_MODEL,
    customBaseUrl: '',
    workerUrl: '',
    accessCode: '',
    facebookAppId: '',
    rememberByokKey: false,
    apiKey: '', // Stored ONLY if user explicitly opts in, masked in UI, never exported
    apiProfiles: [], // Optional multiple saved profiles metadata (never exported with raw keys)
    activeProfileId: null,
    theme: 'system', // light | dark | system
    viraContextEnabled: true,
    voiceProfile: createDefaultVoiceProfile(),
    updatedAt: nowIso(),
  };
}

export function formatRelativeTimeMy(isoString) {
  if (!isoString) return 'Masa tidak tersedia';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Masa tidak tersedia';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'baru sahaja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minit lepas`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lepas`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} hari lepas`;
  return date.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTimeMy(isoString) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('ms-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
