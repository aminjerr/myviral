# Changelog — MyViral

## 2.0.0 — 24 Disember 2026

Rilis awal MyViral mengikut Master Product & Engineering Prompt v2.0:

### Ditambah
- **Seni bina tiga enjin bebas:** `viral-engine.js`, `content-engine.js` dan `distribution.js`, serta lapisan bantuan `vira.js`.
- **Schema kanonik v2 (`schema.js`):** Model signal, claim/bukti, dan content pack yang seragam dari UI hingga Library, export/import dan Worker.
- **Provenance & ketelusan:** Enum `live`, `imported`, `sample`, `generated`, `cached` dengan paparan masa `fetchedAt` dan penandaan jelas `Data contoh` / `Import manual`.
- **VIRAL Engine (`viral-engine.js`):**
  - Registry connector adapter jujur (`not_connected` / `permission_required`) bersama capability, had & pautan dokumentasi rasmi.
  - Deduplication (`providerRecordId` → canonical URL tanpa tracking params → fingerprint teks >= 32 aksara) dan clustering berasaskan similarity + time window (hashtag sahaja tidak menggabung post).
  - Formula Skor VIRAL v2 dengan coverage check `< 0.60 → insufficient_data`, status `single_post`, penalti risiko/tepu/umur dan keyakinan (confidence).
  - Import signal manual dengan pengesanan corak prompt injection.
- **Content Engine (`content-engine.js`):**
  - Generator `local_fallback` jujur yang menghasilkan 5 hook + output unik untuk Facebook, Threads (`posts[]`), X (`text` + `threadPosts[]`) dan Instagram (`caption`, `carouselSlides`, `reelScript`, `onScreenText`, `hashtags`).
  - Audit risiko fakta, semakan kualiti automatik, sejarah versi dan perlindungan sebelum menimpa suntingan pengguna.
- **Distribution Engine (`distribution.js`):**
  - Threads & X web intent menggunakan `URLSearchParams`.
  - Facebook copy-and-open (+ pilihan Facebook Share Dialog jika App ID & link diberi).
  - Instagram copy-and-open dan Web Share API share sheet.
  - Rekod share tepat (`composer_opened`, `copied`, `share_sheet_opened`).
- **Storage & Migrasi (`storage.js`):**
  - IndexedDB untuk Library, signals, chat Vira, share log & backup snapshot.
  - `localStorage` untuk tetapan kecil, tema & autosave brief sahaja.
  - Migrasi deterministik v1 → v2 dengan backup automatik dan pengekalan data asal jika gagal.
  - Export JSON (tanpa API key) & Import JSON dengan pratonton, pengesanan pendua serta pilihan merge/replace.
- **Vira AI Content Buddy (`vira.js`):**
  - Butang terapung di semua tab; bottom sheet di telefon, floating panel di desktop.
  - Arahan tempatan deterministik tanpa memanggil AI.
  - Toggle `Konteks app` yang benar-benar mengawal penghantaran konteks.
  - Butang cepat, tindakan pada jawapan (`Salin`, `Masuk brief`, `Jadi topik`, `Guna draft semasa`) dan fallback tempatan yang jujur.
- **Cloudflare Worker (`worker.js`):**
  - Endpoint `/health`, `/ai/chat`, `/content/generate` (validasi JSON + 1x repair), `/content/audit`, `/viral/search`, `/viral/analyze`, `/providers/test`.
  - Guard CORS, kod akses, payload limit, timeout, SSRF check untuk base URL tersuai, dan hook `RATE_LIMITER`.
- **PWA & Reka bentuk:**
  - `manifest.webmanifest`, `sw.js` berversi (app shell sahaja), ikon `192px`, `512px`, maskable & Apple Touch Icon.
  - Reka bentuk mobile-first (360px–430px) & desktop dua lajur dengan Light/Dark mode berkonras tinggi.
- **Ujian automatik (`tests/run-tests.mjs`):**
  - Semakan sintaks, duplikasi HTML ID, pengimbas secret, unit tests enjin, keselamatan, migrasi dan kontrak Worker.
