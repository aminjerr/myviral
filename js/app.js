/**
 * MyViral v2.0.0 — Main Application Controller
 * Menggabungkan tiga enjin bebas (VIRAL, CONTENT, DISTRIBUTION) + lapisan Vira.
 */

import {
  NICHES,
  OBJECTIVES,
  STYLES,
  PRIMARY_FORMATS,
  PLATFORM_LABELS,
  SOURCE_TYPE_LABELS,
  CONNECTOR_STATUS_LABELS,
  RISK_LEVEL_LABELS,
  SCORE_STATUS_LABELS,
  CLAIM_STATUS_LABELS,
  escapeHtml,
  maskApiKey,
  sanitizeUrl,
  createEmptyBrief,
  createCanonicalContentPack,
  formatRelativeTimeMy,
  formatDateTimeMy,
  nowIso,
} from './schema.js';

import {
  openDatabase,
  loadSettings,
  saveSettings,
  loadTheme,
  saveTheme,
  loadAutosaveDraft,
  saveAutosaveDraft,
  clearAutosaveDraft,
  listLibraryPacks,
  saveLibraryPack,
  deleteLibraryPack,
  clearLibraryPacks,
  listSavedSignals,
  saveSignal,
  deleteSavedSignal,
  listImportedSignals,
  saveImportedSignal,
  deleteImportedSignal,
  listViraMessages,
  saveViraMessage,
  clearViraMessages,
  listShareLogs,
  saveShareLogEntry,
  runMigrationIfNeeded,
  exportAllData,
  previewImportJson,
  commitImportPayload,
  resetAllLocalData,
  estimateStorageUsage,
} from './storage.js';

import {
  createConnectorRegistry,
  getSampleSignals,
  analyzeImportedPost,
} from './viral-engine.js';

import {
  generateLocalFallbackPack,
  auditContentRisks,
  runContentQualityChecks,
  hasUserEdits,
  snapshotPackVersion,
  getOutputMetrics,
  applyAiGeneratedDataToPack,
} from './content-engine.js';

import {
  SHARE_STATUS_LABELS,
  copyTextToClipboard,
  getPlatformShareText,
  executeShareAction,
} from './distribution.js';

import {
  AI_PROVIDERS,
  ENGINE_MODES,
  getProviderInfo,
  getEngineModeLabel,
  healthCheckWorker,
  testProviderConnection,
  generateContentPackViaAi,
  researchViralTopicViaWorker,
} from './ai-client.js';

import { normalizeViralQuery, formatResearchDate } from './viral-search.js';

import {
  VIRA_QUICK_ACTIONS,
  buildViraContextSummaryText,
  processViraMessage,
  renderViraMessageHtml,
} from './vira.js';

// --- Global App State ---
const state = {
  activeTab: 'viral',
  activePlatformTab: 'facebook',
  activeLibTab: 'packs',
  settings: loadSettings(),
  theme: loadTheme(),
  connectors: createConnectorRegistry(),
  sampleSignals: getSampleSignals(),
  importedSignals: [],
  liveSignals: [],
  savedSignals: [],
  library: [],
  shareLog: [],
  viraMessages: [],
  viralFilter: { query: '', platform: 'all', niche: 'all', sort: 'score' },
  libFilter: { query: '', niche: 'all', status: 'all' },
  lastUpdatedAt: nowIso(),
  selectedSignal: null,
  brief: createEmptyBrief(),
  currentPack: createCanonicalContentPack(),
  pendingImportPayload: null,
  deferredInstallPrompt: null,
  swRegistration: null,
};

function getAllSignals() {
  return [...state.liveSignals, ...state.importedSignals, ...state.sampleSignals];
}

// --- Toast & Confirm Helpers ---
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : type === 'success' ? 'success' : ''}`;
  el.textContent = String(message || '');
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4200);
}

let confirmResolver = null;
function askConfirm({ title = 'Sahkan tindakan', message, okLabel = 'Sahkan', danger = false }) {
  return new Promise((resolve) => {
    confirmResolver = resolve;
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-message');
    const okBtn = document.getElementById('btn-confirm-ok');
    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = okLabel;
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    modal.classList.remove('hidden');
    okBtn.focus();
  });
}

function closeConfirmModal(result) {
  const modal = document.getElementById('confirm-modal');
  modal.classList.add('hidden');
  if (confirmResolver) {
    const fn = confirmResolver;
    confirmResolver = null;
    fn(result);
  }
}

// --- Theme Management ---
function applyTheme(themePref) {
  state.theme = themePref || 'system';
  saveTheme(state.theme);
  const resolved =
    state.theme === 'system'
      ? window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : state.theme;
  document.documentElement.setAttribute('data-theme', resolved);
  const metaColor = document.getElementById('meta-theme-color');
  if (metaColor) {
    metaColor.setAttribute('content', resolved === 'dark' ? '#0D1117' : '#F7F8FA');
  }
  const iconSvg = document.getElementById('theme-icon-svg');
  if (iconSvg) {
    iconSvg.innerHTML =
      resolved === 'dark'
        ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }
  const setThemeSelect = document.getElementById('set-theme');
  if (setThemeSelect) setThemeSelect.value = state.theme;
}

// --- Navigation ---
function switchTab(tabName) {
  const allowed = ['viral', 'write', 'library', 'settings'];
  if (!allowed.includes(tabName)) return;
  state.activeTab = tabName;

  for (const name of allowed) {
    const panel = document.getElementById(`panel-${name}`);
    if (panel) panel.classList.toggle('active', name === tabName);
  }
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    const isMatch = btn.getAttribute('data-nav-tab') === tabName;
    btn.classList.toggle('active', isMatch);
    if (isMatch) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  if (tabName === 'library') renderLibrary();
  if (tabName === 'settings') {
    renderSettingsForm();
    refreshStorageUsage();
  }
  updateViraContextIndicator();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function updateHeaderEngineChip() {
  const label = document.getElementById('header-engine-label');
  const dot = document.getElementById('header-engine-dot');
  const mode = state.settings.engineMode || 'local';
  const shortLabel = {
    local: 'Mod Tempatan',
    worker: 'Worker AI',
    byok_worker: 'BYOK · Worker',
    byok_direct: 'BYOK · Direct',
  }[mode] || 'Mod Tempatan';
  if (label) label.textContent = shortLabel;
  if (dot) dot.classList.toggle('live', mode !== 'local');
}

// --- VIRAL TAB ---
function initStaticOptions() {
  const nicheChips = document.getElementById('viral-niche-chips');
  if (nicheChips) {
    nicheChips.innerHTML = ['all', ...NICHES]
      .map((n) => `<button type="button" class="chip ${n === 'all' ? 'active' : ''}" data-niche="${escapeHtml(n)}">${n === 'all' ? 'Semua' : escapeHtml(n)}</button>`)
      .join('');
  }

  const briefNiche = document.getElementById('brief-niche');
  if (briefNiche) {
    briefNiche.innerHTML = `<option value="">Pilih niche</option>` + NICHES.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
  }
  const libNiche = document.getElementById('lib-niche-filter');
  if (libNiche) {
    libNiche.innerHTML = `<option value="all">Semua niche</option>` + NICHES.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
  }

  const fillSelect = (id, list) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = list.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.label)}</option>`).join('');
  };
  fillSelect('brief-objective', OBJECTIVES);
  fillSelect('brief-style', STYLES);
  fillSelect('brief-format', PRIMARY_FORMATS);
  fillSelect('set-engine-mode', ENGINE_MODES);
  fillSelect('set-provider', AI_PROVIDERS.map((p) => ({ id: p.id, label: p.name })));

  const quickRow = document.getElementById('vira-quick-actions');
  if (quickRow) {
    quickRow.innerHTML = VIRA_QUICK_ACTIONS.map(
      (qa) => `<button type="button" class="chip" style="min-height:32px;padding:4px 11px;font-size:12px;" data-vira-quick="${escapeHtml(qa.id)}">${escapeHtml(qa.label)}</button>`
    ).join('');
  }
}

function renderConnectorStrip() {
  const strip = document.getElementById('viral-connector-strip');
  if (!strip) return;
  strip.innerHTML = state.connectors
    .map((c) => {
      const cls = c.status === 'active' ? 'badge-live' : c.status === 'error' || c.status === 'rate_limited' ? 'badge-risk-high' : '';
      return `<span class="badge ${cls}" title="${escapeHtml(c.message)}">${escapeHtml(c.name)}: ${escapeHtml(CONNECTOR_STATUS_LABELS[c.status] || c.status)}</span>`;
    })
    .join('');

  const lastEl = document.getElementById('viral-last-updated');
  if (lastEl) lastEl.textContent = `Dikemas kini: ${formatRelativeTimeMy(state.lastUpdatedAt)}`;
}

