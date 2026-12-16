import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import { resolveCurrentStaffActor } from "@/features/pengeluaran/pengeluaranSupabase";
import type {
  MetodePembayaranJual,
  PelangganJual,
  TransaksiJualItem,
  TransaksiJualRecord,
} from "./types";

interface DbTransaksiJualRow {
  id: number;
  kode: string;
  pelanggan_id: number | null;
  waktu: string;
  diskon: number;
  total: number;
  nominal_bayar: number;
  total_dibayar: number;
  kembalian: number;
  status_pembayaran: string;
  catatan: string | null;
  dibuat_oleh: number | null;
  diubah_pada: string;
}

interface DbTransaksiJualItemRow {
  id: number;
  jual_id: number;
  variasi_id: number;
  nama_snapshot: string;
  jumlah: number;
  harga_satuan: number;
  subtotal: number;
}

interface DbPembayaranJualRow {
  id: number;
  jual_id: number | null;
  metode: string;
  nominal: number;
  waktu: string;
}

interface DbPelangganSimple {
  id: number;
  nama: string;
  telepon: string;
  alamat: string | null;
}

interface DbVariasiSimple {
  id: number;
  barang_id: number;
  kode_variasi: string | null;
  stok_jual: number;
}

interface DbBarangSimple {
  id: number;
  kode: string;
  kategori_id: number;
}

interface DbKategoriSimple {
  id: number;
  nama: string;
}

interface DbPenggunaSimple {
  id: number;
  nama_lengkap: string;
}

