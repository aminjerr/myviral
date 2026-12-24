/**
 * MyViral v2.0 — Distribution Engine
 * V2.0.18: Membezakan secara jujur:
 *  - composer_opened (intent/prefill dibuka — BUKAN 'published')
 *  - copied (teks disalin untuk ditampal sendiri)
 *  - share_sheet_opened (Web Share API dibuka)
 *  - published_confirmed (hanya jika API rasmi mengesahkan)
 */

import { sanitizeUrl, createStableId, nowIso } from './schema.js';

export const SHARE_STATUS_LABELS = {
  composer_opened: 'Composer dibuka',
  copied: 'Disalin',
  share_sheet_opened: 'Share sheet dibuka',
  published_confirmed: 'Diterbitkan (disahkan)',
};

/**
 * Safely copies text to clipboard with fallback textarea method.
 */
export async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return { ok: false, error: 'Teks masih kosong.' };

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return { ok: true };
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok ? { ok: true } : { ok: false, error: 'Salinan automatik gagal. Sila salin manual.' };
  } catch {
    return { ok: false, error: 'Browser tidak membenarkan salinan automatik.' };
  }
}

/**
 * Builds Threads web intent URL using URLSearchParams (never raw string concatenation).
 */
export function buildThreadsIntentUrl({ text, url = null }) {
  const base = 'https://www.threads.com/intent/post';
  const params = new URLSearchParams();
  if (text) params.set('text', String(text));
  const safeUrl = sanitizeUrl(url);
  if (safeUrl) params.set('url', safeUrl);
  return `${base}?${params.toString()}`;
}

/**
 * Builds X web intent URL using URLSearchParams.
 */
export function buildXIntentUrl({ text, url = null }) {
  const base = 'https://x.com/intent/tweet';
  const params = new URLSearchParams();
  if (text) params.set('text', String(text));
  const safeUrl = sanitizeUrl(url);
  if (safeUrl) params.set('url', safeUrl);
  return `${base}?${params.toString()}`;
}

/**
 * Builds optional Facebook Share Dialog URL only when user provides Facebook App ID and a valid link.
 */
export function buildFacebookShareDialogUrl({ appId, href, quote = '' }) {
  const cleanAppId = String(appId || '').trim();
  const safeHref = sanitizeUrl(href);
  if (!cleanAppId || !/^\d+$/.test(cleanAppId) || !safeHref) return null;
  const params = new URLSearchParams({
    app_id: cleanAppId,
    display: 'popup',
    href: safeHref,
  });
  if (quote) params.set('quote', String(quote));
  return `https://www.facebook.com/dialog/share?${params.toString()}`;
}

export function formatThreadForCopy(posts = []) {
  return (Array.isArray(posts) ? posts : [])
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join('\n\n---\n\n');
}

export function getPlatformShareText(pack, platform) {
  if (!pack?.outputs) return '';
  if (platform === 'facebook') return pack.outputs.facebook?.text || '';
  if (platform === 'threads') return formatThreadForCopy(pack.outputs.threads?.posts || []);
  if (platform === 'x') {
    const thread = pack.outputs.x?.threadPosts || [];
    if (thread.length > 0 && !pack.outputs.x?.text) return formatThreadForCopy(thread);
    return pack.outputs.x?.text || '';
  }
  if (platform === 'instagram') return pack.outputs.instagram?.caption || '';
  return '';
}

function safeOpenExternal(url) {
  if (typeof window === 'undefined') return false;
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  return Boolean(win);
}

/**
 * Executes a platform share action and returns an honest status record.
 * NEVER labels composer_opened or copied as "published"!
 */
