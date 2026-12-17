import { isSupabaseConfigured } from "@/lib/supabase/browser";
import {
  getAllUnitsMap,
  getStoredBarang,
  getStoredPaket,
  hasBarangHydrated,
} from "@/features/barang/barangStore";
import type { CatalogProduct } from "./types";
import { MOCK_PRODUCTS } from "./mockData";
import type { PackageComponentRequirement } from "./stockService";

function resolveIconType(kategori: string, tipe: "satuan" | "paket"): CatalogProduct["iconType"] {
  if (tipe === "paket") return "paket";
  const lower = kategori.toLowerCase();
  if (lower.includes("tenda")) return "tenda";
  if (lower.includes("tas") || lower.includes("carrier")) return "tas";
  if (lower.includes("masak") || lower.includes("kompor")) return "masak";
  if (lower.includes("tidur") || lower.includes("sleeping")) return "tidur";
  return "aksesoris";
}

/**
 * Mengembalikan katalog barang sewa dan paket dari store Supabase (jika aktif & terhidrasi),
 * dengan ID terstandar "var-<variasi_id>" dan "pkt-<paket_id>" agar bebas bentrok.
 */
export function getRentalCatalogProducts(): CatalogProduct[] {
  if (!isSupabaseConfigured()) {
    return MOCK_PRODUCTS;
  }

  if (!hasBarangHydrated()) {
    return [];
  }

  const sewaBarang = getStoredBarang().filter((b) => b.jenis === "sewa");
  const activePaket = getStoredPaket().filter((p) => p.status === "aktif");

  const products: CatalogProduct[] = [];

  const unitsMap = getAllUnitsMap();

  sewaBarang.forEach((b) => {
    const varList = b.variasi || [];
    const singleVar = varList.length === 1;
    varList.forEach((v) => {
      const varLabel = (v.namaVariasi || "").trim();
      const appendVar =
        !singleVar ||
        (varLabel &&
          varLabel.toLowerCase() !== "standar" &&
          varLabel.toLowerCase() !== b.nama.toLowerCase());
      const varUnits = unitsMap[v.id];
      const unitCount = Array.isArray(varUnits)
        ? varUnits.filter((u) => u.kondisi !== "Rusak" && u.kondisi !== "Perawatan").length
        : Math.max(0, Number(v.stok) || 0);
      products.push({
        id: `var-${v.id}`,
        kode: v.sku || v.kodeVariasi || b.kode,
        nama: appendVar ? `${b.nama} — ${varLabel}` : b.nama,
        tipe: "satuan",
        kategori: b.kategori || "Perlengkapan",
        hargaPerHari: Number(v.harga) || 0,
        totalUnit: unitCount,
        unitTersedia: unitCount,
        deskripsi: v.spesifikasi || b.deskripsi || undefined,
        iconType: resolveIconType(b.kategori || "", "satuan"),
      });
    });
  });

  activePaket.forEach((pkg) => {
    products.push({
      id: `pkt-${pkg.id}`,
      kode: pkg.kode,
      nama: pkg.nama,
      tipe: "paket",
      kategori: "Paket Sewa",
      hargaPerHari: Number(pkg.hargaPerHari) || 0,
      totalUnit: 99,
      unitTersedia: 99,
      deskripsi: pkg.deskripsi || undefined,
      itemsPaket: pkg.barangPenyusun,
      iconType: "paket",
    });
  });

  return products;
}

export function getDynamicPackageComponentsMap(): Record<string, PackageComponentRequirement[]> {
  if (!isSupabaseConfigured() || !hasBarangHydrated()) {
    return {};
  }

  const map: Record<string, PackageComponentRequirement[]> = {};
  const pakets = getStoredPaket();
  pakets.forEach((pkg) => {
    const reqs: PackageComponentRequirement[] = [];
    (pkg.items || []).forEach((it) => {
      if (it.variasiId) {
        reqs.push({
          productId: `var-${it.variasiId}`,
          qty: Math.max(1, Number(it.jumlah) || 1),
        });
      }
    });
    map[`pkt-${pkg.id}`] = reqs;
  });
  return map;
}
