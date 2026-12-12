# TASKS.md — Daftar Tugas Eksekusi Eaves (Terstruktur per Fase)

Gunakan file ini bersama `AGENTS.md`, `PRD.md`, dan `DESIGN.md`. Selesaikan satu tugas per sesi dan centang hanya setelah lulus verifikasi (`npx tsc --noEmit` + tes fungsional).

---

## Fase 0: Setup Repositori & Pondasi Proyek

- [x] Init proyek Next.js (App Router, TypeScript, Tailwind CSS) dan install dependensi inti: `maplibre-gl`, `@turf/turf`, `suncalc`, `@types/suncalc`, `zod`, `lucide-react`, `@google/genai`.
- [ ] Setup branch `dev` & `main`: `dev` sudah dibuat; push `dev` tertunda; `main` belum memiliki commit (akan ditentukan).
- [x] Salin kontrak tipe data lengkap ke `src/types/eaves.ts`.
- [x] Terapkan sistem desain dan CSS variables dari `DESIGN.md` ke `src/app/globals.css` dan `src/app/layout.tsx` (load font sans & mono).
- [x] Commit scaffold Fase 0 di `dev`:
  - `e3fcfeb` — `chore(fe): init next.js app router with typescript and tailwind`
  - `fb80747` — `chore(deps): add maplibre-gl, turf, suncalc, zod, lucide-react and genai`
  - `f8d06b4` — `style(fe): apply eaves design tokens, globals.css and font setup`
  - `e6c96dc` — `chore(be): add core eaves type contracts`

---

## Fase 1: Data OSM Preset & Mesin Geometri Bayangan (Deterministik)

*Branch: `exp/shadow-projection` (dari `dev`) -> squash merge ke `dev`*

- [ ] Buat `src/lib/osm/osmParser.ts`:
  - [ ] Ekstrak gedung dengan parsing `height`, `building:levels` (`levels * 3.5m`), dan fallback eksplisit `7.0m` (`estimated_default`).
  - [ ] Ekstrak layer vegetasi/kanopi (`natural=tree` dengan buffer radius 4m, `leisure=park`, `landuse=forest`).
  - [ ] Ekstrak jaringan jalan pejalan kaki (`footway`, `pedestrian`, `residential`, `path`, `living_street`) dan POI sekitar (halte, sekolah, taman).
  - [ ] Hitung metrik `dataConfidencePct`.
- [ ] Siapkan 3 file preset GeoJSON bersih di `public/presets/` (misal: `singapore-cbd.json`, `tokyo-shinjuku.json`, `manhattan-midtown.json`) agar demo instan tanpa risiko timeout Overpass.
- [ ] Buat `src/lib/solar/sunPosition.ts` menggunakan `suncalc` (mengembalikan `SolarPosition` lengkap + flag `isDaylight`).
- [ ] Buat `src/lib/solar/shadowProjector.ts`:
  - [ ] Hitung vektor offset bayangan dari `heightMeters`, `azimuthRad`, dan `altitudeRad` dengan *clamp* aman untuk sudut rendah.
  - [ ] Bangun poligon bayangan 2D per gedung (convex hull / extruded shadow footprint terhadap base footprint) menggunakan `@turf/turf`.
- [ ] **Verifikasi Fase 1:** Uji pada 1 preset di jam `09:00`, `12:00`, dan `16:00`; pastikan poligon bayangan valid, arahnya berlawanan dengan azimuth matahari, dan waktu hitung berada di bawah 150ms.

---

## Fase 2: Graf Jalan, Shade Sampler & Dual A* Router

*Branch: `exp/astar-shade-routing` (dari `dev`) -> squash merge ke `dev`*

- [ ] Buat `src/lib/routing/graphBuilder.ts` untuk mengubah jaringan jalan OSM menjadi graf *node-edge* dengan jarak Haversine akurat dan *snapping* titik koordinat user ke node terdekat.
- [ ] Buat `src/lib/routing/shadeSampler.ts`:
  - [ ] Pecah setiap edge menjadi titik sampel setiap 5 meter.
  - [ ] Cek keanggotaan titik di dalam poligon bayangan gedung maupun poligon kanopi pohon (optimalkan dengan *bounding box pre-check* agar tetap cepat di browser).
  - [ ] Kembalikan `shadeRatio`, `buildingShadeRatio`, dan `canopyShadeRatio` per edge.
- [ ] Buat `src/lib/routing/astarRouter.ts`:
  - [ ] Jalankan A* untuk `fastest` (bobot murni jarak).
  - [ ] Jalankan A* untuk `shadiest` (bobot `length * (1 + heatPenaltyWeight * (1 - shadeRatio))`).
  - [ ] Hitung `RouteComparison` lengkap (`ShadeMetrics`, `tradeoff`, `computeTimeMs`).
  - [ ] Ekstrak top 5 `HotspotSegment[]` paling terpapar matahari di sepanjang rute.
