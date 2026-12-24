# MyViral v2.0.0

**Signal social jadi content asal.**

MyViral ialah aplikasi web PWA untuk penulis content social media Malaysia. Ia membantu menukar signal perbincangan daripada social media menjadi content asal yang sesuai untuk **Facebook**, **Threads**, **X** dan **Instagram** — disokong oleh AI content buddy bernama **Vira**.

> **Status jujur v2.0.0:**
> - **Siap & berfungsi penuh secara lokal:** UI mobile-first + dark mode, tab VIRAL (Data contoh + Import manual), Content Engine v2 dengan `local_fallback`, semakan risiko fakta & kualiti, sejarah versi, Distribution Engine (`composer_opened`, `copied`, `share_sheet_opened`), Library IndexedDB dengan migrasi v1→v2, Export/Import JSON dengan preview & pengesanan pendua, Vira (arahan tempatan + toggle konteks + fallback), PWA & Service Worker.
> - **Sedia untuk deploy (belum live sehingga dikonfigurasi):** Cloudflare Worker (`worker.js`), sambungan provider AI live (Gemini/OpenAI/OpenRouter/DeepSeek/Ollama/Custom) & mod BYOK.
> - **Belum live (menunggu akses API rasmi):** Connector keyword search live untuk Facebook, Threads, X dan Instagram kekal berstatus `not_connected` sehingga credential & permission API rasmi dipasang di Worker.

---

## Struktur projek

```text
myviral/
  index.html               # App shell (mobile-first, 4 tab + panel Vira + modal)
  styles.css               # Design system Light & Dark mode
  manifest.webmanifest     # Manifest PWA
  sw.js                    # Service worker (cache app shell statik sahaja)
  icon-192.png
  icon-512.png
  icon-maskable-512.png
  apple-touch-icon.png
  worker.js                # Cloudflare Worker API v2.0
  wrangler.toml.example    # Contoh konfigurasi deploy Worker
  .env.example             # Senarai nama environment variable & secret (tanpa nilai)
  package.json
  js/
    schema.js              # Schema kanonik v2, validasi, sanitasi & helper
    storage.js             # IndexedDB + localStorage, migrasi v1→v2, export/import
    viral-engine.js        # Connector registry, dedupe, clustering, skor VIRAL v2, sample data
    content-engine.js      # Generator local_fallback, audit fakta, semakan kualiti, versi
    distribution.js        # Web intent (URLSearchParams), copy-and-open, Web Share API, share log
    ai-client.js           # Client Worker & BYOK, retry/backoff, idempotency, prompt boundary
    vira.js                # Pengawal Vira, arahan tempatan, context pack & fallback
    app.js                 # Pengawal utama UI & autosave
  tests/
    run-tests.mjs          # Ujian automatik statik, unit, schema, migrasi, keselamatan & Worker
```

---

## Cara jalankan secara tempatan

Tiada build step diperlukan.

```bash
# Menggunakan Node/npm script
npm run serve

# Atau terus dengan Python
python3 -m http.server 8787
```

Buka `http://localhost:8787` dalam browser.

Untuk menjalankan ujian automatik:

```bash
npm test
```

---

## Deploy Frontend (GitHub Pages)

1. Push folder projek (atau isi `myviral/`) ke repo GitHub.
2. Pergi ke **Settings → Pages**.
3. Pilih branch dan folder root (`/`).
4. Simpan dan tunggu URL `https://<username>.github.io/<repo>/` aktif.

---

## Deploy Backend (Cloudflare Worker)

1. Salin `wrangler.toml.example` kepada `wrangler.toml`.
2. Kemas kini `ALLOWED_ORIGINS` supaya mengandungi domain GitHub Pages anda.
3. Tetapkan secrets menggunakan Wrangler CLI (jangan tulis nilai secret dalam kod atau Git):

```bash
wrangler secret put APP_ACCESS_CODE
wrangler secret put GEMINI_API_KEY
# Pilihan provider lain:
# wrangler secret put OPENAI_API_KEY
# wrangler secret put OPENROUTER_API_KEY
# wrangler secret put DEEPSEEK_API_KEY
# wrangler secret put OLLAMA_API_KEY
```

4. Deploy Worker:

```bash
wrangler deploy
```

5. Masukkan URL Worker dalam tab **Tetapan** di MyViral, pilih mod **Worker MyViral** atau **BYOK melalui Worker**, dan tekan **Semak Worker**.

### Nota Rate Limiting Production
Untuk rate limiting yang konsisten merentas instance Cloudflare Worker, aktifkan Cloudflare Rate Limiting binding (`RATE_LIMITER`) dalam `wrangler.toml` atau gunakan Durable Objects. `worker.js` sudah menyediakan hook `env.RATE_LIMITER.limit(...)`.

---

## Environment Variables & Secrets (Nama sahaja)

Rujuk [.env.example](./.env.example). Jangan masukkan nilai secret sebenar dalam repositori, ZIP atau frontend.

- `ALLOWED_ORIGINS`
- `APP_ACCESS_CODE`
- `DEFAULT_AI_PROVIDER`
- `DEFAULT_AI_MODEL`
- `GEMINI_API_KEY`
- `OPENAI_API_KEY`
- `OPENROUTER_API_KEY`
- `DEEPSEEK_API_KEY`
- `OLLAMA_API_KEY`
- `CUSTOM_AI_BASE_URL`
- `CUSTOM_AI_API_KEY`
- `THREADS_ACCESS_TOKEN`
- `X_BEARER_TOKEN`
- `INSTAGRAM_ACCESS_TOKEN`
- `FACEBOOK_ACCESS_TOKEN`
- `MAX_PAYLOAD_BYTES`
- `RATE_LIMIT_PER_MIN`
- `AI_TIMEOUT_MS`

---

## Had semasa yang perlu diketahui

- Data Library, signal simpanan, import manual, sejarah chat Vira dan rekod share disimpan dalam **IndexedDB browser peranti ini sahaja** (tiada sync awan). Export backup JSON secara berkala.
- **localStorage bukan encrypted vault.** Simpan API key BYOK dalam browser hanya jika anda setuju dengan risiko tersebut; laluan paling selamat ialah **BYOK melalui Worker** tanpa menyimpan key dalam browser.
- Tindakan **Share Threads / X / Facebook / Instagram** membuka composer atau menyalin teks — MyViral **tidak** menanda post sebagai `published` secara palsu.
- Connector API social rasmi belum disambung; semua signal awal dilabel jelas sebagai **Data contoh**.
