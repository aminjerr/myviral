/**
 * MyViral v2.0 — VIRAL Engine
 * Enjin bebas untuk:
 *  - Connector adapter registry (jujur tentang status & capability)
 *  - Normalisasi, deduplication & clustering post social media
 *  - Formula skor VIRAL v2 dengan coverage, penalti & confidence
 *  - Analisis import signal manual (anggap teks sebagai untrusted data)
 *  - Data contoh yang jelas dilabel sebagai 'sample'
 */

import {
  createCanonicalSignal,
  createCanonicalClaim,
  canonicalizeUrl,
  normalizeTextFingerprint,
  normalizePlatform,
  detectPromptInjectionSignals,
  createStableId,
  nowIso,
} from './schema.js';

// --- V2.0.5 Connector Adapter Registry (Frontend metadata & honest status) ---

export function createConnectorRegistry(overrides = {}) {
  const checkedAt = nowIso();
  const base = [
    {
      id: 'meta-threads',
      platform: 'threads',
      name: 'Threads',
      provider: 'Meta Threads API',
      capabilities: {
        keywordSearch: false,
        profileLookup: false,
        publicPostLookup: false,
        metrics: false,
        publishing: false,
      },
      permissionNote: 'Keyword search bergantung pada kelulusan App Review dan permission Threads API.',
      limitsNote: 'Perlu token rasmi di Cloudflare Worker.',
      docsUrl: 'https://developers.facebook.com/docs/threads',
      status: 'not_connected',
      message: 'Belum disambung. Guna Import manual atau Data contoh buat masa ini.',
      lastCheckedAt: checkedAt,
    },
    {
      id: 'x-api-v2',
      platform: 'x',
      name: 'X',
      provider: 'X API v2',
      capabilities: {
        keywordSearch: false,
        profileLookup: false,
        publicPostLookup: false,
        metrics: false,
        publishing: false,
      },
      permissionNote: 'Recent search bergantung pada pelan akses dan had quota X API.',
      limitsNote: 'Simpan Bearer Token dalam Worker sahaja.',
      docsUrl: 'https://docs.x.com/x-api',
      status: 'not_connected',
      message: 'Belum disambung. Sila tambah X_BEARER_TOKEN di Worker jika ada akses.',
      lastCheckedAt: checkedAt,
    },
    {
      id: 'meta-instagram',
      platform: 'instagram',
      name: 'Instagram',
      provider: 'Instagram Graph API',
      capabilities: {
        keywordSearch: false,
        profileLookup: false,
        publicPostLookup: false,
        metrics: false,
        publishing: false,
      },
      permissionNote: 'Hashtag & media search memerlukan akaun profesional serta permission Instagram API.',
      limitsNote: 'Had bilangan hashtag unik mengikut tetingkap masa Meta.',
      docsUrl: 'https://developers.facebook.com/docs/instagram-api',
      status: 'not_connected',
      message: 'Belum disambung. Guna Import manual untuk post IG yang kau nampak.',
      lastCheckedAt: checkedAt,
    },
    {
      id: 'meta-facebook',
      platform: 'facebook',
      name: 'Facebook',
      provider: 'Meta Graph API',
      capabilities: {
        keywordSearch: false,
        profileLookup: false,
        publicPostLookup: false,
        metrics: false,
        publishing: false,
      },
      permissionNote: 'Facebook tiada carian keyword awam umum. Perlukan Page Public Content Access atau senarai Page yang dibenarkan.',
      limitsNote: 'Tidak scrape akaun peribadi atau bypass login.',
      docsUrl: 'https://developers.facebook.com/docs/graph-api',
      status: 'not_connected',
      message: 'Belum disambung. Import post Facebook secara manual.',
      lastCheckedAt: checkedAt,
    },
  ];

  return base.map((item) => {
    const ov = overrides[item.platform];
    if (!ov) return item;
    if (typeof ov === 'string') {
      return {
        ...item,
        status: ov,
        message:
          ov === 'active'
            ? 'Aktif melalui Worker MyViral.'
            : ov === 'permission_required'
              ? 'Credential dikesan tetapi permission search belum diluluskan.'
              : item.message,
      };
    }
    return { ...item, ...ov };
  });
}

// --- V2.0.6 Deduplication & Clustering ---

/**
 * Deduplicates normalized social posts in strict order:
 * 1. provider + providerRecordId
 * 2. canonical URL (tracking params stripped)
 * 3. normalized text fingerprint (ONLY when >= 32 chars so short posts aren't collapsed)
 */
export function deduplicatePosts(posts = []) {
  const seenProviderIds = new Set();
  const seenUrls = new Set();
  const seenFingerprints = new Set();
  const unique = [];
  const duplicatesRemoved = [];

  for (const raw of posts) {
    if (!raw || typeof raw !== 'object') continue;
    const provider = String(raw.provider || raw.platform || 'unknown').toLowerCase();
    const recordId = raw.providerRecordId ? `${provider}:${raw.providerRecordId}` : null;
    const canonUrl = canonicalizeUrl(raw.url);
    const fp = normalizeTextFingerprint(raw.text || raw.textExcerpt || '');

    let dupReason = null;
    if (recordId && seenProviderIds.has(recordId)) {
      dupReason = 'provider_record_id';
    } else if (canonUrl && seenUrls.has(canonUrl)) {
      dupReason = 'canonical_url';
    } else if (fp.length >= 32 && seenFingerprints.has(fp)) {
      dupReason = 'text_fingerprint';
    }

    if (dupReason) {
      duplicatesRemoved.push({ post: raw, reason: dupReason });
      continue;
    }

    if (recordId) seenProviderIds.add(recordId);
    if (canonUrl) seenUrls.add(canonUrl);
    if (fp.length >= 32) seenFingerprints.add(fp);
    unique.push({ ...raw, _canonUrl: canonUrl, _fp: fp });
  }

  return { items: unique, duplicatesRemoved };
}

