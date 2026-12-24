/**
 * MyViral v2.0 — Storage Abstraction (IndexedDB + localStorage), Migration & Backup
 * V2.0.15: localStorage hanya untuk tetapan kecil; IndexedDB untuk Library, signals, chat & backup.
 */

import {
  SCHEMA_VERSION,
  createDefaultSettings,
  normalizeLegacyContentPack,
  createCanonicalSignal,
  validateCanonicalContentPack,
  validateCanonicalSignal,
  nowIso,
} from './schema.js';

export const STORAGE_KEYS = {
  // v2 small preferences in localStorage
  settings: 'myviral_settings_v2',
  theme: 'myviral_theme_v2',
  autosave: 'myviral_autosave_v2',
  migrationMeta: 'myviral_migration_meta_v2',
  // Legacy v1 keys (read-only during migration; never silently deleted)
  v1Settings: 'myviral_settings_v1',
  v1Autosave: 'myviral_autosave_v1',
  v1Library: 'myviral_library_v1',
  v1SavedSignals: 'myviral_saved_signals_v1',
  v1ViraChat: 'myviral_vira_chat_v1',
  v1ShareLog: 'myviral_share_log_v1',
  v1Theme: 'myviral_theme_v1',
  v1ImportedSignals: 'myviral_imported_signals_v1',
};

const DB_NAME = 'myviral_db_v2';
const DB_VERSION = 1;
const STORES = ['library', 'savedSignals', 'importedSignals', 'viraChat', 'shareLog', 'backups', 'meta'];

let dbPromise = null;
let memoryFallback = null;
let lastStorageError = null;

function getMemoryFallback() {
  if (!memoryFallback) {
    memoryFallback = {
      library: new Map(),
      savedSignals: new Map(),
      importedSignals: new Map(),
      viraChat: new Map(),
      shareLog: new Map(),
      backups: new Map(),
      meta: new Map(),
    };
  }
  return memoryFallback;
}

export function getLastStorageError() {
  return lastStorageError;
}

export function isIndexedDbAvailable() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

export function openDatabase() {
  if (dbPromise) return dbPromise;
  if (!isIndexedDbAvailable()) {
    lastStorageError = {
      code: 'INDEXEDDB_UNAVAILABLE',
      message: 'Browser tidak menyokong IndexedDB. Data disimpan sementara dalam sesi ini sahaja.',
    };
    dbPromise = Promise.resolve(null);
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        for (const storeName of STORES) {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'id' });
          }
        }
      };
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        lastStorageError = {
          code: 'INDEXEDDB_OPEN_FAILED',
          message: 'Tidak dapat membuka storan tempatan. Browser mungkin menyekat storan.',
        };
        resolve(null);
      };
    } catch {
      lastStorageError = {
        code: 'INDEXEDDB_BLOCKED',
        message: 'Storan browser disekat (contoh: mod privasi ketat).',
      };
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGetAll(storeName) {
  const db = await openDatabase();
  if (!db) return Array.from(getMemoryFallback()[storeName].values());
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || new Error('IDB_READ_FAILED'));
  });
}

async function idbPut(storeName, record) {
  const db = await openDatabase();
  if (!db) {
    getMemoryFallback()[storeName].set(record.id, structuredClone(record));
    return record;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => {
      const err = req.error || new Error('IDB_WRITE_FAILED');
      if (err.name === 'QuotaExceededError') {
        lastStorageError = {
          code: 'QUOTA_EXCEEDED',
          message: 'Ruang storan browser hampir penuh. Eksport backup dan padam pack lama.',
        };
      }
      reject(err);
    };
  });
}

async function idbDelete(storeName, id) {
  const db = await openDatabase();
  if (!db) {
    getMemoryFallback()[storeName].delete(id);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('IDB_DELETE_FAILED'));
  });
}

async function idbClear(storeName) {
  const db = await openDatabase();
  if (!db) {
    getMemoryFallback()[storeName].clear();
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('IDB_CLEAR_FAILED'));
  });
}

function safeReadLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function safeWriteLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    const isQuota = err && (err.name === 'QuotaExceededError' || err.code === 22);
    lastStorageError = {
      code: isQuota ? 'QUOTA_EXCEEDED' : 'LOCAL_STORAGE_BLOCKED',
      message: isQuota
        ? 'Ruang storan browser penuh. Cuba eksport data dan kosongkan pack lama.'
        : 'Browser menolak penyimpanan tetapan tempatan.',
    };
    return { ok: false, error: lastStorageError };
  }
}

