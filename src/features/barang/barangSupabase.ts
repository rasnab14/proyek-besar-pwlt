import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import type {
  BarangRecord,
  KategoriRecord,
  MerekRecord,
  PaketItem,
  PaketRecord,
  VariasiBarang,
} from "./types";

export type KondisiUnitDB =
  | "tersedia"
  | "disewa"
  | "dicuci"
  | "persiapan"
  | "rusak"
  | "perawatan";

export type KondisiUnitLabel =
  | "Tersedia"
  | "Disewa"
  | "Dicuci"
  | "Persiapan"
  | "Rusak"
  | "Perawatan";

export interface UnitBarangDBRecord {
  id: string;
  variasiId: string;
  kodeUnit: string;
  kondisi: KondisiUnitLabel;
  catatan: string;
  dibuatPada: string;
}

export interface RiwayatStokDBItem {
  id: string;
  variasiId: string;
  produkNama: string;
  variasiNama: string;
  jenis: "tambah" | "kurang" | "penyesuaian" | "terjual";
  jumlah: number;
  delta: number;
  alasan: string;
  keterangan: string;
  petugas: string;
  waktu: string;
}

export interface RiwayatKondisiDBItem {
  id: string;
  unitId: string;
  kodeUnit: string;
  variasiId: string;
  kondisiLama: KondisiUnitLabel | null;
  kondisiBaru: KondisiUnitLabel;
  catatan: string;
  petugas: string;
  waktu: string;
}

export interface MasterHydrationPayload {
  kategori: KategoriRecord[];
  merek: MerekRecord[];
  barang: BarangRecord[];
  paket: PaketRecord[];
  unitsByVariasi: Record<string, UnitBarangDBRecord[]>;
  stockHistory: RiwayatStokDBItem[];
  unitConditionHistory: RiwayatKondisiDBItem[];
}

export function isNumericDbId(id: string | undefined | null): boolean {
  if (!id) return false;
  return /^\d+$/.test(String(id).trim());
}

export function dbKondisiToLabel(k: string | null | undefined): KondisiUnitLabel {
  switch (String(k || "").toLowerCase()) {
    case "disewa":
      return "Disewa";
    case "dicuci":
      return "Dicuci";
    case "persiapan":
      return "Persiapan";
    case "rusak":
      return "Rusak";
    case "perawatan":
      return "Perawatan";
    default:
      return "Tersedia";
  }
}

export function labelToDbKondisi(label: string): KondisiUnitDB {
  switch (label.toLowerCase()) {
    case "disewa":
      return "disewa";
    case "dicuci":
      return "dicuci";
    case "persiapan":
      return "persiapan";
    case "rusak":
      return "rusak";
    case "perawatan":
      return "perawatan";
    default:
      return "tersedia";
  }
}

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatKodeUnitRange(units: UnitBarangDBRecord[]): string {
  if (units.length === 0) return "Belum ada unit";
  if (units.length === 1) return units[0].kodeUnit;
  return `${units[0].kodeUnit} – ${units[units.length - 1].kodeUnit}`;
}

function classifyUkuranOrKapasitas(raw: string): {
  ukuran?: string;
  kapasitas?: string;
} {
  const val = raw.trim();
  if (!val) return {};
  if (
    /(\d+\s*[-–]?\s*\d*\s*(L|ml|P|orang|butir|panel|gr|g)\b)/i.test(val) ||
    /bladder/i.test(val)
  ) {
    return { kapasitas: val };
  }
  return { ukuran: val };
}

async function getCurrentPenggunaInfo(
  supabase: SupabaseClient
): Promise<{ id: number | null; nama: string }> {
  try {
    const { data: userData } = await supabase.auth.getUser();
    const user = userData?.user;
    if (!user) return { id: null, nama: "Staf Toko" };

    const { data: byId } = await supabase
      .from("pengguna")
      .select("id, nama_lengkap")
      .eq("auth_user_id", user.id)
      .maybeSingle<{ id: number | string; nama_lengkap: string }>();
    if (byId) {
      return { id: Number(byId.id), nama: byId.nama_lengkap };
    }
    if (user.email) {
      const { data: byEmail } = await supabase
        .from("pengguna")
        .select("id, nama_lengkap")
        .eq("email", user.email)
        .maybeSingle<{ id: number | string; nama_lengkap: string }>();
      if (byEmail) {
        return { id: Number(byEmail.id), nama: byEmail.nama_lengkap };
      }
    }
  } catch {
    // Abaikan jika gagal resolve pengguna
  }
  return { id: null, nama: "Staf Toko" };
}

