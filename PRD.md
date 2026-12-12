# PRD: Eaves — Solar-Shadow Pedestrian Routing & Urban Heat Intervention Engine

**Nama Produk:** Eaves  
**Domain:** Smart Infrastructure (Smart Cities & Sustainable Communities)  
**Model Arsitektur:** Model A — Mesin Geometri & Routing Deterministik + AI Urban Advisor  

---

## 1. Ringkasan Produk & Akar Masalah

* **One-Liner:** Peta navigasi pejalan kaki berbasis proyeksi bayangan matahari real-time yang membandingkan rute tercepat vs rute paling teduh, sekaligus memetakan titik prioritas peneduh kota secara objektif.
* **Masalah Nyata:** Efek *Urban Heat Island* (UHI) membuat berjalan kaki di kota menjadi berisiko bagi lansia, pejalan kaki harian, dan pekerja lapangan. Aplikasi navigasi standar (Google Maps, Apple Maps) hanya mengoptimalkan jarak atau waktu tempuh tanpa memperhitungkan paparan radiasi matahari langsung, bayangan gedung, maupun kanopi pohon. Di sisi lain, perencana kota kekurangan data tingkat segmen trotoar untuk menentukan titik paling kritis bagi penanaman pohon atau pembangunan kanopi halte.
* **Dampak Dua Arah:**
  1. **Untuk Warga (Pejalan Kaki):** Mendapatkan rute berjalan kaki yang paling teduh secara matematis pada jam tertentu, lengkap dengan perbandingan *Shade Coverage (%)* dan *Time-vs-Shade Tradeoff*.
  2. **Untuk Perencana Kota:** Agregasi segmen jalan dengan skor paparan panas tertinggi otomatis menghasilkan peta prioritas intervensi infrastruktur hijau (pohon peneduh, kanopi, atau *cool pavement*).

---

## 2. Batas Keras Arsitektur (Deterministic vs AI)

Prinsip utama **Eaves** adalah **nol halusinasi pada geometri dan routing**:

| Komponen | Pelaksana | Tanggung Jawab |
| :--- | :--- | :--- |
| **Solar Geometry Engine** | **100% Deterministik** (TypeScript + `suncalc`) | Menghitung *azimuth* dan *elevation* matahari berdasarkan koordinat `(lat, lng)` dan timestamp. |
| **Shadow Projection Engine** | **100% Deterministik** (TypeScript + `@turf/turf`) | Memproyeksikan poligon bayangan 2D setiap gedung dan kanopi pohon/taman ke permukaan jalan. |
| **Weighted Routing Engine** | **100% Deterministik** (TypeScript A* / Dijkstra) | Menghitung *Fastest Route* vs *Shadiest Route* di atas graf trotoar OSM nyata berdasarkan bobot paparan matahari. |
| **Data Transparency Scorer** | **100% Deterministik** (TypeScript) | Menghitung persentase gedung yang memiliki tag tinggi asli (`height`/`building:levels`) vs estimasi fallback. |
| **Urban Intervention Advisor** | **LLM (Structured JSON + Zod)** | **Hanya** membaca segmen jalan dengan paparan panas tertinggi hasil mesin geometri (beserta konteks fasilitas sekitar seperti halte/sekolah) untuk menyusun rekomendasi prioritas intervensi tata kota. **Dilarang menghitung rute, jarak, atau bayangan.** |

---

## 3. Alur Data & Spesifikasi Mesin Deterministik

```text
[1. Input: Lokasi Kota / 3 Preset Kawasan + Titik A -> B + Time Slider (06:00–18:00)]
                 |
                 v
[2. Data Fetcher Layer (Cached + Live Fallback)]
    ├── OpenStreetMap (Overpass API): Footways, Buildings (height/levels), Trees/Parks, POIs
    └── Open-Meteo API: Suhu aktual (°C), Apparent Temperature, UV Index, Cloud Cover (%)
                 |
                 v
[3. Solar & Shadow Compiler (src/lib/solar/)]
    - Hitung Sun Azimuth (α) & Altitude (β) via suncalc
    - Panjang bayangan: L = H / tan(β)  (dibatasi max clamp saat β sangat rendah)
    - Proyeksi poligon gedung + poligon kanopi pohon/taman -> Union Shadow Layer
                 |
                 v
[4. Edge Shade Sampler & Weighted Graph Builder (src/lib/routing/)]
    - Pecah setiap segmen jalan (edge) menjadi titik sampel per 5 meter
    - Cek titik di dalam Shadow Polygon atau Tree Canopy -> hitung shadeRatio (0.0 – 1.0)
    - Bobot Edge:
        cost_fastest = length_m
        cost_shadiest = length_m * (1 + heatPenaltyWeight * (1 - shadeRatio))
                 |
                 v
[5. Dual A* Pathfinding + Metrics Comparator]
    - Output: Fastest GeoJSON vs Shadiest GeoJSON
    - Metrik: Shade Coverage (%), Solar Exposure Index, Delta Waktu (menit), Data Confidence (%)
                 |
                 v
[6. AI Urban Intervention Advisor (/api/analyze-corridor)]
    - Input: Top 5 segmen terpanas (koordinat, panjang, shadeRatio, UV, POI terdekat)
    - Output: Rekomendasi intervensi terstruktur (Tipe: Tree Canopy / Transit Shelter / Pergola)
```

