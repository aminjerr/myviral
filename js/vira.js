/**
 * MyViral v2.0 — Vira AI Content Buddy
 * V2.0.16:
 *  - Tindakan UI deterministik TIDAK panggil AI
 *  - Toggle 'Konteks app' benar-benar mengawal penghantaran konteks
 *  - Konteks minimum berstruktur (tidak hantar seluruh Library secara automatik)
 *  - Local fallback jujur bila AI tidak dihubungi
 */

import { SOURCE_TYPE_LABELS, PLATFORM_LABELS, escapeHtml, createStableId, nowIso } from './schema.js';
import { chatWithViraViaAi } from './ai-client.js';

export const VIRA_QUICK_ACTIONS = [
  { id: 'analyze_signal', label: 'Analisis signal', prompt: 'Analisis kenapa signal ini bergerak, angle terbaik dan risiko fakta dia.' },
  { id: 'five_hooks', label: '5 hook', prompt: 'Bagi 5 hook spesifik dan ada ketegangan untuk topik semasa.' },
  { id: 'platform_format', label: 'Format platform', prompt: 'Cadangkan format paling sesuai untuk Facebook, Threads, X dan Instagram.' },
  { id: 'risk_check', label: 'Semak risiko', prompt: 'Semak risiko fakta dan bahagian yang perlu dilembutkan untuk draft atau topik ini.' },
  { id: 'make_threads', label: 'Jadi Threads', prompt: 'Tulis semula topik ini menjadi thread pendek gaya Threads (setiap post bawah 470 aksara).' },
  { id: 'ig_caption', label: 'Caption IG', prompt: 'Tulis caption Instagram ringkas dengan hook kuat di baris pertama.' },
  { id: 'suggest_angle', label: 'Cadang angle', prompt: 'Bagi 3 angle asal yang belum tepu untuk masuk perbincangan ini.' },
  { id: 'summarize_brief', label: 'Ringkaskan brief', prompt: 'Ringkaskan brief semasa supaya senang aku mula menulis.' },
];

/**
 * Matches deterministic local commands (executed immediately without calling AI).
 */
export function matchLocalViraCommand(rawInput) {
  const cmd = String(rawInput || '').trim().toLowerCase();
  const map = [
    { match: /^(buka|pergi|tab)\s+viral$|^viral$/i, action: 'navigate', target: 'viral' },
    { match: /^(buka|pergi|tab)\s+tulis$|^tulis$/i, action: 'navigate', target: 'write' },
    { match: /^(buka|pergi|tab)\s+library$|^library$/i, action: 'navigate', target: 'library' },
    { match: /^(buka|pergi|tab)\s+tetapan$|^tetapan$|^settings$/i, action: 'navigate', target: 'settings' },
    { match: /^jana(\s+content)?(\s+pack)?$/i, action: 'generate_pack' },
    { match: /^simpan(\s+pack)?$/i, action: 'save_pack' },
    { match: /^share\s+facebook$|^share\s+fb$/i, action: 'share', target: 'facebook' },
    { match: /^share\s+threads$/i, action: 'share', target: 'threads' },
    { match: /^share\s+x$|^share\s+twitter$/i, action: 'share', target: 'x' },
    { match: /^share\s+instagram$|^share\s+ig$/i, action: 'share', target: 'instagram' },
  ];
  for (const rule of map) {
    if (rule.match.test(cmd)) {
      return { action: rule.action, target: rule.target || null };
    }
  }
  return null;
}

/**
 * Builds the minimal structured context pack for Vira.
 * Strictly returns null when contextEnabled is FALSE (V2.0.16).
 */