const STOPWORDS_MY = new Set([
  'yang', 'dan', 'atau', 'untuk', 'dengan', 'pada', 'dalam', 'akan', 'ada', 'ini', 'itu',
  'dari', 'daripada', 'kepada', 'sebagai', 'oleh', 'juga', 'lagi', 'sudah', 'telah', 'belum',
  'tidak', 'tak', 'bukan', 'bila', 'kalau', 'jika', 'sebab', 'kerana', 'tetapi', 'tapi',
  'pun', 'lah', 'kan', 'pun', 'saja', 'sahaja', 'sangat', 'lebih', 'kurang', 'banyak',
  'ramai', 'orang', 'kita', 'kami', 'aku', 'saya', 'kau', 'awak', 'dia', 'mereka',
  'buat', 'jadi', 'kata', 'macam', 'boleh', 'perlu', 'mesti', 'nak', 'dah', 'memang',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'not', 'are', 'was',
]);

function extractContentTokens(text) {
  const clean = normalizeTextFingerprint(text)
    // Remove hashtags during semantic clustering so hashtags alone cannot merge unrelated posts
    .replace(/(^|\s)#\S+/g, ' ');
  return new Set(
    clean
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !STOPWORDS_MY.has(t))
  );
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Groups deduplicated posts into clusters using text token similarity + time window.
 * Hashtags alone NEVER merge two posts.
 */
export function clusterPosts(posts = [], options = {}) {
  const {
    similarityThreshold = 0.28,
    windowHours = 48,
    minSharedTokens = 2,
  } = options;

  const windowMs = windowHours * 3600 * 1000;
  const deduped = deduplicatePosts(posts).items;
  const clusters = [];

  for (const post of deduped) {
    // Strip hashtags before tokenizing so hashtag-only matches don't cluster
    const textWithoutHashtags = String(post.text || post.textExcerpt || '').replace(/#[\p{L}\p{N}_]+/gu, ' ');
    const tokens = extractContentTokens(textWithoutHashtags);
    const ts = post.publishedAt ? new Date(post.publishedAt).getTime() : new Date(post.fetchedAt || nowIso()).getTime();

    let bestCluster = null;
    let bestSim = 0;
    let bestShared = [];

    for (const cluster of clusters) {
      const timeDiff = Math.abs(ts - cluster.anchorTs);
      if (Number.isFinite(timeDiff) && timeDiff > windowMs) continue;

      const sim = jaccardSimilarity(tokens, cluster.tokens);
      const shared = Array.from(tokens).filter((t) => cluster.tokens.has(t));
      if (sim >= similarityThreshold && shared.length >= minSharedTokens && sim > bestSim) {
        bestSim = sim;
        bestCluster = cluster;
        bestShared = shared;
      }
    }

    if (bestCluster) {
      bestCluster.posts.push(post);
      for (const t of tokens) bestCluster.tokens.add(t);
      bestCluster.reasons.push(
        `Digabung (similarity ${bestSim.toFixed(2)}, kata kunci sama: ${bestShared.slice(0, 4).join(', ')})`
      );
      if (Number.isFinite(ts)) {
        bestCluster.firstTs = Math.min(bestCluster.firstTs, ts);
        bestCluster.lastTs = Math.max(bestCluster.lastTs, ts);
      }
    } else {
      clusters.push({
        id: createStableId('clu', `${textWithoutHashtags.slice(0, 60)}|${post.url || ''}`),
        posts: [post],
        tokens: new Set(tokens),
        anchorTs: Number.isFinite(ts) ? ts : Date.now(),
        firstTs: Number.isFinite(ts) ? ts : Date.now(),
        lastTs: Number.isFinite(ts) ? ts : Date.now(),
        reasons: ['Cluster awal'],
      });
    }
  }

  return clusters.map((c) => ({
    id: c.id,
    posts: c.posts.map(({ _canonUrl, _fp, ...rest }) => rest),
    clusterReason: c.reasons.length > 1 ? c.reasons.slice(1).join('; ') : 'Satu post sahaja',
    firstSeenAt: new Date(c.firstTs).toISOString(),
    lastSeenAt: new Date(c.lastTs).toISOString(),
  }));
}

// --- V2.0.7 VIRAL Score Formula v2 ---

export const SCORE_WEIGHTS = {
  velocity: 0.30,
  engagement: 0.20,
  crossPlatform: 0.15,
  discussion: 0.15,
  freshness: 0.10,
  angleOpportunity: 0.10,
};

const COMPONENT_LABELS_MY = {
  velocity: 'Kelajuan naik (velocity)',
  engagement: 'Kualiti engagement',
  crossPlatform: 'Merebak merentas platform',
  discussion: 'Potensi perbincangan',
  freshness: 'Kesegaran signal',
  angleOpportunity: 'Ruang angle asal',
};

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function clamp100(n) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Computes VIRAL Score v2 strictly following V2.0.7.
 * Never silently redistributes weights when components are missing!
 * Returns value: null & status: 'insufficient_data' if coverage < 0.60.
 */
export function computeViralScore(input = {}) {
  const {
    components = {}, // each key: number in [0, 1] or null/undefined
    sourceCount = 0,
    riskPenalty = 0,
    saturationPenalty = 0,
    stalenessPenalty = 0,
    notes = [],
  } = input;

  const available = {};
  const missingComponents = [];
  let coverage = 0;
  let weightedSum = 0;

  for (const [key, weight] of Object.entries(SCORE_WEIGHTS)) {
    const val = components[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const clamped = clamp01(val);
      available[key] = Number(clamped.toFixed(2));
      coverage += weight;
      weightedSum += weight * clamped;
    } else {
      missingComponents.push(key);
    }
  }

  coverage = Number(coverage.toFixed(2));
  const cleanRisk = Math.max(0, Math.min(20, Math.round(riskPenalty || 0)));
  const cleanSat = Math.max(0, Math.min(15, Math.round(saturationPenalty || 0)));
  const cleanStale = Math.max(0, Math.min(10, Math.round(stalenessPenalty || 0)));
  const totalPenalty = cleanRisk + cleanSat + cleanStale;

  // V2.0.7: Do not silently redistribute missing weights!
  if (coverage < 0.60) {
    return {
      value: null,
      rawScore: null,
      coverage,
      components: available,
      penalties: {
        riskPenalty: cleanRisk,
        saturationPenalty: cleanSat,
        stalenessPenalty: cleanStale,
      },
      missingComponents,
      confidence: Number((coverage * 0.8).toFixed(2)),
      status: sourceCount <= 1 ? 'single_post' : 'insufficient_data',
      explanation:
        sourceCount <= 1
          ? `Signal post tunggal — data belum mencukupi untuk skor trend (${Math.round(coverage * 100)}% komponen tersedia).`
          : `Data belum mencukupi (${Math.round(coverage * 100)}% komponen tersedia, minimum 60% diperlukan). Komponen tiada: ${missingComponents.map((k) => COMPONENT_LABELS_MY[k] || k).join(', ')}.`,
    };
  }

  // Note: rawScore uses sum of actual available weighted contributions without silent redistribution
  const rawScore = Math.round(100 * weightedSum);
  const finalScore = clamp100(rawScore - totalPenalty);
  const isFull = missingComponents.length === 0;
  let status = isFull ? 'computed' : 'provisional';
  if (sourceCount === 1) status = 'single_post';

  const confidence = Number(
    clamp01(coverage * (sourceCount >= 3 ? 1 : sourceCount === 2 ? 0.85 : 0.6)).toFixed(2)
  );

  const explanationParts = [];
  if (notes.length > 0) explanationParts.push(...notes);
  if (missingComponents.length > 0) {
    explanationParts.push(
      `Skor sementara (${Math.round(coverage * 100)}% liputan). Tiada data: ${missingComponents.map((k) => COMPONENT_LABELS_MY[k] || k).join(', ')}.`
    );
  }
  if (totalPenalty > 0) {
    const pDetails = [];
    if (cleanRisk > 0) pDetails.push(`risiko -${cleanRisk}`);
    if (cleanSat > 0) pDetails.push(`tepu -${cleanSat}`);
    if (cleanStale > 0) pDetails.push(`umur -${cleanStale}`);
    explanationParts.push(`Penalti: ${pDetails.join(', ')}.`);
  }
  if (sourceCount === 1) {
    explanationParts.push('Hanya satu post dikesan; jangan anggap ini trend besar.');
  }

  return {
    value: finalScore,
    rawScore,
    coverage,
    components: available,
    penalties: {
      riskPenalty: cleanRisk,
      saturationPenalty: cleanSat,
      stalenessPenalty: cleanStale,
    },
    missingComponents,
    confidence,
    status,
    explanation: explanationParts.join(' ') || 'Anggaran potensi perbincangan berdasarkan komponen yang tersedia.',
  };
}

// --- Manual Signal Import Analyzer (local heuristic, treats text as UNTRUSTED data) ---

function inferNicheFromText(text) {
  const t = String(text || '').toLowerCase();
  const rules = [
    ['Makanan', /\b(kopi|makan|restoran|menu|kedai makan|harga makanan|teh|nasi|kafe|burger|roti)\b/],
    ['Automotif', /\b(kereta|motor|ev|petrol|ron95|servis|tayar|jalan raya|tol|parking|dashcam)\b/],
    ['Gadget', /\b(telefon|iphone|android|laptop|ai|app|kamera|bateri|gaming|tech|gadget|chip)\b/],
    ['Bisnes', /\b(bisnes|gaji|kos hidup|sewa|harga|jual|affiliate|pelanggan|usahawan|duit|saving|kewangan)\b/],
    ['Sukan', /\b(bola|liga|badminton|skuad|stadium|jurulatih|gol|perlawanan|atlet)\b/],
    ['Hiburan', /\b(filem|drama|konsert|artis|lagu|podcast|netflix|pawagam)\b/],
    ['Pendidikan', /\b(sekolah|universiti|guru|cikgu|pelajar|spm|ptptn|kelas|belajar)\b/],
    ['Sejarah', /\b(sejarah|silam|arkiv|warisan|arkib|kerajaan lama)\b/],
    ['Isu Semasa', /\b(dasar|subsidi|kerajaan|kementerian|bandar|pengangkutan|bas|mrt|lrt|cuaca|banjir)\b/],
  ];
  for (const [niche, re] of rules) {
    if (re.test(t)) return niche;
  }
  return 'Lifestyle';
}

function inferEmotions(text) {
  const t = String(text || '').toLowerCase();
  const emotions = [];
  if (/(penat|geram|marah|bengang|naik angin|tak adil|mahal|terbeban|stress)/.test(t)) emotions.push('Rasa terbeban / tidak puas hati');
  if (/(kelakar|lawak|lucu|terhibur|gelak)/.test(t)) emotions.push('Terhibur');
  if (/(risau|takut|bimbang|bahaya|hati-hati|scam)/.test(t)) emotions.push('Risau / berjaga-jaga');
  if (/(setuju|betul|padat|bagus|terbaik|bangga)/.test(t)) emotions.push('Bersetuju / menghargai');
  if (/(keliru|pelik|hairan|kenapa|macam mana)/.test(t)) emotions.push('Ingin tahu / keliru');
  if (emotions.length === 0) emotions.push('Reaksi bercampur (perlu semakan komen sebenar)');
  return emotions;
}

export function analyzeImportedPost({ platform, url, text, notes = '' }) {
  const cleanPlatform = normalizePlatform(platform) || 'threads';
  const cleanText = String(text ?? '').trim();
  const cleanNotes = String(notes ?? '').trim();
  const fetchedAt = nowIso();

  // Security check: detect prompt injection attempts in untrusted post text
  const injectionCheck = detectPromptInjectionSignals(`${cleanText}\n${cleanNotes}`);

  // Build concise topic title without copying the entire creator post verbatim
  const firstSentence = cleanText.split(/[.!?\n]/).map((s) => s.trim()).filter(Boolean)[0] || '';
  const words = firstSentence.split(/\s+/).filter(Boolean).slice(0, 8);
  const title = words.length > 0 ? words.join(' ') + (firstSentence.split(/\s+/).length > 8 ? '…' : '') : 'Post import manual';

  const niche = inferNicheFromText(`${cleanText} ${cleanNotes}`);
  const emotions = inferEmotions(cleanText);

  const hasNumbers = /\d+%|\brm\s?\d+|\d+\s?(ribu|juta|kali|jam|hari)/i.test(cleanText);
  const hasStrongClaim = /(semua orang|confirm|pasti|terbukti|tipu|scam|rasuah|haram|bahaya|meninggal|bankrap)/i.test(cleanText);
  const riskReasons = [];
  if (hasStrongClaim) riskReasons.push('Mengandungi dakwaan tegas yang perlu semakan bukti bebas sebelum dijadikan fakta.');
  if (hasNumbers) riskReasons.push('Mengandungi angka atau jumlah — sahkan sumber rasmi sebelum ulang angka tersebut.');
  if (injectionCheck.flagged) {
    riskReasons.push('Teks mengandungi corak arahan mencurigakan (diabaikan sebagai data tidak dipercayai).');
  }

  const riskLevel = hasStrongClaim || injectionCheck.flagged ? 'medium' : 'low';

  const claims = [];
  if (hasNumbers || hasStrongClaim) {
    claims.push(
      createCanonicalClaim({
        text: 'Dakwaan atau angka dalam post import belum disahkan secara bebas.',
        type: hasStrongClaim ? 'allegation' : 'factual',
        status: 'unverified',
        evidenceSourceIds: [],
        reason: 'Satu post social media bukan pengesahan fakta.',
        saferWording: 'Gunakan atribusi seperti "ada perbincangan mengenai..." atau sahkan dahulu daripada sumber rasmi.',
      })
    );
  }

  const sourceId = createStableId('src', `${cleanPlatform}|${url || cleanText.slice(0, 40)}`);
  // Single imported post -> velocity & cross-platform & engagement are unavailable!
  const score = computeViralScore({
    components: {
      velocity: null,
      engagement: null,
      crossPlatform: 0.2,
      discussion: cleanText.length > 60 ? 0.55 : 0.35,
      freshness: 0.85,
      angleOpportunity: 0.7,
    },
    sourceCount: 1,
    riskPenalty: riskLevel === 'medium' ? 8 : 0,
    notes: ['Import manual 1 post sahaja — velocity dan metrik engagement belum tersedia.'],
  });

  return createCanonicalSignal({
    id: createStableId('sig', `imp|${cleanPlatform}|${url || fetchedAt}|${title}`),
    title,
    topic: title,
    niche,
    platforms: [cleanPlatform],
    sourceType: 'imported',
    sources: [
      {
        sourceId,
        platform: cleanPlatform,
        sourceType: 'imported',
        url: url || null,
        authorHandle: null,
        publishedAt: null,
        fetchedAt,
        textExcerpt: cleanText.slice(0, 600),
        metrics: null, // V2.0.2: Never invent metrics
        provider: 'manual-import',
        providerRecordId: null,
        evidenceNotes: injectionCheck.flagged
          ? `Import manual (amaran corak arahan: ${injectionCheck.matches.join(', ')})`
          : cleanNotes || 'Dimasukkan secara manual oleh pengguna.',
      },
    ],
    fetchedAt,
    firstSeenAt: fetchedAt,
    lastSeenAt: fetchedAt,
    velocity: { value: null, unit: null, windowMinutes: null, method: 'unavailable' },
    analysis: {
      whyItMoves: `Post tunggal daripada ${cleanPlatform}. Potensi perbincangan datang daripada isu ${niche.toLowerCase()} yang menyentuh sudut pengalaman harian audiens.`,
      audienceEmotions: emotions,
      tensions: ['Pengalaman individu vs jangkaan umum audiens'],
      affectedGroups: ['Pengguna / audiens niche ' + niche],
      saturatedAngles: ['Ulang semula kenyataan post asal tanpa sudut pandang baharu'],
      openAngles: [
        'Sudut kesan jangka panjang atau kos tersembunyi yang jarang disebut',
        'Perbandingan dua cara melihat isu ini tanpa menghukum mana-mana pihak',
        'Soalan praktikal yang mengajak pembaca kongsi pengalaman sendiri',
      ],
      claims,
    },
    score,
    risk: {
      level: riskLevel,
      reasons: riskReasons.length > 0 ? riskReasons : ['Tiada corak risiko besar dikesan secara automatik; tetap semak fakta sebelum kongsi.'],
    },
    formatSuggestions: ['Opinion dan explain', 'Soalan dan poll', 'Thread ringkas'],
  });
}

// --- Sample Signals (CLEARLY LABELED 'sample' — never disguised as live!) ---

export function getSampleSignals() {
  const now = Date.now();
  const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();

  const rawSamples = [
    {
      id: 'sig_sample_kopi_harian',
      title: 'Kos kopi harian vs berjimat di rumah',
      topic: 'Perbandingan kos kopi harian di kafe dengan bancuh sendiri bagi pekerja bandar',
      niche: 'Bisnes',
      platforms: ['threads', 'facebook'],
      sourceType: 'sample',
      fetchedAt: hoursAgo(0.5),
      firstSeenAt: hoursAgo(14),
      lastSeenAt: hoursAgo(0.5),
      sources: [
        {
          sourceId: 'src_sample_kopi_1',
          platform: 'threads',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(6),
          fetchedAt: hoursAgo(0.5),
          textExcerpt: '[DATA CONTOH] Perbincangan tentang bajet kopi harian pekerja pejabat: ada yang anggap pembelian kecil bukan punca kewangan ketat, ada pula yang kira perbezaan tahunan.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Contoh untuk ujian UI sahaja. Bukan data live daripada Threads.',
        },
        {
          sourceId: 'src_sample_kopi_2',
          platform: 'facebook',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(3),
          fetchedAt: hoursAgo(0.5),
          textExcerpt: '[DATA CONTOH] Ramai membezakan antara berbelanja untuk keselesaan kerja dengan perbelanjaan impulsif.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Contoh untuk ujian UI sahaja. Bukan data live daripada Facebook.',
        },
      ],
      analysis: {
        whyItMoves: 'Menyentuh duit harian dan rasa bersalah kecil; hampir semua orang ada pendapat sendiri sama ada beli kopi itu keperluan atau pembaziran.',
        audienceEmotions: ['Relatable', 'Rasa ingin pertahankan pilihan sendiri', 'Geram pada nasihat kewangan generik'],
        tensions: ['Berjimat habis-habisan vs jaga kewarasan emosi masa bekerja'],
        affectedGroups: ['Pekerja pejabat', 'Fresh grad', 'Freelancer'],
        saturatedAngles: ['Kira darab 30 hari suruh berhenti beli kopi', 'Cakap generasi muda tak pandai urus duit'],
        openAngles: [
          'Kenapa bajet kecil jadi sasaran mudah berbanding kos besar seperti sewa atau kereta',
          'Formula asingkan "duit tenang hati" tanpa rasa bersalah',
          'Bilangan kopi bukan masalah sebenar — ketiadaan had bulanan yang jelas baru masalah',
        ],
        claims: [
          createCanonicalClaim({
            text: 'Nasihat kewangan harian perlu bezakan contoh ilustrasi dengan angka purata rasmi.',
            type: 'opinion',
            status: 'opinion',
            reason: 'Contoh ilustrasi tidak mewakili semua pekerja di Malaysia.',
            saferWording: 'Nyatakan contoh kiraan sebagai andaian sahaja, bukan statistik nasional.',
          }),
        ],
      },
      score: computeViralScore({
        components: {
          velocity: 0.78,
          engagement: 0.72,
          crossPlatform: 0.65,
          discussion: 0.88,
          freshness: 0.86,
          angleOpportunity: 0.82,
        },
        sourceCount: 2,
        riskPenalty: 0,
        saturationPenalty: 6,
        stalenessPenalty: 0,
        notes: ['Data contoh: topik mempunyai dua pihak jelas dan ruang angle praktikal masih luas.'],
      }),
      risk: {
        level: 'low',
        reasons: ['Topik gaya hidup kewangan rendah risiko selagi tidak menuding jari atau reka statistik gaji.'],
      },
      formatSuggestions: ['Opinion dan explain', 'Soalan dan poll', 'Carousel'],
    },
    {
      id: 'sig_sample_reply_kerja',
      title: 'Mesej kerja lepas waktu pejabat: adab atau beban?',
      topic: 'Perbahasan tentang budaya menghantar mesej kerja di luar waktu pejabat',
      niche: 'Lifestyle',
      platforms: ['threads', 'x', 'facebook'],
      sourceType: 'sample',
      fetchedAt: hoursAgo(1),
      firstSeenAt: hoursAgo(22),
      lastSeenAt: hoursAgo(1),
      sources: [
        {
          sourceId: 'src_sample_kerja_1',
          platform: 'threads',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(12),
          fetchedAt: hoursAgo(1),
          textExcerpt: '[DATA CONTOH] Ada pekerja rasa terganggu bila kumpulan chat aktif waktu malam, manakala sesetengah pengurus kata mereka hantar saja supaya tidak lupa.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
        {
          sourceId: 'src_sample_kerja_2',
          platform: 'x',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(8),
          fetchedAt: hoursAgo(1),
          textExcerpt: '[DATA CONTOH] Perbincangan tertumpu pada penggunaan ciri schedule message supaya tiada pihak rasa tertekan.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
        {
          sourceId: 'src_sample_kerja_3',
          platform: 'facebook',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(4),
          fetchedAt: hoursAgo(1),
          textExcerpt: '[DATA CONTOH] Perspektif pemilik bisnes kecil yang bekerja ikut waktu pelanggan berbeza daripada syarikat besar.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
      ],
      analysis: {
        whyItMoves: 'Menyentuh batas antara komitmen kerja dan rehat; komen mudah berpecah antara perspektif pekerja dan majikan.',
        audienceEmotions: ['Penat', 'Dihargai vs diambil kesempatan', 'Ingin hormat-menghormati'],
        tensions: ['Fleksibiliti pengurusan vs hak pekerja berehat tanpa rasa cemas'],
        affectedGroups: ['Pekerja makan gaji', 'Team lead / pengurus', 'Pemilik PKS'],
        saturatedAngles: ['Menyalahkan semua bos sebagai toksik', 'Suruh berhenti kerja terus'],
        openAngles: [
          'Beza antara "hantar supaya tak lupa" dengan "wajib balas sekarang"',
          'Cara pasukan kecil set peraturan komunikasi yang dua-dua pihak setuju',
          'Kenapa notifikasi group chat malam ganggu rehat walaupun tak wajib balas',
        ],
        claims: [
          createCanonicalClaim({
            text: 'Kesesuaian waktu komunikasi bergantung pada polisi tempat kerja dan jenis operasi.',
            type: 'opinion',
            status: 'opinion',
            reason: 'Elak generalisasi semua industri sama.',
            saferWording: 'Bezakan kerja pejabat biasa dengan operasi kecemasan atau syif.',
          }),
        ],
      },
      score: computeViralScore({
        components: {
          velocity: 0.84,
          engagement: 0.79,
          crossPlatform: 0.85,
          discussion: 0.90,
          freshness: 0.80,
          angleOpportunity: 0.78,
        },
        sourceCount: 3,
        riskPenalty: 2,
        saturationPenalty: 4,
        stalenessPenalty: 0,
        notes: ['Data contoh: bergerak di tiga platform dengan ruang sudut pandang seimbang.'],
      }),
      risk: {
        level: 'low',
        reasons: ['Risiko rendah jika fokus pada sistem komunikasi, bukan menyerang individu atau syarikat tertentu.'],
      },
      formatSuggestions: ['Opinion dan explain', 'Carousel', 'Thread'],
    },
    {
      id: 'sig_sample_ev_servis',
      title: 'Kos tukar tayar & insurans EV jadi perbualan',
      topic: 'Perbincangan kos pemilikan sebenar kereta elektrik di Malaysia selain penjimatan petrol',
      niche: 'Automotif',
      platforms: ['facebook', 'threads'],
      sourceType: 'sample',
      fetchedAt: hoursAgo(2),
      firstSeenAt: hoursAgo(30),
      lastSeenAt: hoursAgo(2),
      sources: [
        {
          sourceId: 'src_sample_ev_1',
          platform: 'facebook',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(18),
          fetchedAt: hoursAgo(2),
          textExcerpt: '[DATA CONTOH] Peminat kereta bincang aspek kos tersembunyi EV seperti tayar khusus, caj awam, dan insurans berbanding kereta petrol biasa.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
        {
          sourceId: 'src_sample_ev_2',
          platform: 'threads',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(9),
          fetchedAt: hoursAgo(2),
          textExcerpt: '[DATA CONTOH] Pengguna yang mengecas di rumah berkongsi pengalaman berbeza berbanding pengguna kondominium.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
      ],
      analysis: {
        whyItMoves: 'Ramai tengah pertimbang EV tetapi keliru antara testimoni hype dengan kos pemilikan jangka panjang.',
        audienceEmotions: ['Ingin tahu', 'Berhati-hati', 'Teruja dengan teknologi baharu'],
        tensions: ['Jimat tenaga & moden vs kemudahan pengecasan dan kos pemilikan'],
        affectedGroups: ['Pembeli kereta pertama/kedua', 'Penduduk pangsapuri', 'Pemilik rumah landed'],
        saturatedAngles: ['EV terbaik vs EV tak sesuai langsung'],
        openAngles: [
          'Soalan semakan gaya hidup sebelum pilih EV atau hybrid',
          'Kenapa pengalaman penghuni kondo dan rumah teres jauh berbeza',
        ],
        claims: [
          createCanonicalClaim({
            text: 'Perbandingan harga tayar dan insurans perlu merujuk model dan sebut harga sebenar.',
            type: 'factual',
            status: 'unverified',
            evidenceSourceIds: [],
            reason: 'Tiada sebut harga rasmi disertakan dalam data contoh.',
            saferWording: 'Jangan sebut angka RM spesifik tanpa rujukan sebut harga terkini.',
          }),
        ],
      },
      score: computeViralScore({
        components: {
          velocity: 0.66,
          engagement: 0.70,
          crossPlatform: 0.60,
          discussion: 0.74,
          freshness: 0.72,
          angleOpportunity: 0.85,
        },
        sourceCount: 2,
        riskPenalty: 5,
        saturationPenalty: 3,
        stalenessPenalty: 2,
        notes: ['Data contoh: angle praktikal untuk bakal pembeli masih terbuka.'],
      }),
      risk: {
        level: 'medium',
        reasons: ['Elak menyebar angka kos insurans, bateri atau harga jualan semula tanpa sumber terkini.'],
      },
      formatSuggestions: ['List yang boleh save', 'Carousel', 'Reel script'],
    },
    {
      id: 'sig_sample_ai_kerja',
      title: 'Guna AI di tempat kerja: bantu atau buat skill tumpul?',
      topic: 'Keseimbangan menggunakan alat AI untuk mempercepat kerja tanpa hilang asas kemahiran',
      niche: 'Gadget',
      platforms: ['x', 'threads', 'instagram'],
      sourceType: 'sample',
      fetchedAt: hoursAgo(1.5),
      firstSeenAt: hoursAgo(18),
      lastSeenAt: hoursAgo(1.5),
      sources: [
        {
          sourceId: 'src_sample_ai_1',
          platform: 'x',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(10),
          fetchedAt: hoursAgo(1.5),
          textExcerpt: '[DATA CONTOH] Ramai pekerja kreatif dan pembangun perbincangkan cara semak semula hasil AI supaya kualiti kerja tidak turun.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
        {
          sourceId: 'src_sample_ai_2',
          platform: 'threads',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(5),
          fetchedAt: hoursAgo(1.5),
          textExcerpt: '[DATA CONTOH] Perbezaan antara guna AI sebagai sparring partner idea vs copy-paste bulat-bulat.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
      ],
      analysis: {
        whyItMoves: 'Relevan terus kepada creator, pekerja pejabat dan pelajar; ramai risau tertinggal tapi juga risau terlalu bergantung.',
        audienceEmotions: ['Ingin kekal relevan', 'Skeptikal pada hype', 'Teruja mencuba'],
        tensions: ['Kelajuan kerja vs ketajaman pertimbangan sendiri'],
        affectedGroups: ['Creator', 'Penulis', 'Pekerja pejabat', 'Pelajar'],
        saturatedAngles: ['Senarai 10 tool AI percuma generik', 'AI akan ganti semua kerja esok'],
        openAngles: [
          'Tanda jelas bila seseorang guna AI untuk berfikir vs berhenti berfikir',
          'Bahagian kerja yang patut kekal manusia supaya suara sendiri tidak hilang',
        ],
        claims: [
          createCanonicalClaim({
            text: 'Kualiti hasil AI tetap memerlukan semakan manusia terutama untuk fakta dan konteks tempatan.',
            type: 'opinion',
            status: 'opinion',
            reason: 'Prinsip kerja amali untuk penulisan dan penyelidikan.',
            saferWording: 'Fokus pada pengalaman workflow sebenar, bukan ramalan kehilangan kerja.',
          }),
        ],
      },
      score: computeViralScore({
        components: {
          velocity: 0.76,
          engagement: 0.68,
          crossPlatform: 0.78,
          discussion: 0.80,
          freshness: 0.84,
          angleOpportunity: 0.80,
        },
        sourceCount: 2,
        riskPenalty: 0,
        saturationPenalty: 5,
        stalenessPenalty: 0,
        notes: ['Data contoh: sesuai untuk angle matang yang jauh dari listicle AI biasa.'],
      }),
      risk: {
        level: 'low',
        reasons: ['Risiko rendah jika tidak meramal fakta pekerjaan atau mendakwa AI 100% tepat.'],
      },
      formatSuggestions: ['Opinion dan explain', 'Reel script', 'Quote atau reply'],
    },
    {
      id: 'sig_sample_makanan_viral',
      title: 'Kafe & makanan viral: beratur lama atau ikut hype?',
      topic: 'Reaksi pengguna terhadap kedai makan viral yang sesak dengan perbincangan nilai dan masa menunggu',
      niche: 'Makanan',
      platforms: ['instagram', 'threads'],
      sourceType: 'sample',
      fetchedAt: hoursAgo(3),
      firstSeenAt: hoursAgo(26),
      lastSeenAt: hoursAgo(3),
      sources: [
        {
          sourceId: 'src_sample_mkn_1',
          platform: 'instagram',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(14),
          fetchedAt: hoursAgo(3),
          textExcerpt: '[DATA CONTOH] Perbincangan tentang jurang antara ekspektasi video review dengan pengalaman sebenar di kedai.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
        {
          sourceId: 'src_sample_mkn_2',
          platform: 'threads',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(8),
          fetchedAt: hoursAgo(3),
          textExcerpt: '[DATA CONTOH] Sebahagian pelanggan masih menghargai peniaga kecil yang sedang berkembang walaupun ada kekurangan masa puncak.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Data contoh sahaja.',
        },
      ],
      analysis: {
        whyItMoves: 'Gabungan faktor emosi kecewa, masa menunggu dan simpati kepada peniaga tempatan.',
        audienceEmotions: ['Relatable', 'Kecewa bila terlalu hype', 'Simpati pada peniaga kecil'],
        tensions: ['Ekspektasi review media sosial vs realiti operasi dapur semasa sesak'],
        affectedGroups: ['Pengunjung kafe', 'Reviewer makanan', 'Peniaga kecil'],
        saturatedAngles: ['Memburukkan nama kedai tertentu tanpa konteks'],
        openAngles: [
          'Kenapa video 15 saat jarang tunjuk pengalaman sebenar waktu puncak',
          'Bila berbaloi tunggu kedai baharu vs bila elok datang lepas reda',
        ],
        claims: [
          createCanonicalClaim({
            text: 'Elak menamakan atau menuduh premis tertentu tanpa pengalaman sah yang boleh dipertanggungjawabkan.',
            type: 'opinion',
            status: 'opinion',
            reason: 'Mengurangkan risiko fitnah dan serangan tidak adil kepada peniaga kecil.',
            saferWording: 'Bincang corak budaya review dan ekspektasi pelanggan secara umum.',
          }),
        ],
      },
      score: computeViralScore({
        components: {
          velocity: 0.62,
          engagement: 0.66,
          crossPlatform: 0.58,
          discussion: 0.72,
          freshness: 0.68,
          angleOpportunity: 0.70,
        },
        sourceCount: 2,
        riskPenalty: 6,
        saturationPenalty: 5,
        stalenessPenalty: 2,
        notes: ['Data contoh: selamat dijadikan perbincangan umum tanpa sasaran kedai spesifik.'],
      }),
      risk: {
        level: 'medium',
        reasons: ['Jangan petik nama kedai atau tuduh isu kebersihan/harga tanpa bukti jelas.'],
      },
      formatSuggestions: ['Cerita', 'Soalan dan poll', 'Reel script'],
    },
    {
      id: 'sig_sample_dakwaan_single',
      title: 'Khabar angin bayaran parkir pusat beli-belah naik',
      topic: 'Contoh signal post tunggal dengan dakwaan belum disahkan',
      niche: 'Isu Semasa',
      platforms: ['threads'],
      sourceType: 'sample',
      fetchedAt: hoursAgo(0.8),
      firstSeenAt: hoursAgo(0.8),
      lastSeenAt: hoursAgo(0.8),
      sources: [
        {
          sourceId: 'src_sample_parkir_1',
          platform: 'threads',
          sourceType: 'sample',
          url: null,
          authorHandle: null,
          publishedAt: hoursAgo(0.8),
          fetchedAt: hoursAgo(0.8),
          textExcerpt: '[DATA CONTOH] Satu post tanpa gambar resit atau kenyataan rasmi mendakwa kadar parkir akan berubah.',
          metrics: null,
          provider: 'myviral-sample',
          providerRecordId: null,
          evidenceNotes: 'Contoh sengaja dibuat untuk menunjukkan bagaimana MyViral menanda dakwaan belum sah.',
        },
      ],
      analysis: {
        whyItMoves: 'Isu kos parkir cepat tarik perhatian, tetapi contoh ini sengaja hanya ada satu post tanpa bukti bebas.',
        audienceEmotions: ['Risau kos naik', 'Minta pengesahan'],
        tensions: ['Cepat percaya hantaran tular vs semak sumber rasmi dahulu'],
        affectedGroups: ['Pengunjung pusat beli-belah'],
        saturatedAngles: ['Sebarkan semula sebagai berita sahih'],
        openAngles: ['Jadikan pengajaran cara semak pengumuman rasmi sebelum berkongsi rumor'],
        claims: [
          createCanonicalClaim({
            text: 'Dakwaan perubahan kadar parkir dalam contoh ini tiada bukti rasmi.',
            type: 'rumor',
            status: 'unverified',
            evidenceSourceIds: [],
            reason: 'Hanya satu post tanpa rujukan kenyataan pengurusan.',
            saferWording: 'Jangan tulis sebagai fakta; nyatakan belum ada pengesahan rasmi.',
          }),
        ],
      },
      score: computeViralScore({
        components: {
          velocity: null,
          engagement: null,
          crossPlatform: 0.15,
          discussion: null,
          freshness: 0.90,
          angleOpportunity: 0.55,
        },
        sourceCount: 1,
        riskPenalty: 14,
        saturationPenalty: 0,
        stalenessPenalty: 0,
        notes: ['Data contoh sengaja menunjukkan kes insufficient_data / single_post.'],
      }),
      risk: {
        level: 'high',
        reasons: ['Dakwaan belum sah (rumor) — jangan diterbitkan sebagai fakta tanpa pengumuman rasmi.'],
      },
      formatSuggestions: ['Quote atau reply'],
    },
  ];

  return rawSamples.map((s) => createCanonicalSignal(s));
}
