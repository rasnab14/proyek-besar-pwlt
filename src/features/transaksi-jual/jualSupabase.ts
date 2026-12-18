import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createClient,
  getBrowserSessionUser,
  getCachedStaffDirectory,
  isSupabaseConfigured,
} from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import { resolveCurrentStaffActor } from "@/features/pengeluaran/pengeluaranSupabase";
import type {
  JualPembayaranEntry,
  MetodePembayaranJual,
  PelangganJual,
  StatusPembayaranJual,
  StatusTransaksiJual,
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

interface DbVariasiWithBarang {
  id: number;
  barang_id: number;
  kode_variasi: string | null;
  stok_jual: number;
  barang:
    | {
        id: number;
        kode: string;
        kategori_id: number;
        kategori_barang: { nama: string } | Array<{ nama: string }> | null;
      }
    | Array<{
        id: number;
        kode: string;
        kategori_id: number;
        kategori_barang: { nama: string } | Array<{ nama: string }> | null;
      }>
    | null;
}

interface DbPenggunaSimple {
  id: number;
  nama_lengkap: string;
}

const JAKARTA_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toJakartaDateIso(iso: string | null | undefined): string {
  if (!iso) return JAKARTA_DATE_FORMATTER.format(new Date());
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return JAKARTA_DATE_FORMATTER.format(d);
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

function normalizeStatusPembayaranJual(raw: string | null | undefined): StatusPembayaranJual {
  const lower = String(raw || "").toLowerCase();
  if (lower === "lunas") return "lunas";
  if (lower === "belum_dibayar") return "belum_dibayar";
  return "belum_lunas";
}

function mapDbStatusToJualStatus(statusPembayaran: string | null | undefined): StatusTransaksiJual {
  return normalizeStatusPembayaranJual(statusPembayaran) === "lunas" ? "selesai" : "belum_lunas";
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
    const { data: byPhone, error: phoneErr } = await client
      .from("pelanggan")
      .select("id")
      .eq("telepon", phoneClean)
      .maybeSingle<{ id: number }>();
    if (!phoneErr && byPhone) return Number(byPhone.id);
  }

  const { data: byName, error: nameErr } = await client
    .from("pelanggan")
    .select("id")
    .ilike("nama", namaClean)
    .maybeSingle<{ id: number }>();
  if (!nameErr && byName) return Number(byName.id);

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

interface BulkStockMutation {
  variasiId: number;
  delta: number;
  stokSebelum?: number;
  kodeVariasi?: string | null;
}

async function applyBulkVariasiStokChanges(
  client: SupabaseClient,
  mutations: BulkStockMutation[],
  jenis: "terjual" | "penyesuaian" | "tambah",
  alasan: string,
  keterangan: string,
  actorId: number | null
): Promise<Array<{ variasiId: number; delta: number; stokSebelum: number }>> {
  const active = mutations.filter((m) => m.delta !== 0);
  if (active.length === 0) return [];

  const needLookupIds = active
    .filter((m) => m.stokSebelum === undefined)
    .map((m) => m.variasiId);

  const fetchedMap = new Map<number, { stok_jual: number; kode_variasi: string | null }>();
  if (needLookupIds.length > 0) {
    const { data: rows, error: fetchErr } = await client
      .from("variasi_barang")
      .select("id, kode_variasi, stok_jual")
      .in("id", needLookupIds);
    if (fetchErr) {
      throw new Error(`Gagal memeriksa stok variasi: ${fetchErr.message}`);
    }
    for (const r of rows || []) {
      fetchedMap.set(Number(r.id), {
        stok_jual: Math.max(0, Number(r.stok_jual || 0)),
        kode_variasi: r.kode_variasi,
      });
    }
  }

  const prepared = active.map((m) => {
    const fetched = fetchedMap.get(m.variasiId);
    if (m.stokSebelum === undefined && !fetched) {
      throw new Error(`Variasi produk ID ${m.variasiId} tidak ditemukan di database.`);
    }
    const stokSebelum =
      m.stokSebelum !== undefined ? Math.max(0, m.stokSebelum) : fetched!.stok_jual;
    const kodeVar = m.kodeVariasi ?? fetched?.kode_variasi ?? null;
    const nextStok = stokSebelum + m.delta;
    if (nextStok < 0) {
      throw new Error(
        `Stok produk ${kodeVar || `ID ${m.variasiId}`} tidak mencukupi (tersedia ${stokSebelum}, dibutuhkan ${Math.abs(m.delta)}).`
      );
    }
    return {
      variasiId: m.variasiId,
      delta: m.delta,
      stokSebelum,
      nextStok,
      kodeVar,
    };
  });

  const results = await Promise.all(
    prepared.map(async (p) => {
      const { data, error } = await client
        .from("variasi_barang")
        .update({ stok_jual: p.nextStok })
        .eq("id", p.variasiId)
        .eq("stok_jual", p.stokSebelum)
        .select("id")
        .maybeSingle<{ id: number }>();
      return { p, data, error };
    })
  );

  const succeeded: Array<{ variasiId: number; delta: number; stokSebelum: number }> = [];
  let firstError: string | null = null;
  for (const res of results) {
    if (!res.error && res.data) {
      succeeded.push({
        variasiId: res.p.variasiId,
        delta: res.p.delta,
        stokSebelum: res.p.stokSebelum,
      });
    } else if (!firstError) {
      firstError = res.error
        ? `Gagal memperbarui stok variasi: ${res.error.message}`
        : `Stok produk ${res.p.kodeVar || `ID ${res.p.variasiId}`} berubah secara bersamaan oleh pengguna lain. Silakan muat ulang dan coba lagi.`;
    }
  }

  if (firstError) {
    await Promise.all(
      succeeded.map((s) =>
        client
          .from("variasi_barang")
          .update({ stok_jual: s.stokSebelum })
          .eq("id", s.variasiId)
      )
    );
    throw new Error(firstError);
  }

  const { error: logErr } = await client.from("riwayat_stok").insert(
    prepared.map((p) => ({
      variasi_id: p.variasiId,
      jenis,
      jumlah: Math.abs(p.delta),
      stok_sebelum: p.stokSebelum,
      stok_sesudah: p.nextStok,
      alasan,
      keterangan,
      pengguna_id: actorId,
    }))
  );

  if (logErr) {
    console.warn("[jualSupabase] Gagal mencatat riwayat_stok:", logErr.message);
  }

  return succeeded;
}

export async function fetchAllTransaksiJualFromSupabase(): Promise<TransaksiJualRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const user = await getBrowserSessionUser(client);
  if (!user) return null;

  const [jualRes, itemRes, payRes, pelRes, staffDir, varRes] = await Promise.all([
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
    getCachedStaffDirectory(client),
    client
      .from("variasi_barang")
      .select("id, barang_id, kode_variasi, stok_jual, barang(id, kode, kategori_id, kategori_barang(nama))"),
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
  const userRows = staffDir as DbPenggunaSimple[];
  const varRows = (varRes.data || []) as unknown as DbVariasiWithBarang[];

  const pelMap = new Map<number, DbPelangganSimple>();
  pelRows.forEach((p) => pelMap.set(Number(p.id), p));

  const userMap = new Map<number, string>();
  userRows.forEach((u) => userMap.set(Number(u.id), u.nama_lengkap));

  const varMap = new Map<
    number,
    { kode_variasi: string | null; barangKode: string | null; kategoriNama: string }
  >();
  varRows.forEach((v) => {
    const barangObj = Array.isArray(v.barang) ? v.barang[0] : v.barang;
    const katObj = barangObj
      ? Array.isArray(barangObj.kategori_barang)
        ? barangObj.kategori_barang[0]
        : barangObj.kategori_barang
      : null;
    varMap.set(Number(v.id), {
      kode_variasi: v.kode_variasi,
      barangKode: barangObj?.kode ?? null,
      kategoriNama: katObj?.nama || "Perlengkapan",
    });
  });

  const itemsByJual = new Map<number, TransaksiJualItem[]>();
  itemRows.forEach((it) => {
    const jId = Number(it.jual_id);
    const vMeta = varMap.get(Number(it.variasi_id));

    const mappedItem: TransaksiJualItem = {
      id: String(it.variasi_id),
      kode: vMeta?.kode_variasi || vMeta?.barangKode || `VAR-${it.variasi_id}`,
      nama: it.nama_snapshot,
      kategori: vMeta?.kategoriNama || "Perlengkapan",
      jumlah: Number(it.jumlah) || 1,
      hargaSatuan: Number(it.harga_satuan) || 0,
      subtotal: Number(it.subtotal) || 0,
    };

    const existingList = itemsByJual.get(jId) || [];
    existingList.push(mappedItem);
    itemsByJual.set(jId, existingList);
  });

  const paysByJual = new Map<number, DbPembayaranJualRow[]>();
  payRows.forEach((p) => {
    if (p.jual_id) {
      const jId = Number(p.jual_id);
      const list = paysByJual.get(jId) || [];
      list.push(p);
      paysByJual.set(jId, list);
    }
  });

  return jualRows.map((row) => {
    const jId = Number(row.id);
    const items = itemsByJual.get(jId) || [];
    const pel = row.pelanggan_id ? pelMap.get(Number(row.pelanggan_id)) : undefined;
    const jualPays = paysByJual.get(jId) || [];
    const pay = jualPays[0];
    const subtotal = items.reduce((acc, it) => acc + it.subtotal, 0);
    const total = Number(row.total) || 0;
    const nominalBayar = Number(row.nominal_bayar) || total;
    const kembalian = Number(row.kembalian) || Math.max(0, nominalBayar - total);
    const statusPembayaran = normalizeStatusPembayaranJual(row.status_pembayaran);
    const rawTotalDibayar = Math.max(0, Number(row.total_dibayar) || 0);
    const totalDibayar =
      statusPembayaran === "lunas"
        ? Math.max(rawTotalDibayar, total)
        : Math.min(total, rawTotalDibayar);
    const pembayaranList: JualPembayaranEntry[] = [...jualPays]
      .sort((a, b) => a.waktu.localeCompare(b.waktu))
      .map((p) => ({
        id: String(p.id),
        metode: normalizeMetodeJual(p.metode),
        nominal: Number(p.nominal) || 0,
        tanggalIso: toJakartaDateIso(p.waktu),
        waktuIso: p.waktu,
      }));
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
      totalDibayar,
      kembalian,
      metodeBayar: normalizeMetodeJual(pay?.metode),
      status: mapDbStatusToJualStatus(row.status_pembayaran),
      statusPembayaran,
      pembayaranList: pembayaranList.length > 0 ? pembayaranList : undefined,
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
  const idClean = String(item.id || "").trim();
  if (isNumericDbId(idClean)) {
    const { data: varById } = await client
      .from("variasi_barang")
      .select("id, barang_id")
      .eq("id", Number(idClean))
      .maybeSingle<{ id: number; barang_id: number }>();
    if (varById) return Number(varById.id);
  }

  if (idClean.startsWith("brg-") && isNumericDbId(idClean.slice(4))) {
    const { data: varByBarang } = await client
      .from("variasi_barang")
      .select("id")
      .eq("barang_id", Number(idClean.slice(4)))
      .eq("aktif", true)
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle<{ id: number }>();
    if (varByBarang) return Number(varByBarang.id);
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

async function resolveVariasiIdsBatch(
  client: SupabaseClient,
  items: TransaksiJualItem[]
): Promise<number[]> {
  const numericIds = Array.from(
    new Set(
      items
        .map((it) => String(it.id || "").trim())
        .filter((s) => isNumericDbId(s))
        .map((s) => Number(s))
    )
  );

  const validIdSet = new Set<number>();
  if (numericIds.length > 0) {
    const { data: rows } = await client
      .from("variasi_barang")
      .select("id")
      .in("id", numericIds);
    (rows || []).forEach((r) => validIdSet.add(Number(r.id)));
  }

  return Promise.all(
    items.map(async (it) => {
      const idClean = String(it.id || "").trim();
      if (isNumericDbId(idClean) && validIdSet.has(Number(idClean))) {
        return Number(idClean);
      }
      return resolveVariasiIdForItem(client, it);
    })
  );
}

export async function syncCreateTransaksiJualToSupabase(
  payload: CreateTransaksiJualPayload
): Promise<TransaksiJualRecord> {
  const client = createClient();
  if (!client) {
    throw new Error("Koneksi Supabase belum tersedia.");
  }

  const [actor, pelangganId, resolvedVariasiIds] = await Promise.all([
    resolveCurrentStaffActor(client),
    resolveOrInsertPelangganId(client, payload.pelanggan),
    resolveVariasiIdsBatch(client, payload.items),
  ]);

  // Pra-validasi stok per variasi agar tidak oversell
  const qtyByVar = new Map<number, number>();
  payload.items.forEach((it, idx) => {
    const vId = resolvedVariasiIds[idx];
    qtyByVar.set(vId, (qtyByVar.get(vId) || 0) + Math.max(1, Math.round(it.jumlah)));
  });
  const { data: stockCheckRows, error: stockCheckErr } = await client
    .from("variasi_barang")
    .select("id, kode_variasi, stok_jual")
    .in("id", Array.from(qtyByVar.keys()));
  if (stockCheckErr) {
    throw new Error(`Gagal memverifikasi stok produk: ${stockCheckErr.message}`);
  }
  const stockMetaByVar = new Map<number, { stokSebelum: number; kodeVariasi: string | null }>();
  for (const [vId, reqQty] of qtyByVar.entries()) {
    const row = (stockCheckRows || []).find((r) => Number(r.id) === vId);
    const avail = Math.max(0, Number(row?.stok_jual || 0));
    if (avail < reqQty) {
      throw new Error(
        `Stok produk ${row?.kode_variasi || `ID ${vId}`} tidak mencukupi (tersedia ${avail}, diminta ${reqQty}).`
      );
    }
    stockMetaByVar.set(vId, {
      stokSebelum: avail,
      kodeVariasi: row?.kode_variasi ?? null,
    });
  }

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

  let appliedStockDeltas: Array<{ variasiId: number; delta: number; stokSebelum: number }> = [];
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

    const stockMutations: BulkStockMutation[] = Array.from(qtyByVar.entries()).map(
      ([vId, reqQty]) => {
        const meta = stockMetaByVar.get(vId);
        return {
          variasiId: vId,
          delta: -reqQty,
          stokSebelum: meta?.stokSebelum,
          kodeVariasi: meta?.kodeVariasi,
        };
      }
    );

    const [, payRes] = await Promise.all([
      applyBulkVariasiStokChanges(
        client,
        stockMutations,
        "terjual",
        "Penjualan Ritel",
        `Transaksi ${jualRow.kode}`,
        actor.id
      ).then((res) => {
        appliedStockDeltas = res;
        return res;
      }),
      nettoDibayar > 0
        ? client.from("pembayaran").insert({
            jenis: "penjualan",
            metode: payload.metodeBayar,
            nominal: nettoDibayar,
            waktu: jualRow.waktu,
            jual_id: jualRow.id,
            keterangan: `Pembayaran penjualan ritel ${jualRow.kode}`,
            dicatat_oleh: actor.id,
          })
        : Promise.resolve({ error: null }),
    ]);

    if (payRes.error) {
      throw new Error(`Gagal mencatat pembayaran: ${payRes.error.message}`);
    }
  } catch (err) {
    if (appliedStockDeltas.length > 0) {
      try {
        await applyBulkVariasiStokChanges(
          client,
          appliedStockDeltas.map((applied) => ({
            variasiId: applied.variasiId,
            delta: -applied.delta,
          })),
          "penyesuaian",
          "Rollback Penjualan Ritel",
          `Pembatalan otomatis karena transaksi ${jualRow.kode} gagal disimpan`,
          actor.id
        );
      } catch (rbErr) {
        console.error("[jualSupabase] Rollback stok gagal:", rbErr);
      }
    }
    await Promise.all([
      client.from("pembayaran").delete().eq("jual_id", jualRow.id),
      client.from("transaksi_jual_item").delete().eq("jual_id", jualRow.id),
    ]);
    await client.from("transaksi_jual").delete().eq("id", jualRow.id);
    throw err;
  }

  const effectiveStatusPay: StatusPembayaranJual =
    total === 0 || nettoDibayar >= total
      ? "lunas"
      : nettoDibayar > 0
        ? "belum_lunas"
        : "belum_dibayar";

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
    status: effectiveStatusPay === "lunas" ? "selesai" : "belum_lunas",
    statusPembayaran: effectiveStatusPay,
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

  const [actor, pelangganId, exRes, oldItemsRes, resolvedVariasiIds] = await Promise.all([
    resolveCurrentStaffActor(client),
    resolveOrInsertPelangganId(client, payload.pelanggan),
    client
      .from("transaksi_jual")
      .select("id, kode, waktu, dibuat_oleh")
      .eq("id", jualId)
      .single<{ id: number; kode: string; waktu: string; dibuat_oleh: number | null }>(),
    client
      .from("transaksi_jual_item")
      .select("id, variasi_id, jumlah")
      .eq("jual_id", jualId),
    resolveVariasiIdsBatch(client, payload.items),
  ]);

  const { data: existingJual, error: exErr } = exRes;
  const oldItems = oldItemsRes.data;

  if (exErr || !existingJual) {
    throw new Error("Transaksi penjualan tidak ditemukan di database.");
  }

  const oldQtyByVar = new Map<number, number>();
  ((oldItems || []) as Array<{ id: number; variasi_id: number; jumlah: number }>).forEach(
    (it) => {
      const vId = Number(it.variasi_id);
      oldQtyByVar.set(vId, (oldQtyByVar.get(vId) || 0) + Number(it.jumlah));
    }
  );

  const newQtyByVar = new Map<number, number>();
  payload.items.forEach((it, idx) => {
    const vId = resolvedVariasiIds[idx];
    newQtyByVar.set(vId, (newQtyByVar.get(vId) || 0) + Math.max(1, Math.round(it.jumlah)));
  });

  // Pra-validasi ketersediaan stok untuk setiap variasi yang bertambah kuantitasnya
  const allVarIds = new Set<number>([...oldQtyByVar.keys(), ...newQtyByVar.keys()]);
  const { data: stockCheckRows, error: stockCheckErr } = await client
    .from("variasi_barang")
    .select("id, kode_variasi, stok_jual")
    .in("id", Array.from(allVarIds));
  if (stockCheckErr) {
    throw new Error(`Gagal memeriksa stok produk: ${stockCheckErr.message}`);
  }
  const stockMetaByVar = new Map<number, { stokSebelum: number; kodeVariasi: string | null }>();
  for (const vId of allVarIds) {
    const oldQty = oldQtyByVar.get(vId) || 0;
    const newQty = newQtyByVar.get(vId) || 0;
    const delta = oldQty - newQty; // negatif berarti butuh stok tambahan
    const row = (stockCheckRows || []).find((r) => Number(r.id) === vId);
    const avail = Math.max(0, Number(row?.stok_jual || 0));
    stockMetaByVar.set(vId, {
      stokSebelum: avail,
      kodeVariasi: row?.kode_variasi ?? null,
    });
    if (delta < 0 && avail < Math.abs(delta)) {
      throw new Error(
        `Stok produk ${row?.kode_variasi || `ID ${vId}`} tidak mencukupi untuk penambahan (tersedia ${avail}, tambahan ${Math.abs(delta)}).`
      );
    }
  }

  // Perbarui item & transaksi terlebih dahulu, lalu terapkan mutasi stok dan pembayaran dengan rollback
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
    // Pulihkan item lama jika gagal insert
    if (oldItems && oldItems.length > 0) {
      await client.from("transaksi_jual_item").insert(
        (oldItems as Array<{ id: number; variasi_id: number; jumlah: number }>).map((o) => ({
          jual_id: jualId,
          variasi_id: o.variasi_id,
          nama_snapshot: "Item sebelumnya",
          jumlah: o.jumlah,
          harga_satuan: 0,
          subtotal: 0,
        }))
      );
    }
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

  let appliedStockDeltas: Array<{ variasiId: number; delta: number; stokSebelum: number }> = [];
  try {
    const stockMutations: BulkStockMutation[] = [];
    for (const vId of allVarIds) {
      const oldQty = oldQtyByVar.get(vId) || 0;
      const newQty = newQtyByVar.get(vId) || 0;
      const delta = oldQty - newQty;
      if (delta !== 0) {
        const meta = stockMetaByVar.get(vId);
        stockMutations.push({
          variasiId: vId,
          delta,
          stokSebelum: meta?.stokSebelum,
          kodeVariasi: meta?.kodeVariasi,
        });
      }
    }

    appliedStockDeltas = await applyBulkVariasiStokChanges(
      client,
      stockMutations,
      "penyesuaian",
      "Koreksi Penjualan Ritel",
      `Perubahan item pada transaksi ${existingJual.kode}`,
      actor.id
    );

    const { error: payDelErr } = await client.from("pembayaran").delete().eq("jual_id", jualId);
    if (payDelErr) {
      throw new Error(`Gagal memperbarui catatan pembayaran: ${payDelErr.message}`);
    }

    if (nettoDibayar > 0) {
      const { error: payInsErr } = await client.from("pembayaran").insert({
        jenis: "penjualan",
        metode: payload.metodeBayar,
        nominal: nettoDibayar,
        waktu: existingJual.waktu,
        jual_id: jualId,
        keterangan: `Pembayaran koreksi ${existingJual.kode}`,
        dicatat_oleh: actor.id,
      });
      if (payInsErr) {
        throw new Error(`Gagal mencatat pembayaran koreksi: ${payInsErr.message}`);
      }
    } else {
      const { error: statErr } = await client
        .from("transaksi_jual")
        .update({ total_dibayar: 0, status_pembayaran: total === 0 ? "lunas" : "belum_dibayar" })
        .eq("id", jualId);
      if (statErr) {
        throw new Error(`Gagal memperbarui status pembayaran: ${statErr.message}`);
      }
    }
  } catch (err) {
    if (appliedStockDeltas.length > 0) {
      try {
        await applyBulkVariasiStokChanges(
          client,
          appliedStockDeltas.map((applied) => ({
            variasiId: applied.variasiId,
            delta: -applied.delta,
          })),
          "penyesuaian",
          "Rollback Koreksi Penjualan",
          `Pemulihan stok karena gagal memperbarui ${existingJual.kode}`,
          actor.id
        );
      } catch (rbErr) {
        console.error("[jualSupabase] Rollback stok koreksi gagal:", rbErr);
      }
    }
    throw err;
  }

  const effectiveStatusPay: StatusPembayaranJual =
    total === 0 || nettoDibayar >= total
      ? "lunas"
      : nettoDibayar > 0
        ? "belum_lunas"
        : "belum_dibayar";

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
    status: effectiveStatusPay === "lunas" ? "selesai" : "belum_lunas",
    statusPembayaran: effectiveStatusPay,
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

  const qtyByVar = new Map<number, number>();
  for (const it of items) {
    const vId = Number(it.variasi_id);
    qtyByVar.set(vId, (qtyByVar.get(vId) || 0) + Math.max(1, Number(it.jumlah)));
  }

  if (qtyByVar.size > 0) {
    await applyBulkVariasiStokChanges(
      client,
      Array.from(qtyByVar.entries()).map(([variasiId, delta]) => ({ variasiId, delta })),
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
