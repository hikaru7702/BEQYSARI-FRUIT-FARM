const ADDRESS = "Juono, Wonosari, Kec. Karanganyar, Kabupaten Pekalongan, Jawa Tengah 51182";
const WHATSAPP_URL = "https://wa.me/6285198150134";
const GITHUB_URL = "https://github.com/hikaru7702/BEQYSARI-FRUIT-FARM";
const MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ADDRESS)}`;

const headingClass = "text-sm font-bold uppercase tracking-wider text-egg-400";

export function SiteFooter() {
  return (
    <footer className="mt-12 bg-leaf-900 text-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          <section>
            <h2 className={headingClass}>Tentang BEQYSARI FRUIT FARM</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/70">
              Usaha keluarga yang menyediakan telur, daging ayam segar, dan aneka buah pilihan berkualitas langsung dari sumber terpercaya. Melayani pembelian harian maupun pesanan partai besar dengan stok real-time yang terjamin.
            </p>
            <div className="mt-4 inline-flex items-start gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs leading-relaxed text-white/80">
              <span aria-hidden="true">🕒</span>
              <span>
                <strong className="font-semibold text-white">Jam Operasional:</strong>{" "}
                Setiap Hari, 07.00 – 16.00 WIB
              </span>
            </div>
          </section>

          <section>
            <h2 className={headingClass}>Kontak &amp; Repository</h2>
            <ul className="mt-3 space-y-4 text-sm">
              <li>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start gap-3 rounded-xl text-white/75 transition-colors hover:text-egg-400"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10 text-base" aria-hidden="true">📞</span>
                  <span>
                    <span className="block text-[11px] uppercase tracking-wide text-white/45">Telepon / WhatsApp</span>
                    <span className="font-semibold text-white">085198150134</span>
                  </span>
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start gap-3 rounded-xl text-white/75 transition-colors hover:text-egg-400"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10 text-base" aria-hidden="true">💻</span>
                  <span>
                    <span className="block text-[11px] uppercase tracking-wide text-white/45">GitHub Repository</span>
                    <span className="block break-all font-semibold text-white">{GITHUB_URL}</span>
                  </span>
                </a>
              </li>
            </ul>
          </section>

          <section>
            <h2 className={headingClass}>Lokasi &amp; Maps</h2>
            <div className="mt-3 flex items-start gap-3 text-sm leading-relaxed text-white/75">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10 text-base" aria-hidden="true">📍</span>
              <p>{ADDRESS}</p>
            </div>
            <a
              href={MAPS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-egg-400 px-4 py-2.5 text-sm font-semibold text-leaf-900 transition-colors hover:bg-egg-500"
            >
              <span aria-hidden="true">🗺️</span> Buka di Google Maps
            </a>
          </section>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-4 text-center text-xs text-white/55 sm:px-6 lg:px-8">
          © 2026 BEQYSARI FRUIT FARM. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