export async function uploadImageDataUrlIfNeeded(
  supabase: SupabaseClient,
  bucket: "barang" | "paket",
  codePrefix: string,
  foto: string | undefined | null
): Promise<string | null> {
  if (!foto) return null;
  const trimmed = foto.trim();
  if (!trimmed) return null;

  if (!trimmed.startsWith("data:image/")) {
    return trimmed;
  }

  try {
    const res = await fetch(trimmed);
    const blob = await res.blob();
    const mime = blob.type || "image/png";
    const ext = mime.includes("webp")
      ? "webp"
      : mime.includes("jpeg") || mime.includes("jpg")
        ? "jpg"
        : "png";
    const safeSlug =
      codePrefix.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase() || "item";
    const filePath = `${safeSlug}-${Date.now()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(bucket)
      .upload(filePath, blob, { contentType: mime, upsert: true });

    if (uploadErr) {
      console.warn(`Upload ke bucket ${bucket} gagal:`, uploadErr.message);
      return null;
    }

    const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(filePath);
    return pubData.publicUrl || null;
  } catch (err) {
    console.warn(`Gagal memproses gambar untuk bucket ${bucket}:`, err);
    return null;
  }
}

export async function fetchAllMasterFromSupabase(): Promise<MasterHydrationPayload | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = createClient();
  if (!supabase) return null;

  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return null;

  const [
    katRes,
    merekRes,
    barangRes,
    specRes,
    varRes,
    unitRes,
    paketRes,
    paketIsiRes,
    penggunaRes,
    riwayatStokRes,
    riwayatKondisiRes,
  ] = await Promise.all([
    supabase
      .from("kategori_barang")
      .select("id, nama, deskripsi, aktif")
      .eq("aktif", true)
      .order("id", { ascending: true }),
    supabase
      .from("merek")
      .select("id, kode, nama, aktif")
      .eq("aktif", true)
      .order("id", { ascending: true }),
    supabase
      .from("barang")
      .select(
        "id, kode, nama, kategori_id, jenis, deskripsi, foto_url, aktif, dihapus_pada"
      )
      .is("dihapus_pada", null)
      .order("id", { ascending: true }),
    supabase
      .from("barang_spesifikasi")
      .select("barang_id, kunci, bawaan, urutan")
      .order("urutan", { ascending: true }),
    supabase
      .from("variasi_barang")
      .select(
        "id, barang_id, merek_id, kode_variasi, spesifikasi, harga_sewa, harga_jual, stok_jual, stok_minimum, satuan, awalan_kode_unit, unit_terakhir, aktif"
      )
      .eq("aktif", true)
      .order("id", { ascending: true }),
    supabase
      .from("unit_barang")
      .select("id, variasi_id, kode_unit, kondisi, catatan, dibuat_pada")
      .order("id", { ascending: true }),
    supabase
      .from("paket")
      .select("id, kode, nama, foto, deskripsi, harga_sewa, aktif")
      .order("id", { ascending: true }),
    supabase.from("paket_isi").select("paket_id, variasi_id, jumlah"),
    supabase.from("pengguna").select("id, nama_lengkap"),
    supabase
      .from("riwayat_stok")
      .select(
        "id, variasi_id, jenis, jumlah, stok_sebelum, stok_sesudah, alasan, keterangan, pengguna_id, waktu"
      )
      .order("waktu", { ascending: false })
      .limit(30),
    supabase
      .from("riwayat_kondisi_unit")
      .select(
        "id, unit_id, kondisi_lama, kondisi_baru, pengguna_id, catatan, waktu"
      )
      .order("waktu", { ascending: false })
      .limit(50),
  ]);

  if (katRes.error || barangRes.error || varRes.error) {
    console.warn(
      "Gagal memuat master data dari Supabase:",
      katRes.error?.message || barangRes.error?.message || varRes.error?.message
    );
    return null;
  }

  const kategoriRows = katRes.data ?? [];
  const merekRows = merekRes.data ?? [];
  const barangRows = barangRes.data ?? [];
  const specRows = specRes.data ?? [];
  const varRows = varRes.data ?? [];
  const unitRows = unitRes.data ?? [];
  const paketRows = paketRes.data ?? [];
  const paketIsiRows = paketIsiRes.data ?? [];
  const penggunaRows = penggunaRes.data ?? [];

  const penggunaMap = new Map<string, string>();
  penggunaRows.forEach((p) => {
    penggunaMap.set(String(p.id), p.nama_lengkap);
  });

  const kategoriById = new Map<string, { nama: string; deskripsi: string }>();
  kategoriRows.forEach((k) => {
    kategoriById.set(String(k.id), {
      nama: k.nama,
      deskripsi: k.deskripsi || "—",
    });
  });

  const merekById = new Map<string, MerekRecord>();
  const merekList: MerekRecord[] = merekRows.map((m) => {
    const rec: MerekRecord = {
      id: String(m.id),
      kode: m.kode,
      nama: String(m.nama),
      aktif: Boolean(m.aktif),
    };
    merekById.set(rec.id, rec);
    return rec;
  });

  const unitsByVariasi: Record<string, UnitBarangDBRecord[]> = {};
  const unitById = new Map<string, UnitBarangDBRecord>();
  unitRows.forEach((u) => {
    const varId = String(u.variasi_id);
    const rec: UnitBarangDBRecord = {
      id: String(u.id),
      variasiId: varId,
      kodeUnit: u.kode_unit,
      kondisi: dbKondisiToLabel(u.kondisi),
      catatan: u.catatan || "",
      dibuatPada: u.dibuat_pada,
    };
    if (!unitsByVariasi[varId]) unitsByVariasi[varId] = [];
    unitsByVariasi[varId].push(rec);
    unitById.set(rec.id, rec);
  });

  const specsByBarang = new Map<string, string[]>();
  specRows.forEach((s) => {
    const bId = String(s.barang_id);
    if (!specsByBarang.has(bId)) specsByBarang.set(bId, []);
    specsByBarang.get(bId)?.push(s.kunci);
  });

  const variasiByBarang = new Map<string, VariasiBarang[]>();
  const variasiMetaMap = new Map<
    string,
    { barangId: string; barangNama: string; variasiNama: string }
  >();
  const barangNamaById = new Map<string, string>();
  barangRows.forEach((b) => {
    barangNamaById.set(String(b.id), b.nama);
  });

  varRows.forEach((v) => {
    const bId = String(v.barang_id);
    const barangRow = barangRows.find((b) => String(b.id) === bId);
    const isSewa = (barangRow?.jenis || "sewa") === "sewa";
    const specObj =
      v.spesifikasi && typeof v.spesifikasi === "object"
        ? (v.spesifikasi as Record<string, unknown>)
        : {};

    const merekRec = v.merek_id ? merekById.get(String(v.merek_id)) : undefined;
    const modelStr =
      typeof specObj.model === "string"
        ? specObj.model
        : typeof specObj.jenis === "string"
          ? specObj.jenis
          : undefined;
    const ukKapRaw =
      typeof specObj.ukuran_kapasitas === "string"
        ? specObj.ukuran_kapasitas
        : "";
    const classified = ukKapRaw ? classifyUkuranOrKapasitas(ukKapRaw) : {};
    const ukuran =
      (typeof specObj.ukuran === "string" ? specObj.ukuran : undefined) ??
      classified.ukuran;
    const kapasitas =
      (typeof specObj.kapasitas === "string"
        ? specObj.kapasitas
        : undefined) ?? classified.kapasitas;
    const keteranganSpec =
      typeof specObj.keterangan === "string"
        ? specObj.keterangan
        : typeof specObj.isi === "string"
          ? specObj.isi
          : undefined;

    const varUnits = unitsByVariasi[String(v.id)] ?? [];
    const harga = isSewa
      ? Number(v.harga_sewa ?? 0)
      : Number(v.harga_jual ?? 0);
    const stok = isSewa ? varUnits.length : Number(v.stok_jual ?? 0);

    const namaParts = [
      merekRec?.nama,
      modelStr,
      ukKapRaw || ukuran || kapasitas || keteranganSpec,
    ].filter(Boolean);
    const namaVariasi =
      namaParts.length > 0 ? namaParts.join(" · ") : v.kode_variasi;

    const specParts = [
      merekRec?.nama ? `Merek ${merekRec.nama}` : "",
      modelStr || "",
      ukKapRaw || ukuran || kapasitas || keteranganSpec || "",
    ].filter(Boolean);

    const mappedVar: VariasiBarang = {
      id: String(v.id),
      namaVariasi,
      merekId: merekRec?.id,
      merek: merekRec?.nama,
      kodeVariasi: v.kode_variasi,
      ukuran,
      kapasitas,
      jenisSpec: modelStr,
      kodeUnitRange: isSewa ? formatKodeUnitRange(varUnits) : undefined,
      spesifikasi: specParts.join(" · ") || v.kode_variasi,
      harga,
      stok,
      batasStokMin: Number(v.stok_minimum ?? 0),
      stokMinimum: Number(v.stok_minimum ?? 0),
      satuan: v.satuan || (isSewa ? "unit" : "pcs"),
      sku: v.kode_variasi,
      unitTerakhir: Number(v.unit_terakhir ?? 0),
      awalanKodeUnit: v.awalan_kode_unit || undefined,
    };

    if (!variasiByBarang.has(bId)) variasiByBarang.set(bId, []);
    variasiByBarang.get(bId)?.push(mappedVar);

    variasiMetaMap.set(String(v.id), {
      barangId: bId,
      barangNama: barangNamaById.get(bId) || "Produk",
      variasiNama: namaVariasi,
    });
  });

  const kategoriCountMap = new Map<string, number>();

  const barangList: BarangRecord[] = barangRows.map((b) => {
    const bId = String(b.id);
    const katId = String(b.kategori_id);
    const katInfo = kategoriById.get(katId);
    const katNama = katInfo?.nama || "Lainnya";
    kategoriCountMap.set(katId, (kategoriCountMap.get(katId) || 0) + 1);

    const vars = variasiByBarang.get(bId) ?? [];
    const prices = vars
      .map((v) => Number(v.harga) || 0)
      .filter((p) => p > 0);
    const minP = prices.length > 0 ? Math.min(...prices) : 0;
    const maxP = prices.length > 0 ? Math.max(...prices) : 0;
    const rentangHargaDisplay =
      prices.length === 0
        ? b.jenis === "sewa"
          ? "Komponen paket"
          : "Rp 0"
        : minP === maxP
          ? `Rp ${minP.toLocaleString("id-ID")}${b.jenis === "sewa" ? " / 2H1M" : ""}`
          : `Rp ${minP.toLocaleString("id-ID")} – ${maxP.toLocaleString("id-ID")}${b.jenis === "sewa" ? " / 2H1M" : ""}`;

    const totalStok = vars.reduce((acc, v) => acc + (Number(v.stok) || 0), 0);
    const satuanDefault = vars[0]?.satuan || "pcs";
    const totalStokDisplay = `${totalStok} ${b.jenis === "sewa" ? "unit" : satuanDefault}`;

    const uniqueBrands = new Set(
      vars.map((v) => (v.merek || "").trim().toLowerCase()).filter(Boolean)
    ).size;

    const ringkasanVariasi =
      b.jenis === "sewa"
        ? `${vars.length} variasi${uniqueBrands > 0 ? ` · ${uniqueBrands} merek` : ""}`
        : `${vars.length} variasi · ${satuanDefault}`;

    const specKeys = specsByBarang.get(bId) ?? [];

    return {
      id: bId,
      kode: b.kode,
      nama: b.nama,
      kategori: katNama,
      jenis: b.jenis,
      informasiSpesifikasi:
        specKeys.length > 0 ? specKeys.join(", ") : undefined,
      deskripsi: b.deskripsi || "—",
      foto: b.foto_url || undefined,
      sku: vars[0]?.kodeVariasi || b.kode,
      stokMinimum: vars[0]?.batasStokMin ?? 0,
      rentangHargaDisplay,
      totalStokDisplay,
      ringkasanVariasi,
      variasi: vars,
    };
  });

  const kategoriList: KategoriRecord[] = kategoriRows.map((k) => ({
    id: String(k.id),
    nama: k.nama,
    deskripsi: k.deskripsi || "—",
    jumlahBarang: kategoriCountMap.get(String(k.id)) || 0,
  }));

  const isiByPaket = new Map<
    string,
    Array<{ variasiId: string; jumlah: number }>
  >();
  paketIsiRows.forEach((pi) => {
    const pId = String(pi.paket_id);
    if (!isiByPaket.has(pId)) isiByPaket.set(pId, []);
    isiByPaket.get(pId)?.push({
      variasiId: String(pi.variasi_id),
      jumlah: Number(pi.jumlah) || 1,
    });
  });

  const paketList: PaketRecord[] = paketRows.map((p) => {
    const pId = String(p.id);
    const rawItems = isiByPaket.get(pId) ?? [];

    const items: PaketItem[] = [];
    const barangPenyusun: string[] = [];

    rawItems.forEach((it) => {
      const meta = variasiMetaMap.get(it.variasiId);
      const bNama = meta?.barangNama || "Produk Sewa";
      const label = meta?.variasiNama
        ? `${bNama} (${meta.variasiNama}) ×${it.jumlah}`
        : `${bNama} ×${it.jumlah}`;
      barangPenyusun.push(label);
      items.push({
        barangId: meta?.barangId || "",
        variasiId: it.variasiId,
        namaBarang: bNama,
        jumlah: it.jumlah,
      });
    });

    return {
      id: pId,
      kode: p.kode,
      nama: p.nama,
      deskripsi: p.deskripsi || "—",
      hargaPerHari: Number(p.harga_sewa ?? 0),
      status: p.aktif ? "aktif" : "nonaktif",
      barangPenyusun,
      items,
      foto: p.foto || undefined,
    };
  });

  const stockHistory: RiwayatStokDBItem[] = (riwayatStokRes.data ?? []).map(
    (r) => {
      const meta = variasiMetaMap.get(String(r.variasi_id));
      const before = r.stok_sebelum !== null ? Number(r.stok_sebelum) : null;
      const after = r.stok_sesudah !== null ? Number(r.stok_sesudah) : null;
      const delta =
        before !== null && after !== null
          ? after - before
          : r.jenis === "kurang" || r.jenis === "terjual"
            ? -Math.abs(Number(r.jumlah))
            : Number(r.jumlah);

      return {
        id: String(r.id),
        variasiId: String(r.variasi_id),
        produkNama: meta?.barangNama || "Produk",
        variasiNama: meta?.variasiNama || "Variasi",
        jenis: r.jenis,
        jumlah: Number(r.jumlah),
        delta,
        alasan: r.alasan || "Penyesuaian stok",
        keterangan: r.keterangan || r.alasan || "—",
        petugas:
          (r.pengguna_id ? penggunaMap.get(String(r.pengguna_id)) : null) ||
          "Staf Toko",
        waktu: formatShortTime(r.waktu),
      };
    }
  );

  const unitConditionHistory: RiwayatKondisiDBItem[] = (
    riwayatKondisiRes.data ?? []
  ).map((r) => {
    const unit = unitById.get(String(r.unit_id));
    return {
      id: String(r.id),
      unitId: String(r.unit_id),
      kodeUnit: unit?.kodeUnit || `Unit #${r.unit_id}`,
      variasiId: unit?.variasiId || "",
      kondisiLama: r.kondisi_lama ? dbKondisiToLabel(r.kondisi_lama) : null,
      kondisiBaru: dbKondisiToLabel(r.kondisi_baru),
      catatan: r.catatan || "",
      petugas:
        (r.pengguna_id ? penggunaMap.get(String(r.pengguna_id)) : null) ||
        "Staf Toko",
      waktu: formatShortTime(r.waktu),
    };
  });

  return {
    kategori: kategoriList,
    merek: merekList,
    barang: barangList,
    paket: paketList,
    unitsByVariasi,
    stockHistory,
    unitConditionHistory,
  };
}