export function buildViraContextPack(state, contextEnabled) {
  if (!contextEnabled) return null;

  const pack = state.currentPack;
  const activePlatform = state.activePlatformTab || 'facebook';
  const draftMap = {
    facebook: pack?.outputs?.facebook?.text || '',
    threads: (pack?.outputs?.threads?.posts || []).join('\n---\n'),
    x: pack?.outputs?.x?.text || '',
    instagram: pack?.outputs?.instagram?.caption || '',
  };

  return {
    activeTab: state.activeTab,
    activePlatform,
    selectedSignal: state.selectedSignal
      ? {
          id: state.selectedSignal.id,
          title: state.selectedSignal.title,
          niche: state.selectedSignal.niche,
          sourceType: state.selectedSignal.sourceType,
          platforms: state.selectedSignal.platforms,
          whyItMoves: state.selectedSignal.analysis?.whyItMoves,
          tensions: state.selectedSignal.analysis?.tensions?.slice(0, 3),
          openAngles: state.selectedSignal.analysis?.openAngles?.slice(0, 3),
          riskLevel: state.selectedSignal.risk?.level,
          riskReasons: state.selectedSignal.risk?.reasons?.slice(0, 2),
        }
      : null,
    activeBrief: {
      topic: state.brief?.topic || '',
      niche: state.brief?.niche || null,
      objective: state.brief?.objective || 'discussion',
      style: state.brief?.style || 'natural',
      primaryFormat: state.brief?.primaryFormat || 'opinion_explain',
      notes: (state.brief?.notes || '').slice(0, 500),
    },
    activeDraftExcerpt: draftMap[activePlatform].slice(0, 700),
    readyDraftPlatforms: Object.entries(draftMap)
      .filter(([, text]) => text.trim().length > 0)
      .map(([k]) => k),
    libraryCount: state.library?.length || 0,
    connectorSummary: (state.connectors || []).map((c) => `${c.platform}:${c.status}`),
  };
}

export function buildViraContextSummaryText(state, contextEnabled) {
  if (!contextEnabled) {
    return 'Konteks app DIMATIKAN — hanya mesej kau dihantar.';
  }
  const tabLabel = { viral: 'VIRAL', write: 'Tulis', library: 'Library', settings: 'Tetapan' }[state.activeTab] || state.activeTab;
  const parts = [`Tab ${tabLabel}`];
  if (state.selectedSignal) {
    const srcLabel = SOURCE_TYPE_LABELS[state.selectedSignal.sourceType] || state.selectedSignal.sourceType;
    parts.push(`Signal: ${state.selectedSignal.title.slice(0, 34)} (${srcLabel})`);
  } else if (state.brief?.topic) {
    parts.push(`Brief: ${state.brief.topic.slice(0, 30)}`);
  }
  const hasDraft =
    (state.currentPack?.outputs?.threads?.posts || []).length > 0 ||
    Boolean(state.currentPack?.outputs?.facebook?.text);
  if (hasDraft) {
    parts.push(`Draft ${PLATFORM_LABELS[state.activePlatformTab] || 'ada'}`);
  }
  return parts.join(' · ');
}

/**
 * Generates an honest local_fallback reply when live AI is unavailable or in local mode.
 */
