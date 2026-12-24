/**
 * MyViral v2.0 — Content Engine
 * Enjin bebas untuk:
 *  - Pembinaan content pack kanonik v2
 *  - Penjana local_fallback yang jujur (jelas dilabel bukan AI live)
 *  - Semakan risiko fakta & semakan kualiti penulisan ikut platform
 *  - Pengurusan versi (AI asal vs suntingan pengguna)
 */

import {
  createCanonicalContentPack,
  createCanonicalClaim,
  OBJECTIVES,
  STYLES,
  PRIMARY_FORMATS,
  nowIso,
} from './schema.js';

function getLabel(list, id, fallback = '') {
  return list.find((item) => item.id === id)?.label || fallback || id;
}

function buildHashtags(niche, topic) {
  const tags = [];
  if (niche) {
    tags.push('#' + niche.replace(/\s+/g, ''));
  }
  const cleanWords = String(topic || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5 && !['dengan', 'untuk', 'dalam', 'sebab', 'kenapa', 'tentang', 'antara', 'masih', 'ramai'].includes(w));
  for (const w of cleanWords.slice(0, 2)) {
    const tag = '#' + w;
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (!tags.includes('#Malaysia')) tags.push('#Malaysia');
  if (!tags.includes('#ContentMalaysia')) tags.push('#ContentMalaysia');
  return tags.slice(0, 5);
}

function trimToLimit(text, maxChars) {
  const s = String(text || '').trim();
  if (s.length <= maxChars) return s;
  const sliced = s.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxChars * 0.65 ? sliced.slice(0, lastSpace) : sliced).trim() + '…';
}

/**
 * Generates an honest, platform-tailored local_fallback content pack without AI.
 * Strictly avoids fabricating statistics, personal anecdotes, quotes, or copying source text verbatim.
 */