export async function syncUpsertKategoriToSupabase(
  record: KategoriRecord
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) return { ok: true, id: record.id };
  const supabase = createClient();
  if (!supabase) return { ok: true, id: record.id };

  const namaClean = record.nama.trim();
  const deskripsiClean =
    record.deskripsi.trim() && record.deskripsi.trim() !== "—"
      ? record.deskripsi.trim()
      : null;

  if (isNumericDbId(record.id)) {
    const { error } = await supabase
      .from("kategori_barang")
      .update({ nama: namaClean, deskripsi: deskripsiClean, aktif: true })
      .eq("id", Number(record.id));
    if (error) return { ok: false, error: error.message };
    return { ok: true, id: record.id };
  }

  // Cek jika pernah ada kategori bernama sama (termasuk yg nonaktif/soft-deleted)
  const { data: existingList } = await supabase
    .from("kategori_barang")
    .select("id, nama, aktif");

  const matched = (existingList ?? []).find(
    (k) => k.nama.trim().toLowerCase() === namaClean.toLowerCase()
  );

  if (matched) {
    if (matched.aktif) {
      return { ok: false, error: `Kategori "${matched.nama}" sudah ada.` };
    }
    const { error } = await supabase
      .from("kategori_barang")
      .update({ nama: namaClean, deskripsi: deskripsiClean, aktif: true })
      .eq("id", matched.id);
    if (error) return { ok: false, error: error.message };
    return { ok: true, id: String(matched.id) };
  }

  const { data: inserted, error } = await supabase
    .from("kategori_barang")
    .insert({ nama: namaClean, deskripsi: deskripsiClean, aktif: true })
    .select("id")
    .single();

  if (error || !inserted) {
    return { ok: false, error: error?.message || "Gagal menambah kategori." };
  }
  return { ok: true, id: String(inserted.id) };
}

