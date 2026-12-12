# DESIGN.md — Design System & `globals.css` Specification for Eaves

## 1. Visual Philosophy: Architectural Cartography & Solar Telemetry

**Eaves** is a spatial and urban planning instrument, not a chatbot. Its design must avoid generic "AI SaaS" aesthetics (neon purple/blue gradients, excessive frosted glass cards, decorative animations).

### Core Design References
1. **Swiss Cartography & Architectural Sun-Path Diagrams:** Crisp `1px solid` rules, neutral light/dark surfaces that never compete with map colors, and tabular monospace typography for all solar angles, degrees, shade percentages, and distances.
2. **Felt.com & Mapbox Studio (Floating Map UI):** The map fills 100% of the viewport (`100vw × calc(100vh - 48px)`). Control panels and comparison cards float cleanly along the left, right, and bottom edges with sharp *borders* and subtle elevation so the map remains the primary focus.
3. **Braun / Dieter Rams Functional Color Coding:** Color is used strictly to convey physical information:
   * **Solar Amber / Heat (`#D97706` / `#EA580C`):** Direct sun exposure, the hotter Fastest Route, and *hotspot* segments.
   * **Deep Umbra / Shade (`#1E293B` at `0.45` map opacity):** Mathematically projected building shadow polygons.
   * **Canopy Emerald (`#059669` / `#10B981`):** The Shadiest Route and tree/park canopy layer.
   * **Blueprint Slate (`#0F172A` / `#F8FAFC`):** UI structure, dividers, and high-contrast typography (WCAG AAA).

---

## 2. Typography & Accessibility

* **UI Sans:** `Inter` or `Geist Sans` (clean and legible at high information density).
* **Telemetry Mono:** `JetBrains Mono` or `Geist Mono` with `font-variant-numeric: tabular-nums` required for:
  * Time Slider clock (`13:30`)
  * Solar angles (`AZ 248.4° · ALT 42.1°`)
  * Route metrics (`74% SHADE`, `+2.4 MIN`, `14ms`)
* **Required Accessibility:**
  * Minimum `7:1` text contrast on primary panels.
  * Keyboard shortcuts: `Space` (Play/Pause timelapse), `←` / `→` (step time by 15 minutes), `R` (reset map camera).
  * Use `aria-live="polite"` on the route comparison card so metric updates while scrubbing the slider are announced clearly.

---

## 3. MapLibre GL Layer Specification (Z-Index Order)

1. **Base Map (Muted Architectural Style):** Use a low-saturation neutral basemap style (e.g., Positron/Voyager or Carto Light/Dark without noisy commercial POIs) so shadows and route lines contrast immediately.
2. **Tree Canopy & Park Layer:** Fill `#10B981` opacity `0.22`, outline `#059669` `1px`.
3. **Projected Building Shadows Layer:** Fill `#0F172A` opacity `0.38` (updated in *real time* as the Time Slider moves).
4. **Building Footprints / 2.5D Extrusions:** Fill `#E2E8F0` (light) or `#334155` (dark), height driven by `heightMeters` (buildings with `estimated_default` use a slightly paler pattern/tint for transparency).
5. **Fastest Route (Exposed):** Dashed line (`line-dasharray: [2, 2]`), color `#EA580C`, width `4px`.
6. **Shadiest Route (Recommended):** Crisp solid line, color `#059669`, width `5px` with a `1.5px` white casing.
7. **Heat Hotspots:** High-visibility `#DC2626` line highlight along the most sun-exposed segments of the route.

---

## 4. `src/app/globals.css` File (Ready to Use — Tailwind v4 / CSS Variables)

Copy the following specification directly into `src/app/globals.css`:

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