export function generateLocalFallbackPack(brief, signal = null, voiceProfile = null) {
  const topic = String(brief?.topic || signal?.title || 'Topik perbincangan semasa').trim();
  const niche = brief?.niche || signal?.niche || null;
  const objectiveLabel = getLabel(OBJECTIVES, brief?.objective, 'Buka perbincangan');
  const styleLabel = getLabel(STYLES, brief?.style, 'Santai');
  const formatLabel = getLabel(PRIMARY_FORMATS, brief?.primaryFormat, 'Opinion dan explain');
  const audience = brief?.audience || signal?.analysis?.affectedGroups?.[0] || 'audiens social media Malaysia';
  const notes = String(brief?.notes || '').trim();

  const tension =
    signal?.analysis?.tensions?.[0] ||
    'dua cara melihat isu ini dari sudut pengalaman berbeza';
  const openAngle =
    signal?.analysis?.openAngles?.[0] ||
    `kesan sebenar ${topic.toLowerCase()} dalam kehidupan harian ${audience}`;
  const secondAngle =
    signal?.analysis?.openAngles?.[1] ||
    `perbezaan jangkaan dengan realiti apabila bercakap soal ${topic.toLowerCase()}`;

  const isFirm = brief?.style === 'firm' || voiceProfile?.assertiveness === 'tegas';
  const isStory = brief?.style === 'story';
  const isLightSarcasm = brief?.style === 'light_sarcasm';

  const opener = isFirm
    ? `Isu "${topic}" jarang jadi hitam putih.`
    : isStory
      ? `Bila topik "${topic}" mula naik semula, satu corak yang senang nampak ialah cara dua pihak saling tak dengar.`
      : isLightSarcasm
        ? `Setiap kali "${topic}" naik, jawapan paling cepat selalunya paling kurang konteks.`
        : `Perbualan pasal "${topic}" menarik bukan sebab isunya baru, tapi sebab setiap orang hadap kesan yang berlainan.`;

  const hooks = [
    `Bahagian yang paling jarang dibincang pasal "${topic}": ${openAngle}.`,
    `Ramai cepat ambil sisi pasal "${topic}", tapi punca sebenar ketegangan ialah ${tension}.`,
    `Kalau kita asingkan emosi sekejap daripada "${topic}", ada satu soalan praktikal yang patut dijawab dulu.`,
    `Nampak macam isu kecil, tapi untuk ${audience}, "${topic}" sebenarnya soal keutamaan dan kos masa.`,
    `Bukan semua reaksi terhadap "${topic}" salah — yang keliru ialah bila kita samakan situasi semua orang.`,
  ];

  const closingQuestion =
    brief?.objective === 'save'
      ? `Kalau topik "${topic}" ini pernah jadi dilema untuk kau, simpan nota ini sebagai rujukan sebelum buat keputusan seterusnya.`
      : `Untuk kes kau sendiri, bahagian mana dalam "${topic}" yang paling susah nak diseimbangkan?`;

  const noteHint = notes ? `\n\nKonteks tambahan yang perlu disemak: ${notes}` : '';

  // 1. Facebook — conversational paragraphs, tension, specific closing question
  const facebookText = [
    opener,
    `Kalau tengok perbincangan semasa, ramai yang berbeza pandangan sebab wujud ${tension}.`,
    `Angle yang lebih berguna untuk difikirkan ialah ${openAngle}. Di situlah ramai terlepas pandang kerana perdebatan selalu tersekat pada hujah permukaan.`,
    `Pendekatan paling adil bukan paksa semua orang pilih satu jawapan. Untuk ${audience}, keputusan yang masuk akal tetap bergantung pada konteks masing-masing.${noteHint}`,
    closingQuestion,
  ].join('\n\n');

  // 2. Threads — rewritten for conversational rhythm, one beat per post, < 470 chars each
  const threadsPosts = [
    trimToLimit(
      `Perasan tak bila topik "${topic}" naik, komen terus terbelah dua?\n\nSebenarnya ramai bukan tak setuju pada isu yang sama — cuma masing-masing tengok daripada realiti hidup yang lain.`,
      460
    ),
    trimToLimit(
      `Sudut yang jarang disentuh: ${openAngle}.\n\nKalau kita hanya ulang hujah lama, perbincangan tak bergerak ke mana.`,
      460
    ),
    trimToLimit(
      `Yang buat isu ini rasa panas ialah ${tension}. Bagi ${audience}, kesan dia boleh jadi sangat praktikal, bukan sekadar teori di ruangan komen.`,
      460
    ),
    trimToLimit(
      `Jadi soalan yang lebih jujur: kalau kau di tempat pihak satu lagi, apa satu perkara yang mungkin buat kau ubah cara fikir pasal "${topic}"?`,
      460
    ),
  ];

  // 3. X — crisp single post (< 280 chars) + optional short thread
  const xSingle = trimToLimit(
    `Topik "${topic}" selalu terbelah sebab ${tension}. Angle yang lagi relevan: ${openAngle}. Bahagian mana paling kena dengan situasi kau?`,
    275
  );
  const xThread = [
    trimToLimit(`Ramai bincang "${topic}" ikut emosi, tapi terlepas punca sebenar: ${tension}.`, 270),
    trimToLimit(`Sudut yang lebih bernilai untuk ${audience}: ${openAngle}.`, 270),
    trimToLimit(`Konteks berbeza bagi setiap orang. Mana satu lebih penting bagi kau sekarang — ketenangan jangka panjang atau penyelesaian cepat?`, 270),
  ];

  // 4. Instagram — distinct caption + carousel outline + 3s hook Reel script + on-screen text + hashtags
  const hashtags = buildHashtags(niche, topic);
  const igCaption = [
    `Satu sudut lain tentang "${topic}" yang jarang masuk dalam perdebatan biasa.`,
    `Bila timbul ${tension}, keputusan paling sihat datang bila kita semak konteks sendiri dahulu — bukan ikut tekanan ruangan komen.`,
    `Fokus pada ${openAngle}. ${brief?.objective === 'save' ? 'Save post ini sebagai checklist ringkas.' : 'Kongsikan perspektif kau di ruangan komen.'}`,
    hashtags.join(' '),
  ].join('\n\n');

  const carouselSlides = [
    `Slide 1 (Hook): ${hooks[0]}`,
    `Slide 2: Kenapa isu ini panas — ${tension}.`,
    `Slide 3: Sudut pandang yang selalu terlepas — ${openAngle}.`,
    `Slide 4: Sudut kedua — ${secondAngle}.`,
    `Slide 5 (Penutup): Semak konteks sendiri sebelum ikut pendapat majoriti. Simpan jika berguna.`,
  ];

  const reelScript = [
    `[0–3 saat | Hook] "Jangan cepat pilih pihak pasal ${topic} sebelum kau tanya satu soalan ini."`,
    `[4–12 saat | Konteks] Terangkan secara ringkas kenapa orang terbahagi: ${tension}.`,
    `[13–25 saat | Sudut asal] Bawa masuk point utama: ${openAngle}.`,
    `[26–35 saat | Payoff & Penutup] "Untuk ${audience}, konteks jauh lebih penting daripada ikut suara paling lantang. Kau rasa macam mana?"`,
  ].join('\n');

  const onScreenText = [
    `Sudut lain: ${topic}`,
    `Punca ketegangan sebenar`,
    `Semak konteks sendiri dulu`,
  ];

  const alternativeAngles = [
    {
      title: `Kesan tersembunyi kepada ${audience}`,
      perspective: 'Praktikal & harian',
      mainArgument: openAngle,
      audience,
      risk: 'Elak reka angka atau kisah peribadi jika tiada sumber.',
    },
    {
      title: 'Dua pihak yang dua-dua ada sebab',
      perspective: 'Seimbang & empati',
      mainArgument: `Menghuraikan ${tension} tanpa menghakimi.`,
      audience: 'Audiens umum yang penat dengan perdebatan keras',
      risk: 'Pastikan kedua-dua pihak dijelaskan dengan adil.',
    },
  ];

  const basePack = createCanonicalContentPack({
    status: 'draft',
    generationMode: 'local_fallback',
    providerMeta: {
      provider: 'local_fallback',
      model: 'template-engine-v2',
      note: 'Dijana secara tempatan tanpa panggilan AI live. Sila sunting ikut suara sendiri sebelum kongsi.',
    },
    brief,
    signalRef: signal
      ? {
          id: signal.id,
          title: signal.title,
          sourceType: signal.sourceType,
          platforms: signal.platforms,
          niche: signal.niche,
          sourceUrl: signal.sources?.find((s) => s.url)?.url || null,
          fetchedAt: signal.fetchedAt,
        }
      : null,
    angle: {
      title: openAngle,
      reason: `Dipilih untuk objektif "${objectiveLabel}" dengan gaya "${styleLabel}" dan format "${formatLabel}".`,
      perspective: secondAngle,
      riskNotes: signal?.risk?.reasons || [],
    },
    alternativeAngles,
    hooks,
    outputs: {
      facebook: { text: facebookText, edited: false },
      threads: { posts: threadsPosts, edited: false },
      x: { text: xSingle, threadPosts: xThread, edited: false },
      instagram: {
        caption: igCaption,
        carouselSlides,
        reelScript,
        onScreenText,
        hashtags,
        edited: false,
      },
    },
    sourceNotes: [
      signal
        ? `Berdasarkan signal (${signal.sourceType}): ${signal.title}. Ayat sumber tidak disalin.`
        : 'Brief manual pengguna (tiada signal dipilih).',
      'Mod local_fallback: tiada fakta semasa atau angka rekaan ditambah.',
    ],
  });

  // Run automatic fact risk audit & quality checks
  basePack.factRisks = auditContentRisks(basePack, signal);
  basePack.qualityChecks = runContentQualityChecks(basePack, signal);
  return basePack;
}