function formatWaktuJualDisplay(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function normalizeMetodeJual(raw: string | null | undefined): MetodePembayaranJual {
  const lower = String(raw || "").toLowerCase();
  if (lower === "qris") return "qris";
  if (lower === "transfer") return "transfer";
  return "tunai";
}

async function resolveOrInsertPelangganId(
  client: SupabaseClient,
  pelanggan: PelangganJual
): Promise<number | null> {
  const namaClean = (pelanggan.nama || "").trim();
  if (!namaClean || namaClean.toLowerCase() === "pelanggan umum") {
    return null;
  }

  const phoneClean = (pelanggan.telepon || "").trim();
  if (phoneClean) {
    const { data: byPhone } = await client
      .from("pelanggan")
      .select("id")
      .eq("telepon", phoneClean)
      .is("dihapus_pada", null)
      .maybeSingle<{ id: number }>();
    if (byPhone) return Number(byPhone.id);
  }

  const { data: byName } = await client
    .from("pelanggan")
    .select("id")
    .ilike("nama", namaClean)
    .is("dihapus_pada", null)
    .maybeSingle<{ id: number }>();
  if (byName) return Number(byName.id);

  // Quick-insert ke tabel pelanggan jika diisi dari kasir (telepon unik fallback)
  const effectivePhone = phoneClean || `0800${Date.now().toString().slice(-8)}`;
  const { data: inserted, error } = await client
    .from("pelanggan")
    .insert({
      nama: namaClean,
      telepon: effectivePhone,
      alamat: pelanggan.alamat?.trim() || null,
    })
    .select("id")
    .single<{ id: number }>();

  if (error || !inserted) {
    return null;
  }
  return Number(inserted.id);
}

async function adjustVariasiStokJual(
  client: SupabaseClient,
  variasiId: number,
  delta: number,
  jenis: "terjual" | "penyesuaian" | "tambah",
  alasan: string,
  keterangan: string,
  actorId: number | null
): Promise<void> {
  if (!delta) return;
  const { data: varRow, error: varErr } = await client
    .from("variasi_barang")
    .select("id, stok_jual")
    .eq("id", variasiId)
    .single<{ id: number; stok_jual: number }>();

  if (varErr || !varRow) {
    throw new Error(`Variasi produk ID ${variasiId} tidak ditemukan di database.`);
  }

  const nextStok = Math.max(0, Number(varRow.stok_jual || 0) + delta);
  const { error: updErr } = await client
    .from("variasi_barang")
    .update({ stok_jual: nextStok })
    .eq("id", variasiId);

  if (updErr) {
    throw new Error(`Gagal memperbarui stok variasi: ${updErr.message}`);
  }

  const { error: logErr } = await client.from("riwayat_stok").insert({
    variasi_id: variasiId,
    jenis,
    jumlah: delta,
    alasan,
    keterangan,
    pengguna_id: actorId,
  });

  if (logErr) {
    console.warn("[jualSupabase] Gagal mencatat riwayat_stok:", logErr.message);
  }
}

export async function fetchAllTransaksiJualFromSupabase(): Promise<TransaksiJualRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const [jualRes, itemRes, payRes, pelRes, userRes, varRes, barRes, katRes] = await Promise.all([
    client
      .from("transaksi_jual")
      .select(
        "id, kode, pelanggan_id, waktu, diskon, total, nominal_bayar, total_dibayar, kembalian, status_pembayaran, catatan, dibuat_oleh, diubah_pada"
      )
      .order("waktu", { ascending: false })
      .order("id", { ascending: false }),
    client
      .from("transaksi_jual_item")
      .select("id, jual_id, variasi_id, nama_snapshot, jumlah, harga_satuan, subtotal")
      .order("id", { ascending: true }),
    client
      .from("pembayaran")
      .select("id, jual_id, metode, nominal, waktu")
      .not("jual_id", "is", null)
      .order("id", { ascending: false }),
    client.from("pelanggan").select("id, nama, telepon, alamat"),
    client.from("pengguna").select("id, nama_lengkap"),
    client.from("variasi_barang").select("id, barang_id, kode_variasi, stok_jual"),
    client.from("barang").select("id, kode, kategori_id"),
    client.from("kategori_barang").select("id, nama"),
  ]);

  if (jualRes.error) {
    throw new Error(`Gagal memuat transaksi penjualan: ${jualRes.error.message}`);
  }
  if (itemRes.error) {
    throw new Error(`Gagal memuat item penjualan: ${itemRes.error.message}`);
  }

  const jualRows = (jualRes.data || []) as DbTransaksiJualRow[];
  const itemRows = (itemRes.data || []) as DbTransaksiJualItemRow[];
  const payRows = (payRes.data || []) as DbPembayaranJualRow[];
  const pelRows = (pelRes.data || []) as DbPelangganSimple[];
  const userRows = (userRes.data || []) as DbPenggunaSimple[];
  const varRows = (varRes.data || []) as DbVariasiSimple[];
  const barRows = (barRes.data || []) as DbBarangSimple[];
  const katRows = (katRes.data || []) as DbKategoriSimple[];

  const pelMap = new Map<number, DbPelangganSimple>();
  pelRows.forEach((p) => pelMap.set(Number(p.id), p));

  const userMap = new Map<number, string>();
  userRows.forEach((u) => userMap.set(Number(u.id), u.nama_lengkap));

  const katMap = new Map<number, string>();
  katRows.forEach((k) => katMap.set(Number(k.id), k.nama));

  const barMap = new Map<number, DbBarangSimple>();
  barRows.forEach((b) => barMap.set(Number(b.id), b));

  const varMap = new Map<number, DbVariasiSimple>();
  varRows.forEach((v) => varMap.set(Number(v.id), v));

  const itemsByJual = new Map<number, TransaksiJualItem[]>();
  itemRows.forEach((it) => {
    const jId = Number(it.jual_id);
    const v = varMap.get(Number(it.variasi_id));
    const b = v ? barMap.get(Number(v.barang_id)) : undefined;
    const katNama = b ? katMap.get(Number(b.kategori_id)) || "Perlengkapan" : "Perlengkapan";

    const mappedItem: TransaksiJualItem = {
      id: String(it.variasi_id),
      kode: v?.kode_variasi || b?.kode || `VAR-${it.variasi_id}`,
      nama: it.nama_snapshot,
      kategori: katNama,
      jumlah: Number(it.jumlah) || 1,
      hargaSatuan: Number(it.harga_satuan) || 0,
      subtotal: Number(it.subtotal) || 0,
    };

    const existingList = itemsByJual.get(jId) || [];
    existingList.push(mappedItem);
    itemsByJual.set(jId, existingList);
  });

  const payByJual = new Map<number, DbPembayaranJualRow>();
  payRows.forEach((p) => {
    if (p.jual_id && !payByJual.has(Number(p.jual_id))) {
      payByJual.set(Number(p.jual_id), p);
    }
  });

  return jualRows.map((row) => {
    const jId = Number(row.id);
    const items = itemsByJual.get(jId) || [];
    const pel = row.pelanggan_id ? pelMap.get(Number(row.pelanggan_id)) : undefined;
    const pay = payByJual.get(jId);
    const subtotal = items.reduce((acc, it) => acc + it.subtotal, 0);
    const total = Number(row.total) || 0;
    const nominalBayar = Number(row.nominal_bayar) || total;
    const kembalian = Number(row.kembalian) || Math.max(0, nominalBayar - total);
    const barangRingkasan =
      items.length > 0
        ? items.map((it) => `${it.nama} ×${it.jumlah}`).join(", ")
        : "-";

    return {
      id: String(jId),
      kode: row.kode,
      waktu: formatWaktuJualDisplay(row.waktu),
      pelanggan: pel
        ? {
            nama: pel.nama,
            telepon: pel.telepon || "",
            alamat: pel.alamat || "",
          }
        : {
            nama: "Pelanggan Umum",
            telepon: "",
            alamat: "",
          },
      kasir: (row.dibuat_oleh ? userMap.get(Number(row.dibuat_oleh)) : undefined) || "Admin Toko",
      items,
      barangRingkasan,
      subtotal,
      diskon: Number(row.diskon) || 0,
      total,
      nominalBayar,
      kembalian,
      metodeBayar: normalizeMetodeJual(pay?.metode),
      status: "selesai",
      catatan: row.catatan || undefined,
    };
  });
}