// --- Settings (localStorage — small prefs only) ---

export function loadSettings() {
  const defaults = createDefaultSettings();
  const saved = safeReadLocal(STORAGE_KEYS.settings);
  if (!saved || typeof saved !== 'object') return defaults;
  const merged = {
    ...defaults,
    ...saved,
    voiceProfile: {
      ...defaults.voiceProfile,
      ...(saved.voiceProfile || {}),
    },
    schemaVersion: SCHEMA_VERSION,
  };
  // Security: if user did not opt in to remember key, ensure apiKey isn't loaded from disk
  if (!merged.rememberByokKey) {
    merged.apiKey = '';
  }
  return merged;
}

export function saveSettings(settings) {
  const toPersist = {
    ...createDefaultSettings(),
    ...settings,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: nowIso(),
  };
  // Never persist raw API key unless user explicitly opted in
  if (!toPersist.rememberByokKey) {
    toPersist.apiKey = '';
  }
  return safeWriteLocal(STORAGE_KEYS.settings, toPersist);
}

export function loadTheme() {
  try {
    return localStorage.getItem(STORAGE_KEYS.theme) || 'system';
  } catch {
    return 'system';
  }
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  } catch {
    // ignore storage denial
  }
}

export function loadAutosaveDraft() {
  return safeReadLocal(STORAGE_KEYS.autosave);
}

export function saveAutosaveDraft(draft) {
  return safeWriteLocal(STORAGE_KEYS.autosave, {
    ...draft,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: nowIso(),
  });
}

export function clearAutosaveDraft() {
  try {
    localStorage.removeItem(STORAGE_KEYS.autosave);
  } catch {
    // ignore
  }
}

// --- IndexedDB Collections ---

export async function listLibraryPacks() {
  const items = await idbGetAll('library');
  return items.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
}

export async function saveLibraryPack(pack) {
  const validation = validateCanonicalContentPack(pack);
  if (!validation.valid) {
    throw new Error(`Content pack tidak sah: ${validation.errors.join(', ')}`);
  }
  return idbPut('library', { ...pack, updatedAt: nowIso() });
}

export async function deleteLibraryPack(id) {
  return idbDelete('library', id);
}

export async function clearLibraryPacks() {
  return idbClear('library');
}

export async function listSavedSignals() {
  const items = await idbGetAll('savedSignals');
  return items.sort((a, b) => new Date(b.updatedAt || b.fetchedAt) - new Date(a.updatedAt || a.fetchedAt));
}

export async function saveSignal(signal) {
  const canonical = createCanonicalSignal(signal);
  const v = validateCanonicalSignal(canonical);
  if (!v.valid) {
    throw new Error(`Signal tidak sah: ${v.errors.join(', ')}`);
  }
  return idbPut('savedSignals', { ...canonical, updatedAt: nowIso() });
}

export async function deleteSavedSignal(id) {
  return idbDelete('savedSignals', id);
}

export async function listImportedSignals() {
  const items = await idbGetAll('importedSignals');
  return items.sort((a, b) => new Date(b.createdAt || b.fetchedAt) - new Date(a.createdAt || a.fetchedAt));
}

export async function saveImportedSignal(signal) {
  const canonical = createCanonicalSignal({ ...signal, sourceType: 'imported' });
  return idbPut('importedSignals', { ...canonical, updatedAt: nowIso() });
}

export async function deleteImportedSignal(id) {
  return idbDelete('importedSignals', id);
}

export async function listViraMessages() {
  const items = await idbGetAll('viraChat');
  return items.sort((a, b) => (a.seq || 0) - (b.seq || 0) || new Date(a.createdAt) - new Date(b.createdAt));
}

export async function saveViraMessage(msg) {
  return idbPut('viraChat', {
    ...msg,
    schemaVersion: SCHEMA_VERSION,
    createdAt: msg.createdAt || nowIso(),
    updatedAt: nowIso(),
  });
}

export async function clearViraMessages() {
  return idbClear('viraChat');
}