export function generateLocalViraReply(userText, contextPack, state, reasonNote = '') {
  const q = String(userText || '').toLowerCase();
  const sig = contextPack?.selectedSignal || null;
  const topic = contextPack?.activeBrief?.topic || sig?.title || '';
  const prefix = reasonNote ? `[Mod tempatan — ${reasonNote}]\n\n` : '[Mod tempatan — AI live belum disambung]\n\n';

  if (q.includes('hook')) {
    const t = topic || 'topik yang kau pilih';
    return (
      prefix +
      `5 idea hook untuk "${t}":\n` +
      `1. Bahagian pasal "${t}" yang jarang orang sebut ialah kesannya bila dah berlarutan.\n` +
      `2. Dua pihak berdebat pasal "${t}" sebenarnya tengok daripada masalah berbeza.\n` +
      `3. Sebelum ikut pandangan majoriti pasal "${t}", tanya dulu satu soalan praktikal ini.\n` +
      `4. Nampak macam isu kecil, tapi "${t}" sebenarnya ujian keutamaan.\n` +
      `5. Bukan semua reaksi pada "${t}" salah — cuma konteks masing-masing lain.`
    );
  }

  if (q.includes('risiko') || q.includes('fakta')) {
    if (sig?.riskReasons?.length) {
      return (
        prefix +
        `Semakan risiko untuk "${sig.title}" (${SOURCE_TYPE_LABELS[sig.sourceType] || sig.sourceType}):\n` +
        `• Tahap risiko: ${sig.riskLevel}\n` +
        sig.riskReasons.map((r) => `• ${r}`).join('\n') +
        `\n\nTip: elak guna perkataan mutlak ("semua orang", "confirm", "pasti") dan sahkan angka sebelum kongsi.`
      );
    }
    return (
      prefix +
      `Checklist risiko fakta ringkas:\n` +
      `• Bezakan fakta yang ada rujukan dengan opinion peribadi.\n` +
      `• Jangan ulang rumor atau angka tanpa sumber rasmi.\n` +
      `• Gunakan atribusi jelas jika membincangkan dakwaan tular.`
    );
  }

  if (q.includes('angle') || q.includes('analisis')) {
    if (sig) {
      const angles = sig.openAngles || [];
      return (
        prefix +
        `Analisis signal "${sig.title}" (${SOURCE_TYPE_LABELS[sig.sourceType] || sig.sourceType}):\n\n` +
        `Kenapa bergerak: ${sig.whyItMoves || 'Menyentuh pengalaman harian audiens.'}\n` +
        (sig.tensions?.length ? `Ketegangan: ${sig.tensions[0]}\n` : '') +
        (angles.length ? `\nAngle yang masih terbuka:\n${angles.map((a, i) => `${i + 1}. ${a}`).join('\n')}` : '') +
        `\n\nRisiko: ${sig.riskLevel || 'belum dinilai'}. Tekan "Masuk brief" jika mahu guna nota ini.`
      );
    }
    const list = (state.signals || []).slice(0, 3).map((s) => `• ${s.title} (${SOURCE_TYPE_LABELS[s.sourceType]})`).join('\n');
    return (
      prefix +
      `Tiada signal dipilih lagi. Ini antara signal semasa dalam tab VIRAL:\n${list || 'Belum ada signal.'}\n\nPilih satu signal dan tekan "Tanya Vira" untuk analisis pantas.`
    );
  }

  if (q.includes('thread')) {
    const t = topic || 'topik semasa';
    return (
      prefix +
      `Rangka Threads ringkas untuk "${t}":\n\n` +
      `Post 1: Perasan tak bila "${t}" naik, komen terus terbelah dua?\n\n` +
      `Post 2: Sebenarnya dua-dua pihak tak salah sepenuhnya — masing-masing pegang konteks yang berbeza.\n\n` +
      `Post 3: Sudut yang lebih berguna ialah kesan praktikal dalam rutin harian, bukan siapa paling lantang.\n\n` +
      `Post 4: Untuk kes kau sendiri, faktor mana paling menentukan?`
    );
  }

  if (q.includes('instagram') || q.includes('caption') || q.includes('ig')) {
    const t = topic || 'topik semasa';
    return (
      prefix +
      `Draf caption IG untuk "${t}":\n\n` +
      `Satu sudut lain tentang "${t}" yang jarang disebut.\n\n` +
      `Bila perbincangan mula panas, langkah paling sihat ialah semak konteks sendiri dulu sebelum ikut majoriti.\n\n` +
      `Simpan jika berguna atau kongsi perspektif kau.`
    );
  }

  if (q.includes('format')) {
    return (
      prefix +
      `Cadangan format ikut platform${topic ? ` untuk "${topic}"` : ''}:\n` +
      `• Facebook: Opinion + explain (perenggan pendek, tutup dengan soalan spesifik)\n` +
      `• Threads: 3–4 post pendek satu beat setiap post (<470 aksara)\n` +
      `• X: Satu pandangan tajam (<280 aksara) atau thread 3 post\n` +
      `• Instagram: Carousel 5 slide atau Reel 30 saat dengan hook 3 saat pertama`
    );
  }

  if (q.includes('ringkas') && q.includes('brief')) {
    if (!topic) return prefix + 'Brief masih kosong. Isi topik dalam tab Tulis atau pilih satu signal dari tab VIRAL.';
    return (
      prefix +
      `Ringkasan brief semasa:\n` +
      `• Topik: ${topic}\n` +
      `• Niche: ${contextPack?.activeBrief?.niche || 'Belum ditetapkan'}\n` +
      `• Objektif: ${contextPack?.activeBrief?.objective || 'discussion'}\n` +
      `• Gaya: ${contextPack?.activeBrief?.style || 'natural'}`
    );
  }

  return (
    prefix +
    `Aku boleh bantu dengan arahan cepat tempatan:\n` +
    `• "buka viral", "buka tulis", "buka library", "buka tetapan"\n` +
    `• "jana content pack", "simpan pack"\n` +
    `• "share facebook", "share threads", "share x", "share instagram"\n\n` +
    `Atau guna butang cepat di atas untuk rangka hook, angle, semak risiko dan format platform.`
  );
}

