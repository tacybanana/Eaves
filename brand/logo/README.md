# Eaves — Logo

**Ide:** huruf *e* sebagai matahari. Palang tengahnya menjorok keluar lingkaran seperti tritisan (*eaves*), dan di bawahnya tertampung kolam teduh. Satu bentuk yang merangkum cara kerja Eaves: matahari, penghalang, bayangan.

## File master

| File | Pakai untuk |
|---|---|
| `eaves-symbol-color.svg` | Simbol utama di latar terang |
| `eaves-symbol-reverse.svg` | Simbol di latar gelap |
| `eaves-symbol.svg` | Simbol satu warna (hitam) |
| `eaves-symbol-small.svg` | Potongan kecil (≤ 32 px), garis lebih tebal |
| `eaves-horizontal-color.svg` / `-reverse.svg` | Lockup utama (top nav, dokumen) |
| `eaves-stacked-color.svg` / `-reverse.svg` | Lockup bertumpuk (layar sempit, poster) |
| `eaves-wordmark.svg` | Wordmark saja |
| `export/variants/` | Hitam, putih, mono slate, app icon, square |
| `export/web/` | `favicon.ico`, `favicon.svg`, ikon PNG, `site.webmanifest`, `head-snippet.html` |
| `board/board.html`, `board/slides/` | Board presentasi + mockup |

Wordmark dibuat khusus dari geometri lingkaran dan garis (bukan font berlisensi), jadi tidak ada lisensi font yang perlu diurus.

## Warna

| Peran | Terang | Gelap | Sumber |
|---|---|---|---|
| Tinta (cincin, palang, wordmark) | `#0F172A` Blueprint Slate | `#F8FAFC` | `docs/DESIGN.md` |
| Kolam teduh | `#D97706` Solar Amber | `#F59E0B` | `docs/DESIGN.md` |

Amber hanya dipakai pada kolam teduh. Versi satu warna tetap sah (semua slate, hitam, atau putih).

## Aturan pakai

- **Ruang kosong:** minimal setinggi celah antara palang dan tepi atas cincin (± ⅓ tinggi simbol) di setiap sisi.
- **Ukuran minimum:** simbol 16 px (pakai `eaves-symbol-small.svg` atau favicon di bawah 32 px); lockup horizontal lebar 96 px.
- **Latar:** putih, `#F8FAFC`, atau slate `#0F172A`. Di atas peta/foto, taruh di panel solid.
- **Jangan:** memutar, merenggangkan, menambah bayangan/gradien, mengganti warna kolam selain amber, memindahkan palang, atau memakai wordmark dengan font lain.

## Uji yang sudah dijalankan

- `svg_audit.py`: skor 99/100 untuk simbol dan lockup (tanpa teks live, raster, atau filter).
- Render dicek di 16, 24, 32, 64, 512 px; favicon 32 px masih terbaca sebagai *e*.
- Versi gelap dan satu warna dicek di board (slide 3–4).
- Pemasangan App Router selesai & terverifikasi: `src/app/favicon.ico`, `src/app/icon.svg`, `src/app/apple-icon.png`, `public/site.webmanifest` + ikon PNG (`icon-192.png`, `icon-512.png`, `maskable-512.png`), metadata/viewport di `src/app/layout.tsx`, dan lockup bertoken tema di `src/components/layout/TopNav.tsx`.

## Belum dilakukan

- Cek merek dagang (DJKI / WIPO / reverse image search). Perlu sebelum rilis publik.
- File PDF/AI/EPS belum dibuat (hanya SVG/PNG/ICO).