// --- Fact Risk Audit (deterministic local layer) ---

export function auditContentRisks(pack, signal = null) {
  const risks = [];
  const allText = [
    pack?.outputs?.facebook?.text || '',
    ...(pack?.outputs?.threads?.posts || []),
    pack?.outputs?.x?.text || '',
    ...(pack?.outputs?.x?.threadPosts || []),
    pack?.outputs?.instagram?.caption || '',
    pack?.outputs?.instagram?.reelScript || '',
  ].join('\n');

  // Include signal claims that are unverified/disputed
  if (Array.isArray(signal?.analysis?.claims)) {
    for (const c of signal.analysis.claims) {
      if (c.status === 'unverified' || c.status === 'disputed') {
        risks.push({
          claim: c.text,
          status: c.status,
          reason: c.reason || 'Dakwaan daripada signal belum disahkan secara bebas.',
          saferWording: c.saferWording || 'Gunakan atribusi yang jelas atau buang dakwaan ini.',
        });
      }
    }
  }

  // Flag absolute / unsupported superlative phrasing
  const absoluteMatch = allText.match(/\b(semua orang|tiada siapa|confirm viral|dijamin fyp|pasti dapat|100%\s*betul|paling tepat|satu-satunya)\b/gi);
  if (absoluteMatch) {
    const uniq = Array.from(new Set(absoluteMatch.map((m) => m.toLowerCase())));
    risks.push({
      claim: `Frasa mutlak dikesan: ${uniq.join(', ')}`,
      status: 'unverified',
      reason: 'Dakwaan mutlak tanpa sumber mengurangkan kredibiliti content.',
      saferWording: 'Tukar kepada bahasa berkadar seperti "ramai dalam kalangan...", "cenderung", atau "satu sudut pandang".',
    });
  }

  // Flag figures/percentages/RM amounts requiring verification
  const numericMatches = allText.match(/\b(rm\s?\d[\d,\.]*|\d+(\.\d+)?%)\b/gi);
  if (numericMatches) {
    const uniq = Array.from(new Set(numericMatches));
    risks.push({
      claim: `Angka / peratus dikesan: ${uniq.slice(0, 5).join(', ')}`,
      status: 'unverified',
      reason: 'Pastikan setiap angka ada sumber rasmi yang sah sebelum diterbitkan.',
      saferWording: 'Sahkan angka dengan rujukan rasmi atau nyatakan secara umum tanpa angka rekaan.',
    });
  }

  // Flag high risk signal warning
  if (signal?.risk?.level === 'high') {
    risks.push({
      claim: 'Signal asal ditanda berisiko tinggi',
      status: 'disputed',
      reason: (signal.risk.reasons || []).join(' ') || 'Memerlukan semakan fakta yang ketat.',
      saferWording: 'Jangan terbitkan sebagai berita sahih. Fokus pada cara semak fakta.',
    });
  }

  if (risks.length === 0) {
    risks.push({
      claim: 'Tiada dakwaan berisiko tinggi dikesan secara automatik',
      status: 'opinion',
      reason: 'Draft semasa kebanyakannya bersifat opinion/analisis. Tetap buat semakan akhir manusia sebelum kongsi.',
      saferWording: 'Kekalkan bahasa yang jujur dan elak tambah fakta tanpa rujukan.',
    });
  }

  return risks;
}