### Penanganan Celah Teknis (Wajib Ada di Sistem)
1. **Transparansi Tinggi Gedung (Fallback Jujur):** Jika poligon gedung di OSM tidak memiliki tag `height` maupun `building:levels`, sistem memakai tinggi fallback eksplisit (misal `7.0m` / ~2 lantai) dan menandai gedung tersebut dengan properti `heightSource: 'estimated'`. HUD menampilkan metrik **Data Confidence** (misal: `78% Verified Building Heights`).
2. **Layer Vegetasi & Kanopi Pohon:** Selain bayangan gedung, mesin wajib menarik tag OSM `natural=tree`, `landuse=forest`, `leisure=park`, dan `natural=wood` sebagai zona teduh (*canopy buffer*) agar kawasan permukiman rendah tetap akurat.
3. **Resilience terhadap Overpass API Timeout:** Sediakan **3 Kawasan Preset** dengan snapshot GeoJSON lokal yang sudah di-cache di `public/presets/` (misal: *Singapore CBD / Marina*, *Tokyo Shinjuku*, *Manhattan Midtown*) agar demo dan pengujian berjalan dalam milidetik tanpa risiko *rate-limit*, sembari tetap menyediakan mode *Live OSM Fetch* untuk koordinat bebas.

---

## 4. Skema Data Inti (`src/types/eaves.ts`)

```typescript
export interface SolarPosition {
  altitudeRad: number;
  azimuthRad: number;
  altitudeDeg: number;
  azimuthDeg: number;
  isDaylight: boolean;
}

export interface WeatherContext {
  temperatureC: number;
  apparentTempC: number;
  uvIndex: number;
  cloudCoverPct: number;
  timestampIso: string;
}

export interface BuildingFeature {
  id: string;
  footprint: GeoJSON.Polygon;
  heightMeters: number;
  heightSource: 'osm_height' | 'osm_levels' | 'estimated_default';
}

export interface ShadeMetrics {
  distanceMeters: number;
  estimatedWalkMinutes: number;
  shadeCoveragePct: number;       // 0 - 100
  buildingShadePct: number;
  canopyShadePct: number;
  solarExposureScore: number;     // Indeks paparan (0 = teduh penuh, 100 = terpanggang penuh)
}

export interface RouteComparison {
  fastest: {
    geometry: GeoJSON.LineString;
    metrics: ShadeMetrics;
  };
  shadiest: {
    geometry: GeoJSON.LineString;
    metrics: ShadeMetrics;
  };
  tradeoff: {
    extraMinutes: number;
    shadeGainPct: number;
    exposureReductionPct: number;
  };
  hotspots: HotspotSegment[];     // Top segmen paling terpapar matahari di rute
  computeTimeMs: number;
  dataConfidencePct: number;      // % gedung dengan tinggi terverifikasi OSM
}

export interface HotspotSegment {
  edgeId: string;
  streetName: string;
  coordinates: [number, number][];
  lengthMeters: number;
  shadeRatio: number;
  nearbyPois: string[];           // Misal: ["Bus Stop", "Primary School"]
}

export interface UrbanInterventionPlan {
  summary: string;
  interventions: Array<{
    targetStreet: string;
    edgeId: string;
    recommendedType: 'street_trees' | 'transit_canopy' | 'shade_pergola' | 'cool_pavement';
    rationale: string;
    priorityScore: 'HIGH' | 'MEDIUM';
  }>;
}
```

---

## 5. Tata Letak Aplikasi (App-First, Zero-Login)

URL utama (`/`) langsung membuka peta interaktif penuh tanpa halaman login atau landing page marketing yang panjang.

* **Top Bar (48px):** Logo **Eaves** | 3 Tab (`Map Workspace`, `Benchmark & Validation`, `Architecture`) | Pemilih Kawasan Preset + Indikator Cuaca/UV Live + Link GitHub.
* **Map Workspace (Full-Bleed Interactive Map + Floating Panels):**
  * **Panel Kiri (Control & Routing, ~300px):** Pilih 1-Click Preset Kawasan, pilih titik Awal/Tujuan (klik peta atau pilih skenario rute bawaan), slider **Heat Avoidance Weight** (Seimbang vs Maksimal Teduh), dan toggle layer (*Building Shadows*, *Tree Canopy*, *Heat Hotspots*).
  * **Bottom Floating Dock (Time Slider — Momen Wow Utama):** Slider waktu interaktif `06:00` – `18:00` dengan tombol *Play/Pause Timelapse*. Menggeser slider langsung memutar bayangan seluruh gedung secara *real-time* dan menghitung ulang garis rute di depan mata.
  * **Panel Kanan (Comparison & Urban Advisor, ~340px):** Kartu perbandingan langsung **Fastest vs Shadiest** (persentase teduh, selisih menit, *Solar Exposure Score*), badge **Data Confidence**, daftar *Hotspot* jalan paling panas, dan tombol **`Generate Urban Shade Plan`** (memanggil AI Advisor).
