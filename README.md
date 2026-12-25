# MyViral v2.2.0

## AI Agents
- **Research Agent**: `POST /viral/research` pada Cloudflare Worker. Mengambil artikel awam daripada GDELT untuk keyword Malaysia, kemudian AI menganalisis tema, sentimen dan content angles.
- **Writing Agent**: `POST /content/generate` kekal untuk penjanaan content pack.
- **Vira**: `POST /ai/chat` kekal sebagai AI content buddy.
- Research Agent fasa pertama mengukur liputan berita sahaja. Ia tidak mengakses semua post sosial atau metrik likes/views/shares. Data sosial memerlukan sumber/API yang benar-benar boleh dicapai.

Deploy `worker.js` ke Cloudflare Worker sedia ada dan deploy fail frontend ke GitHub Pages seperti aliran kerja projek semasa. Pastikan URL Worker dan access code yang sama dikekalkan dalam Tetapan MyViral.

# MyViral v2.1.1

**Signal social jadi content asal.**

MyViral ialah aplikasi web PWA untuk penulis content social media Malaysia. Ia membantu menukar signal perbincangan daripada social media menjadi content asal yang sesuai untuk **Facebook**, **Threads**, **X** dan **Instagram** — disokong oleh AI content buddy bernama **Vira**.

> **Status jujur v2.0.0:**
> - **Siap & berfungsi penuh secara lokal:** UI mobile-first + dark mode, tab VIRAL (Data contoh + Import manual), Content Engine v2 dengan `local_fallback`, semakan risiko fakta & kualiti, sejarah versi, Distribution Engine (`composer_opened`, `copied`, `share_sheet_opened`), Library IndexedDB dengan migrasi v1→v2, Export/Import JSON dengan preview & pengesanan pendua, Vira (arahan tempatan + toggle konteks + fallback), PWA & Service Worker.
> - **Sedia untuk deploy (belum live sehingga dikonfigurasi):** Cloudflare Worker (`worker.js`), sambungan provider AI live (Gemini/OpenAI/OpenRouter/DeepSeek/Ollama/Custom) & mod BYOK.
> - **Belum live (menunggu akses API rasmi):** Connector keyword search live untuk Facebook, Threads, X dan Instagram kekal berstatus `not_connected` sehingga credential & permission API rasmi dipasang di Worker.

---

## MyViral v2.1.1 — Hybrid Signal + Content

Seni bina v2.1.1 memisahkan pengesanan signal daripada penjanaan kandungan:

- **Viral Search Engine (browser-only):** alat discovery untuk mencari keyword/hashtag pada Google News, Google Trends, YouTube, Reddit, Threads, X dan TikTok. Ia hanya membuka halaman carian sumber asal; ia tidak memanggil Cloudflare Worker, tidak menulis kandungan dan tidak mendakwa telah mengumpul engagement secara automatik.
- **Signal workflow:** pengguna menilai hasil pada sumber asal, kemudian boleh memasukkan post atau maklumat relevan melalui Import manual. Signal yang dipilih boleh dihantar ke Content Engine melalui tindakan yang memang tersedia dalam aplikasi.
- **Content Engine + Vira Content Buddy:** kekal menggunakan Cloudflare Worker untuk AI live. Mod `worker` dan `byok_worker` dikekalkan, begitu juga mod `byok_direct` dan `local`. URL Worker, access code, provider dan tetapan AI tidak ditukar secara automatik.
- **Worker `/viral/search`:** tidak digunakan oleh Viral Search Engine browser-only. Endpoint Worker sedia ada dikekalkan dalam `worker.js` untuk keserasian, tetapi bukan sebahagian daripada carian signal Lite.
- **Storage:** Library dan data aplikasi kekal di IndexedDB peranti. Buat backup JSON secara berkala.

### Cara guna Viral Search
1. Buka tab **VIRAL**.
2. Masukkan kata kunci atau hashtag dalam **Viral Search Engine**.
3. Pilih jenis carian dan sumber.
4. Tekan **Buka carian** dan semak hasil di laman sumber asal.
5. Import secara manual post atau maklumat yang mahu dijadikan signal. Search Engine tidak mengisi signal atau engagement secara automatik.

### Setup AI penulisan dan Vira
1. Buka **Tetapan**.
2. Pilih mod Worker yang telah digunakan (`Worker MyViral` atau `BYOK melalui Worker`).
3. Pastikan URL Cloudflare Worker dan kod akses (jika digunakan) kekal betul.
4. Pilih provider/model AI dan uji sambungan.
5. Jana content pack atau gunakan Vira Content Buddy. Kedua-duanya kekal melalui Worker dalam mod Worker.

**Nota:** Viral Search browser-only tidak menghapuskan atau menggantikan Worker. Worker masih diperlukan untuk AI live bagi penulisan dan Vira apabila mod Worker dipilih.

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
  worker.js                # Cloudflare Worker untuk Content Engine dan Vira AI
  wrangler.toml.example    # Contoh konfigurasi deploy Worker
  .env.example             # Senarai nama environment variable & secret (tanpa nilai)
  package.json
  js/
    schema.js              # Schema kanonik v2, validasi, sanitasi & helper
    storage.js             # IndexedDB + localStorage, migrasi v1→v2, export/import
    viral-engine.js        # Dedupe, clustering, skor VIRAL v2, sample data
    viral-search.js        # Pautan carian signal awam browser-native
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

## Arkib: Deploy Worker lama (tidak diperlukan untuk Lite)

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