export interface CreateTransaksiJualPayload {
  pelanggan: PelangganJual;
  items: TransaksiJualItem[];
  diskon: number;
  nominalBayar: number;
  metodeBayar: MetodePembayaranJual;
  catatan?: string;
  kasir?: string;
  waktu?: string;
}

async function resolveVariasiIdForItem(
  client: SupabaseClient,
  item: TransaksiJualItem
): Promise<number> {
  if (isNumericDbId(item.id)) {
    return Number(item.id);
  }
  if (item.kode) {
    const { data } = await client
      .from("variasi_barang")
      .select("id")
      .ilike("kode_variasi", item.kode.trim())
      .maybeSingle<{ id: number }>();
    if (data) return Number(data.id);
  }
  throw new Error(
    `Produk "${item.nama}" belum terhubung dengan variasi produk di database.`
  );
}

export async function syncCreateTransaksiJualToSupabase(
  payload: CreateTransaksiJualPayload
): Promise<TransaksiJualRecord> {
  const client = createClient();
  if (!client) {
    throw new Error("Koneksi Supabase belum tersedia.");
  }

  const actor = await resolveCurrentStaffActor(client);
  const pelangganId = await resolveOrInsertPelangganId(client, payload.pelanggan);

  const resolvedVariasiIds = await Promise.all(
    payload.items.map((it) => resolveVariasiIdForItem(client, it))
  );

  const subtotal = payload.items.reduce((acc, it) => acc + it.subtotal, 0);
  const diskon = Math.max(0, Math.round(payload.diskon || 0));
  const total = Math.max(0, subtotal - diskon);
  const nominalBayar = Math.max(0, Math.round(payload.nominalBayar || 0));
  const kembalian = Math.max(0, nominalBayar - total);
  const nettoDibayar = Math.min(nominalBayar, total);

  const waktuIso =
    payload.waktu && /^\d{4}-\d{2}-\d{2}$/.test(payload.waktu)
      ? `${payload.waktu}T${new Date().toTimeString().slice(0, 8)}`
      : new Date().toISOString();

  const { data: jualRow, error: jualErr } = await client
    .from("transaksi_jual")
    .insert({
      pelanggan_id: pelangganId,
      waktu: waktuIso,
      diskon,
      total,
      nominal_bayar: nominalBayar,
      total_dibayar: 0,
      kembalian,
      status_pembayaran: total === 0 ? "lunas" : "belum_dibayar",
      catatan: payload.catatan?.trim() || null,
      dibuat_oleh: actor.id,
    })
    .select("*")
    .single<DbTransaksiJualRow>();

  if (jualErr || !jualRow) {
    throw new Error(jualErr?.message || "Gagal membuat transaksi penjualan.");
  }

  try {
    const itemInserts = payload.items.map((it, idx) => ({
      jual_id: jualRow.id,
      variasi_id: resolvedVariasiIds[idx],
      nama_snapshot: it.nama,
      jumlah: Math.max(1, Math.round(it.jumlah)),
      harga_satuan: Math.max(0, Math.round(it.hargaSatuan)),
      subtotal: Math.max(0, Math.round(it.subtotal)),
    }));

    const { error: itemErr } = await client
      .from("transaksi_jual_item")
      .insert(itemInserts);
    if (itemErr) {
      throw new Error(`Gagal menyimpan item penjualan: ${itemErr.message}`);
    }

    for (let i = 0; i < payload.items.length; i++) {
      const it = payload.items[i];
      await adjustVariasiStokJual(
        client,
        resolvedVariasiIds[i],
        -Math.max(1, Math.round(it.jumlah)),
        "terjual",
        "Penjualan Ritel",
        `Transaksi ${jualRow.kode}`,
        actor.id
      );
    }

    if (nettoDibayar > 0) {
      const { error: payErr } = await client.from("pembayaran").insert({
        jenis: "penjualan",
        metode: payload.metodeBayar,
        nominal: nettoDibayar,
        waktu: jualRow.waktu,
        jual_id: jualRow.id,
        keterangan: `Pembayaran penjualan ritel ${jualRow.kode}`,
        dicatat_oleh: actor.id,
      });
      if (payErr) {
        throw new Error(`Gagal mencatat pembayaran: ${payErr.message}`);
      }
    }
  } catch (err) {
    // Rollback transaksi induk jika item/stok gagal
    await client.from("pembayaran").delete().eq("jual_id", jualRow.id);
    await client.from("transaksi_jual").delete().eq("id", jualRow.id);
    throw err;
  }

  return {
    id: String(jualRow.id),
    kode: jualRow.kode,
    waktu: formatWaktuJualDisplay(jualRow.waktu),
    pelanggan: payload.pelanggan,
    kasir: actor.nama || payload.kasir || "Admin Toko",
    items: payload.items.map((it, idx) => ({
      ...it,
      id: String(resolvedVariasiIds[idx]),
    })),
    barangRingkasan: payload.items.map((it) => `${it.nama} ×${it.jumlah}`).join(", "),
    subtotal,
    diskon,
    total,
    nominalBayar,
    kembalian,
    metodeBayar: payload.metodeBayar,
    status: "selesai",
    catatan: payload.catatan,
  };
}