/**
 * Handles sending a message to Vira (local command -> AI -> honest local fallback).
 */
export async function processViraMessage({ text, state, settings, history, contextEnabled, callbacks }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return null;

  // 1. Deterministic local UI commands never hit AI
  const localCmd = matchLocalViraCommand(cleanText);
  if (localCmd) {
    const resultMsg = await callbacks.executeCommand(localCmd);
    return {
      id: createStableId('msg'),
      role: 'vira',
      mode: 'local_command',
      text: resultMsg,
      createdAt: nowIso(),
    };
  }

  // 2. Build context pack (returns null if toggle OFF)
  const contextPack = buildViraContextPack(state, contextEnabled);

  // 3. Call AI if live mode is configured
  if (settings.engineMode !== 'local') {
    const aiRes = await chatWithViraViaAi({
      message: cleanText,
      history,
      contextPack,
      settings,
    });
    if (aiRes.ok && aiRes.data?.reply) {
      return {
        id: createStableId('msg'),
        role: 'vira',
        mode: 'generated',
        providerLabel: aiRes.meta?.provider || settings.provider,
        text: String(aiRes.data.reply),
        createdAt: nowIso(),
      };
    }
    // Honest fallback when AI fails — never hides failure!
    const fallbackText = generateLocalViraReply(
      cleanText,
      contextPack,
      state,
      aiRes.error?.message || 'AI tidak dapat dihubungi'
    );
    return {
      id: createStableId('msg'),
      role: 'vira',
      mode: 'local_fallback',
      text: fallbackText,
      createdAt: nowIso(),
    };
  }

  // 4. Local mode fallback
  return {
    id: createStableId('msg'),
    role: 'vira',
    mode: 'local_fallback',
    text: generateLocalViraReply(cleanText, contextPack, state),
    createdAt: nowIso(),
  };
}

/**
 * Renders a Vira message bubble safely with escaped text and action buttons.
 */
export function renderViraMessageHtml(msg) {
  const isUser = msg.role === 'user';
  const badge =
    !isUser && msg.mode === 'generated'
      ? `<span class="vira-mode-badge vira-mode-ai">AI · ${escapeHtml(msg.providerLabel || 'live')}</span>`
      : !isUser && msg.mode === 'local_command'
        ? `<span class="vira-mode-badge vira-mode-cmd">Tindakan tempatan</span>`
        : !isUser
          ? `<span class="vira-mode-badge vira-mode-local">Mod tempatan</span>`
          : '';

  const actions = !isUser
    ? `
      <div class="vira-msg-actions">
        <button type="button" class="vira-action-btn" data-vira-action="copy" data-msg-id="${escapeHtml(msg.id)}">Salin</button>
        <button type="button" class="vira-action-btn" data-vira-action="to_brief" data-msg-id="${escapeHtml(msg.id)}">Masuk brief</button>
        <button type="button" class="vira-action-btn" data-vira-action="to_topic" data-msg-id="${escapeHtml(msg.id)}">Jadi topik</button>
        <button type="button" class="vira-action-btn" data-vira-action="to_draft" data-msg-id="${escapeHtml(msg.id)}">Guna draft semasa</button>
      </div>
    `
    : '';

  return `
    <div class="vira-msg ${isUser ? 'vira-msg-user' : 'vira-msg-bot'}" data-msg-id="${escapeHtml(msg.id)}">
      ${badge}
      <div class="vira-msg-body">${escapeHtml(msg.text)}</div>
      ${actions}
    </div>
  `;
}
