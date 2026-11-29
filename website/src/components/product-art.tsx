import type { ComponentType, SVGProps } from "react";

type ArtProps = SVGProps<SVGSVGElement>;

/** Ilustrasi kartu produk. Semua icon memakai viewBox yang sama agar mudah diskalakan. */
function Art({ children, ...props }: ArtProps) {
  return (
    <svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" {...props}>
      {children}
    </svg>
  );
}

/** Telur ayam kampung — satu telur kremi dengan kilau halus. */
export function TelurAyamArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-telur-ayam" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF9E8" />
          <stop offset="100%" stopColor="#EFD3A0" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="84" rx="25" ry="4" fill="#7C8C52" opacity=".14" />
      <path d="M48 10c-17 0-29 21-29 43 0 20 12 33 29 33s29-13 29-33C77 31 65 10 48 10Z"
        fill="url(#art-telur-ayam)" stroke="#D9A961" strokeWidth="2.5" />
      <path d="M34 34c-5 8-7 16-7 24" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" opacity=".7" />
      <circle cx="58" cy="66" r="2" fill="#D9A961" opacity=".45" />
      <circle cx="64" cy="58" r="1.4" fill="#D9A961" opacity=".35" />
    </Art>
  );
}

/** Telur entok — dua telur putih kebiruan, membedakannya dari telur ayam. */
export function TelurEntokArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-telur-entok-depan" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#D9E6EE" />
        </linearGradient>
      </defs>
      <ellipse cx="49" cy="85" rx="29" ry="4" fill="#7C8C52" opacity=".14" />
      <path d="M65 22c-12 0-20 15-20 31 0 14 8 23 20 23s20-9 20-23c0-16-8-31-20-31Z"
        fill="#EEF4F8" stroke="#B8CBD6" strokeWidth="2" />
      <path d="M37 14c-15 0-26 19-26 38 0 18 11 30 26 30s26-12 26-30c0-19-11-38-26-38Z"
        fill="url(#art-telur-entok-depan)" stroke="#AFC6D3" strokeWidth="2.5" />
      <path d="M24 36c-4 7-6 14-6 21" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" opacity=".85" />
      <circle cx="44" cy="63" r="1.8" fill="#AFC6D3" opacity=".55" />
    </Art>
  );
}

/** Ayam kampung KUB hidup — bukan potongan daging. */
export function AyamKampungArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-ayam-tubuh" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF4D6" />
          <stop offset="100%" stopColor="#E9BC72" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="86" rx="28" ry="4" fill="#7C8C52" opacity=".14" />
      {/* ekor */}
      <path d="M68 42c8-12 16-16 22-13-1 9-8 16-16 20 7-1 13 2 15 8-7 5-16 4-23-1"
        fill="#E2A75C" stroke="#B87B3C" strokeWidth="2" strokeLinejoin="round" />
      {/* kaki */}
      <path d="M44 68v14m0 0-6 4m6-4 6 4m12-17v14m0 0-6 4m6-4 6 4"
        fill="none" stroke="#E08B3C" strokeWidth="3" strokeLinecap="round" />
      {/* tubuh */}
      <path d="M30 47c0-14 13-24 29-24 14 0 24 9 25 22 1 13-8 24-22 26-15 2-28-7-31-18-1-2-1-4-1-6Z"
        fill="url(#art-ayam-tubuh)" stroke="#BE843F" strokeWidth="2.5" />
      {/* sayap */}
      <path d="M47 49c8-5 18-2 21 6-5 7-15 8-22 2" fill="#F1CE91" stroke="#C79550" strokeWidth="2" strokeLinejoin="round" />
      {/* kepala, jengger, paruh, pial */}
      <circle cx="31" cy="31" r="13" fill="#FFF1CE" stroke="#BE843F" strokeWidth="2.5" />
      <path d="M24 20c-1-6 3-9 6-5 2-5 7-5 9-1 3-3 7 0 6 5-4-2-7 0-9 3-3-3-7-4-12-2Z"
        fill="#E05545" stroke="#B83C31" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M19 31 8 35l11 6Z" fill="#F0A23C" stroke="#C87A28" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M24 41c-2 6 1 10 5 10 4 0 6-4 5-9" fill="#E05545" stroke="#B83C31" strokeWidth="1.5" />
      <circle cx="32" cy="29" r="2.6" fill="#3D3128" />
      <circle cx="33" cy="28" r=".8" fill="#FFFFFF" />
    </Art>
  );
}

