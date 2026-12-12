# AGENTS.md — Kontrak Kerja Agen Koding untuk Eaves

Dokumen ini adalah aturan wajib bagi seluruh AI coding agent (Claude Code, Cursor, Windsurf, Codex, dll.) yang mengerjakan repositori **Eaves**.

---

## 1. Wajib Aktifkan Skill (`ponytail` & `karpathy`)

Sebelum merencanakan, menulis, atau merefaktor kode apa pun di repositori ini, agen **WAJIB** memuat dan mematuhi dua skill berikut:

1. **Skill `ponytail`**
   * Aktifkan dan terapkan seluruh konvensi, alur kerja, serta standar kualitas yang didefinisikan pada skill lokal `ponytail` milik pengguna di lingkungan kerja ini.
2. **Skill `karpathy` (Karpathy Coding Guidelines)**
   * **Think Before Coding:** Nyatakan asumsi secara eksplisit sebelum menulis kode. Jika ada ambiguitas pada proyeksi koordinat, satuan meter vs derajat, atau struktur GeoJSON, nyatakan dan klarifikasi—jangan menebak diam-diam.
   * **Simplicity First:** Tulis kode paling bersih dan minimal untuk menyelesaikan tugas aktif di `TASKS.md`. Dilarang melakukan *over-engineering* atau menambah abstraksi di luar `PRD.md`.
   * **Surgical Changes:** Sentuh hanya file dan fungsi yang relevan dengan tugas aktif. Jangan mengubah kode stabil yang tidak diminta.
   * **Goal-Driven Execution:** Ubah setiap tugas menjadi kriteria verifikasi objektif (`npx tsc --noEmit`, `npm run build`, uji matematis proyeksi bayangan, atau verifikasi rute A* pada preset). Jangan nyatakan selesai sebelum verifikasi dijalankan dan lulus.

---

## 2. Aturan Arsitektur Keras (Non-Negotiable)

1. **Dilarang Memakai LLM untuk Geometri, Bayangan, atau Routing:**
   * Perhitungan sudut matahari (`src/lib/solar/sunPosition.ts`), proyeksi poligon bayangan (`src/lib/solar/shadowProjector.ts`), sampling teduh (`src/lib/routing/shadeSampler.ts`), dan algoritma A* (`src/lib/routing/astarRouter.ts`) **wajib 100% deterministik** di TypeScript.
   * LLM hanya boleh dipanggil di `src/app/api/analyze-corridor/route.ts` untuk menerjemahkan data `HotspotSegment[]` yang sudah dihitung mesin menjadi `UrbanInterventionPlan` tervalidasi Zod.
2. **Transparansi Tinggi Gedung & Layer Kanopi:**
   * Setiap gedung wajib membawa properti `heightSource` (`osm_height`, `osm_levels`, atau `estimated_default`).
   * Jangan pernah mengabaikan layer vegetasi/kanopi pohon (`natural=tree`, `leisure=park`, `landuse=forest`) saat menghitung `shadeRatio`.
3. **Clamp Panjang Bayangan Saat Matahari Rendah:**
   * Saat `altitudeDeg < 5°`, `tan(altitudeRad)` mendekati nol dan panjang bayangan bisa meledak ke tak hingga. Wajib pasang *max shadow length clamp* (misal `Math.min(H / Math.tan(alt), H * 4)`) agar poligon tidak merusak performa atau menutupi seluruh peta.
4. **App-First, Zero-Login:**
   * Halaman utama (`/`) wajib langsung menampilkan `EavesMap` dan panel workspace tanpa login, tanpa database user, dan tanpa halaman marketing panjang.
5. **Preset Lokal Anti-Timeout:**
   * Pastikan 3 kawasan preset di `public/presets/` dapat berjalan 100% mulus meski Overpass API sedang lambat atau kena *rate-limit*.

---

## 3. Standar Desain & UI

* Patuhi penuh `DESIGN.md` dan gunakan variabel CSS dari `src/app/globals.css`.
* Gunakan kelas `.font-telemetry` untuk seluruh angka koordinat, derajat matahari, persentase teduh, durasi menit, dan latensi milidetik.
* Pastikan seluruh kontrol utama (Time Slider, Preset Selector, Layer Toggles) bisa dioperasikan lewat keyboard.

---

## 4. Alur Git & Gerbang Verifikasi

* **Branch Kerja:** Kerjakan semua fitur di `dev` atau `exp/<nama-eksperimen>`. **Dilarang push langsung ke `main`.**
* **Konvensi Commit (`<type>(<scope>): <summary>`):**
  * **Types:** `feat`, `fix`, `chore`, `refactor`, `perf`, `test`, `docs`, `style`, `build`
  * **Scopes:** `fe` (UI, components, map rendering), `be` (API routes, OSM/weather proxy, types, data), `geo` (solar, shadow and routing engine), `ai` (Urban Advisor, prompts, Zod schema), `ci` (CI/CD, Vercel), `qa` (tests, benchmark, verification), `deps` (dependencies), `docs` (documentation)
  * **Contoh:**
    * `feat(geo): add suncalc sun position wrapper`
    * `feat(ai): add urban advisor zod schema`
    * `test(qa): verify shadow direction at 09:00 and 16:00`
    * `ci(ci): add typecheck and build workflow`
    * `docs(docs): update architecture notes`
* **Verifikasi Wajib Sebelum Commit:**
  1. `npx tsc --noEmit` (0 error TypeScript).
  2. `npm run build` (build produksi Next.js sukses).
  3. Untuk perubahan di `solar/` atau `routing/`: verifikasi bahwa menggeser jam dari `08:00` ke `14:00` benar-benar mengubah arah poligon bayangan dan mengubah skor `shadeCoveragePct` pada minimal 1 rute preset.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