export async function syncSoftDeleteKategoriInSupabase(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured() || !isNumericDbId(id)) return { ok: true };
  const supabase = createClient();
  if (!supabase) return { ok: true };

  const { error } = await supabase
    .from("kategori_barang")
    .update({ aktif: false })
    .eq("id", Number(id));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncRestoreKategoriInSupabase(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured() || !isNumericDbId(id)) return { ok: true };
  const supabase = createClient();
  if (!supabase) return { ok: true };

  const { error } = await supabase
    .from("kategori_barang")
    .update({ aktif: true })
    .eq("id", Number(id));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncAddMerekToSupabase(
  nama: string,
  kode: string
): Promise<{ ok: true; record: MerekRecord } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return {
      ok: true,
      record: { id: `mrk-${Date.now()}`, kode, nama, aktif: true },
    };
  }
  const supabase = createClient();
  if (!supabase) {
    return {
      ok: true,
      record: { id: `mrk-${Date.now()}`, kode, nama, aktif: true },
    };
  }

  const { data, error } = await supabase
    .from("merek")
    .insert({ kode: kode.toUpperCase(), nama: nama.trim(), aktif: true })
    .select("id, kode, nama, aktif")
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message || "Gagal menyimpan merek." };
  }

  return {
    ok: true,
    record: {
      id: String(data.id),
      kode: data.kode,
      nama: String(data.nama),
      aktif: Boolean(data.aktif),
    },
  };
}