// --- V2.0.17 Quality Checks ---

export function runContentQualityChecks(pack, signal = null) {
  const checks = [];
  const fb = pack?.outputs?.facebook?.text || '';
  const threadsPosts = pack?.outputs?.threads?.posts || [];
  const xText = pack?.outputs?.x?.text || '';
  const xThread = pack?.outputs?.x?.threadPosts || [];
  const igCaption = pack?.outputs?.instagram?.caption || '';

  const hooksFilled = (pack?.hooks || []).filter((h) => h && h.trim().length > 8).length;
  checks.push({
    id: 'hooks_count',
    label: 'Lima hook tersedia',
    ok: hooksFilled >= 5,
    detail: `${hooksFilled}/5 hook lengkap.`,
  });

  const combinedLower = `${fb}\n${threadsPosts.join('\n')}\n${xText}\n${igCaption}`.toLowerCase();
  const clicheList = ['ramai tak tahu benda ni', 'confirm viral', 'dijamin fyp', 'apa pendapat korang'];
  const foundCliches = clicheList.filter((c) => combinedLower.includes(c));
  checks.push({
    id: 'no_cliches',
    label: 'Tiada frasa generik / clickbait kosong',
    ok: foundCliches.length === 0,
    detail: foundCliches.length === 0 ? 'Bersih daripada frasa generik yang disekat.' : `Dikesan: ${foundCliches.join(', ')}.`,
  });

  const longestThread = threadsPosts.reduce((m, p) => Math.max(m, p.length), 0);
  checks.push({
    id: 'threads_length',
    label: 'Threads bawah 470 aksara setiap post',
    ok: threadsPosts.length > 0 && longestThread <= 470,
    detail: threadsPosts.length > 0 ? `${threadsPosts.length} post, paling panjang ${longestThread} aksara.` : 'Tiada post Threads.',
  });

  const xThreadTooLong = xThread.some((p) => p.length > 280);
  checks.push({
    id: 'x_length',
    label: 'X bawah had 280 aksara',
    ok: xText.length > 0 && xText.length <= 280 && !xThreadTooLong,
    detail: `Post utama ${xText.length}/280 aksara${xThread.length > 0 ? ` (${xThread.length} post thread)` : ''}.`,
  });

  const igSameAsFb = Boolean(fb.trim()) && igCaption.trim() === fb.trim();
  checks.push({
    id: 'platform_distinct',
    label: 'Instagram berbeza daripada Facebook',
    ok: !igSameAsFb && Boolean(igCaption.trim()),
    detail: igSameAsFb ? 'Caption Instagram kelihatan salinan penuh Facebook.' : 'Format disesuaikan ikut platform.',
  });

  // Ensure no verbatim copy of source excerpt (>= 60 chars)
  let copiedSource = false;
  if (signal?.sources) {
    for (const s of signal.sources) {
      const exc = String(s.textExcerpt || '').replace(/^\[DATA CONTOH\]\s*/i, '').trim().toLowerCase();
      if (exc.length >= 60 && combinedLower.includes(exc.slice(0, 60))) {
        copiedSource = true;
      }
    }
  }
  checks.push({
    id: 'no_source_copy',
    label: 'Tidak menyalin ayat sumber asal',
    ok: !copiedSource,
    detail: copiedSource ? 'Amaran: teks mempunyai keratan yang hampir sama dengan sumber.' : 'Tiada salinan verbatim dikesan.',
  });

  return checks;
}