export async function listShareLogs() {
  const items = await idbGetAll('shareLog');
  return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function saveShareLogEntry(entry) {
  return idbPut('shareLog', {
    ...entry,
    schemaVersion: SCHEMA_VERSION,
    createdAt: entry.createdAt || nowIso(),
    updatedAt: nowIso(),
  });
}

export async function clearShareLogs() {
  return idbClear('shareLog');
}

export async function saveBackupSnapshot(label, payload) {
  const record = {
    id: `bak_${Date.now().toString(36)}`,
    schemaVersion: SCHEMA_VERSION,
    label,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    payload,
  };
  await idbPut('backups', record);
  return record;
}

export async function listBackups() {
  const items = await idbGetAll('backups');
  return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

// --- Deterministic v1 -> v2 Migration (V2.0.15) ---

/**
 * Pure deterministic transformer used both by browser migration and automated unit tests.
 */
export function transformLegacyV1Dump(v1Dump = {}) {
  const migratedPacks = [];
  const migratedSaved = [];
  const migratedImported = [];
  const migratedChat = [];
  const migratedShareLog = [];
  const warnings = [];

  if (Array.isArray(v1Dump.library)) {
    for (const item of v1Dump.library) {
      try {
        const pack = normalizeLegacyContentPack(item);
        const v = validateCanonicalContentPack(pack);
        if (v.valid) migratedPacks.push(pack);
        else warnings.push(`Pack lama dilangkau: ${v.errors.join('; ')}`);
      } catch (e) {
        warnings.push(`Gagal migrasi satu pack lama: ${e.message}`);
      }
    }
  }

  if (Array.isArray(v1Dump.savedSignals)) {
    for (const item of v1Dump.savedSignals) {
      try {
        const sig = createCanonicalSignal({
          id: item.id,
          title: item.title,
          niche: item.niche,
          platforms: item.platforms,
          sourceType: item.sourceType || 'sample',
          analysis: {
            whyItMoves: item.why || '',
            audienceEmotions: item.emotion ? [item.emotion] : [],
            openAngles: item.angle ? [item.angle] : [],
          },
          formatSuggestions: item.format ? [item.format] : [],
          fetchedAt: item.fetchedAt || nowIso(),
          createdAt: item.detectedAt || nowIso(),
        });
        if (validateCanonicalSignal(sig).valid) migratedSaved.push(sig);
      } catch (e) {
        warnings.push(`Gagal migrasi satu signal: ${e.message}`);
      }
    }
  }

  if (Array.isArray(v1Dump.importedSignals)) {
    for (const item of v1Dump.importedSignals) {
      try {
        migratedImported.push(createCanonicalSignal({ ...item, sourceType: 'imported' }));
      } catch (e) {
        warnings.push(`Gagal migrasi signal import: ${e.message}`);
      }
    }
  }

  if (Array.isArray(v1Dump.viraChat)) {
    v1Dump.viraChat.forEach((m, idx) => {
      if (m && typeof m.text === 'string') {
        migratedChat.push({
          id: m.id || `msg_v1_${idx}`,
          seq: idx + 1,
          role: m.role === 'user' ? 'user' : 'vira',
          text: m.text,
          mode: m.mode || 'local_fallback',
          createdAt: m.createdAt || nowIso(),
        });
      }
    });
  }

  if (Array.isArray(v1Dump.shareLog)) {
    v1Dump.shareLog.forEach((s, idx) => {
      if (s && typeof s === 'object') {
        migratedShareLog.push({
          id: s.id || `shr_v1_${idx}`,
          platform: s.platform || 'unknown',
          topic: s.topic || '',
          method: s.method || 'copied',
          status: s.status || 'copied',
          createdAt: s.createdAt || s.time || nowIso(),
        });
      }
    });
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    library: migratedPacks,
    savedSignals: migratedSaved,
    importedSignals: migratedImported,
    viraChat: migratedChat,
    shareLog: migratedShareLog,
    warnings,
  };
}

export async function runMigrationIfNeeded() {
  const meta = safeReadLocal(STORAGE_KEYS.migrationMeta);
  if (meta && meta.completedVersion >= SCHEMA_VERSION) {
    return { ran: false, ok: true, warnings: [] };
  }

  // Step 1: Read legacy data without modifying it
  const v1Dump = {
    settings: safeReadLocal(STORAGE_KEYS.v1Settings),
    library: safeReadLocal(STORAGE_KEYS.v1Library),
    savedSignals: safeReadLocal(STORAGE_KEYS.v1SavedSignals),
    importedSignals: safeReadLocal(STORAGE_KEYS.v1ImportedSignals),
    viraChat: safeReadLocal(STORAGE_KEYS.v1ViraChat),
    shareLog: safeReadLocal(STORAGE_KEYS.v1ShareLog),
    theme: (() => {
      try { return localStorage.getItem(STORAGE_KEYS.v1Theme); } catch { return null; }
    })(),
  };

  const hasLegacy = Object.values(v1Dump).some((v) => v !== null);
  if (!hasLegacy) {
    safeWriteLocal(STORAGE_KEYS.migrationMeta, { completedVersion: SCHEMA_VERSION, migratedAt: nowIso() });
    return { ran: false, ok: true, warnings: [] };
  }

  try {
    // Step 2 & 3: Snapshot backup before migration
    await saveBackupSnapshot('Backup automatik sebelum migrasi v1 → v2', v1Dump);

    // Step 4: Deterministic migration
    const migrated = transformLegacyV1Dump(v1Dump);

    // Step 5 & 6: Commit validated records
    for (const pack of migrated.library) await idbPut('library', pack);
    for (const sig of migrated.savedSignals) await idbPut('savedSignals', sig);
    for (const sig of migrated.importedSignals) await idbPut('importedSignals', sig);
    for (const msg of migrated.viraChat) await idbPut('viraChat', msg);
    for (const log of migrated.shareLog) await idbPut('shareLog', log);

    if (v1Dump.theme) saveTheme(v1Dump.theme);
    safeWriteLocal(STORAGE_KEYS.migrationMeta, {
      completedVersion: SCHEMA_VERSION,
      migratedAt: nowIso(),
      warnings: migrated.warnings,
    });
    return { ran: true, ok: true, warnings: migrated.warnings };
  } catch (err) {
    // Step 7: Preserve original v1 data intact on failure
    return {
      ran: true,
      ok: false,
      error: `Migrasi v1 → v2 gagal. Data asal dikekalkan: ${err.message}`,
      warnings: [],
    };
  }
}

// --- Export / Import / Preview / Duplicate Detection ---

export async function exportAllData({ includeSettings = true } = {}) {
  const [library, savedSignals, importedSignals, viraChat, shareLog] = await Promise.all([
    listLibraryPacks(),
    listSavedSignals(),
    listImportedSignals(),
    listViraMessages(),
    listShareLogs(),
  ]);

  let safeSettings = null;
  if (includeSettings) {
    const s = loadSettings();
    // V2.0.12: NEVER export API keys or access codes in JSON backups
    safeSettings = {
      ...s,
      apiKey: '',
      accessCode: '',
      apiProfiles: [],
      rememberByokKey: false,
    };
  }

  return {
    app: 'MyViral',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    note: 'API key dan kod akses tidak disertakan dalam fail export demi keselamatan.',
    data: {
      library,
      savedSignals,
      importedSignals,
      viraChat,
      shareLog,
      settings: safeSettings,
    },
  };
}

/**
 * Parses and validates an imported JSON string without writing to storage.
 */
export async function previewImportJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Fail JSON rosak atau format tidak sah. Tiada data diubah.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Struktur fail import tidak dikenali.' };
  }

  // Accept either v2 envelope ({ data: { ... } }) or direct arrays/legacy backup
  const root = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  const rawLibrary = Array.isArray(root.library) ? root.library : [];
  const rawSaved = Array.isArray(root.savedSignals) ? root.savedSignals : [];
  const rawImported = Array.isArray(root.importedSignals) ? root.importedSignals : [];
  const rawChat = Array.isArray(root.viraChat) ? root.viraChat : [];
  const rawShares = Array.isArray(root.shareLog) ? root.shareLog : [];

  const validPacks = [];
  const invalidCount = { packs: 0, signals: 0 };
  for (const item of rawLibrary) {
    try {
      const normalized = normalizeLegacyContentPack(item);
      if (validateCanonicalContentPack(normalized).valid) {
        validPacks.push(normalized);
      } else {
        invalidCount.packs += 1;
      }
    } catch {
      invalidCount.packs += 1;
    }
  }

  const validSaved = [];
  for (const item of rawSaved) {
    const sig = createCanonicalSignal(item);
    if (validateCanonicalSignal(sig).valid) validSaved.push(sig);
    else invalidCount.signals += 1;
  }

  const validImported = [];
  for (const item of rawImported) {
    const sig = createCanonicalSignal({ ...item, sourceType: 'imported' });
    if (validateCanonicalSignal(sig).valid) validImported.push(sig);
    else invalidCount.signals += 1;
  }

  // Duplicate detection against existing IDs
  const existingPacks = new Set((await listLibraryPacks()).map((p) => p.id));
  const existingSaved = new Set((await listSavedSignals()).map((s) => s.id));
  const existingImported = new Set((await listImportedSignals()).map((s) => s.id));

  const dupPacks = validPacks.filter((p) => existingPacks.has(p.id)).length;
  const dupSaved = validSaved.filter((s) => existingSaved.has(s.id)).length;
  const dupImported = validImported.filter((s) => existingImported.has(s.id)).length;

  return {
    ok: true,
    sourceVersion: parsed.schemaVersion || 1,
    counts: {
      library: validPacks.length,
      savedSignals: validSaved.length,
      importedSignals: validImported.length,
      viraChat: rawChat.length,
      shareLog: rawShares.length,
    },
    duplicates: {
      library: dupPacks,
      savedSignals: dupSaved,
      importedSignals: dupImported,
    },
    invalidCount,
    normalizedPayload: {
      library: validPacks,
      savedSignals: validSaved,
      importedSignals: validImported,
      viraChat: rawChat.filter((m) => m && typeof m.text === 'string'),
      shareLog: rawShares.filter((l) => l && typeof l === 'object'),
    },
  };
}

