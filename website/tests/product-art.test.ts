import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "bp-art-test-")), "art.db");

const { PRODUCT_ART_VARIANT_IDS } = await import("../src/components/product-art");
const { getDb } = await import("../src/lib/db");

describe("ilustrasi kartu produk", () => {
  it("memberi ikon khusus untuk setiap varian yang di-seed", () => {
    getDb();
    const variantIds = (getDb().prepare("SELECT id FROM product_variants ORDER BY id").all() as Array<{ id: string }>).map((v) => v.id);
    expect(variantIds).toHaveLength(8);
    expect(PRODUCT_ART_VARIANT_IDS).toHaveLength(8);
    expect(PRODUCT_ART_VARIANT_IDS.slice().sort()).toEqual(variantIds.slice().sort());
  });
});