/**
 * Checks whether any platform output has been manually edited by the user.
 */
export function hasUserEdits(pack) {
  if (!pack?.outputs) return false;
  return Boolean(
    pack.outputs.facebook?.edited ||
    pack.outputs.threads?.edited ||
    pack.outputs.x?.edited ||
    pack.outputs.instagram?.edited
  );
}

/**
 * Saves a version snapshot before overwriting or regenerating.
 */
export function snapshotPackVersion(pack, label = 'Simpanan versi') {
  const existing = Array.isArray(pack.versions) ? pack.versions : [];
  const snap = {
    id: `ver_${Date.now().toString(36)}`,
    label,
    savedAt: nowIso(),
    generationMode: pack.generationMode || 'local_fallback',
    outputs: structuredClone(pack.outputs),
    hooks: [...(pack.hooks || [])],
    angle: structuredClone(pack.angle || {}),
  };
  return [snap, ...existing].slice(0, 10);
}

/**
 * Computes live character metrics directly from current edited output (V2.0.8).
 */
export function getOutputMetrics(outputs) {
  const fbText = outputs?.facebook?.text || '';
  const threadsPosts = Array.isArray(outputs?.threads?.posts) ? outputs.threads.posts : [];
  const xText = outputs?.x?.text || '';
  const xThread = Array.isArray(outputs?.x?.threadPosts) ? outputs.x.threadPosts : [];
  const igCaption = outputs?.instagram?.caption || '';

  return {
    facebookChars: fbText.length,
    threadsCount: threadsPosts.length,
    threadsLongest: threadsPosts.reduce((max, p) => Math.max(max, p.length), 0),
    threadsOverLimit: threadsPosts.some((p) => p.length > 470),
    xChars: xText.length,
    xOverLimit: xText.length > 280,
    xThreadCount: xThread.length,
    xThreadOverLimit: xThread.some((p) => p.length > 280),
    igCaptionChars: igCaption.length,
  };
}