function getFilteredSignals() {
  const q = state.viralFilter.query.trim().toLowerCase();
  let list = getAllSignals().filter((sig) => {
    if (state.viralFilter.platform !== 'all' && !sig.platforms.includes(state.viralFilter.platform)) {
      return false;
    }
    if (state.viralFilter.niche !== 'all' && sig.niche !== state.viralFilter.niche) {
      return false;
    }
    if (q) {
      const hay = [
        sig.title,
        sig.topic,
        sig.niche || '',
        sig.analysis?.whyItMoves || '',
        ...(sig.analysis?.openAngles || []),
        ...sig.platforms,
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const riskOrder = { low: 0, medium: 1, unknown: 2, high: 3 };
  list = list.sort((a, b) => {
    if (state.viralFilter.sort === 'velocity') {
      const va = a.score?.components?.velocity ?? -1;
      const vb = b.score?.components?.velocity ?? -1;
      return vb - va;
    }
    if (state.viralFilter.sort === 'risk') {
      return (riskOrder[a.risk?.level] ?? 2) - (riskOrder[b.risk?.level] ?? 2);
    }
    if (state.viralFilter.sort === 'newest') {
      return new Date(b.fetchedAt || 0) - new Date(a.fetchedAt || 0);
    }
    // default: score
    const sa = a.score?.value ?? -1;
    const sb = b.score?.value ?? -1;
    return sb - sa;
  });
  return list;
}

function renderViralSignals() {
  renderConnectorStrip();
  const grid = document.getElementById('viral-signal-grid');
  if (!grid) return;

  const list = getFilteredSignals();
  if (list.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <h3>Tiada signal untuk tapisan ini</h3>
        <p>Cuba tukar keyword, pilih platform "Semua", atau tampal post melalui Import manual di atas.</p>
        <button type="button" class="btn btn-secondary" id="btn-reset-viral-filters">Reset tapisan</button>
      </div>
    `;
    document.getElementById('btn-reset-viral-filters')?.addEventListener('click', () => {
      state.viralFilter = { query: '', platform: 'all', niche: 'all', sort: 'score' };
      document.getElementById('viral-search-input').value = '';
      document.getElementById('viral-sort-select').value = 'score';
      document.querySelectorAll('#viral-platform-chips .chip').forEach((c) => c.classList.toggle('active', c.dataset.platform === 'all'));
      document.querySelectorAll('#viral-niche-chips .chip').forEach((c) => c.classList.toggle('active', c.dataset.niche === 'all'));
      renderViralSignals();
    });
    return;
  }

  const savedIds = new Set(state.savedSignals.map((s) => s.id));
  grid.innerHTML = list
    .map((sig) => {
      const srcBadgeClass =
        sig.sourceType === 'live'
          ? 'badge-live'
          : sig.sourceType === 'imported'
            ? 'badge-imported'
            : sig.sourceType === 'cached'
              ? 'badge-cached'
              : 'badge-sample';
      const riskBadgeClass =
        sig.risk?.level === 'low'
          ? 'badge-risk-low'
          : sig.risk?.level === 'high'
            ? 'badge-risk-high'
            : 'badge-risk-medium';
      const scoreVal = sig.score?.value === null ? '—' : sig.score.value;
      const scoreSub = SCORE_STATUS_LABELS[sig.score?.status] || 'Skor';
      const firstUrl = sig.sources?.map((s) => sanitizeUrl(s.url)).find(Boolean) || null;
      const isSaved = savedIds.has(sig.id);
      const velocityTxt =
        sig.score?.components?.velocity !== undefined
          ? `${Math.round(sig.score.components.velocity * 100)}/100`
          : 'Tidak tersedia';

      return `
        <article class="signal-card" data-signal-id="${escapeHtml(sig.id)}">
          <div class="signal-card-top">
            <div class="signal-badges">
              <span class="badge ${srcBadgeClass}">${escapeHtml(SOURCE_TYPE_LABELS[sig.sourceType] || sig.sourceType)}</span>
              ${sig.niche ? `<span class="badge">${escapeHtml(sig.niche)}</span>` : ''}
              ${sig.platforms.map((p) => `<span class="badge">${escapeHtml(PLATFORM_LABELS[p] || p)}</span>`).join('')}
            </div>
            <div class="score-pill" title="Keyakinan data: ${Math.round((sig.score?.confidence || 0) * 100)}%">
              <span class="score-pill-val">${escapeHtml(scoreVal)}</span>
              <span class="score-pill-sub">${escapeHtml(scoreSub)}</span>
            </div>
          </div>

          <h3 class="signal-title">${escapeHtml(sig.title)}</h3>
          <p class="signal-detail">${escapeHtml(sig.analysis?.whyItMoves || 'Tiada ringkasan analisis.')}</p>

          <div class="signal-kv">
            <div class="signal-kv-row">
              <span class="signal-kv-label">Emosi audiens</span>
              <span class="signal-kv-val">${escapeHtml((sig.analysis?.audienceEmotions || []).slice(0, 2).join(', ') || 'Belum dikenal pasti')}</span>
            </div>
            <div class="signal-kv-row">
              <span class="signal-kv-label">Angle asal</span>
              <span class="signal-kv-val">${escapeHtml(sig.analysis?.openAngles?.[0] || 'Belum ada')}</span>
            </div>
            <div class="signal-kv-row">
              <span class="signal-kv-label">Velocity / Engagement</span>
              <span class="signal-kv-val">${escapeHtml(velocityTxt)} · Data engagement tidak tersedia</span>
            </div>
            <div class="signal-kv-row">
              <span class="signal-kv-label">Sumber / Dikesan</span>
              <span class="signal-kv-val">${sig.sourceCount} sumber · ${escapeHtml(formatRelativeTimeMy(sig.fetchedAt))}</span>
            </div>
            <div class="signal-kv-row">
              <span class="signal-kv-label">Risiko fakta</span>
              <span class="signal-kv-val"><span class="badge ${riskBadgeClass}">${escapeHtml(RISK_LEVEL_LABELS[sig.risk?.level] || 'Belum dinilai')}</span></span>
            </div>
          </div>

          <div class="score-breakdown">
            <strong>Sebab skor & keyakinan (${Math.round((sig.score?.confidence || 0) * 100)}%):</strong>
            ${escapeHtml(sig.score?.explanation || 'Skor belum dapat dikira kerana data tidak cukup.')}
          </div>

          <div class="signal-actions">
            <button type="button" class="btn btn-sm btn-primary" data-sig-action="use" data-signal-id="${escapeHtml(sig.id)}">Guna signal</button>
            <button type="button" class="btn btn-sm btn-secondary" data-sig-action="vira" data-signal-id="${escapeHtml(sig.id)}">Tanya Vira</button>
            <button type="button" class="btn btn-sm" data-sig-action="save" data-signal-id="${escapeHtml(sig.id)}">${isSaved ? 'Disimpan' : 'Simpan signal'}</button>
            ${
              firstUrl
                ? `<a class="btn btn-sm" href="${escapeHtml(firstUrl)}" target="_blank" rel="noopener noreferrer">Lihat sumber</a>`
                : `<button type="button" class="btn btn-sm" data-sig-action="sources" data-signal-id="${escapeHtml(sig.id)}">Info provenance</button>`
            }
            ${
              sig.sourceType === 'imported'
                ? `<button type="button" class="btn btn-sm btn-danger btn-span-2" data-sig-action="delete_import" data-signal-id="${escapeHtml(sig.id)}">Padam import ini</button>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');
}

// --- WRITER / TULIS TAB ---
function syncBriefFromDom() {
  state.brief = createEmptyBrief({
    topic: document.getElementById('brief-topic')?.value || '',
    notes: document.getElementById('brief-notes')?.value || '',
    niche: document.getElementById('brief-niche')?.value || null,
    objective: document.getElementById('brief-objective')?.value || 'discussion',
    style: document.getElementById('brief-style')?.value || 'natural',
    primaryFormat: document.getElementById('brief-format')?.value || 'opinion_explain',
    audience: document.getElementById('brief-audience')?.value || null,
    optionalLink: document.getElementById('brief-link')?.value || null,
  });
  state.currentPack.brief = state.brief;
}

function populateBriefDom() {
  document.getElementById('brief-topic').value = state.brief.topic || '';
  document.getElementById('brief-notes').value = state.brief.notes || '';
  document.getElementById('brief-niche').value = state.brief.niche || '';
  document.getElementById('brief-objective').value = state.brief.objective || 'discussion';
  document.getElementById('brief-style').value = state.brief.style || 'natural';
  document.getElementById('brief-format').value = state.brief.primaryFormat || 'opinion_explain';
  document.getElementById('brief-audience').value = state.brief.audience || '';
  document.getElementById('brief-link').value = state.brief.optionalLink || '';

  const strip = document.getElementById('selected-signal-strip');
  if (state.selectedSignal) {
    strip.classList.remove('hidden');
    document.getElementById('sel-sig-badge').textContent = `Signal dipilih · ${SOURCE_TYPE_LABELS[state.selectedSignal.sourceType] || state.selectedSignal.sourceType}`;
    document.getElementById('sel-sig-title').textContent = state.selectedSignal.title;
  } else {
    strip.classList.add('hidden');
  }
}

let autosaveTimer = null;
function scheduleAutosave() {
  const statusEl = document.getElementById('autosave-status');
  if (statusEl) statusEl.textContent = 'Menyimpan...';
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    const res = saveAutosaveDraft({
      brief: state.brief,
      selectedSignal: state.selectedSignal,
      currentPack: state.currentPack,
      activePlatformTab: state.activePlatformTab,
    });
    if (statusEl) {
      statusEl.textContent = res.ok ? `Disimpan · ${formatRelativeTimeMy(nowIso())}` : 'Gagal autosave';
    }
    updateViraContextIndicator();
  }, 300);
}

function useSignalInWriter(signal) {
  state.selectedSignal = signal;
  // Never copy the original creator's post verbatim into the draft!
  state.brief = createEmptyBrief({
    ...state.brief,
    topic: signal.title,
    niche: signal.niche || state.brief.niche,
    notes: [
      `Sumber signal (${SOURCE_TYPE_LABELS[signal.sourceType]}): ${signal.analysis?.whyItMoves || ''}`,
      signal.analysis?.tensions?.[0] ? `Ketegangan: ${signal.analysis.tensions[0]}` : '',
      signal.analysis?.openAngles?.[0] ? `Cadangan angle asal: ${signal.analysis.openAngles[0]}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  });
  populateBriefDom();
  scheduleAutosave();
  switchTab('write');
  showToast('Signal dimasukkan ke brief. Teks asal creator tidak disalin.', 'success');
}

function renderWriterOutputs() {
  const pack = state.currentPack;
  const modeBadge = document.getElementById('pack-mode-badge');
  if (modeBadge) {
    if (pack.generationMode === 'generated') {
      modeBadge.className = 'badge badge-live';
      modeBadge.textContent = `AI Live · ${pack.providerMeta?.provider || 'provider'}`;
    } else if (pack.hooks.some(Boolean) || pack.outputs.facebook.text) {
      modeBadge.className = 'badge badge-sample';
      modeBadge.textContent = 'Mod tempatan (local_fallback)';
    } else {
      modeBadge.className = 'badge';
      modeBadge.textContent = 'Belum dijana';
    }
  }

  const angleSummary = document.getElementById('pack-angle-summary');
  if (angleSummary) {
    if (pack.angle?.title) {
      angleSummary.innerHTML = `<strong>Angle:</strong> ${escapeHtml(pack.angle.title)}${pack.angle.reason ? `<br><span class="muted-text">${escapeHtml(pack.angle.reason)}</span>` : ''}`;
    } else {
      angleSummary.textContent = 'Isi brief di sebelah kiri (atau pilih signal daripada tab VIRAL), kemudian tekan Jana content pack.';
    }
  }

  // Hooks
  const hooksEl = document.getElementById('hooks-container');
  if (hooksEl) {
    const filled = pack.hooks.filter(Boolean);
    hooksEl.innerHTML = filled.length
      ? filled
          .map(
            (h, i) => `
          <button type="button" class="hook-item" data-hook-idx="${i}" title="Klik untuk masukkan hook ke brief">
            <span class="hook-num">${i + 1}</span>
            <span>${escapeHtml(h)}</span>
          </button>`
          )
          .join('')
      : '';
  }

  // Facebook
  document.getElementById('out-fb-text').value = pack.outputs.facebook.text || '';

  // Threads multi-post editor (keeps posts[] as array!)
  const thEditor = document.getElementById('threads-posts-editor');
  const threadsPosts = pack.outputs.threads.posts || [];
  thEditor.innerHTML = threadsPosts.length
    ? threadsPosts
        .map(
          (p, i) => `
        <div class="thread-post-box" data-thread-idx="${i}">
          <div class="thread-post-header">
            <span>Post ${i + 1}</span>
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="char-counter ${p.length > 470 ? 'over' : ''}" id="th-cnt-${i}">${p.length}/470</span>
              <button type="button" class="btn btn-sm btn-danger" style="min-height:28px;padding:2px 8px;font-size:12px;" data-remove-thread="${i}">Buang</button>
            </div>
          </div>
          <textarea class="textarea" data-thread-input="${i}" aria-label="Post Threads ${i + 1}">${escapeHtml(p)}</textarea>
        </div>`
        )
        .join('')
    : '<p class="muted-text" style="margin:0 0 10px;">Tiada post Threads lagi. Jana content pack atau tekan tambah.</p>';

  // X
  document.getElementById('out-x-text').value = pack.outputs.x.text || '';
  const xThreadEditor = document.getElementById('x-thread-editor');
  const xPosts = pack.outputs.x.threadPosts || [];
  xThreadEditor.innerHTML = xPosts.length
    ? xPosts
        .map(
          (p, i) => `
        <div class="thread-post-box">
          <div class="thread-post-header">
            <span>X Post ${i + 1}</span>
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="char-counter ${p.length > 280 ? 'over' : ''}" id="x-cnt-${i}">${p.length}/280</span>
              <button type="button" class="btn btn-sm btn-danger" style="min-height:28px;padding:2px 8px;font-size:12px;" data-remove-x="${i}">Buang</button>
            </div>
          </div>
          <textarea class="textarea" data-x-thread-input="${i}" aria-label="Post X thread ${i + 1}">${escapeHtml(p)}</textarea>
        </div>`
        )
        .join('')
    : '<p class="muted-text" style="margin:0;">Tiada X thread lagi (pilihan).</p>';

  // Instagram
  document.getElementById('out-ig-caption').value = pack.outputs.instagram.caption || '';
  document.getElementById('out-ig-carousel').value = (pack.outputs.instagram.carouselSlides || []).join('\n');
  document.getElementById('out-ig-reel').value = pack.outputs.instagram.reelScript || '';
  document.getElementById('out-ig-onscreen').value = (pack.outputs.instagram.onScreenText || []).join('\n');
  document.getElementById('out-ig-hashtags').value = (pack.outputs.instagram.hashtags || []).join(' ');

  updateLiveCounters();
  renderRiskAndQualityLists();
  renderVersionHistory();
}

function updateLiveCounters() {
  const m = getOutputMetrics(state.currentPack.outputs);
  const fbC = document.getElementById('counter-fb');
  if (fbC) fbC.textContent = `${m.facebookChars} aksara`;

  const thC = document.getElementById('counter-threads');
  if (thC) {
    thC.textContent = m.threadsCount > 0 ? `${m.threadsCount} post · paling panjang ${m.threadsLongest}/470` : '0 post';
    thC.classList.toggle('over', m.threadsOverLimit);
  }

  const xC = document.getElementById('counter-x');
  if (xC) {
    xC.textContent = `${m.xChars}/280 aksara${m.xOverLimit ? ' (melebihi had)' : ''}`;
    xC.classList.toggle('over', m.xOverLimit);
  }

  const igC = document.getElementById('counter-ig');
  if (igC) igC.textContent = `${m.igCaptionChars} aksara`;
}

function renderRiskAndQualityLists() {
  const riskEl = document.getElementById('fact-risks-list');
  const risks = state.currentPack.factRisks || [];
  if (riskEl) {
    riskEl.innerHTML = risks.length
      ? risks
          .map((r) => {
            const st = String(r.status || 'unverified').toLowerCase();
            const dotCls = st === 'supported' || st === 'disokong' || st === 'opinion' ? '' : st === 'disputed' ? 'bad' : 'warn';
            return `
            <div class="check-item">
              <span class="check-dot ${dotCls}" aria-hidden="true"></span>
              <div>
                <strong>${escapeHtml(CLAIM_STATUS_LABELS[st] || r.status || 'Perlu semak')}:</strong> ${escapeHtml(r.claim || '')}
                <div class="muted-text">${escapeHtml(r.reason || '')}${r.saferWording ? ` Cadangan selamat: ${escapeHtml(r.saferWording)}` : ''}</div>
              </div>
            </div>`;
          })
          .join('')
      : '<p class="muted-text" style="margin:0;">Tekan "Semak risiko fakta" selepas menjana atau menyunting draft.</p>';
  }

  const qEl = document.getElementById('quality-checks-list');
  const checks = state.currentPack.qualityChecks || [];
  if (qEl) {
    qEl.innerHTML = checks.length
      ? checks
          .map(
            (c) => `
          <div class="check-item">
            <span class="check-dot ${c.ok ? '' : 'warn'}" aria-hidden="true"></span>
            <div>
              <strong>${escapeHtml(c.label)}</strong>
              <div class="muted-text">${escapeHtml(c.detail)}</div>
            </div>
          </div>`
          )
          .join('')
      : '<p class="muted-text" style="margin:0;">Semakan kualiti automatik akan muncul selepas draft dijana.</p>';
  }
}

function renderVersionHistory() {
  const list = state.currentPack.versions || [];
  const badge = document.getElementById('version-count-badge');
  const container = document.getElementById('version-history-list');
  if (badge) badge.textContent = `${list.length} versi`;
  if (!container) return;
  if (list.length === 0) {
    container.innerHTML = '<p class="muted-text" style="margin:0;">Belum ada versi terdahulu disimpan.</p>';
    return;
  }
  container.innerHTML = list
    .map(
      (v) => `
      <div class="check-item" style="justify-content:space-between;align-items:center;">
        <div>
          <strong>${escapeHtml(v.label)}</strong>
          <div class="muted-text">${escapeHtml(formatDateTimeMy(v.savedAt))} · ${escapeHtml(v.generationMode === 'generated' ? 'AI Live' : 'Mod tempatan')}</div>
        </div>
        <button type="button" class="btn btn-sm" data-restore-version="${escapeHtml(v.id)}">Pulihkan</button>
      </div>`
    )
    .join('');
}

async function handleGenerateContentPack() {
  syncBriefFromDom();
  if (!state.brief.topic) {
    showToast('Sila isi topik brief atau pilih satu signal dahulu.', 'error');
    document.getElementById('brief-topic').focus();
    return;
  }

  // Protect manual edits before regenerating (V2.0.8)
  if (hasUserEdits(state.currentPack)) {
    const ok = await askConfirm({
      title: 'Gantikan draft yang telah disunting?',
      message: 'Kau mempunyai suntingan manual pada draft semasa. Versi semasa akan disimpan dalam Sejarah Versi sebelum diganti.',
      okLabel: 'Simpan versi & jana semula',
    });
    if (!ok) return;
  }

  const prevVersions =
    state.currentPack.outputs.facebook.text || state.currentPack.outputs.threads.posts.length
      ? snapshotPackVersion(state.currentPack, hasUserEdits(state.currentPack) ? 'Sebelum jana semula (suntingan user)' : 'Versi sebelumnya')
      : [];

  const btn = document.getElementById('btn-generate-pack');
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Menjana...';

  try {
    let nextPack = null;
    if (state.settings.engineMode !== 'local') {
      const aiRes = await generateContentPackViaAi({
        brief: state.brief,
        signal: state.selectedSignal,
        settings: state.settings,
      });
      if (aiRes.ok && aiRes.data) {
        nextPack = applyAiGeneratedDataToPack(aiRes.data, state.brief, state.selectedSignal, aiRes.meta);
        showToast(`Content pack dijana dengan AI (${aiRes.meta?.provider || state.settings.provider}).`, 'success');
      } else {
        showToast(`AI gagal (${aiRes.error?.message || 'ralat'}). Guna mod local_fallback supaya brief tidak hilang.`, 'error');
      }
    }

    if (!nextPack) {
      nextPack = generateLocalFallbackPack(state.brief, state.selectedSignal, state.settings.voiceProfile);
      if (state.settings.engineMode === 'local') {
        showToast('Content pack dijana dalam mod tempatan (local_fallback).', 'success');
      }
    }

    nextPack.id = state.currentPack.id || nextPack.id;
    nextPack.versions = prevVersions;
    state.currentPack = nextPack;
    renderWriterOutputs();
    scheduleAutosave();
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function switchOutputPlatformTab(platform) {
  state.activePlatformTab = platform;
  document.querySelectorAll('[data-out-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-out-tab') === platform;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  ['facebook', 'threads', 'x', 'instagram'].forEach((p) => {
    document.getElementById(`out-panel-${p}`)?.classList.toggle('hidden', p !== platform);
  });
  updateViraContextIndicator();
}

async function handleShare(platform, packToShare = state.currentPack) {
  const res = await executeShareAction({
    platform,
    pack: packToShare,
    settings: state.settings,
    activeTab: state.activePlatformTab,
  });
  showToast(res.message, res.ok ? 'success' : 'error');
  if (res.logEntry) {
    await saveShareLogEntry(res.logEntry);
    state.shareLog.unshift(res.logEntry);
    packToShare.shareLog = [res.logEntry, ...(packToShare.shareLog || [])].slice(0, 20);
    // Keep pack status honest: 'shared' means share composer/copy was invoked, NOT confirmed published
    if (packToShare === state.currentPack) {
      scheduleAutosave();
    } else {
      await saveLibraryPack(packToShare);
    }
  }
}

// --- LIBRARY TAB ---
function renderLibrary() {
  document.querySelectorAll('[data-lib-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.libTab === state.activeLibTab);
  });
  const area = document.getElementById('library-content-area');
  if (!area) return;

  const q = state.libFilter.query.trim().toLowerCase();

  if (state.activeLibTab === 'packs') {
    const packs = state.library.filter((p) => {
      if (state.libFilter.niche !== 'all' && p.brief?.niche !== state.libFilter.niche) return false;
      if (state.libFilter.status === 'draft' && (p.shareLog?.length || 0) > 0) return false;
      if (state.libFilter.status === 'shared' && (p.shareLog?.length || 0) === 0) return false;
      if (q) {
        const hay = `${p.brief?.topic || ''} ${p.outputs?.facebook?.text || ''} ${(p.outputs?.threads?.posts || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (packs.length === 0) {
      area.innerHTML = `
        <div class="empty-state">
          <h3>Library content pack masih kosong</h3>
          <p>Jana dan simpan content pack dalam tab Tulis untuk rujukan dan perkongsian pantas.</p>
          <button type="button" class="btn btn-primary" id="btn-empty-go-write">Pergi ke tab Tulis</button>
        </div>`;
      document.getElementById('btn-empty-go-write')?.addEventListener('click', () => switchTab('write'));
      return;
    }

    area.innerHTML = packs
      .map((p) => {
        const lastShare = p.shareLog?.[0];
        const statusLabel = lastShare
          ? SHARE_STATUS_LABELS[lastShare.status] || 'Share dibuka'
          : 'Draft';
        return `
        <article class="pack-card" data-pack-id="${escapeHtml(p.id)}">
          <div class="card-title-row" style="margin-bottom:8px;">
            <div class="signal-badges">
              <span class="badge ${lastShare ? 'badge-imported' : ''}">${escapeHtml(statusLabel)}</span>
              ${p.brief?.niche ? `<span class="badge">${escapeHtml(p.brief.niche)}</span>` : ''}
              <span class="badge ${p.generationMode === 'generated' ? 'badge-live' : 'badge-sample'}">${p.generationMode === 'generated' ? 'AI Live' : 'Mod tempatan'}</span>
            </div>
            <span class="muted-text">${escapeHtml(formatDateTimeMy(p.updatedAt || p.createdAt))}</span>
          </div>
          <h3 class="signal-title" style="margin-bottom:6px;">${escapeHtml(p.brief?.topic || 'Pack tanpa topik')}</h3>
          <p class="muted-text" style="margin:0 0 12px;">
            Threads: ${(p.outputs?.threads?.posts || []).length} post ·
            X: ${(p.outputs?.x?.text || '').length} aksara
            ${p.signalRef ? `· Signal: ${escapeHtml(p.signalRef.title)}` : ''}
          </p>
          <div class="btn-row">
            <button type="button" class="btn btn-sm btn-primary" data-lib-action="open" data-pack-id="${escapeHtml(p.id)}">Buka pack</button>
            <button type="button" class="btn btn-sm" data-lib-action="copy_fb" data-pack-id="${escapeHtml(p.id)}">Salin FB</button>
            <button type="button" class="btn btn-sm" data-lib-action="share_facebook" data-pack-id="${escapeHtml(p.id)}">Share FB</button>
            <button type="button" class="btn btn-sm" data-lib-action="share_threads" data-pack-id="${escapeHtml(p.id)}">Share Threads</button>
            <button type="button" class="btn btn-sm" data-lib-action="share_x" data-pack-id="${escapeHtml(p.id)}">Share X</button>
            <button type="button" class="btn btn-sm" data-lib-action="share_instagram" data-pack-id="${escapeHtml(p.id)}">Share IG</button>
            <button type="button" class="btn btn-sm btn-danger" data-lib-action="delete" data-pack-id="${escapeHtml(p.id)}">Padam</button>
          </div>
        </article>`;
      })
      .join('');
    return;
  }

  if (state.activeLibTab === 'signals') {
    const sigs = state.savedSignals.filter((s) => !q || s.title.toLowerCase().includes(q));
    if (sigs.length === 0) {
      area.innerHTML = `<div class="empty-state"><h3>Tiada signal disimpan lagi</h3><p>Tekan "Simpan signal" pada mana-mana kad di tab VIRAL.</p></div>`;
      return;
    }
    area.innerHTML = sigs
      .map(
        (s) => `
        <article class="pack-card">
          <div class="card-title-row" style="margin-bottom:6px;">
            <div class="signal-badges">
              <span class="badge ${s.sourceType === 'imported' ? 'badge-imported' : s.sourceType === 'live' ? 'badge-live' : 'badge-sample'}">${escapeHtml(SOURCE_TYPE_LABELS[s.sourceType] || s.sourceType)}</span>
              ${s.niche ? `<span class="badge">${escapeHtml(s.niche)}</span>` : ''}
            </div>
            <span class="muted-text">${escapeHtml(formatDateTimeMy(s.fetchedAt))}</span>
          </div>
          <h3 class="signal-title" style="margin-bottom:6px;">${escapeHtml(s.title)}</h3>
          <p class="signal-detail" style="margin-bottom:10px;">${escapeHtml(s.analysis?.whyItMoves || '')}</p>
          <div class="btn-row">
            <button type="button" class="btn btn-sm btn-primary" data-saved-sig-action="use" data-sig-id="${escapeHtml(s.id)}">Guna signal</button>
            <button type="button" class="btn btn-sm btn-danger" data-saved-sig-action="delete" data-sig-id="${escapeHtml(s.id)}">Buang</button>
          </div>
        </article>`
      )
      .join('');
    return;
  }

  // Share log
  if (state.shareLog.length === 0) {
    area.innerHTML = `<div class="empty-state"><h3>Tiada rekod share lagi</h3><p>Rekod ini hanya menunjukkan tindakan tempatan (salin / composer dibuka), bukan pengesahan penerbitan rasmi.</p></div>`;
    return;
  }
  area.innerHTML = state.shareLog
    .slice(0, 60)
    .map(
      (log) => `
      <div class="pack-card" style="padding:12px 16px;">
        <div class="card-title-row" style="margin-bottom:0;">
          <div>
            <strong>${escapeHtml(log.topic || 'Draft MyViral')}</strong>
            <div class="muted-text">${escapeHtml(PLATFORM_LABELS[log.platform] || log.platform)} · Kaedah: ${escapeHtml(log.method || '-')}</div>
          </div>
          <div style="text-align:right;">
            <span class="badge badge-imported">${escapeHtml(SHARE_STATUS_LABELS[log.status] || log.status)}</span>
            <div class="muted-text" style="font-size:11.5px;margin-top:3px;">${escapeHtml(formatDateTimeMy(log.createdAt))}</div>
          </div>
        </div>
      </div>`
    )
    .join('');
}

// --- SETTINGS TAB ---
function renderSettingsForm() {
  const s = state.settings;
  document.getElementById('set-engine-mode').value = s.engineMode || 'local';
  document.getElementById('set-engine-hint').textContent = getEngineModeLabel(s.engineMode);
  document.getElementById('set-worker-url').value = s.workerUrl || '';
  document.getElementById('set-access-code').value = s.accessCode || '';
  document.getElementById('set-provider').value = s.provider || 'gemini';
  document.getElementById('set-model').value = s.model || getProviderInfo(s.provider).defaultModel;
  document.getElementById('set-custom-url').value = s.customBaseUrl || '';
  document.getElementById('set-fb-app-id').value = s.facebookAppId || '';
  document.getElementById('set-remember-key').checked = Boolean(s.rememberByokKey);
  document.getElementById('set-api-key').value = '';
  document.getElementById('set-api-key-status').textContent = s.apiKey
    ? `Key aktif (disembunyikan): ${maskApiKey(s.apiKey)}`
    : 'Tiada key disimpan.';

  const customWrap = document.getElementById('set-custom-url-wrap');
  customWrap.classList.toggle('hidden', !['custom', 'ollama'].includes(s.provider));

  // Voice profile
  const vp = s.voiceProfile || {};
  document.getElementById('vp-formality').value = vp.formality || 'santai';
  document.getElementById('vp-assertiveness').value = vp.assertiveness || 'seimbang';
  document.getElementById('vp-length').value = vp.sentenceLength || 'pendek';
  document.getElementById('vp-humor').value = vp.lightHumor || 'sedikit';
  document.getElementById('vp-avoid').value = vp.avoidPhrases || '';
  document.getElementById('vp-sample').value = vp.writingSample || '';

  // Connectors list
  const connEl = document.getElementById('settings-connectors-list');
  connEl.innerHTML = state.connectors
    .map(
      (c) => `
      <div class="connector-card">
        <div class="connector-card-top">
          <strong>${escapeHtml(c.name)} <span class="muted-text" style="font-weight:400;">(${escapeHtml(c.provider)})</span></strong>
          <span class="badge ${c.status === 'active' ? 'badge-live' : ''}">${escapeHtml(CONNECTOR_STATUS_LABELS[c.status] || c.status)}</span>
        </div>
        <div class="muted-text" style="font-size:12.5px;">${escapeHtml(c.message)}</div>
        <div class="field-hint" style="margin-top:4px;">${escapeHtml(c.permissionNote)} · <a href="${escapeHtml(c.docsUrl)}" target="_blank" rel="noopener noreferrer">Dokumentasi rasmi</a></div>
      </div>`
    )
    .join('');

  updateHeaderEngineChip();
}

async function refreshStorageUsage() {
  const est = await estimateStorageUsage();
  const txt = document.getElementById('storage-usage-text');
  const fill = document.getElementById('storage-progress-fill');
  if (!est.supported) {
    txt.textContent = 'Browser tidak mendedahkan anggaran kuota storan.';
    return;
  }
  const usedKb = (est.usedBytes / 1024).toFixed(1);
  const quotaMb = (est.quotaBytes / (1024 * 1024)).toFixed(0);
  const pct = Math.min(100, Math.round(est.ratio * 100));
  txt.textContent = `Digunakan: ${usedKb} KB daripada ~${quotaMb} MB (${pct}%)${est.warning ? ' — Storan hampir penuh!' : ''}`;
  fill.style.width = `${Math.max(pct, est.usedBytes > 0 ? 2 : 0)}%`;
}

// --- Export / Import ---
async function handleExportJson() {
  const dump = await exportAllData({ includeSettings: true });
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `myviral-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Fail backup JSON dieksport (tanpa API key).', 'success');
}

async function handleImportFileSelected(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const preview = await previewImportJson(text);
    if (!preview.ok) {
      showToast(preview.error, 'error');
      return;
    }
    state.pendingImportPayload = preview.normalizedPayload;
    const body = document.getElementById('import-preview-body');
    body.innerHTML = `
      <p style="margin:0 0 10px;">Fail versi skema <strong>v${preview.sourceVersion}</strong> berjaya disemak:</p>
      <ul style="margin:0 0 10px;padding-left:18px;">
        <li>Content pack: <strong>${preview.counts.library}</strong> (${preview.duplicates.library} pendua)</li>
        <li>Signal disimpan: <strong>${preview.counts.savedSignals}</strong> (${preview.duplicates.savedSignals} pendua)</li>
        <li>Signal import: <strong>${preview.counts.importedSignals}</strong> (${preview.duplicates.importedSignals} pendua)</li>
        <li>Mesej Vira: <strong>${preview.counts.viraChat}</strong> · Rekod share: <strong>${preview.counts.shareLog}</strong></li>
      </ul>
      ${preview.invalidCount.packs + preview.invalidCount.signals > 0 ? `<p class="muted-text" style="color:var(--warning);">Nota: ${preview.invalidCount.packs + preview.invalidCount.signals} rekod tidak sah akan dilangkau.</p>` : ''}
      <p class="muted-text" style="margin:0;">Backup automatik akan disimpan sebelum import dijalankan.</p>
    `;
    document.getElementById('import-preview-modal').classList.remove('hidden');
  } catch {
    showToast('Gagal membaca fail JSON.', 'error');
  }
}

// --- VIRA ---
function updateViraContextIndicator() {
  const toggle = document.getElementById('vira-context-toggle');
  const summary = document.getElementById('vira-context-summary');
  if (!summary || !toggle) return;
  summary.textContent = buildViraContextSummaryText(state, toggle.checked);
}

function openViraPanel() {
  document.getElementById('vira-panel').classList.remove('hidden');
  document.getElementById('vira-backdrop').classList.remove('hidden');
  document.getElementById('btn-vira-fab').setAttribute('aria-expanded', 'true');
  updateViraContextIndicator();
  renderViraMessages();
  document.getElementById('vira-input').focus();
}

function closeViraPanel() {
  document.getElementById('vira-panel').classList.add('hidden');
  document.getElementById('vira-backdrop').classList.add('hidden');
  document.getElementById('btn-vira-fab').setAttribute('aria-expanded', 'false');
}

function renderViraMessages() {
  const box = document.getElementById('vira-messages');
  if (!box) return;
  if (state.viraMessages.length === 0) {
    box.innerHTML = renderViraMessageHtml({
      id: 'msg_welcome',
      role: 'vira',
      mode: 'local_command',
      text: 'Hai! Aku Vira, AI content buddy dalam MyViral.\n\nPilih butang cepat di atas, tanya pasal signal atau angle, atau taip arahan seperti "buka tulis" atau "share threads".',
    });
    return;
  }
  box.innerHTML = state.viraMessages.map(renderViraMessageHtml).join('');
  box.scrollTop = box.scrollHeight;
}

async function sendViraPrompt(text) {
  const clean = String(text || '').trim();
  if (!clean) return;

  const userMsg = {
    id: `msg_u_${Date.now().toString(36)}`,
    seq: state.viraMessages.length + 1,
    role: 'user',
    text: clean,
    createdAt: nowIso(),
  };
  state.viraMessages.push(userMsg);
  await saveViraMessage(userMsg);
  renderViraMessages();

  const typing = document.getElementById('vira-typing');
  typing.classList.remove('hidden');
  const contextEnabled = document.getElementById('vira-context-toggle').checked;

  try {
    const reply = await processViraMessage({
      text: clean,
      state: { ...state, signals: getAllSignals() },
      settings: state.settings,
      history: state.viraMessages,
      contextEnabled,
      callbacks: {
        executeCommand: async (cmd) => {
          if (cmd.action === 'navigate') {
            switchTab(cmd.target);
            const labels = { viral: 'VIRAL', write: 'Tulis', library: 'Library', settings: 'Tetapan' };
            return `Siap — tab ${labels[cmd.target] || cmd.target} dibuka.`;
          }
          if (cmd.action === 'generate_pack') {
            switchTab('write');
            await handleGenerateContentPack();
            return 'Proses jana content pack dijalankan dalam tab Tulis.';
          }
          if (cmd.action === 'save_pack') {
            await handleSaveCurrentPack();
            return 'Content pack disimpan ke Library tempatan.';
          }
          if (cmd.action === 'share') {
            await handleShare(cmd.target);
            return `Tindakan share ${PLATFORM_LABELS[cmd.target] || cmd.target} dijalankan.`;
          }
          return 'Arahan tempatan selesai.';
        },
      },
    });
    if (reply) {
      reply.seq = state.viraMessages.length + 1;
      state.viraMessages.push(reply);
      await saveViraMessage(reply);
      renderViraMessages();
    }
  } finally {
    typing.classList.add('hidden');
  }
}

async function handleSaveCurrentPack() {
  syncBriefFromDom();
  const hasAnyContent =
    state.currentPack.brief.topic ||
    state.currentPack.outputs.facebook.text ||
    state.currentPack.outputs.threads.posts.length > 0;
  if (!hasAnyContent) {
    showToast('Tiada isi brief atau output untuk disimpan.', 'error');
    return;
  }
  const saved = await saveLibraryPack(state.currentPack);
  const idx = state.library.findIndex((p) => p.id === saved.id);
  if (idx >= 0) state.library[idx] = saved;
  else state.library.unshift(saved);
  showToast('Content pack disimpan ke Library tempatan.', 'success');
}

// --- Event Binding ---
function bindEvents() {
  // Nav tabs
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.navTab));
  });

  // Theme toggle
  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // Modals
  document.getElementById('btn-confirm-cancel').addEventListener('click', () => closeConfirmModal(false));
  document.getElementById('btn-confirm-ok').addEventListener('click', () => closeConfirmModal(true));
  document.getElementById('btn-import-cancel').addEventListener('click', () => {
    state.pendingImportPayload = null;
    document.getElementById('import-preview-modal').classList.add('hidden');
  });
  document.getElementById('btn-import-merge').addEventListener('click', async () => {
    if (!state.pendingImportPayload) return;
    await commitImportPayload(state.pendingImportPayload, 'merge');
    state.pendingImportPayload = null;
    document.getElementById('import-preview-modal').classList.add('hidden');
    await reloadCollections();
    renderLibrary();
    renderViralSignals();
    showToast('Data berjaya digabung (merge).', 'success');
  });
  document.getElementById('btn-import-replace').addEventListener('click', async () => {
    if (!state.pendingImportPayload) return;
    const ok = await askConfirm({
      title: 'Ganti semua data tempatan?',
      message: 'Tindakan ini akan menggantikan Library, signal simpanan dan sejarah chat sedia ada. Backup automatik sudah disimpan.',
      okLabel: 'Ya, ganti semua',
      danger: true,
    });
    if (!ok) return;
    await commitImportPayload(state.pendingImportPayload, 'replace');
    state.pendingImportPayload = null;
    document.getElementById('import-preview-modal').classList.add('hidden');
    await reloadCollections();
    renderLibrary();
    renderViralSignals();
    showToast('Data tempatan telah diganti dengan fail import.', 'success');
  });

  // Escape closes modals & Vira
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!document.getElementById('confirm-modal').classList.contains('hidden')) closeConfirmModal(false);
      else if (!document.getElementById('import-preview-modal').classList.contains('hidden')) {
        state.pendingImportPayload = null;
        document.getElementById('import-preview-modal').classList.add('hidden');
      } else if (!document.getElementById('vira-panel').classList.contains('hidden')) {
        closeViraPanel();
      }
    }
  });

  // VIRAL Search & Filters
  document.getElementById('viral-search-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    state.viralFilter.query = document.getElementById('viral-search-input').value;
    state.lastUpdatedAt = nowIso();
    // Viral Search is discovery-only and never calls the Cloudflare Worker.
    renderViralSignals();
  });

  document.getElementById('viral-platform-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-platform]');
    if (!btn) return;
    state.viralFilter.platform = btn.dataset.platform;
    document.querySelectorAll('#viral-platform-chips .chip').forEach((c) => c.classList.toggle('active', c === btn));
    renderViralSignals();
  });

  document.getElementById('viral-niche-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-niche]');
    if (!btn) return;
    state.viralFilter.niche = btn.dataset.niche;
    document.querySelectorAll('#viral-niche-chips .chip').forEach((c) => c.classList.toggle('active', c === btn));
    renderViralSignals();
  });

  document.getElementById('viral-sort-select').addEventListener('change', (e) => {
    state.viralFilter.sort = e.target.value;
    renderViralSignals();
  });

  document.getElementById('btn-viral-refresh').addEventListener('click', () => {
    state.lastUpdatedAt = nowIso();
    renderViralSignals();
    showToast('Senarai signal dikemas kini.', 'info');
  });

  // Research Agent: collect real public news evidence through Worker and analyze with AI.
  document.getElementById('viral-source-search-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = normalizeViralQuery(
      document.getElementById('viral-source-query').value,
      document.getElementById('viral-source-type').value
    );
    const target = document.getElementById('viral-search-links');
    const button = document.getElementById('btn-open-viral-search');
    if (!query) {
      target.textContent = 'Masukkan keyword atau hashtag dahulu.';
      return;
    }
    if (state.settings.engineMode === 'local') {
      target.innerHTML = '<p class="field-hint">Research Agent memerlukan Cloudflare Worker. Tukar mod AI di Tetapan dan pastikan URL Worker telah diisi.</p>';
      return;
    }
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Agent sedang menyelidik…';
    target.innerHTML = '<div class="notice-bar"><strong>Research Agent sedang bekerja.</strong> Mengumpul artikel awam, menyemak sumber dan menganalisis dapatan. Ini mungkin mengambil masa.</div>';
    try {
      const res = await researchViralTopicViaWorker({ query, settings: state.settings, timespan: document.getElementById('viral-source-platform').value || '7d', maxRecords: 25 });
      if (!res.ok) {
        target.innerHTML = `<div class="notice-bar warning">${escapeHtml(res.error?.message || 'Penyelidikan gagal. Semak sambungan Worker.')}</div>`;
        return;
      }
      const data = res.data || {};
      const analysis = data.analysis;
      if (!data.articles?.length) {
        target.innerHTML = `<div class="notice-bar warning">${escapeHtml(data.note || 'Tiada artikel ditemui.')}</div>`;
        return;
      }
      const list = data.articles.map((item) => `
        <article class="card" style="padding:12px;margin:8px 0;">
          <strong>${escapeHtml(item.title)}</strong>
          <div class="field-hint">${escapeHtml(item.domain || 'Sumber tidak diketahui')} · ${escapeHtml(formatResearchDate(item.publishedAt))}</div>
          <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">Baca sumber asal ↗</a>
        </article>`).join('');
      const bullets = (items) => Array.isArray(items) && items.length
        ? `<ul>${items.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : '<p class="muted-text">Tiada dapatan mencukupi.</p>';
      target.innerHTML = `
        <section class="card" style="padding:14px;margin-top:12px;">
          <div class="card-title-row"><h3 class="card-title">Laporan Research Agent</h3><span class="badge badge-live">AI Research</span></div>
          <p>${escapeHtml(analysis?.summary || 'Analisis tidak tersedia.')}</p>
          <div class="field-hint">${data.evidenceCount || 0} artikel · ${data.sourceCount || 0} domain unik · Liputan 7 hari</div>
          <h4>Topik utama</h4>${bullets(analysis?.keyThemes)}
          <h4>Sentimen</h4><p>${escapeHtml(analysis?.sentiment || 'Tidak dapat dinilai')}</p>
          <h4>Kenapa isu ini penting</h4><p>${escapeHtml(analysis?.whyItMatters || '')}</p>
          <h4>Content angles</h4>${bullets(analysis?.contentAngles)}
          <h4>Nota pengesahan</h4>${bullets(analysis?.verificationNotes)}
          <p class="field-hint">${escapeHtml(data.note || '')}</p>
        </section>
        <h3 style="margin:16px 0 8px;">Bukti sumber (${data.articles.length})</h3>${list}
        <button type="button" class="btn btn-primary" id="btn-research-use-brief">Gunakan dapatan untuk penulisan</button>`;
      document.getElementById('btn-research-use-brief')?.addEventListener('click', () => {
        const signal = {
          id: `research_${Date.now()}`,
          title: query,
          niche: 'Isu Semasa',
          sourceType: 'research',
          platforms: ['news'],
          analysis: {
            summary: analysis?.summary || '',
            keyThemes: analysis?.keyThemes || [],
            sentiment: analysis?.sentiment || '',
            openAngles: analysis?.contentAngles || [],
            verificationNotes: analysis?.verificationNotes || [],
          },
          sources: data.articles.map((item) => ({ url: item.url, title: item.title, provider: item.domain, publishedAt: item.publishedAt })),
          risk: { level: 'medium', reasons: ['Semak fakta dan konteks sumber sebelum penerbitan.'] },
        };
        state.selectedSignal = signal;
        state.brief = { ...state.brief, topic: query, notes: `Dapatan Research Agent:\n${analysis?.summary || ''}\n\nAngle:\n${(analysis?.contentAngles || []).join('\n')}\n\nSumber:\n${data.articles.slice(0, 8).map((item) => `${item.title} — ${item.url}`).join('\n')}` };
        populateBriefDom();
        switchTab('write');
        showToast('Dapatan Research Agent dimasukkan ke brief penulisan.', 'success');
      });
    } catch (err) {
      target.innerHTML = `<div class="notice-bar warning">${escapeHtml(err.message || 'Ralat tidak dijangka semasa penyelidikan.')}</div>`;
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  });

  // Manual Import Signal
  document.getElementById('manual-import-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = document.getElementById('imp-text').value.trim();
    if (!text) {
      showToast('Sila tampal teks post dahulu.', 'error');
      return;
    }
    const sig = analyzeImportedPost({
      platform: document.getElementById('imp-platform').value,
      url: document.getElementById('imp-url').value.trim(),
      text,
      notes: document.getElementById('imp-notes').value.trim(),
    });
    await saveImportedSignal(sig);
    state.importedSignals.unshift(sig);
    document.getElementById('manual-import-form').reset();
    document.getElementById('import-signal-accordion').open = false;
    renderViralSignals();
    showToast('Signal import manual ditambah (dilabel post tunggal jika 1 sumber).', 'success');
  });

  // Signal Card Actions
  document.getElementById('viral-signal-grid').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-sig-action]');
    if (!btn) return;
    const id = btn.dataset.signalId;
    const sig = getAllSignals().find((s) => s.id === id);
    if (!sig) return;

    const action = btn.dataset.sigAction;
    if (action === 'use') {
      useSignalInWriter(sig);
    } else if (action === 'vira') {
      state.selectedSignal = sig;
      populateBriefDom();
      openViraPanel();
      sendViraPrompt(`Analisis signal "${sig.title}" — kenapa bergerak, angle terbaik dan risiko dia.`);
    } else if (action === 'save') {
      const exists = state.savedSignals.some((s) => s.id === sig.id);
      if (exists) {
        await deleteSavedSignal(sig.id);
        state.savedSignals = state.savedSignals.filter((s) => s.id !== sig.id);
        showToast('Signal dibuang daripada simpanan.', 'info');
      } else {
        await saveSignal(sig);
        state.savedSignals.unshift(sig);
        showToast('Signal disimpan dalam Library.', 'success');
      }
      renderViralSignals();
    } else if (action === 'sources') {
      const note = sig.sources.map((s) => `${PLATFORM_LABELS[s.platform] || s.platform}: ${s.evidenceNotes || s.provider}`).join('\n');
      showToast(note || 'Tiada URL sumber dibekalkan.', 'info');
    } else if (action === 'delete_import') {
      const ok = await askConfirm({
        title: 'Padam signal import?',
        message: `Padam "${sig.title}" daripada senarai import manual?`,
        okLabel: 'Padam',
        danger: true,
      });
      if (!ok) return;
      await deleteImportedSignal(sig.id);
      state.importedSignals = state.importedSignals.filter((s) => s.id !== sig.id);
      renderViralSignals();
      showToast('Signal import dipadam.', 'info');
    }
  });

  // Writer Brief Autosave
  ['brief-topic', 'brief-notes', 'brief-niche', 'brief-objective', 'brief-style', 'brief-format', 'brief-audience', 'brief-link'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      syncBriefFromDom();
      scheduleAutosave();
    });
  });

  document.getElementById('btn-clear-selected-signal').addEventListener('click', () => {
    state.selectedSignal = null;
    populateBriefDom();
    scheduleAutosave();
  });

  document.getElementById('btn-generate-pack').addEventListener('click', handleGenerateContentPack);
  document.getElementById('btn-analyze-brief').addEventListener('click', () => {
    syncBriefFromDom();
    openViraPanel();
    sendViraPrompt(`Analisis brief topik "${state.brief.topic || 'belum diisi'}": cadang angle terbaik dan risiko fakta.`);
  });
  document.getElementById('btn-clear-brief').addEventListener('click', async () => {
    const ok = await askConfirm({
      title: 'Kosongkan brief?',
      message: 'Medan brief akan dikosongkan. Pack yang sudah disimpan dalam Library tidak akan hilang.',
      okLabel: 'Kosongkan',
      danger: true,
    });
    if (!ok) return;
    state.selectedSignal = null;
    state.brief = createEmptyBrief();
    state.currentPack = createCanonicalContentPack();
    clearAutosaveDraft();
    populateBriefDom();
    renderWriterOutputs();
    showToast('Brief dikosongkan.', 'info');
  });

  // Click hook -> insert into brief notes
  document.getElementById('hooks-container').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hook-idx]');
    if (!btn) return;
    const idx = Number(btn.dataset.hookIdx);
    const hook = state.currentPack.hooks[idx];
    if (!hook) return;
    const curNotes = document.getElementById('brief-notes').value.trim();
    document.getElementById('brief-notes').value = `${curNotes ? curNotes + '\n' : ''}Hook pilihan: ${hook}`;
    syncBriefFromDom();
    scheduleAutosave();
    showToast('Hook dimasukkan ke nota brief.', 'success');
  });

  // Output platform tabs
  document.querySelectorAll('[data-out-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchOutputPlatformTab(btn.dataset.outTab));
  });

  // Editable outputs (mark edited: true so regenerate protects user work!)
  document.getElementById('out-fb-text').addEventListener('input', (e) => {
    state.currentPack.outputs.facebook.text = e.target.value;
    state.currentPack.outputs.facebook.edited = true;
    updateLiveCounters();
    scheduleAutosave();
  });

  document.getElementById('threads-posts-editor').addEventListener('input', (e) => {
    const idx = e.target.dataset.threadInput;
    if (idx === undefined) return;
    const val = e.target.value;
    state.currentPack.outputs.threads.posts[Number(idx)] = val;
    state.currentPack.outputs.threads.edited = true;
    const cnt = document.getElementById(`th-cnt-${idx}`);
    if (cnt) {
      cnt.textContent = `${val.length}/470`;
      cnt.classList.toggle('over', val.length > 470);
    }
    updateLiveCounters();
    scheduleAutosave();
  });

  document.getElementById('threads-posts-editor').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-thread]');
    if (!btn) return;
    state.currentPack.outputs.threads.posts.splice(Number(btn.dataset.removeThread), 1);
    state.currentPack.outputs.threads.edited = true;
    renderWriterOutputs();
    scheduleAutosave();
  });

  document.getElementById('btn-add-thread-post').addEventListener('click', () => {
    state.currentPack.outputs.threads.posts.push('');
    renderWriterOutputs();
    scheduleAutosave();
  });

  document.getElementById('out-x-text').addEventListener('input', (e) => {
    state.currentPack.outputs.x.text = e.target.value;
    state.currentPack.outputs.x.edited = true;
    updateLiveCounters();
    scheduleAutosave();
  });

  document.getElementById('x-thread-editor').addEventListener('input', (e) => {
    const idx = e.target.dataset.xThreadInput;
    if (idx === undefined) return;
    const val = e.target.value;
    state.currentPack.outputs.x.threadPosts[Number(idx)] = val;
    state.currentPack.outputs.x.edited = true;
    const cnt = document.getElementById(`x-cnt-${idx}`);
    if (cnt) {
      cnt.textContent = `${val.length}/280`;
      cnt.classList.toggle('over', val.length > 280);
    }
    updateLiveCounters();
    scheduleAutosave();
  });

  document.getElementById('x-thread-editor').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-x]');
    if (!btn) return;
    state.currentPack.outputs.x.threadPosts.splice(Number(btn.dataset.removeX), 1);
    renderWriterOutputs();
    scheduleAutosave();
  });

  document.getElementById('btn-add-x-post').addEventListener('click', () => {
    state.currentPack.outputs.x.threadPosts.push('');
    renderWriterOutputs();
    scheduleAutosave();
  });

  document.getElementById('out-ig-caption').addEventListener('input', (e) => {
    state.currentPack.outputs.instagram.caption = e.target.value;
    state.currentPack.outputs.instagram.edited = true;
    updateLiveCounters();
    scheduleAutosave();
  });
  document.getElementById('out-ig-carousel').addEventListener('input', (e) => {
    state.currentPack.outputs.instagram.carouselSlides = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean);
    state.currentPack.outputs.instagram.edited = true;
    scheduleAutosave();
  });
  document.getElementById('out-ig-reel').addEventListener('input', (e) => {
    state.currentPack.outputs.instagram.reelScript = e.target.value;
    state.currentPack.outputs.instagram.edited = true;
    scheduleAutosave();
  });
  document.getElementById('out-ig-onscreen').addEventListener('input', (e) => {
    state.currentPack.outputs.instagram.onScreenText = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean);
    state.currentPack.outputs.instagram.edited = true;
    scheduleAutosave();
  });
  document.getElementById('out-ig-hashtags').addEventListener('input', (e) => {
    state.currentPack.outputs.instagram.hashtags = e.target.value.split(/\s+/).map((s) => s.trim()).filter(Boolean);
    state.currentPack.outputs.instagram.edited = true;
    scheduleAutosave();
  });

  // Writer Buttons
  document.getElementById('btn-copy-active').addEventListener('click', async () => {
    const text = getPlatformShareText(state.currentPack, state.activePlatformTab);
    const res = await copyTextToClipboard(text);
    showToast(res.ok ? `Versi ${PLATFORM_LABELS[state.activePlatformTab]} disalin.` : res.error, res.ok ? 'success' : 'error');
  });
  document.getElementById('btn-save-pack').addEventListener('click', handleSaveCurrentPack);
  document.getElementById('btn-audit-risk').addEventListener('click', () => {
    state.currentPack.factRisks = auditContentRisks(state.currentPack, state.selectedSignal);
    state.currentPack.qualityChecks = runContentQualityChecks(state.currentPack, state.selectedSignal);
    renderRiskAndQualityLists();
    scheduleAutosave();
    showToast('Semakan risiko fakta & kualiti dikemas kini.', 'success');
  });

  // Restore version
  document.getElementById('version-history-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-restore-version]');
    if (!btn) return;
    const snap = state.currentPack.versions.find((v) => v.id === btn.dataset.restoreVersion);
    if (!snap) return;
    const ok = await askConfirm({
      title: 'Pulihkan versi ini?',
      message: `Output semasa akan disimpan sebagai versi baharu dan diganti dengan "${snap.label}".`,
      okLabel: 'Pulihkan',
    });
    if (!ok) return;
    const backupSnaps = snapshotPackVersion(state.currentPack, 'Sebelum pulih versi');
    state.currentPack.outputs = structuredClone(snap.outputs);
    state.currentPack.hooks = [...(snap.hooks || [])];
    state.currentPack.angle = structuredClone(snap.angle || {});
    state.currentPack.versions = backupSnaps;
    renderWriterOutputs();
    scheduleAutosave();
    showToast('Versi dipulihkan.', 'success');
  });

  // Share buttons
  document.getElementById('btn-share-threads').addEventListener('click', () => handleShare('threads'));
  document.getElementById('btn-share-x').addEventListener('click', () => handleShare('x'));
  document.getElementById('btn-share-facebook').addEventListener('click', () => handleShare('facebook'));
  document.getElementById('btn-share-instagram').addEventListener('click', () => handleShare('instagram'));
  document.getElementById('btn-share-native').addEventListener('click', () => handleShare('native'));

  // Library controls
  document.querySelectorAll('[data-lib-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeLibTab = btn.dataset.libTab;
      renderLibrary();
    });
  });
  document.getElementById('lib-search-input').addEventListener('input', (e) => {
    state.libFilter.query = e.target.value;
    renderLibrary();
  });
  document.getElementById('lib-niche-filter').addEventListener('change', (e) => {
    state.libFilter.niche = e.target.value;
    renderLibrary();
  });
  document.getElementById('lib-status-filter').addEventListener('change', (e) => {
    state.libFilter.status = e.target.value;
    renderLibrary();
  });

  document.getElementById('btn-lib-export').addEventListener('click', handleExportJson);
  document.getElementById('btn-set-export').addEventListener('click', handleExportJson);
  document.getElementById('btn-lib-import').addEventListener('click', () => document.getElementById('json-import-file').click());
  document.getElementById('btn-set-import').addEventListener('click', () => document.getElementById('json-import-file').click());
  document.getElementById('json-import-file').addEventListener('change', (e) => {
    handleImportFileSelected(e.target.files?.[0]);
    e.target.value = '';
  });

  document.getElementById('btn-lib-clear').addEventListener('click', async () => {
    const ok = await askConfirm({
      title: 'Kosongkan semua content pack?',
      message: 'Semua content pack dalam Library browser ini akan dipadam. Export JSON dahulu jika mahu simpan.',
      okLabel: 'Kosongkan',
      danger: true,
    });
    if (!ok) return;
    await clearLibraryPacks();
    state.library = [];
    renderLibrary();
    showToast('Library dikosongkan.', 'info');
  });

  document.getElementById('library-content-area').addEventListener('click', async (e) => {
    const packBtn = e.target.closest('[data-lib-action]');
    if (packBtn) {
      const pack = state.library.find((p) => p.id === packBtn.dataset.packId);
      if (!pack) return;
      const action = packBtn.dataset.libAction;
      if (action === 'open') {
        state.currentPack = structuredClone(pack);
        state.brief = createEmptyBrief(pack.brief || {});
        populateBriefDom();
        renderWriterOutputs();
        switchTab('write');
        showToast('Content pack dibuka dalam editor.', 'success');
      } else if (action === 'copy_fb') {
        const res = await copyTextToClipboard(pack.outputs?.facebook?.text || '');
        showToast(res.ok ? 'Teks Facebook disalin.' : res.error, res.ok ? 'success' : 'error');
      } else if (action.startsWith('share_')) {
        await handleShare(action.replace('share_', ''), pack);
        renderLibrary();
      } else if (action === 'delete') {
        const ok = await askConfirm({
          title: 'Padam content pack?',
          message: `Padam "${pack.brief?.topic || 'pack ini'}" daripada Library?`,
          okLabel: 'Padam',
          danger: true,
        });
        if (!ok) return;
        await deleteLibraryPack(pack.id);
        state.library = state.library.filter((p) => p.id !== pack.id);
        renderLibrary();
        showToast('Pack dipadam.', 'info');
      }
      return;
    }

    const sigBtn = e.target.closest('[data-saved-sig-action]');
    if (sigBtn) {
      const sig = state.savedSignals.find((s) => s.id === sigBtn.dataset.sigId);
      if (!sig) return;
      if (sigBtn.dataset.savedSigAction === 'use') useSignalInWriter(sig);
      else {
        await deleteSavedSignal(sig.id);
        state.savedSignals = state.savedSignals.filter((s) => s.id !== sig.id);
        renderLibrary();
        showToast('Signal dibuang.', 'info');
      }
    }
  });

  // Settings
  document.getElementById('set-engine-mode').addEventListener('change', (e) => {
    document.getElementById('set-engine-hint').textContent = getEngineModeLabel(e.target.value);
  });
  document.getElementById('set-provider').addEventListener('change', (e) => {
    const info = getProviderInfo(e.target.value);
    document.getElementById('set-model').value = info.defaultModel;
    document.getElementById('set-custom-url-wrap').classList.toggle('hidden', !['custom', 'ollama'].includes(e.target.value));
  });
  document.getElementById('set-theme').addEventListener('change', (e) => applyTheme(e.target.value));

  document.getElementById('btn-save-settings').addEventListener('click', () => {
    const typedKey = document.getElementById('set-api-key').value.trim();
    const remember = document.getElementById('set-remember-key').checked;
    const next = {
      ...state.settings,
      engineMode: document.getElementById('set-engine-mode').value,
      workerUrl: document.getElementById('set-worker-url').value.trim(),
      accessCode: document.getElementById('set-access-code').value.trim(),
      provider: document.getElementById('set-provider').value,
      model: document.getElementById('set-model').value.trim() || getProviderInfo(document.getElementById('set-provider').value).defaultModel,
      customBaseUrl: document.getElementById('set-custom-url').value.trim(),
      facebookAppId: document.getElementById('set-fb-app-id').value.trim(),
      rememberByokKey: remember,
      apiKey: typedKey || state.settings.apiKey || '',
      voiceProfile: {
        ...state.settings.voiceProfile,
        formality: document.getElementById('vp-formality').value,
        assertiveness: document.getElementById('vp-assertiveness').value,
        sentenceLength: document.getElementById('vp-length').value,
        lightHumor: document.getElementById('vp-humor').value,
        avoidPhrases: document.getElementById('vp-avoid').value.trim(),
        writingSample: document.getElementById('vp-sample').value.trim(),
      },
    };
    state.settings = next;
    saveSettings(next);
    renderSettingsForm();
    showToast(
      typedKey && !remember
        ? 'Tetapan disimpan. API key aktif untuk sesi ini sahaja (tidak disimpan ke browser).'
        : 'Tetapan disimpan.',
      'success'
    );
  });

  document.getElementById('btn-clear-api-key').addEventListener('click', () => {
    state.settings.apiKey = '';
    state.settings.rememberByokKey = false;
    saveSettings(state.settings);
    renderSettingsForm();
    showToast('API key dipadam.', 'info');
  });

  document.getElementById('btn-test-provider').addEventListener('click', async () => {
    const out = document.getElementById('provider-test-result');
    out.textContent = 'Menguji sambungan...';
    const res = await testProviderConnection(state.settings);
    if (res.ok) {
      out.textContent = `Berjaya: ${res.data?.message || 'Sambungan OK'}`;
      out.style.color = 'var(--success)';
    } else {
      out.textContent = `Gagal: ${res.error?.message || 'Tidak dapat menghubungi provider.'}`;
      out.style.color = 'var(--danger)';
    }
  });

  document.getElementById('btn-check-worker-health').addEventListener('click', async () => {
    if (!state.settings.workerUrl) {
      showToast('Isi URL Cloudflare Worker dahulu.', 'error');
      return;
    }
    const res = await healthCheckWorker(state.settings.workerUrl);
    if (res.ok && res.data) {
      if (res.data.connectors) {
        state.connectors = createConnectorRegistry(res.data.connectors);
        renderConnectorStrip();
        renderSettingsForm();
      }
      showToast(`Worker OK (${res.data.version || 'v2'}).`, 'success');
    } else {
      showToast(res.error?.message || 'Worker tidak dapat dihubungi.', 'error');
    }
  });

  document.getElementById('btn-set-reset').addEventListener('click', async () => {
    const ok = await askConfirm({
      title: 'Reset SEMUA data tempatan?',
      message: 'Semua Library, signal simpanan, import manual, chat Vira dan tetapan pada browser ini akan dipadam sepenuhnya.',
      okLabel: 'Reset semua',
      danger: true,
    });
    if (!ok) return;
    await resetAllLocalData();
    location.reload();
  });

  document.getElementById('btn-ios-install-help').addEventListener('click', () => {
    askConfirm({
      title: 'Pasang MyViral di iPhone (Safari)',
      message: '1. Buka laman ini dalam Safari.\n2. Tekan ikon Share (petak dengan anak panah naik).\n3. Pilih "Add to Home Screen".\n4. Tekan "Add" di penjuru atas.',
      okLabel: 'Faham',
    });
  });

  document.getElementById('btn-pwa-install').addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    document.getElementById('btn-pwa-install').classList.add('hidden');
  });

  // Vira
  document.getElementById('btn-vira-fab').addEventListener('click', () => {
    const panel = document.getElementById('vira-panel');
    if (panel.classList.contains('hidden')) openViraPanel();
    else closeViraPanel();
  });
  document.getElementById('btn-vira-close').addEventListener('click', closeViraPanel);
  document.getElementById('vira-backdrop').addEventListener('click', closeViraPanel);
  document.getElementById('vira-context-toggle').addEventListener('change', (e) => {
    state.settings.viraContextEnabled = e.target.checked;
    saveSettings(state.settings);
    updateViraContextIndicator();
  });
  document.getElementById('btn-vira-clear').addEventListener('click', async () => {
    const ok = await askConfirm({
      title: 'Kosongkan sejarah chat Vira?',
      message: 'Semua mesej perbualan tempatan dengan Vira akan dipadam.',
      okLabel: 'Kosongkan',
      danger: true,
    });
    if (!ok) return;
    await clearViraMessages();
    state.viraMessages = [];
    renderViraMessages();
  });
  document.getElementById('vira-quick-actions').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vira-quick]');
    if (!btn) return;
    const qa = VIRA_QUICK_ACTIONS.find((q) => q.id === btn.dataset.viraQuick);
    if (qa) sendViraPrompt(qa.prompt);
  });
  document.getElementById('vira-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('vira-input');
    const txt = input.value.trim();
    if (!txt) return;
    input.value = '';
    sendViraPrompt(txt);
  });
  document.getElementById('vira-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth >= 900) {
      e.preventDefault();
      document.getElementById('vira-form').requestSubmit();
    }
  });
  document.getElementById('vira-messages').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-vira-action]');
    if (!btn) return;
    const msg = state.viraMessages.find((m) => m.id === btn.dataset.msgId);
    if (!msg) return;
    const act = btn.dataset.viraAction;
    if (act === 'copy') {
      const res = await copyTextToClipboard(msg.text);
      showToast(res.ok ? 'Jawapan Vira disalin.' : res.error, res.ok ? 'success' : 'error');
    } else if (act === 'to_brief') {
      const cur = document.getElementById('brief-notes').value.trim();
      document.getElementById('brief-notes').value = `${cur ? cur + '\n\n' : ''}${msg.text}`;
      syncBriefFromDom();
      scheduleAutosave();
      showToast('Jawapan Vira dimasukkan ke nota brief.', 'success');
    } else if (act === 'to_topic') {
      const firstLine = msg.text.split('\n').map((l) => l.trim()).find(Boolean) || '';
      document.getElementById('brief-topic').value = firstLine.replace(/^\[.*?\]\s*/, '').slice(0, 120);
      syncBriefFromDom();
      scheduleAutosave();
      switchTab('write');
      showToast('Baris pertama dijadikan topik brief.', 'success');
    } else if (act === 'to_draft') {
      const ok = await askConfirm({
        title: `Ganti draft ${PLATFORM_LABELS[state.activePlatformTab]}?`,
        message: 'Jawapan Vira akan menggantikan teks draft platform aktif. Versi lama akan disimpan dalam Sejarah Versi.',
        okLabel: 'Ganti draft',
      });
      if (!ok) return;
      state.currentPack.versions = snapshotPackVersion(state.currentPack, 'Sebelum guna jawapan Vira');
      const plat = state.activePlatformTab;
      if (plat === 'facebook') {
        state.currentPack.outputs.facebook.text = msg.text;
        state.currentPack.outputs.facebook.edited = true;
      } else if (plat === 'threads') {
        state.currentPack.outputs.threads.posts = msg.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
        state.currentPack.outputs.threads.edited = true;
      } else if (plat === 'x') {
        state.currentPack.outputs.x.text = msg.text.slice(0, 280);
        state.currentPack.outputs.x.edited = true;
      } else if (plat === 'instagram') {
        state.currentPack.outputs.instagram.caption = msg.text;
        state.currentPack.outputs.instagram.edited = true;
      }
      renderWriterOutputs();
      scheduleAutosave();
      switchTab('write');
      showToast(`Draft ${PLATFORM_LABELS[plat]} dikemas kini.`, 'success');
    }
  });

  // Network & PWA listeners
  window.addEventListener('online', () => document.getElementById('banner-offline').classList.add('hidden'));
  window.addEventListener('offline', () => document.getElementById('banner-offline').classList.remove('hidden'));
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    document.getElementById('btn-pwa-install').classList.remove('hidden');
  });
  document.getElementById('btn-sw-reload').addEventListener('click', () => {
    if (state.swRegistration?.waiting) {
      state.swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    location.reload();
  });
}

async function reloadCollections() {
  const [library, savedSignals, importedSignals, viraMessages, shareLog] = await Promise.all([
    listLibraryPacks(),
    listSavedSignals(),
    listImportedSignals(),
    listViraMessages(),
    listShareLogs(),
  ]);
  state.library = library;
  state.savedSignals = savedSignals;
  state.importedSignals = importedSignals;
  state.viraMessages = viraMessages;
  state.shareLog = shareLog;
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    state.swRegistration = reg;
    if (reg.waiting) document.getElementById('banner-update').classList.remove('hidden');
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          document.getElementById('banner-update').classList.remove('hidden');
        }
      });
    });
  } catch {
    // Non-fatal in preview or restricted contexts
  }
}

async function boot() {
  applyTheme(state.theme);
  initStaticOptions();
  bindEvents();

  if (navigator.onLine === false) {
    document.getElementById('banner-offline').classList.remove('hidden');
  }

  await openDatabase();
  const mig = await runMigrationIfNeeded();
  if (mig.ran && !mig.ok) {
    showToast(mig.error, 'error');
  } else if (mig.ran && mig.ok) {
    showToast('Data lama v1 berjaya dimigrasi ke format v2 (backup disimpan).', 'success');
  }

  await reloadCollections();

  // Restore autosave draft if available
  const draft = loadAutosaveDraft();
  if (draft) {
    if (draft.brief) state.brief = createEmptyBrief(draft.brief);
    if (draft.selectedSignal) state.selectedSignal = draft.selectedSignal;
    if (draft.currentPack) state.currentPack = createCanonicalContentPack(draft.currentPack);
    if (draft.activePlatformTab) switchOutputPlatformTab(draft.activePlatformTab);
  }

  document.getElementById('vira-context-toggle').checked = state.settings.viraContextEnabled !== false;
  updateHeaderEngineChip();
  populateBriefDom();
  renderWriterOutputs();
  renderViralSignals();
  renderSettingsForm();
  registerServiceWorker();
}

boot();