/** Entok Manila putih hidup — badan putih, paruh oranye, jambul halus. */
export function EntokManilaArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-entok-tubuh" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#DDE7ED" />
        </linearGradient>
      </defs>
      <ellipse cx="52" cy="86" rx="29" ry="4" fill="#7C8C52" opacity=".14" />
      {/* ekor */}
      <path d="M74 45c8-6 15-6 19-2-3 6-9 9-16 10 6 2 9 6 9 10-7 1-14-2-18-7"
        fill="#E8EEF2" stroke="#B8C8D2" strokeWidth="2" strokeLinejoin="round" />
      {/* kaki */}
      <path d="M46 72v11m0 0-6 4m6-4 6 4m14-11v11m0 0-6 4m6-4 6 4"
        fill="none" stroke="#E08B3C" strokeWidth="3" strokeLinecap="round" />
      {/* badan */}
      <path d="M29 53c0-14 13-23 30-23 15 0 25 10 25 23 0 14-11 24-27 24-16 0-28-10-28-24Z"
        fill="url(#art-entok-tubuh)" stroke="#AFC2CE" strokeWidth="2.5" />
      {/* leher + kepala */}
      <path d="M34 51c-9-6-12-15-9-23 2-7 9-11 16-9 7 2 10 9 8 16-2 6-7 10-12 12"
        fill="#FFFFFF" stroke="#AFC2CE" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M22 20c-3-4-2-8 1-10m5 11c-2-5 0-9 3-11m4 12c-1-5 2-9 5-10"
        fill="none" stroke="#C6D5DE" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M24 30 11 34l13 5Z" fill="#F0A23C" stroke="#C87A28" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="38" cy="27" r="2.5" fill="#3D3128" />
      <circle cx="39" cy="26" r=".8" fill="#FFFFFF" />
    </Art>
  );
}

/** Jambu biji merah utuh dengan daun. */
export function JambuMerahArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-jambu" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F0736A" />
          <stop offset="100%" stopColor="#C93B3E" />
        </linearGradient>
      </defs>
      <ellipse cx="49" cy="86" rx="24" ry="4" fill="#7C8C52" opacity=".14" />
      <path d="M48 24c14 0 27 11 28 27 1 17-11 31-28 31S20 68 20 51c1-16 14-27 28-27Z"
        fill="url(#art-jambu)" stroke="#B53236" strokeWidth="2.5" />
      <path d="M34 40c-4 6-6 12-5 18" fill="none" stroke="#FFB3A6" strokeWidth="5" strokeLinecap="round" opacity=".65" />
      <path d="M48 25c-1-9 2-15 8-18-1 8-3 12-8 18Z" fill="#4E9B5B" />
      <path d="M48 25c-7-8-14-9-20-6 5 6 11 8 20 6Z" fill="#6BB76F" />
      <path d="M48 25c-1-6 0-11 3-15" fill="none" stroke="#3C7A47" strokeWidth="2.5" strokeLinecap="round" />
      {[[46, 52], [57, 57], [49, 67], [61, 68], [39, 63]].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.6" fill="#8E2830" opacity=".55" />
      ))}
    </Art>
  );
}

/** Jeruk manis dengan belahan segmen dan daun. */
export function JerukArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-jeruk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFC45C" />
          <stop offset="100%" stopColor="#EE8C2A" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="86" rx="25" ry="4" fill="#7C8C52" opacity=".14" />
      <circle cx="48" cy="52" r="31" fill="url(#art-jeruk)" stroke="#D97A1C" strokeWidth="2.5" />
      <path d="M48 52 48 23M48 52l25 9M48 52 29 71M48 52 70 71M48 52 23 37"
        fill="none" stroke="#FFE0A6" strokeWidth="2" strokeLinecap="round" opacity=".85" />
      <circle cx="48" cy="52" r="4" fill="#FFF0CF" />
      <path d="M48 22c-1-8 3-13 9-15-1 7-4 12-9 15Z" fill="#4E9B5B" />
      <path d="M47 22c-7-7-14-8-19-5 5 6 11 7 19 5Z" fill="#6BB76F" />
      <path d="M35 37c-3 5-4 9-4 14" fill="none" stroke="#FFE7B8" strokeWidth="4" strokeLinecap="round" opacity=".6" />
    </Art>
  );
}