/**
 * Converts canonical AI response JSON into a canonical v2 content pack safely.
 */
export function applyAiGeneratedDataToPack(aiData, brief, signal = null, meta = null) {
  const pack = createCanonicalContentPack({
    status: 'draft',
    generationMode: 'generated',
    providerMeta: meta || { provider: 'ai', model: 'unknown' },
    brief,
    signalRef: signal
      ? {
          id: signal.id,
          title: signal.title,
          sourceType: signal.sourceType,
          platforms: signal.platforms,
          niche: signal.niche,
          sourceUrl: signal.sources?.find((s) => s.url)?.url || null,
          fetchedAt: signal.fetchedAt,
        }
      : null,
    angle:
      typeof aiData.angle === 'string'
        ? { title: aiData.angle, reason: '', perspective: '', riskNotes: [] }
        : aiData.angle || {},
    alternativeAngles: Array.isArray(aiData.alternativeAngles) ? aiData.alternativeAngles : [],
    hooks: Array.isArray(aiData.hooks) ? aiData.hooks : [],
    outputs: {
      facebook: {
        text: typeof aiData.facebook === 'string' ? aiData.facebook : aiData.outputs?.facebook?.text || '',
        edited: false,
      },
      threads: {
        posts: Array.isArray(aiData.threads)
          ? aiData.threads
          : Array.isArray(aiData.outputs?.threads?.posts)
            ? aiData.outputs.threads.posts
            : [],
        edited: false,
      },
      x: {
        text: typeof aiData.x === 'string' ? aiData.x : aiData.outputs?.x?.text || '',
        threadPosts: Array.isArray(aiData.xThread)
          ? aiData.xThread
          : Array.isArray(aiData.outputs?.x?.threadPosts)
            ? aiData.outputs.x.threadPosts
            : [],
        edited: false,
      },
      instagram: {
        caption: aiData.instagram?.caption || aiData.outputs?.instagram?.caption || '',
        carouselSlides: aiData.instagram?.carousel || aiData.outputs?.instagram?.carouselSlides || [],
        reelScript: aiData.instagram?.reelScript || aiData.outputs?.instagram?.reelScript || '',
        onScreenText: aiData.instagram?.onScreenText || aiData.outputs?.instagram?.onScreenText || [],
        hashtags: aiData.instagram?.hashtags || aiData.outputs?.instagram?.hashtags || [],
        edited: false,
      },
    },
    factRisks: Array.isArray(aiData.factRisks) ? aiData.factRisks : [],
    sourceNotes: Array.isArray(aiData.sourceNotes) ? aiData.sourceNotes : [],
  });

  if (pack.factRisks.length === 0) {
    pack.factRisks = auditContentRisks(pack, signal);
  }
  pack.qualityChecks = runContentQualityChecks(pack, signal);
  return pack;
}
