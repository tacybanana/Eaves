# DESIGN.md — Sistem Desain & Spesifikasi `globals.css` untuk Eaves

## 1. Filosofi Visual: Architectural Cartography & Solar Telemetry

**Eaves** adalah instrumen spasial dan tata kota, bukan chatbot. Desainnya wajib membuang estetika "AI SaaS generik" (gradien ungu/biru neon, kartu kaca buram berlebihan, animasi hiasan).

### Referensi Desain Utama
1. **Swiss Cartography & Architectural Sun-Path Diagrams:** Garis presisi `1px solid`, latar netral terang/gelap yang tidak menyaingi warna peta, serta tipografi tabular monospace untuk seluruh angka sudut matahari, derajat, persen teduh, dan jarak.
2. **Felt.com & Mapbox Studio (Floating Map UI):** Peta mengisi 100% viewport (`100vw × calc(100vh - 48px)`). Panel kontrol dan kartu perbandingan mengambang rapi di sisi kiri, kanan, dan bawah dengan *border* tajam serta bayangan halus agar peta tetap menjadi bintang utama.
3. **Braun / Dieter Rams Functional Color Coding:** Warna hanya digunakan untuk membawa informasi fisik:
   * **Solar Amber / Heat (`#D97706` / `#EA580C`):** Paparan matahari langsung, rute tercepat yang panas, dan titik *hotspot*.
   * **Deep Umbra / Shade (`#1E293B` dengan opacity `0.45` di peta):** Poligon bayangan gedung yang diproyeksikan secara matematis.
   * **Canopy Emerald (`#059669` / `#10B981`):** Rute paling teduh (*Shadiest Route*) dan layer kanopi pohon/taman.
   * **Blueprint Slate (`#0F172A` / `#F8FAFC`):** Struktur UI, garis pemisah, dan tipografi kontras tinggi (WCAG AAA).

---

## 2. Tipografi & Aksesibilitas

* **UI Sans:** `Inter` atau `Geist Sans` (bersih, mudah dibaca di kepadatan informasi tinggi).
* **Telemetry Mono:** `JetBrains Mono` atau `Geist Mono` dengan `font-variant-numeric: tabular-nums` wajib untuk:
  * Jam pada Time Slider (`13:30`)
  * Sudut matahari (`AZ 248.4° · ALT 42.1°`)
  * Metrik rute (`74% SHADE`, `+2.4 MIN`, `14ms`)
* **Aksesibilitas Wajib:**
  * Kontras teks minimal `7:1` pada panel utama.
  * Pintasan keyboard: `Space` (Play/Pause timelapse), `←` / `→` (geser waktu 15 menit), `R` (reset kamera peta).
  * Gunakan `aria-live="polite"` pada kartu perbandingan rute agar perubahan angka saat slider digeser terbaca jelas.

---

## 3. Spesifikasi Layer MapLibre GL (Urutan Z-Index)

1. **Base Map (Muted Architectural Style):** Pakai style peta netral rendah saturasi (misal Positron/Voyager atau Carto Light/Dark tanpa ikon komersial yang ramai) agar bayangan dan garis rute langsung kontras.
2. **Tree Canopy & Park Layer:** Fill `#10B981` opacity `0.22`, outline `#059669` `1px`.
3. **Projected Building Shadows Layer:** Fill `#0F172A` opacity `0.38` (diperbarui secara *real-time* saat Time Slider digeser).
4. **Building Footprints / 2.5D Extrusions:** Fill `#E2E8F0` (light) atau `#334155` (dark), tinggi mengikuti `heightMeters` (gedung dengan `estimated_default` diberi pola/warna sedikit lebih pucat agar transparan).
5. **Fastest Route (Exposed):** Garis putus-putus (`line-dasharray: [2, 2]`), warna `#EA580C`, lebar `4px`.
6. **Shadiest Route (Recommended):** Garis solid tegas, warna `#059669`, lebar `5px` dengan casing putih `1.5px`.
7. **Heat Hotspots:** Garis tebal menyala `#DC2626` pada segmen paling terpapar matahari di sepanjang rute.

---

## 4. File `src/app/globals.css` (Siap Pakai — Tailwind v4 / CSS Variables)

Salin langsung spesifikasi berikut ke `src/app/globals.css`:

```css
@import "tailwindcss";

@theme inline {
  --font-sans: var(--font-sans);
  --font-mono: var(--font-mono);
}

:root {
  /* Surface & Chrome (Architectural Light) */
  --bg-canvas: #f8fafc;
  --bg-panel: rgba(255, 255, 255, 0.94);
  --bg-panel-solid: #ffffff;
  --bg-subtle: #f1f5f9;
  --border-crisp: #cbd5e1;
  --border-strong: #94a3b8;

  /* Typography */
  --text-primary: #0f172a;
  --text-secondary: #334155;
  --text-muted: #64748b;

  /* Functional Solar & Shade Tokens */
  --color-shade-route: #059669;
  --color-shade-soft: #d1fae5;
  --color-heat-route: #ea580c;
  --color-heat-soft: #ffedd5;
  --color-hotspot: #dc2626;
  --color-umbra: #1e293b;
  --color-solar-accent: #d97706;

  /* Focus & Accessibility */
  --focus-ring: #0f172a;
}

.dark {
  --bg-canvas: #0b1120;
  --bg-panel: rgba(15, 23, 42, 0.92);
  --bg-panel-solid: #0f172a;
  --bg-subtle: #1e293b;
  --border-crisp: #334155;
  --border-strong: #475569;

  --text-primary: #f8fafc;
  --text-secondary: #cbd5e1;
  --text-muted: #94a3b8;

  --color-shade-route: #10b981;
  --color-shade-soft: rgba(16, 185, 129, 0.16);
  --color-heat-route: #f97316;
  --color-heat-soft: rgba(249, 115, 22, 0.16);
  --color-hotspot: #ef4444;
  --color-umbra: #020617;
  --color-solar-accent: #f59e0b;

  --focus-ring: #38bdf8;
}

* {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  font-feature-settings: "cv02", "cv03", "cv04", "cv11";
  -webkit-font-smoothing: antialiased;
}

/* Telemetry & Spatial Numbers */
.font-telemetry {
  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, monospace);
  font-variant-numeric: tabular-nums;
}

/* Crisp Floating CAD Panels */
.eaves-panel {
  background-color: var(--bg-panel);
  backdrop-filter: blur(8px);
  border: 1px solid var(--border-crisp);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
}

/* Precision Range Slider for Solar Time Dock */
input[type="range"].solar-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 6px;
  border-radius: 9999px;
  background: linear-gradient(
    90deg,
    #334155 0%,
    #f59e0b 25%,
    #ea580c 50%,
    #f59e0b 75%,
    #334155 100%
  );
  outline: none;
}

input[type="range"].solar-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--bg-panel-solid);
  border: 2.5px solid var(--text-primary);
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
}

/* Strict Keyboard Focus Ring */
:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

/* MapLibre Overrides */
.maplibregl-ctrl-attrib {
  font-size: 10px !important;
  opacity: 0.75;
}
```