/** Belimbing manis — penampang bintang lima. */
export function BelimbingArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-belimbing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFE37A" />
          <stop offset="100%" stopColor="#E8B52F" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="88" rx="25" ry="4" fill="#7C8C52" opacity=".14" />
      <path d="M48 9 57 36 84 36 62 53 70 80 48 63 26 80 34 53 12 36 39 36Z"
        fill="url(#art-belimbing)" stroke="#CE9A22" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M48 20 53 39 71 39 57 50 62 69 48 57 34 69 39 50 25 39 43 39Z"
        fill="#FFF4C2" opacity=".55" stroke="#F2D066" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="48" cy="47" r="3" fill="#F7D95C" />
    </Art>
  );
}

/** Rambutan rapiah — buah merah dengan rambut hijau kemerahan. */
export function RambutanArt(props: ArtProps) {
  return (
    <Art {...props}>
      <defs>
        <linearGradient id="art-rambutan" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F08072" />
          <stop offset="100%" stopColor="#C43B3B" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="88" rx="22" ry="4" fill="#7C8C52" opacity=".14" />
      {Array.from({ length: 16 }, (_, i) => {
        const angle = (i * Math.PI * 2) / 16;
        const x1 = 48 + Math.cos(angle) * 23;
        const y1 = 52 + Math.sin(angle) * 29;
        const x2 = 48 + Math.cos(angle) * 29;
        const y2 = 52 + Math.sin(angle) * 36;
        return (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={i % 2 === 0 ? "#D95F4B" : "#6FA85C"} strokeWidth="2.6" strokeLinecap="round" />
        );
      })}
      <ellipse cx="48" cy="52" rx="23" ry="29" fill="url(#art-rambutan)" stroke="#AC3030" strokeWidth="2.5" />
      <path d="M35 35c-3 6-5 12-4 18" fill="none" stroke="#FFB4A2" strokeWidth="4" strokeLinecap="round" opacity=".65" />
      <path d="M48 23c-1-7 2-12 7-14 0 6-2 11-7 14Z" fill="#4E9B5B" />
      <path d="M47 23c-6-6-12-7-17-4 4 5 10 6 17 4Z" fill="#6BB76F" />
    </Art>
  );
}

/** Fallback untuk produk buatan admin yang belum punya ilustrasi khusus. */
export function ProdukUmumArt(props: ArtProps) {
  return (
    <Art {...props}>
      <ellipse cx="48" cy="85" rx="25" ry="4" fill="#7C8C52" opacity=".14" />
      <path d="M22 43h52l-6 35a6 6 0 0 1-6 5H34a6 6 0 0 1-6-5L22 43Z"
        fill="#F0DCA8" stroke="#C79B54" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M18 37h60" stroke="#4E9B5B" strokeWidth="5" strokeLinecap="round" />
      <path d="M48 36c-2-12 4-20 13-22 0 10-4 18-13 22Z" fill="#6BB76F" stroke="#3C7A47" strokeWidth="2" />
    </Art>
  );
}

const ART_BY_VARIANT: Record<string, ComponentType<ArtProps>> = {
  "var-telur-a": TelurAyamArt,
  "var-telur-b": TelurEntokArt,
  "var-karkas": AyamKampungArt,
  "var-fillet": EntokManilaArt,
  "var-buah-jambu": JambuMerahArt,
  "var-buah-jeruk": JerukArt,
  "var-buah-belimbing": BelimbingArt,
  "var-buah-rambutan": RambutanArt,
};

/** ID varian yang sudah memiliki ilustrasi khusus. */
export const PRODUCT_ART_VARIANT_IDS = Object.keys(ART_BY_VARIANT);

/** Pilih ilustrasi berdasarkan varian, dengan fallback produk umum. */
export function ProductArt({ variantId, ...props }: ArtProps & { variantId: string }) {
  const SpecificArt = ART_BY_VARIANT[variantId] ?? ProdukUmumArt;
  return <SpecificArt {...props} />;
}