export async function syncUpdateTransaksiJualToSupabase(
  id: string,
  payload: CreateTransaksiJualPayload
): Promise<TransaksiJualRecord> {
  if (!isNumericDbId(id)) {
    throw new Error("ID transaksi penjualan tidak valid untuk diperbarui.");
  }
  const jualId = Number(id);
  const client = createClient();
  if (!client) {
    throw new Error("Koneksi Supabase belum tersedia.");
  }

  const actor = await resolveCurrentStaffActor(client);
  const pelangganId = await resolveOrInsertPelangganId(client, payload.pelanggan);

  const { data: existingJual, error: exErr } = await client
    .from("transaksi_jual")
    .select("id, kode, waktu, dibuat_oleh")
    .eq("id", jualId)
    .single<{ id: number; kode: string; waktu: string; dibuat_oleh: number | null }>();

  if (exErr || !existingJual) {
    throw new Error("Transaksi penjualan tidak ditemukan di database.");
  }

  const { data: oldItems } = await client
    .from("transaksi_jual_item")
    .select("id, variasi_id, jumlah")
    .eq("jual_id", jualId);

  const oldQtyByVar = new Map<number, number>();
  ((oldItems || []) as Array<{ id: number; variasi_id: number; jumlah: number }>).forEach(
    (it) => {
      const vId = Number(it.variasi_id);
      oldQtyByVar.set(vId, (oldQtyByVar.get(vId) || 0) + Number(it.jumlah));
    }
  );

  const resolvedVariasiIds = await Promise.all(
    payload.items.map((it) => resolveVariasiIdForItem(client, it))
  );

  const newQtyByVar = new Map<number, number>();
  payload.items.forEach((it, idx) => {
    const vId = resolvedVariasiIds[idx];
    newQtyByVar.set(vId, (newQtyByVar.get(vId) || 0) + Math.max(1, Math.round(it.jumlah)));
  });

  // Hitung selisih stok per variasi: delta = oldQty - newQty
  const allVarIds = new Set<number>([...oldQtyByVar.keys(), ...newQtyByVar.keys()]);
  for (const vId of allVarIds) {
    const oldQty = oldQtyByVar.get(vId) || 0;
    const newQty = newQtyByVar.get(vId) || 0;
    const delta = oldQty - newQty;
    if (delta !== 0) {
      await adjustVariasiStokJual(
        client,
        vId,
        delta,
        "penyesuaian",
        "Koreksi Penjualan Ritel",
        `Perubahan item pada transaksi ${existingJual.kode}`,
        actor.id
      );
    }
  }

  // Ganti item
  const { error: delItemsErr } = await client
    .from("transaksi_jual_item")
    .delete()
    .eq("jual_id", jualId);
  if (delItemsErr) {
    throw new Error(`Gagal memperbarui daftar item: ${delItemsErr.message}`);
  }

  const itemInserts = payload.items.map((it, idx) => ({
    jual_id: jualId,
    variasi_id: resolvedVariasiIds[idx],
    nama_snapshot: it.nama,
    jumlah: Math.max(1, Math.round(it.jumlah)),
    harga_satuan: Math.max(0, Math.round(it.hargaSatuan)),
    subtotal: Math.max(0, Math.round(it.subtotal)),
  }));

  const { error: insItemsErr } = await client
    .from("transaksi_jual_item")
    .insert(itemInserts);
  if (insItemsErr) {
    throw new Error(`Gagal menyimpan item hasil koreksi: ${insItemsErr.message}`);
  }

  const subtotal = payload.items.reduce((acc, it) => acc + it.subtotal, 0);
  const diskon = Math.max(0, Math.round(payload.diskon || 0));
  const total = Math.max(0, subtotal - diskon);
  const nominalBayar = Math.max(0, Math.round(payload.nominalBayar || 0));
  const kembalian = Math.max(0, nominalBayar - total);
  const nettoDibayar = Math.min(nominalBayar, total);

  const { error: updErr } = await client
    .from("transaksi_jual")
    .update({
      pelanggan_id: pelangganId,
      diskon,
      total,
      nominal_bayar: nominalBayar,
      kembalian,
      catatan: payload.catatan?.trim() || null,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", jualId);

  if (updErr) {
    throw new Error(`Gagal memperbarui transaksi penjualan: ${updErr.message}`);
  }

  // Sinkronkan pembayaran
  await client.from("pembayaran").delete().eq("jual_id", jualId);
  if (nettoDibayar > 0) {
    await client.from("pembayaran").insert({
      jenis: "penjualan",
      metode: payload.metodeBayar,
      nominal: nettoDibayar,
      waktu: existingJual.waktu,
      jual_id: jualId,
      keterangan: `Pembayaran koreksi ${existingJual.kode}`,
      dicatat_oleh: actor.id,
    });
  } else {
    await client
      .from("transaksi_jual")
      .update({ total_dibayar: 0, status_pembayaran: total === 0 ? "lunas" : "belum_dibayar" })
      .eq("id", jualId);
  }

  return {
    id: String(jualId),
    kode: existingJual.kode,
    waktu: formatWaktuJualDisplay(existingJual.waktu),
    pelanggan: payload.pelanggan,
    kasir: actor.nama || payload.kasir || "Admin Toko",
    items: payload.items.map((it, idx) => ({
      ...it,
      id: String(resolvedVariasiIds[idx]),
    })),
    barangRingkasan: payload.items.map((it) => `${it.nama} ×${it.jumlah}`).join(", "),
    subtotal,
    diskon,
    total,
    nominalBayar,
    kembalian,
    metodeBayar: payload.metodeBayar,
    status: "selesai",
    catatan: payload.catatan,
  };
}

export async function syncQuickEditTransaksiJualToSupabase(
  record: TransaksiJualRecord
): Promise<void> {
  if (!isNumericDbId(record.id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const jualId = Number(record.id);
  const pelangganId = await resolveOrInsertPelangganId(client, record.pelanggan);

  const { error: updErr } = await client
    .from("transaksi_jual")
    .update({
      pelanggan_id: pelangganId,
      catatan: record.catatan?.trim() || null,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", jualId);

  if (updErr) {
    throw new Error(updErr.message);
  }

  const { data: existingPays } = await client
    .from("pembayaran")
    .select("id")
    .eq("jual_id", jualId);

  if (existingPays && existingPays.length > 0) {
    await client
      .from("pembayaran")
      .update({ metode: record.metodeBayar })
      .eq("jual_id", jualId);
  }
}

export async function syncDeleteTransaksiJualFromSupabase(id: string): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const jualId = Number(id);
  const actor = await resolveCurrentStaffActor(client);

  const [{ data: jualRow }, { data: itemRows }] = await Promise.all([
    client
      .from("transaksi_jual")
      .select("id, kode")
      .eq("id", jualId)
      .maybeSingle<{ id: number; kode: string }>(),
    client
      .from("transaksi_jual_item")
      .select("variasi_id, jumlah")
      .eq("jual_id", jualId),
  ]);

  const kodeLabel = jualRow?.kode || `TJ-${jualId}`;
  const items = (itemRows || []) as Array<{ variasi_id: number; jumlah: number }>;

  for (const it of items) {
    await adjustVariasiStokJual(
      client,
      Number(it.variasi_id),
      Math.max(1, Number(it.jumlah)),
      "penyesuaian",
      "Pembatalan Penjualan Ritel",
      `Penghapusan transaksi ${kodeLabel}`,
      actor.id
    );
  }

  const { error: payDelErr } = await client.from("pembayaran").delete().eq("jual_id", jualId);
  if (payDelErr) {
    throw new Error(`Gagal menghapus catatan pembayaran: ${payDelErr.message}`);
  }

  const { error: jualDelErr } = await client.from("transaksi_jual").delete().eq("id", jualId);
  if (jualDelErr) {
    throw new Error(`Gagal menghapus transaksi penjualan: ${jualDelErr.message}`);
  }
}