export async function executeShareAction({ platform, pack, settings = {}, activeTab = 'facebook' }) {
  const topic = pack?.brief?.topic || 'Draft MyViral';
  const link = sanitizeUrl(pack?.brief?.optionalLink) || null;
  const now = nowIso();

  if (platform === 'native') {
    const targetPlatform = ['facebook', 'threads', 'x', 'instagram'].includes(activeTab)
      ? activeTab
      : 'facebook';
    const text = getPlatformShareText(pack, targetPlatform);
    if (!text) return { ok: false, message: 'Output platform masih kosong.' };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const shareData = { title: topic, text };
        if (link) shareData.url = link;
        await navigator.share(shareData);
        return {
          ok: true,
          message: 'Share sheet dibuka. Semak sebelum terbitkan.',
          logEntry: {
            id: createStableId('shr'),
            platform: targetPlatform,
            topic,
            method: 'web_share_api',
            status: 'share_sheet_opened',
            createdAt: now,
          },
        };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { ok: false, message: 'Share dibatalkan.' };
        }
      }
    }
    const copied = await copyTextToClipboard(link ? `${text}\n\n${link}` : text);
    return {
      ok: copied.ok,
      message: copied.ok
        ? 'Peranti tidak menyokong share sheet. Teks sudah disalin untuk ditampal manual.'
        : copied.error,
      logEntry: copied.ok
        ? {
            id: createStableId('shr'),
            platform: targetPlatform,
            topic,
            method: 'copy_fallback',
            status: 'copied',
            createdAt: now,
          }
        : null,
    };
  }

  if (platform === 'threads') {
    const posts = (pack?.outputs?.threads?.posts || []).map((p) => String(p || '').trim()).filter(Boolean);
    if (posts.length === 0) return { ok: false, message: 'Output Threads masih kosong.' };
    const isMulti = posts.length > 1;
    const fullText = formatThreadForCopy(posts);
    const copied = await copyTextToClipboard(fullText);
    const intentUrl = buildThreadsIntentUrl({ text: posts[0], url: link });
    const opened = safeOpenExternal(intentUrl);

    const msg = isMulti
      ? opened
        ? 'Post pertama dibuka dalam composer Threads. Thread penuh sudah disalin — tampal sambungan secara manual.'
        : 'Popup disekat browser. Thread penuh sudah disalin — buka Threads dan tampal secara manual.'
      : opened
        ? 'Composer Threads dibuka dengan teks siap isi. Semak sebelum terbitkan.'
        : 'Popup disekat browser. Teks sudah disalin — buka Threads secara manual.';

    return {
      ok: opened || copied.ok,
      message: msg,
      intentUrl,
      logEntry: {
        id: createStableId('shr'),
        platform: 'threads',
        topic,
        method: isMulti ? 'threads_intent_plus_full_copy' : 'threads_intent',
        status: opened ? 'composer_opened' : 'copied',
        createdAt: now,
      },
    };
  }

  if (platform === 'x') {
    const single = String(pack?.outputs?.x?.text || '').trim();
    const thread = (pack?.outputs?.x?.threadPosts || []).map((p) => String(p || '').trim()).filter(Boolean);
    if (!single && thread.length === 0) return { ok: false, message: 'Output X masih kosong.' };
    const isThread = thread.length > 1 && !single;
    const firstPost = isThread ? thread[0] : single || thread[0];
    const toCopy = thread.length > 0 ? formatThreadForCopy(thread) : single;
    const copied = await copyTextToClipboard(toCopy);
    const intentUrl = buildXIntentUrl({ text: firstPost, url: link });
    const opened = safeOpenExternal(intentUrl);

    const msg = thread.length > 1
      ? opened
        ? 'Composer X dibuka dengan post pertama. Thread penuh turut disalin untuk sambungan manual.'
        : 'Popup disekat browser. Thread penuh sudah disalin.'
      : opened
        ? 'Composer X dibuka dengan teks siap isi. Semak sebelum terbitkan.'
        : 'Popup disekat browser. Teks sudah disalin.';

    return {
      ok: opened || copied.ok,
      message: msg,
      intentUrl,
      logEntry: {
        id: createStableId('shr'),
        platform: 'x',
        topic,
        method: thread.length > 1 ? 'x_intent_plus_full_copy' : 'x_intent',
        status: opened ? 'composer_opened' : 'copied',
        createdAt: now,
      },
    };
  }

  if (platform === 'facebook') {
    const text = String(pack?.outputs?.facebook?.text || '').trim();
    if (!text) return { ok: false, message: 'Output Facebook masih kosong.' };
    const withLink = link ? `${text}\n\n${link}` : text;
    const copied = await copyTextToClipboard(withLink);

    const dialogUrl = buildFacebookShareDialogUrl({
      appId: settings.facebookAppId,
      href: link,
      quote: text,
    });
    const targetUrl = dialogUrl || 'https://www.facebook.com/';
    const opened = safeOpenExternal(targetUrl);

    return {
      ok: copied.ok || opened,
      message: dialogUrl
        ? opened
          ? 'Facebook Share Dialog dibuka. Teks juga disalin sebagai sandaran.'
          : 'Popup disekat browser. Teks sudah disalin — tampal dalam Facebook.'
        : opened
          ? 'Teks Facebook sudah disalin. Facebook dibuka — tampal dalam composer dan terbitkan sendiri.'
          : 'Popup disekat browser. Teks Facebook sudah disalin.',
      intentUrl: targetUrl,
      logEntry: {
        id: createStableId('shr'),
        platform: 'facebook',
        topic,
        method: dialogUrl ? 'facebook_share_dialog' : 'copy_and_open',
        status: opened ? 'composer_opened' : 'copied',
        createdAt: now,
      },
    };
  }

  if (platform === 'instagram') {
    const caption = String(pack?.outputs?.instagram?.caption || '').trim();
    if (!caption) return { ok: false, message: 'Caption Instagram masih kosong.' };
    const copied = await copyTextToClipboard(caption);
    const targetUrl = 'https://www.instagram.com/';
    const opened = safeOpenExternal(targetUrl);

    return {
      ok: copied.ok || opened,
      message: opened
        ? 'Caption Instagram sudah disalin. Pilih media di Instagram dan tampal caption secara manual.'
        : 'Popup disekat browser. Caption Instagram sudah disalin.',
      intentUrl: targetUrl,
      logEntry: {
        id: createStableId('shr'),
        platform: 'instagram',
        topic,
        method: 'copy_and_open',
        status: opened ? 'composer_opened' : 'copied',
        createdAt: now,
      },
    };
  }

  return { ok: false, message: `Platform tidak dikenali: ${platform}` };
}