export async function syncSaveBarangToSupabase(
  item: BarangRecord
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) return { ok: true, id: item.id };
  const supabase = createClient();
  if (!supabase) return { ok: true, id: item.id };

  // 1. Resolve atau buat kategori_id
  let kategoriId: number | null = null;
  const { data: katRows } = await supabase
    .from("kategori_barang")
    .select("id, nama, aktif");
  const matchedKat = (katRows ?? []).find(
    (k) => k.nama.trim().toLowerCase() === item.kategori.trim().toLowerCase()
  );

  if (matchedKat) {
    kategoriId = Number(matchedKat.id);
    if (!matchedKat.aktif) {
      await supabase
        .from("kategori_barang")
        .update({ aktif: true })
        .eq("id", kategoriId);
    }
  } else {
    const { data: newKat, error: katErr } = await supabase
      .from("kategori_barang")
      .insert({ nama: item.kategori.trim(), aktif: true })
      .select("id")
      .single();
    if (katErr || !newKat) {
      return {
        ok: false,
        error: katErr?.message || "Gagal menyelesaikan kategori barang.",
      };
    }
    kategoriId = Number(newKat.id);
  }

  // 2. Upload foto jika DataURL
  const fotoUrl = await uploadImageDataUrlIfNeeded(
    supabase,
    "barang",
    item.kode,
    item.foto
  );

  // 3. Upsert barang induk
  let barangDbId: number;
  if (isNumericDbId(item.id)) {
    barangDbId = Number(item.id);
    const { error: updErr } = await supabase
      .from("barang")
      .update({
        kode: item.kode.trim().toUpperCase(),
        nama: item.nama.trim(),
        kategori_id: kategoriId,
        jenis: item.jenis,
        deskripsi: item.deskripsi || null,
        foto_url: fotoUrl,
        aktif: true,
        dihapus_pada: null,
        diubah_pada: new Date().toISOString(),
      })
      .eq("id", barangDbId);
    if (updErr) return { ok: false, error: updErr.message };
  } else {
    const { data: existingByKode } = await supabase
      .from("barang")
      .select("id")
      .eq("kode", item.kode.trim().toUpperCase())
      .maybeSingle();

    if (existingByKode) {
      barangDbId = Number(existingByKode.id);
      const { error: updErr } = await supabase
        .from("barang")
        .update({
          nama: item.nama.trim(),
          kategori_id: kategoriId,
          jenis: item.jenis,
          deskripsi: item.deskripsi || null,
          foto_url: fotoUrl,
          aktif: true,
          dihapus_pada: null,
          diubah_pada: new Date().toISOString(),
        })
        .eq("id", barangDbId);
      if (updErr) return { ok: false, error: updErr.message };
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from("barang")
        .insert({
          kode: item.kode.trim().toUpperCase(),
          nama: item.nama.trim(),
          kategori_id: kategoriId,
          jenis: item.jenis,
          deskripsi: item.deskripsi || null,
          foto_url: fotoUrl,
          aktif: true,
        })
        .select("id")
        .single();
      if (insErr || !inserted) {
        return {
          ok: false,
          error: insErr?.message || "Gagal menyimpan data barang.",
        };
      }
      barangDbId = Number(inserted.id);
    }
  }

  // 4. Resolve merek map
  const { data: allMerek } = await supabase.from("merek").select("id, nama");
  const merekByName = new Map<string, number>();
  (allMerek ?? []).forEach((m) => {
    merekByName.set(String(m.nama).trim().toLowerCase(), Number(m.id));
  });

  // 5. Upsert setiap variasi
  const savedVarIds = new Set<number>();
  for (let idx = 0; idx < (item.variasi ?? []).length; idx++) {
    const v = item.variasi[idx];
    const merekId = isNumericDbId(v.merekId)
      ? Number(v.merekId)
      : v.merek
        ? merekByName.get(v.merek.trim().toLowerCase()) ?? null
        : null;

    const skuVar = (
      v.kodeVariasi ||
      v.sku ||
      `${item.kode.trim().toUpperCase()}-V${String(idx + 1).padStart(2, "0")}`
    )
      .trim()
      .toUpperCase();

    const specJson: Record<string, string> = {};
    if (v.jenisSpec) specJson.model = String(v.jenisSpec).trim();
    const ukKap = [v.ukuran, v.kapasitas].filter(Boolean).join(" ").trim();
    if (ukKap) specJson.ukuran_kapasitas = ukKap;
    if (!specJson.model && !specJson.ukuran_kapasitas && v.spesifikasi) {
      specJson.keterangan = String(v.spesifikasi).trim();
    }

    const payload = {
      barang_id: barangDbId,
      merek_id: merekId,
      kode_variasi: skuVar,
      spesifikasi: specJson,
      harga_sewa: item.jenis === "sewa" ? Number(v.harga) || 0 : null,
      harga_jual: item.jenis === "jual" ? Number(v.harga) || 0 : null,
      stok_jual: item.jenis === "jual" ? Math.max(0, Number(v.stok) || 0) : null,
      stok_minimum:
        item.jenis === "jual"
          ? Math.max(0, Number(v.batasStokMin ?? item.stokMinimum ?? 0))
          : 0,
      satuan: v.satuan || (item.jenis === "sewa" ? "unit" : "pcs"),
      awalan_kode_unit: item.jenis === "sewa" ? `${skuVar}-` : null,
      aktif: true,
    };

    if (isNumericDbId(v.id)) {
      const varDbId = Number(v.id);
      const { error: vUpdErr } = await supabase
        .from("variasi_barang")
        .update(payload)
        .eq("id", varDbId);
      if (vUpdErr) return { ok: false, error: vUpdErr.message };
      savedVarIds.add(varDbId);
    } else {
      const { data: existingVar } = await supabase
        .from("variasi_barang")
        .select("id")
        .eq("kode_variasi", skuVar)
        .maybeSingle();
      if (existingVar) {
        const varDbId = Number(existingVar.id);
        const { error: vUpdErr } = await supabase
          .from("variasi_barang")
          .update(payload)
          .eq("id", varDbId);
        if (vUpdErr) return { ok: false, error: vUpdErr.message };
        savedVarIds.add(varDbId);
      } else {
        const { data: insVar, error: vInsErr } = await supabase
          .from("variasi_barang")
          .insert({ ...payload, unit_terakhir: 0 })
          .select("id")
          .single();
        if (vInsErr || !insVar) {
          return {
            ok: false,
            error: vInsErr?.message || `Gagal menyimpan variasi ${skuVar}.`,
          };
        }
        const newVarId = Number(insVar.id);
        savedVarIds.add(newVarId);

        // Jika form barang sewa baru menyertakan stok awal > 0, buat unit fisiknya sekalian
        const initialUnits =
          item.jenis === "sewa" ? Math.max(0, Number(v.stok) || 0) : 0;
        if (initialUnits > 0) {
          await syncAddUnitsToVariasiInSupabase(
            String(newVarId),
            initialUnits,
            "Tersedia",
            "Unit awal saat tambah produk."
          );
        }
      }
    }
  }

  // Nonaktifkan variasi yang dihapus dari formulir (soft-deactivate agar riwayat/paket aman)
  if (savedVarIds.size > 0) {
    const { data: currentVars } = await supabase
      .from("variasi_barang")
      .select("id")
      .eq("barang_id", barangDbId)
      .eq("aktif", true);

    const removedIds = (currentVars ?? [])
      .map((r) => Number(r.id))
      .filter((vid) => !savedVarIds.has(vid));

    if (removedIds.length > 0) {
      await supabase
        .from("variasi_barang")
        .update({ aktif: false })
        .in("id", removedIds);
    }
  }

  return { ok: true, id: String(barangDbId) };
}

