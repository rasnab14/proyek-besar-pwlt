import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import type { PelangganRecord, RiwayatTransaksiPelanggan } from "./types";

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export async function fetchAllPelangganFromSupabase(): Promise<
  PelangganRecord[] | null
> {
  if (!isSupabaseConfigured()) return null;
  const supabase = createClient();
  if (!supabase) return null;

  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return null;

  const [plgRes, sewaRes, jualRes] = await Promise.all([
    supabase
      .from("pelanggan")
      .select("id, kode, nama, telepon, alamat, instansi, catatan, dibuat_pada")
      .order("id", { ascending: false }),
    supabase
      .from("transaksi_sewa")
      .select(
        "id, kode, pelanggan_id, status, tgl_mulai, durasi_hari, total_sewa, total_biaya_tambahan, jaminan_jenis, catatan, transaksi_sewa_item(nama_snapshot, jumlah, harga_satuan, subtotal)"
      )
      .order("id", { ascending: false }),
    supabase
      .from("transaksi_jual")
      .select(
        "id, kode, pelanggan_id, waktu, total, status_pembayaran, catatan, transaksi_jual_item(nama_snapshot, jumlah, harga_satuan, subtotal)"
      )
      .order("id", { ascending: false }),
  ]);

  if (plgRes.error) {
    console.warn("Gagal memuat pelanggan dari Supabase:", plgRes.error.message);
    return null;
  }

  const sewaByPelanggan = new Map<string, RiwayatTransaksiPelanggan[]>();
  const jualByPelanggan = new Map<string, RiwayatTransaksiPelanggan[]>();

  (sewaRes.data ?? []).forEach((s) => {
    const pId = String(s.pelanggan_id);
    const itemsArr = Array.isArray(s.transaksi_sewa_item)
      ? s.transaksi_sewa_item
      : [];
    const riwayatItem: RiwayatTransaksiPelanggan = {
      id: `sewa-${s.id}`,
      kode: s.kode,
      jenis: "sewa",
      tanggal: formatShortDate(s.tgl_mulai),
      durasi: `${s.durasi_hari} periode`,
      items:
        itemsArr.map((it) => `${it.nama_snapshot} ×${it.jumlah}`).join(", ") ||
        "—",
      rincianItems: itemsArr.map((it) => ({
        nama: it.nama_snapshot,
        qty: Number(it.jumlah) || 1,
        tarif: Number(it.harga_satuan) || 0,
        subtotal: Number(it.subtotal) || 0,
      })),
      total: Number(s.total_sewa ?? 0) + Number(s.total_biaya_tambahan ?? 0),
      status: String(s.status),
      jaminan: s.jaminan_jenis || undefined,
      catatan: s.catatan || undefined,
    };
    if (!sewaByPelanggan.has(pId)) sewaByPelanggan.set(pId, []);
    sewaByPelanggan.get(pId)?.push(riwayatItem);
  });

  (jualRes.data ?? []).forEach((j) => {
    if (!j.pelanggan_id) return;
    const pId = String(j.pelanggan_id);
    const itemsArr = Array.isArray(j.transaksi_jual_item)
      ? j.transaksi_jual_item
      : [];
    const riwayatItem: RiwayatTransaksiPelanggan = {
      id: `jual-${j.id}`,
      kode: j.kode,
      jenis: "jual",
      tanggal: formatShortDate(j.waktu),
      items:
        itemsArr.map((it) => `${it.nama_snapshot} ×${it.jumlah}`).join(", ") ||
        "—",
      rincianItems: itemsArr.map((it) => ({
        nama: it.nama_snapshot,
        qty: Number(it.jumlah) || 1,
        tarif: Number(it.harga_satuan) || 0,
        subtotal: Number(it.subtotal) || 0,
      })),
      total: Number(j.total ?? 0),
      status: String(j.status_pembayaran),
      catatan: j.catatan || undefined,
    };
    if (!jualByPelanggan.has(pId)) jualByPelanggan.set(pId, []);
    jualByPelanggan.get(pId)?.push(riwayatItem);
  });

  return (plgRes.data ?? []).map((p) => {
    const idStr = String(p.id);
    const sewaLogs = sewaByPelanggan.get(idStr) ?? [];
    const jualLogs = jualByPelanggan.get(idStr) ?? [];
    return {
      id: idStr,
      kode: p.kode,
      nama: p.nama,
      telepon: p.telepon,
      alamat: p.alamat || "—",
      instansi: p.instansi || undefined,
      catatan: p.catatan || undefined,
      transaksiSewa: sewaLogs.length,
      transaksiJual: jualLogs.length,
      dibuatPada: p.dibuat_pada ? String(p.dibuat_pada).split("T")[0] : undefined,
      riwayatTransaksi: [...sewaLogs, ...jualLogs],
    };
  });
}

export async function syncUpsertPelangganToSupabase(
  record: PelangganRecord
): Promise<{ ok: true; id: string; kode: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: true, id: record.id, kode: record.kode };
  }
  const supabase = createClient();
  if (!supabase) {
    return { ok: true, id: record.id, kode: record.kode };
  }

  const namaClean = record.nama.trim();
  const teleponClean = record.telepon.trim();
  const alamatClean =
    record.alamat && record.alamat.trim() !== "-" && record.alamat.trim() !== "—"
      ? record.alamat.trim()
      : null;

  if (isNumericDbId(record.id)) {
    const { data, error } = await supabase
      .from("pelanggan")
      .update({
        nama: namaClean,
        telepon: teleponClean,
        alamat: alamatClean,
        instansi: record.instansi?.trim() || null,
        catatan: record.catatan?.trim() || null,
      })
      .eq("id", Number(record.id))
      .select("id, kode")
      .single();
    if (error || !data) {
      return { ok: false, error: error?.message || "Gagal memperbarui pelanggan." };
    }
    return { ok: true, id: String(data.id), kode: data.kode };
  }

  // Cek apakah nomor telepon sudah terdaftar (constraint uq_pelanggan_telepon)
  const { data: existingByPhone } = await supabase
    .from("pelanggan")
    .select("id, kode, alamat")
    .eq("telepon", teleponClean)
    .maybeSingle();

  if (existingByPhone) {
    if (alamatClean && !existingByPhone.alamat) {
      await supabase
        .from("pelanggan")
        .update({ alamat: alamatClean })
        .eq("id", existingByPhone.id);
    }
    return {
      ok: true,
      id: String(existingByPhone.id),
      kode: existingByPhone.kode,
    };
  }

  // Biarkan database men-generate kode PL-XXXX melalui DEFAULT sequence bila kode masih sementara
  const insertPayload: Record<string, unknown> = {
    nama: namaClean,
    telepon: teleponClean,
    alamat: alamatClean,
    instansi: record.instansi?.trim() || null,
    catatan: record.catatan?.trim() || null,
  };
  if (record.kode && /^PL-\d+$/i.test(record.kode.trim())) {
    insertPayload.kode = record.kode.trim().toUpperCase();
  }

  const { data: inserted, error } = await supabase
    .from("pelanggan")
    .insert(insertPayload)
    .select("id, kode")
    .single();

  if (error || !inserted) {
    return { ok: false, error: error?.message || "Gagal menyimpan pelanggan." };
  }
  return { ok: true, id: String(inserted.id), kode: inserted.kode };
}
