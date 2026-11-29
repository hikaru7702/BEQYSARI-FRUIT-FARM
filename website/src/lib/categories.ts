import type { Category } from "./journal";

/** Nilai kategori yang tersimpan di database, cocok dengan label kartu produk. */
export const CATEGORIES = ["TELUR", "AYAM", "BUAH-BUAHAN"] as const satisfies readonly Category[];

/** Label tombol filter (kalimat) dan label kartu produk (uppercase). */
export const CATEGORY_FILTER_LABEL: Record<Category, string> = {
  TELUR: "Telur",
  AYAM: "Daging",
  "BUAH-BUAHAN": "Buah-buahan",
};

export const CATEGORY_CARD_LABEL: Record<Category, string> = {
  TELUR: "Telur",
  AYAM: "Daging",
  "BUAH-BUAHAN": "BUAH-BUAHAN",
};

export const CATEGORY_EMOJI: Record<Category, string> = {
  TELUR: "🥚",
  AYAM: "🍗",
  "BUAH-BUAHAN": "🍎",
};

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}