export async function syncSoftDeleteBarangInSupabase(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured() || !isNumericDbId(id)) return { ok: true };
  const supabase = createClient();
  if (!supabase) return { ok: true };

  const { error } = await supabase
    .from("barang")
    .update({
      dihapus_pada: new Date().toISOString(),
      aktif: false,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", Number(id));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncAddUnitsToVariasiInSupabase(
  variasiId: string,
  qty: number,
  kondisiLabel: KondisiUnitLabel,
  catatan: string
): Promise<{ ok: boolean; codes?: string[]; error?: string }> {
  if (!isSupabaseConfigured() || !isNumericDbId(variasiId)) return { ok: true };
  const supabase = createClient();
  if (!supabase) return { ok: true };

  const varIdNum = Number(variasiId);
  const { data: varRow, error: varErr } = await supabase
    .from("variasi_barang")
    .select("id, kode_variasi, awalan_kode_unit, unit_terakhir")
    .eq("id", varIdNum)
    .single();

  if (varErr || !varRow) {
    return { ok: false, error: varErr?.message || "Variasi tidak ditemukan." };
  }

  const rawPrefix = (
    varRow.awalan_kode_unit || `${varRow.kode_variasi}-`
  ).trim();
  const startCounter = Number(varRow.unit_terakhir ?? 0);
  const kondisiDb = labelToDbKondisi(kondisiLabel);

  const unitRowsToInsert: Array<{
    variasi_id: number;
    kode_unit: string;
    kondisi: KondisiUnitDB;
    catatan: string | null;
  }> = [];

  for (let i = 1; i <= qty; i++) {
    const num = startCounter + i;
    unitRowsToInsert.push({
      variasi_id: varIdNum,
      kode_unit: `${rawPrefix}${String(num).padStart(3, "0")}`,
      kondisi: kondisiDb,
      catatan: catatan.trim() || null,
    });
  }

  const { error: insErr } = await supabase
    .from("unit_barang")
    .insert(unitRowsToInsert);
  if (insErr) return { ok: false, error: insErr.message };

  await supabase
    .from("variasi_barang")
    .update({ unit_terakhir: startCounter + qty })
    .eq("id", varIdNum);

  const pengguna = await getCurrentPenggunaInfo(supabase);
  const firstCode = unitRowsToInsert[0]?.kode_unit;
  const lastCode = unitRowsToInsert[unitRowsToInsert.length - 1]?.kode_unit;
  const rangeLabel = qty > 1 ? `${firstCode}–${lastCode}` : firstCode;

  await supabase.from("riwayat_stok").insert({
    variasi_id: varIdNum,
    jenis: "tambah",
    jumlah: qty,
    stok_sebelum: startCounter,
    stok_sesudah: startCounter + qty,
    alasan: `Penambahan +${qty} unit fisik (${rangeLabel})`,
    keterangan: catatan.trim() || `Penambahan +${qty} unit (${rangeLabel})`,
    pengguna_id: pengguna.id,
  });

  return { ok: true, codes: unitRowsToInsert.map((u) => u.kode_unit) };
}

export async function syncUpdateUnitConditionInSupabase(
  unitId: string,
  kondisiLama: KondisiUnitLabel,
  kondisiBaru: KondisiUnitLabel,
  catatan: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured() || !isNumericDbId(unitId)) return { ok: true };
  const supabase = createClient();
  if (!supabase) return { ok: true };

  const unitIdNum = Number(unitId);
  const { error: updErr } = await supabase
    .from("unit_barang")
    .update({
      kondisi: labelToDbKondisi(kondisiBaru),
      catatan: catatan.trim() || null,
    })
    .eq("id", unitIdNum);

  if (updErr) return { ok: false, error: updErr.message };

  const pengguna = await getCurrentPenggunaInfo(supabase);
  await supabase.from("riwayat_kondisi_unit").insert({
    unit_id: unitIdNum,
    kondisi_lama: labelToDbKondisi(kondisiLama),
    kondisi_baru: labelToDbKondisi(kondisiBaru),
    pengguna_id: pengguna.id,
    catatan: catatan.trim() || null,
  });

  return { ok: true };
}