export async function commitImportPayload(normalizedPayload, mode = 'merge') {
  // Always snapshot before import
  const current = await exportAllData({ includeSettings: false });
  await saveBackupSnapshot(`Backup sebelum import (${mode})`, current.data);

  if (mode === 'replace') {
    await Promise.all([
      idbClear('library'),
      idbClear('savedSignals'),
      idbClear('importedSignals'),
      idbClear('viraChat'),
      idbClear('shareLog'),
    ]);
  }

  for (const pack of normalizedPayload.library || []) {
    await idbPut('library', pack);
  }
  for (const sig of normalizedPayload.savedSignals || []) {
    await idbPut('savedSignals', sig);
  }
  for (const sig of normalizedPayload.importedSignals || []) {
    await idbPut('importedSignals', sig);
  }
  for (const [idx, msg] of (normalizedPayload.viraChat || []).entries()) {
    await idbPut('viraChat', {
      ...msg,
      id: msg.id || `msg_imp_${Date.now().toString(36)}_${idx}`,
      schemaVersion: SCHEMA_VERSION,
      createdAt: msg.createdAt || nowIso(),
      updatedAt: nowIso(),
    });
  }
  for (const [idx, log] of (normalizedPayload.shareLog || []).entries()) {
    await idbPut('shareLog', {
      ...log,
      id: log.id || `shr_imp_${Date.now().toString(36)}_${idx}`,
      schemaVersion: SCHEMA_VERSION,
      createdAt: log.createdAt || nowIso(),
      updatedAt: nowIso(),
    });
  }
  return { ok: true };
}

export async function resetAllLocalData() {
  await Promise.all(STORES.map((s) => idbClear(s)));
  try {
    Object.values(STORAGE_KEYS).forEach((k) => {
      if (k.endsWith('_v2')) localStorage.removeItem(k);
    });
  } catch {
    // ignore
  }
  return { ok: true };
}

export async function estimateStorageUsage() {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      const used = est.usage || 0;
      const quota = est.quota || 0;
      const ratio = quota > 0 ? used / quota : 0;
      return {
        supported: true,
        usedBytes: used,
        quotaBytes: quota,
        ratio,
        warning: ratio >= 0.8,
      };
    } catch {
      return { supported: false, usedBytes: 0, quotaBytes: 0, ratio: 0, warning: false };
    }
  }
  return { supported: false, usedBytes: 0, quotaBytes: 0, ratio: 0, warning: false };
}