* **Tab Benchmark & Validation:** Tabel performa pada 3 kawasan kota berbeda di 3 jam berbeda (09:00, 12:30, 16:00) menampilkan waktu proyeksi bayangan (ms), waktu routing A* (ms), persentase *shade gain*, *data confidence*, serta 1 kasus jujur di mana rute teduh dan rute tercepat identik (misal saat matahari tepat di zenit atau jalan tidak punya alternatif koridor).

---

## 6. Tech Stack & Struktur Folder

* **Framework:** Next.js (App Router) + React + TypeScript
* **Styling:** Tailwind CSS + Lucide Icons
* **Map & Geometry:** MapLibre GL JS (`maplibre-gl`) + `@turf/turf` + `suncalc`
* **AI & Schema:** Gemini API (Structured JSON Output) + `zod`
* **Data Sources:** OpenStreetMap (Overpass API) + Open-Meteo API
* **Deploy:** Vercel (`main` -> Production, `dev` -> Preview)

```text
Eaves/
├── public/
│   └── presets/                 # Snapshot GeoJSON OSM untuk 3 kota (zero-timeout demo)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── osm-area/route.ts         # Proxy & normalizer Overpass API
│   │   │   ├── weather/route.ts          # Proxy Open-Meteo (UV, temp, cloud)
│   │   │   └── analyze-corridor/route.ts # AI Urban Intervention Advisor (Zod)
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx             # App-First Map Workspace
│   ├── components/
│   │   ├── layout/TopNav.tsx
│   │   ├── map/
│   │   │   ├── EavesMap.tsx              # MapLibre GL Canvas + Shadow & Route Layers
│   │   │   ├── TimeSliderDock.tsx        # Slider 06:00-18:00 + Timelapse
│   │   │   ├── ControlPanel.tsx          # Preset, Route A/B, Layer Toggles
│   │   │   └── ComparisonPanel.tsx       # Metrics, Data Confidence, AI Advisor
│   │   ├── benchmark/BenchmarkView.tsx
│   │   └── architecture/ArchitectureView.tsx
│   ├── lib/
│   │   ├── solar/
│   │   │   ├── sunPosition.ts            # Wrapper deterministik suncalc
│   │   │   └── shadowProjector.ts        # Proyeksi poligon bayangan 2D (Turf)
│   │   ├── routing/
│   │   │   ├── graphBuilder.ts           # Konversi OSM footways -> Adjacency Graph
│   │   │   ├── shadeSampler.ts           # Sampling titik 5m terhadap bayangan & kanopi
│   │   │   └── astarRouter.ts            # Dual A* (Fastest vs Shadiest) + Hotspot Detector
│   │   ├── osm/
│   │   │   └── osmParser.ts              # Parse height/levels + fallback + canopy extractor
│   │   └── ai/
│   │       └── interventionPrompt.ts     # Prompt ketat + Zod schema Urban Advisor
│   ├── data/benchmarkData.ts
│   └── types/eaves.ts
├── AGENTS.md
├── DESIGN.md
├── PRD.md
└── TASKS.md
```

---

## 7. Strategi Git & Branching (3-Layer Lean Solo Git)

1. **`main` (Production):** Terhubung ke Vercel Production. Dilarang *push* langsung kode mentah ke `main`. Hanya terima *merge* dari `dev` setelah lolos `npx tsc --noEmit`, `npm run build`, dan uji visual peta.
2. **`dev` (Integration / Staging):** Branch kerja harian. Mendapat Vercel Preview URL otomatis.
3. **`exp/<nama-eksperimen>` (Branch Eksperimen):** Buat dari `dev` khusus untuk modul teknis berisiko:
   * `exp/shadow-projection` (uji akurasi & kecepatan proyeksi bayangan poligon di Turf.js)
   * `exp/astar-shade-routing` (uji performa graf jalan OSM & bobot A* di browser)
   * `exp/maplibre-layers` (uji rendering 3D extrusion gedung + poligon bayangan + animasi slider)
   * Jika sukses, *squash merge* ke `dev`.

### Konvensi Commit
Gunakan **Conventional Commits** dengan format `<type>(<scope>): <summary>`:

* **Types:** `feat`, `fix`, `chore`, `refactor`, `perf`, `test`, `docs`, `style`, `build`
* **Scopes:**
  * `fe` (UI, components, map rendering)
  * `be` (API routes, OSM/weather proxy, types, data)
  * `geo` (solar, shadow and routing engine)
  * `ai` (Urban Advisor, prompts, Zod schema)
  * `ci` (CI/CD, Vercel)
  * `qa` (tests, benchmark, verification)
  * `deps` (dependencies)
  * `docs` (documentation)
* **Contoh:**
  * `feat(geo): add suncalc sun position wrapper`
  * `feat(ai): add urban advisor zod schema`
  * `test(qa): verify shadow direction at 09:00 and 16:00`
  * `ci(ci): add typecheck and build workflow`
  * `docs(docs): update architecture notes`

```bash
git checkout -b dev
git push -u origin dev
```