- [ ] **Verifikasi Fase 2:** Jalankan uji rute A -> B pada preset di jam `10:00` vs `15:00`; pastikan `shadiest` menghasilkan `shadeCoveragePct` lebih tinggi dari `fastest` dan waktu routing terukur jelas.

---

## Fase 3: API Proxy Live & AI Urban Intervention Advisor

*Branch: `dev`*

- [ ] Buat `src/app/api/weather/route.ts` untuk menarik suhu aktual, *apparent temperature*, UV Index, dan *cloud cover* dari Open-Meteo API (dengan fallback nilai default bersih jika offline).
- [ ] Buat `src/app/api/osm-area/route.ts` untuk mendukung *Live OSM Fetch* di luar 3 kawasan preset (radius dibatasi aman agar tidak timeout).
- [ ] Buat `src/lib/ai/interventionPrompt.ts` (system prompt ketat + Zod schema `UrbanInterventionPlan`).
- [ ] Buat `src/app/api/analyze-corridor/route.ts` yang menerima `HotspotSegment[]` + `WeatherContext` dan mengembalikan rekomendasi intervensi tata kota terstruktur.
- [ ] **Verifikasi Fase 3:** Tes endpoint `/api/analyze-corridor` dengan payload hotspot nyata; pastikan output lolos validasi Zod dan merujuk tepat ke `edgeId` serta nama jalan yang dikirim.

---

## Fase 4: Peta Interaktif MapLibre & Workspace UI

*Branch: `exp/maplibre-layers` (dari `dev`) -> squash merge ke `dev`*

- [ ] Bangun `TopNav.tsx` (Logo **Eaves**, 3 tab: `Map Workspace`, `Benchmark & Validation`, `Architecture`, indikator UV/suhu live, link GitHub).
- [ ] Bangun `EavesMap.tsx` dengan MapLibre GL JS sesuai urutan layer di `DESIGN.md`:
  - [ ] Layer kanopi pohon/taman, layer poligon bayangan gedung (reaktif terhadap jam), ekstrusi gedung 2.5D, garis `Fastest Route` (putus-putus oranye), garis `Shadiest Route` (solid hijau), dan highlight `Hotspots` (merah).
  - [ ] Interaksi klik peta untuk memindahkan titik Awal (A) dan Tujuan (B).
- [ ] Bangun `TimeSliderDock.tsx` (slider `06:00`–`18:00`, tombol Play/Pause timelapse, tampilan telemetry sudut matahari `AZ / ALT`, pintasan keyboard `Space` dan panah kiri/kanan).
- [ ] Bangun `ControlPanel.tsx` (3 tombol 1-Click Preset Kawasan, slider *Heat Avoidance Weight*, toggle layer).
- [ ] Bangun `ComparisonPanel.tsx` (kartu perbandingan `Fastest` vs `Shadiest`, badge `Data Confidence %`, daftar hotspot, tombol **`Generate Urban Shade Plan`** beserta hasil kartu rekomendasi AI).
- [ ] **Verifikasi Fase 4:** Geser Time Slider secara live; pastikan bayangan berputar mulus, rute melompat otomatis saat koridor teduh berubah, dan tidak ada error konsol.

---

## Fase 5: Tab Benchmark, Architecture, & Rilis Produksi

*Branch: `dev` -> `main` (Tag `v1.0.0`)*

- [ ] Jalankan pengukuran nyata pada 3 kawasan preset di 3 jam berbeda (total 9 skenario uji, termasuk minimal 1 kasus jujur di mana *shade gain* = 0% atau rute identik) lalu simpan hasilnya di `src/data/benchmarkData.ts`.
- [ ] Bangun `BenchmarkView.tsx` (tabel metrik latensi proyeksi, latensi A*, *shade gain*, *data confidence*, dan tombol **`Load Scenario on Map`** di tiap baris).
- [ ] Bangun `ArchitectureView.tsx` (diagram pemisahan Mesin Geometri Deterministik vs AI Advisor, rumus proyeksi bayangan, dan batasan jujur terkait kelengkapan tag tinggi OSM).
- [ ] Uji seluruh aplikasi di jendela *Incognito* (tanpa login, tes semua preset, tes AI Advisor, tes keyboard navigation).
- [ ] Merge `dev` ke `main`, deploy ke Vercel Production, dan buat tag `v1.0.0`.
- [ ] Lengkapi `README.md` (arsitektur, cara jalankan lokal, tabel benchmark, dan sumber data OSM/Open-Meteo).