export async function syncAdjustJualStockInSupabase(
  variasiId: string,
  oldStock: number,
  newStock: number,
  jenisMutasi: "tambah" | "kurang" | "penyesuaian",
  alasan: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured() || !isNumericDbId(variasiId)) return { ok: true };
  const supabase = createClient();
  if (!supabase) return { ok: true };

  const varIdNum = Number(variasiId);
  const { error: updErr } = await supabase
    .from("variasi_barang")
    .update({ stok_jual: newStock })
    .eq("id", varIdNum);

  if (updErr) return { ok: false, error: updErr.message };

  const pengguna = await getCurrentPenggunaInfo(supabase);
  const qtyChange = Math.abs(newStock - oldStock);

  await supabase.from("riwayat_stok").insert({
    variasi_id: varIdNum,
    jenis: jenisMutasi,
    jumlah: qtyChange,
    stok_sebelum: oldStock,
    stok_sesudah: newStock,
    alasan: alasan.trim() || "Penyesuaian stok",
    keterangan: alasan.trim() || "Penyesuaian stok barang jual",
    pengguna_id: pengguna.id,
  });

  return { ok: true };
}

export async function syncSavePaketToSupabase(
  record: PaketRecord,
  itemsInput?: Array<{ variasiId?: string; barangId?: string; nama: string; qty: number }>
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) return { ok: true, id: record.id };
  const supabase = createClient();
  if (!supabase) return { ok: true, id: record.id };

  const fotoUrl = await uploadImageDataUrlIfNeeded(
    supabase,
    "paket",
    record.kode,
    record.foto
  );

  let paketDbId: number;
  if (isNumericDbId(record.id)) {
    paketDbId = Number(record.id);
    const { error: updErr } = await supabase
      .from("paket")
      .update({
        kode: record.kode.trim(),
        nama: record.nama.trim(),
        deskripsi: record.deskripsi || null,
        harga_sewa: Math.max(0, Number(record.hargaPerHari) || 0),
        foto: fotoUrl,
        aktif: record.status === "aktif",
        diubah_pada: new Date().toISOString(),
      })
      .eq("id", paketDbId);
    if (updErr) return { ok: false, error: updErr.message };
  } else {
    const { data: existingByKode } = await supabase
      .from("paket")
      .select("id")
      .eq("kode", record.kode.trim())
      .maybeSingle();

    if (existingByKode) {
      paketDbId = Number(existingByKode.id);
      const { error: updErr } = await supabase
        .from("paket")
        .update({
          nama: record.nama.trim(),
          deskripsi: record.deskripsi || null,
          harga_sewa: Math.max(0, Number(record.hargaPerHari) || 0),
          foto: fotoUrl,
          aktif: record.status === "aktif",
          diubah_pada: new Date().toISOString(),
        })
        .eq("id", paketDbId);
      if (updErr) return { ok: false, error: updErr.message };
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from("paket")
        .insert({
          kode: record.kode.trim(),
          nama: record.nama.trim(),
          deskripsi: record.deskripsi || null,
          harga_sewa: Math.max(0, Number(record.hargaPerHari) || 0),
          foto: fotoUrl,
          aktif: record.status === "aktif",
        })
        .select("id")
        .single();
      if (insErr || !inserted) {
        return {
          ok: false,
          error: insErr?.message || "Gagal menyimpan paket penyewaan.",
        };
      }
      paketDbId = Number(inserted.id);
    }
  }

  // Sinkronkan paket_isi jika ada daftar items
  const resolvedItems = itemsInput ?? [];
  if (resolvedItems.length > 0) {
    const { data: allVars } = await supabase
      .from("variasi_barang")
      .select("id, barang_id, kode_variasi, barang!inner(id, nama, jenis)")
      .eq("aktif", true);

    const isiRows: Array<{
      paket_id: number;
      variasi_id: number;
      jumlah: number;
    }> = [];
    const seenVar = new Map<number, number>();

    resolvedItems.forEach((it) => {
      let varIdNum: number | null = isNumericDbId(it.variasiId)
        ? Number(it.variasiId)
        : null;

      if (!varIdNum && isNumericDbId(it.barangId)) {
        const matched = (allVars ?? []).find(
          (v) => String(v.barang_id) === String(it.barangId)
        );
        if (matched) varIdNum = Number(matched.id);
      }

      if (!varIdNum && it.nama) {
        const cleanNama = it.nama.split("(")[0].trim().toLowerCase();
        const matched = (allVars ?? []).find((v) => {
          const bObj = Array.isArray(v.barang) ? v.barang[0] : v.barang;
          const bName =
            bObj && typeof bObj === "object" && "nama" in bObj
              ? String((bObj as { nama: string }).nama).toLowerCase()
              : "";
          return (
            bName === cleanNama ||
            bName.includes(cleanNama) ||
            cleanNama.includes(bName)
          );
        });
        if (matched) varIdNum = Number(matched.id);
      }

      if (varIdNum) {
        seenVar.set(
          varIdNum,
          (seenVar.get(varIdNum) || 0) + Math.max(1, Number(it.qty) || 1)
        );
      }
    });

    seenVar.forEach((jumlah, variasi_id) => {
      isiRows.push({ paket_id: paketDbId, variasi_id, jumlah });
    });

    await supabase.from("paket_isi").delete().eq("paket_id", paketDbId);
    if (isiRows.length > 0) {
      const { error: isiErr } = await supabase
        .from("paket_isi")
        .insert(isiRows);
      if (isiErr) {
        console.warn("Gagal menyimpan isi paket:", isiErr.message);
      }
    }
  }

  return { ok: true, id: String(paketDbId) };
}

export async function syncToggleStatusPaketInSupabase(
  id: string,
  nextAktif: boolean
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured() || !isNumericDbId(id)) return { ok: true };
  const supabase = createClient();
  if (!supabase) return { ok: true };

  const { error } = await supabase
    .from("paket")
    .update({ aktif: nextAktif, diubah_pada: new Date().toISOString() })
    .eq("id", Number(id));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
