import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import { resolveCurrentStaffActor } from "@/features/pengeluaran/pengeluaranSupabase";
import type {
  BookingItem,
  BookingRecord,
  DPMethod,
  DPStatus,
} from "@/features/booking/types";
import type {
  MetodePembayaran,
  SewaItem,
  StatusPengembalian,
  TransaksiSewaRecord,
} from "./types";

interface DbPelangganRow {
  id: number;
  nama: string;
  telepon: string;
  alamat: string | null;
}

interface DbPenggunaRow {
  id: number;
  nama_lengkap: string;
  peran: string;
}

interface DbBookingRow {
  id: number;
  kode: string;
  pelanggan_id: number;
  status: "draft" | "selesai" | "dibatalkan";
  tgl_booking: string;
  tgl_mulai: string;
  durasi_hari: number;
  tgl_selesai: string;
  diskon: number;
  total_sewa: number;
  dp_diwajibkan: boolean;
  dp_wajib_nominal: number;
  dp_disepakati_nominal: number;
  dp_dibayar: number;
  status_pembayaran: "belum_dibayar" | "dp_sebagian" | "dp_lunas" | "lunas";
  catatan: string | null;
  dp_hangus: boolean;
  dp_hangus_nominal: number;
  dibatalkan_pada: string | null;
  dibatalkan_oleh: number | null;
  alasan_batal: string | null;
  dihapus_pada: string | null;
  dibuat_oleh: number | null;
  dibuat_pada: string;
  diubah_pada: string;
}

interface DbBookingItemRow {
  id: number;
  booking_id: number;
  tipe: "barang" | "paket";
  variasi_id: number | null;
  paket_id: number | null;
  nama_snapshot: string;
  jumlah: number;
  harga_satuan: number;
  durasi_hari: number;
  subtotal: number;
  isi_paket_snapshot: Array<{ variasi_id: number; nama: string; jumlah: number }> | null;
}

interface DbTransaksiSewaRow {
  id: number;
  kode: string;
  booking_id: number | null;
  pelanggan_id: number;
  status: "aktif" | "selesai" | "batal";
  status_pengambilan: "belum_diambil" | "sudah_diambil";
  status_pengembalian: StatusPengembalian;
  status_pembayaran: "belum_dibayar" | "belum_lunas" | "lunas";
  tgl_booking: string | null;
  tgl_mulai: string;
  durasi_hari: number;
  tgl_selesai: string;
  waktu_pengambilan: string | null;
  diskon: number;
  total_sewa: number;
  total_biaya_tambahan: number;
  total_dibayar: number;
  jaminan_jenis: string | null;
  jaminan_dikembalikan_pada: string | null;
  catatan: string | null;
  dibuat_oleh: number | null;
  dibuat_pada: string;
  diubah_pada: string;
}

interface DbTransaksiSewaItemRow {
  id: number;
  sewa_id: number;
  tipe: "barang" | "paket";
  variasi_id: number | null;
  paket_id: number | null;
  nama_snapshot: string;
  jumlah: number;
  harga_satuan: number;
  durasi_hari: number;
  subtotal: number;
  isi_paket_snapshot: Array<{ variasi_id: number; nama: string; jumlah: number }> | null;
}

interface DbPembayaranRow {
  id: number;
  jenis: "dp" | "pelunasan" | "biaya_tambahan" | "penjualan";
  metode: MetodePembayaran;
  nominal: number;
  waktu: string;
  booking_id: number | null;
  sewa_id: number | null;
}

interface DbBiayaTambahanRow {
  id: number;
  sewa_id: number;
  jenis: "denda_keterlambatan" | "kerusakan" | "kehilangan";
  nominal: number;
  alasan: string;
  waktu: string;
}

interface DbVariasiSimple {
  id: number;
  barang_id: number;
}

interface DbBarangSimple {
  id: number;
  kategori_id: number;
}

interface DbKategoriSimple {
  id: number;
  nama: string;
}

const BULAN_PENDEK = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

function toJakartaDateString(iso: string | null | undefined): string {
  if (!iso) return new Date().toISOString().split("T")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  // Format sebagai tanggal Asia/Jakarta (YYYY-MM-DD)
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function formatDateShortId(dateStr: string): string {
  if (!dateStr || !dateStr.includes("-")) return dateStr || "-";
  const [, m, d] = dateStr.split("-").map(Number);
  if (!m || !d) return dateStr;
  return `${d} ${BULAN_PENDEK[m - 1] || ""}`;
}

function formatDateTimeDisplay(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()} ${BULAN_PENDEK[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())} WIB`;
}

function formatIsoToShortSqlTime(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function extractVariasiNumericId(itemId: string): number | null {
  const s = String(itemId || "").trim();
  if (s.startsWith("var-")) {
    const num = Number(s.slice(4));
    return Number.isInteger(num) && num > 0 ? num : null;
  }
  if (isNumericDbId(s)) {
    return Number(s);
  }
  return null;
}

export function extractPaketNumericId(itemId: string): number | null {
  const s = String(itemId || "").trim();
  if (s.startsWith("pkt-")) {
    const num = Number(s.slice(4));
    return Number.isInteger(num) && num > 0 ? num : null;
  }
  if (isNumericDbId(s)) {
    return Number(s);
  }
  return null;
}

async function resolveFallbackStaffActor(
  client: SupabaseClient
): Promise<{ id: number | null; nama: string }> {
  const actor = await resolveCurrentStaffActor(client);
  if (actor.id) return actor;
  const { data } = await client
    .from("pengguna")
    .select("id, nama_lengkap")
    .eq("status", "aktif")
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle<{ id: number; nama_lengkap: string }>();
  if (data) return { id: Number(data.id), nama: data.nama_lengkap };
  return actor;
}

async function resolveOrCreatePelangganId(
  client: SupabaseClient,
  pelanggan: { nama: string; telepon: string; alamat?: string }
): Promise<number> {
  const phoneClean = (pelanggan.telepon || "").trim();
  const namaClean = (pelanggan.nama || "").trim() || "Pelanggan";

  if (phoneClean && phoneClean !== "-") {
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

  const safePhone = phoneClean && phoneClean !== "-" ? phoneClean : `0800${Date.now().toString().slice(-8)}`;
  const { data: created, error } = await client
    .from("pelanggan")
    .insert({
      nama: namaClean,
      telepon: safePhone,
      alamat: pelanggan.alamat?.trim() || null,
    })
    .select("id")
    .single<{ id: number }>();

  if (error || !created) {
    throw new Error(`Gagal menyimpan data pelanggan: ${error?.message || "Unknown error"}`);
  }
  return Number(created.id);
}

async function buildPaketSnapshotRows(
  client: SupabaseClient,
  paketId: number,
  fallbackItems?: string[]
): Promise<Array<{ variasi_id: number; nama: string; jumlah: number }>> {
  const { data } = await client
    .from("paket_isi")
    .select("variasi_id, jumlah, variasi_barang(kode_variasi, spesifikasi, barang(nama))")
    .eq("paket_id", paketId);

  if (data && data.length > 0) {
    return (data as unknown as Array<{
      variasi_id: number;
      jumlah: number;
      variasi_barang: {
        kode_variasi: string | null;
        spesifikasi: Record<string, unknown> | null;
        barang: { nama: string } | null;
      } | null;
    }>).map((row) => {
      const specText = row.variasi_barang?.spesifikasi
        ? Object.values(row.variasi_barang.spesifikasi).filter(Boolean).join(" ")
        : "";
      const nama = row.variasi_barang?.barang?.nama
        ? `${row.variasi_barang.barang.nama}${specText ? ` (${specText})` : ""}`
        : row.variasi_barang?.kode_variasi || `Variasi #${row.variasi_id}`;
      return {
        variasi_id: Number(row.variasi_id),
        nama,
        jumlah: Number(row.jumlah) || 1,
      };
    });
  }

  return (fallbackItems || []).map((label, idx) => ({
    variasi_id: idx + 1,
    nama: label,
    jumlah: 1,
  }));
}

async function resolveBookingOrSewaItemInsert(
  client: SupabaseClient,
  item: {
    id: string;
    nama: string;
    tipe: "satuan" | "paket";
    jumlah: number;
    hargaPerHari: number;
    subtotal: number;
    itemsPaket?: string[];
  },
  durasiHari: number
): Promise<{
  tipe: "barang" | "paket";
  variasi_id: number | null;
  paket_id: number | null;
  nama_snapshot: string;
  jumlah: number;
  harga_satuan: number;
  durasi_hari: number;
  subtotal: number;
  isi_paket_snapshot: Array<{ variasi_id: number; nama: string; jumlah: number }> | null;
}> {
  if (item.tipe === "paket") {
    const pId = extractPaketNumericId(item.id);
    if (!pId) {
      throw new Error(`Paket "${item.nama}" belum terdaftar di database.`);
    }
    const snapshot = await buildPaketSnapshotRows(client, pId, item.itemsPaket);
    return {
      tipe: "paket",
      variasi_id: null,
      paket_id: pId,
      nama_snapshot: item.nama,
      jumlah: Math.max(1, Math.round(item.jumlah)),
      harga_satuan: Math.max(0, Math.round(item.hargaPerHari)),
      durasi_hari: Math.max(1, Math.round(durasiHari)),
      subtotal: Math.max(0, Math.round(item.subtotal)),
      isi_paket_snapshot: snapshot,
    };
  }

  const vId = extractVariasiNumericId(item.id);
  if (!vId) {
    throw new Error(`Produk "${item.nama}" belum terdaftar sebagai variasi barang di database.`);
  }
  return {
    tipe: "barang",
    variasi_id: vId,
    paket_id: null,
    nama_snapshot: item.nama,
    jumlah: Math.max(1, Math.round(item.jumlah)),
    harga_satuan: Math.max(0, Math.round(item.hargaPerHari)),
    durasi_hari: Math.max(1, Math.round(durasiHari)),
    subtotal: Math.max(0, Math.round(item.subtotal)),
    isi_paket_snapshot: null,
  };
}

export async function fetchAllBookingsFromSupabase(): Promise<BookingRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const [bookRes, itemRes, payRes, pelRes, userRes, varRes, barRes, katRes] =
    await Promise.all([
      client
        .from("booking")
        .select("*")
        .is("dihapus_pada", null)
        .order("id", { ascending: false }),
      client.from("booking_item").select("*").order("id", { ascending: true }),
      client
        .from("pembayaran")
        .select("id, jenis, metode, nominal, waktu, booking_id, sewa_id")
        .not("booking_id", "is", null)
        .order("id", { ascending: false }),
      client.from("pelanggan").select("id, nama, telepon, alamat"),
      client.from("pengguna").select("id, nama_lengkap, peran"),
      client.from("variasi_barang").select("id, barang_id"),
      client.from("barang").select("id, kategori_id"),
      client.from("kategori_barang").select("id, nama"),
    ]);

  if (bookRes.error) {
    throw new Error(`Gagal memuat data booking: ${bookRes.error.message}`);
  }
  if (itemRes.error) {
    throw new Error(`Gagal memuat item booking: ${itemRes.error.message}`);
  }

  const rows = (bookRes.data || []) as DbBookingRow[];
  const items = (itemRes.data || []) as DbBookingItemRow[];
  const pays = (payRes.data || []) as DbPembayaranRow[];
  const pels = (pelRes.data || []) as DbPelangganRow[];
  const users = (userRes.data || []) as DbPenggunaRow[];
  const vars = (varRes.data || []) as DbVariasiSimple[];
  const bars = (barRes.data || []) as DbBarangSimple[];
  const kats = (katRes.data || []) as DbKategoriSimple[];

  const pelMap = new Map<number, DbPelangganRow>();
  pels.forEach((p) => pelMap.set(Number(p.id), p));

  const userMap = new Map<number, string>();
  users.forEach((u) => userMap.set(Number(u.id), u.nama_lengkap));

  const katMap = new Map<number, string>();
  kats.forEach((k) => katMap.set(Number(k.id), k.nama));

  const barMap = new Map<number, DbBarangSimple>();
  bars.forEach((b) => barMap.set(Number(b.id), b));

  const varMap = new Map<number, DbVariasiSimple>();
  vars.forEach((v) => varMap.set(Number(v.id), v));

  const itemsByBooking = new Map<number, BookingItem[]>();
  items.forEach((it) => {
    const bId = Number(it.booking_id);
    const isPaket = it.tipe === "paket";
    let kategori = isPaket ? "Paket Sewa" : "Perlengkapan";
    if (!isPaket && it.variasi_id) {
      const v = varMap.get(Number(it.variasi_id));
      const b = v ? barMap.get(Number(v.barang_id)) : undefined;
      if (b) kategori = katMap.get(Number(b.kategori_id)) || kategori;
    }

    const mapped: BookingItem = {
      id: isPaket ? `pkt-${it.paket_id}` : `var-${it.variasi_id}`,
      nama: it.nama_snapshot,
      tipe: isPaket ? "paket" : "satuan",
      kategori,
      jumlah: Number(it.jumlah) || 1,
      hargaPerHari: Number(it.harga_satuan) || 0,
      subtotal: Number(it.subtotal) || 0,
      itemsPaket: isPaket && Array.isArray(it.isi_paket_snapshot)
        ? it.isi_paket_snapshot.map((c) => `${c.nama} ×${c.jumlah}`)
        : undefined,
    };

    const list = itemsByBooking.get(bId) || [];
    list.push(mapped);
    itemsByBooking.set(bId, list);
  });

  const payByBooking = new Map<number, DbPembayaranRow>();
  pays.forEach((p) => {
    if (p.booking_id && !payByBooking.has(Number(p.booking_id))) {
      payByBooking.set(Number(p.booking_id), p);
    }
  });

  const todayWib = toJakartaDateString(new Date().toISOString());

  return rows.map((r) => {
    const idNum = Number(r.id);
    const pel = pelMap.get(Number(r.pelanggan_id));
    const bItems = itemsByBooking.get(idNum) || [];
    const dpPay = payByBooking.get(idNum);
    const tglMulai = toJakartaDateString(r.tgl_mulai);
    const tglSelesai = toJakartaDateString(r.tgl_selesai);
    const totalBiaya = Number(r.total_sewa) || 0;
    const dpDibayar = Number(r.dp_dibayar) || 0;
    const dpDisepakati = Number(r.dp_disepakati_nominal) || Number(r.dp_wajib_nominal) || dpDibayar;

    let dpStatus: DPStatus = "belum";
    if (r.dp_hangus || r.status === "dibatalkan") {
      dpStatus = dpDibayar > 0 || r.dp_hangus ? "hangus" : r.dp_diwajibkan ? "belum" : "tidak_perlu";
    } else if (!r.dp_diwajibkan && dpDisepakati === 0) {
      dpStatus = "tidak_perlu";
    } else if (r.status_pembayaran === "dp_lunas" || r.status_pembayaran === "lunas" || (dpDisepakati > 0 && dpDibayar >= dpDisepakati)) {
      dpStatus = "lunas";
    }

    const dpNominalShown = dpDibayar > 0 ? dpDibayar : dpDisepakati;
    const dpPersen = totalBiaya > 0 ? Math.round((dpNominalShown / totalBiaya) * 100) : 0;

    const riwayat = [
      {
        waktu: formatDateTimeDisplay(r.dibuat_pada),
        user: (r.dibuat_oleh ? userMap.get(Number(r.dibuat_oleh)) : undefined) || "Staf Admin",
        aksi:
          r.status === "draft"
            ? "Draft Booking Dibuat"
            : r.status === "dibatalkan"
              ? "Booking Dibatalkan"
              : "Booking Disepakati (Selesai)",
        catatan: r.catatan || undefined,
      },
    ];

    if (r.status === "dibatalkan" && r.dibatalkan_pada) {
      riwayat.unshift({
        waktu: formatDateTimeDisplay(r.dibatalkan_pada),
        user: (r.dibatalkan_oleh ? userMap.get(Number(r.dibatalkan_oleh)) : undefined) || "Staf",
        aksi: "Booking Dibatalkan",
        catatan: r.alasan_batal || undefined,
      });
    }

    return {
      id: String(idNum),
      kode: r.kode,
      pelanggan: pel
        ? {
            nama: pel.nama,
            telepon: pel.telepon || "-",
            alamat: pel.alamat || undefined,
          }
        : { nama: "Pelanggan", telepon: "-" },
      items: bItems,
      tanggalBooking: r.tgl_booking,
      tanggalMulaiSewa: tglMulai,
      tanggalPengambilan: tglMulai,
      jamPengambilan: "09:00 WIB",
      durasiHari: Number(r.durasi_hari) || 1,
      tanggalSelesaiSewa: tglSelesai,
      tanggalPengembalian: tglSelesai,
      jamPengembalian: "20:00 WIB",
      totalBiaya,
      dpPersen,
      dpNominal: dpNominalShown,
      dpStatus,
      dpMetode: dpPay?.metode as DPMethod | undefined,
      sisaPelunasan: Math.max(0, totalBiaya - dpDibayar),
      status: r.status,
      catatan: r.catatan || undefined,
      dibuatOleh: (r.dibuat_oleh ? userMap.get(Number(r.dibuat_oleh)) : undefined) || "Staf Admin",
      waktuDibuat: formatDateTimeDisplay(r.dibuat_pada),
      riwayat,
      alasanPembatalan: r.alasan_batal || undefined,
      waktuPembatalan: r.dibatalkan_pada ? formatDateTimeDisplay(r.dibatalkan_pada) : undefined,
      userPembatalan: r.dibatalkan_oleh ? userMap.get(Number(r.dibatalkan_oleh)) : undefined,
      isTodayPickup: r.status === "selesai" && tglMulai === todayWib,
    };
  });
}

export async function fetchAllTransaksiSewaFromSupabase(): Promise<TransaksiSewaRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const [sewaRes, itemRes, payRes, biayaRes, pelRes, userRes, bookRes, varRes, barRes, katRes] =
    await Promise.all([
      client.from("transaksi_sewa").select("*").order("id", { ascending: false }),
      client.from("transaksi_sewa_item").select("*").order("id", { ascending: true }),
      client
        .from("pembayaran")
        .select("id, jenis, metode, nominal, waktu, booking_id, sewa_id")
        .not("sewa_id", "is", null)
        .order("id", { ascending: false }),
      client.from("biaya_tambahan").select("*").order("id", { ascending: true }),
      client.from("pelanggan").select("id, nama, telepon, alamat"),
      client.from("pengguna").select("id, nama_lengkap, peran"),
      client.from("booking").select("id, kode"),
      client.from("variasi_barang").select("id, barang_id"),
      client.from("barang").select("id, kategori_id"),
      client.from("kategori_barang").select("id, nama"),
    ]);

  if (sewaRes.error) {
    throw new Error(`Gagal memuat transaksi penyewaan: ${sewaRes.error.message}`);
  }
  if (itemRes.error) {
    throw new Error(`Gagal memuat item penyewaan: ${itemRes.error.message}`);
  }

  const rows = (sewaRes.data || []) as DbTransaksiSewaRow[];
  const items = (itemRes.data || []) as DbTransaksiSewaItemRow[];
  const pays = (payRes.data || []) as DbPembayaranRow[];
  const biayas = (biayaRes.data || []) as DbBiayaTambahanRow[];
  const pels = (pelRes.data || []) as DbPelangganRow[];
  const users = (userRes.data || []) as DbPenggunaRow[];
  const books = (bookRes.data || []) as Array<{ id: number; kode: string }>;
  const vars = (varRes.data || []) as DbVariasiSimple[];
  const bars = (barRes.data || []) as DbBarangSimple[];
  const kats = (katRes.data || []) as DbKategoriSimple[];

  const pelMap = new Map<number, DbPelangganRow>();
  pels.forEach((p) => pelMap.set(Number(p.id), p));

  const userMap = new Map<number, string>();
  users.forEach((u) => userMap.set(Number(u.id), u.nama_lengkap));

  const bookCodeMap = new Map<number, string>();
  books.forEach((b) => bookCodeMap.set(Number(b.id), b.kode));

  const katMap = new Map<number, string>();
  kats.forEach((k) => katMap.set(Number(k.id), k.nama));

  const barMap = new Map<number, DbBarangSimple>();
  bars.forEach((b) => barMap.set(Number(b.id), b));

  const varMap = new Map<number, DbVariasiSimple>();
  vars.forEach((v) => varMap.set(Number(v.id), v));

  const itemsBySewa = new Map<number, SewaItem[]>();
  items.forEach((it) => {
    const sId = Number(it.sewa_id);
    const isPaket = it.tipe === "paket";
    let kategori = isPaket ? "Paket Sewa" : "Perlengkapan";
    if (!isPaket && it.variasi_id) {
      const v = varMap.get(Number(it.variasi_id));
      const b = v ? barMap.get(Number(v.barang_id)) : undefined;
      if (b) kategori = katMap.get(Number(b.kategori_id)) || kategori;
    }

    const mapped: SewaItem = {
      id: isPaket ? `pkt-${it.paket_id}` : `var-${it.variasi_id}`,
      nama: it.nama_snapshot,
      tipe: isPaket ? "paket" : "satuan",
      kategori,
      jumlah: Number(it.jumlah) || 1,
      hargaPerHari: Number(it.harga_satuan) || 0,
      subtotal: Number(it.subtotal) || 0,
      rincianPaket: isPaket && Array.isArray(it.isi_paket_snapshot)
        ? it.isi_paket_snapshot.map((c) => `${c.nama} ×${c.jumlah}`)
        : undefined,
    };

    const list = itemsBySewa.get(sId) || [];
    list.push(mapped);
    itemsBySewa.set(sId, list);
  });

  const paysBySewa = new Map<number, DbPembayaranRow[]>();
  pays.forEach((p) => {
    if (!p.sewa_id) return;
    const sId = Number(p.sewa_id);
    const list = paysBySewa.get(sId) || [];
    list.push(p);
    paysBySewa.set(sId, list);
  });

  const biayaBySewa = new Map<number, DbBiayaTambahanRow[]>();
  biayas.forEach((b) => {
    const sId = Number(b.sewa_id);
    const list = biayaBySewa.get(sId) || [];
    list.push(b);
    biayaBySewa.set(sId, list);
  });

  return rows.map((r) => {
    const sId = Number(r.id);
    const pel = pelMap.get(Number(r.pelanggan_id));
    const sItems = itemsBySewa.get(sId) || [];
    const sPays = paysBySewa.get(sId) || [];
    const sBiayas = biayaBySewa.get(sId) || [];
    const bKode = r.booking_id ? bookCodeMap.get(Number(r.booking_id)) : undefined;

    const tglMulai = toJakartaDateString(r.tgl_mulai);
    const tglSelesai = toJakartaDateString(r.tgl_selesai);
    const totalSewa = Number(r.total_sewa) || 0;
    const totalBiayaTambahan = Number(r.total_biaya_tambahan) || 0;
    const totalTagihan = totalSewa + totalBiayaTambahan;
    const totalDibayar = Number(r.total_dibayar) || 0;
    const sisaTagihan = Math.max(0, totalTagihan - totalDibayar);

    const dpNominal = sPays
      .filter((p) => p.jenis === "dp")
      .reduce((sum, p) => sum + Number(p.nominal || 0), 0);
    const pelunasanPay = sPays.find((p) => p.jenis === "pelunasan") || sPays[0];

    const barangSummary =
      sItems.length > 0
        ? sItems.map((it) => `${it.nama} ×${it.jumlah}`).join(", ")
        : "-";

    const statusBayar = r.status_pembayaran === "lunas" ? "lunas" : "belum_lunas";
    const biayaKet = sBiayas.length > 0 ? sBiayas.map((b) => b.alasan).join("; ") : undefined;

    return {
      id: String(sId),
      kode: r.kode,
      bookingId: r.booking_id ? String(r.booking_id) : undefined,
      bookingKode: bKode,
      bookingTag: bKode ? `dari ${bKode}` : "langsung",
      tipeAsal: r.booking_id ? "booking" : "langsung",
      pelanggan: pel
        ? {
            nama: pel.nama,
            telepon: pel.telepon || "-",
            alamat: pel.alamat || undefined,
          }
        : { nama: "Pelanggan", telepon: "-" },
      tglMulai,
      tglSelesai,
      durasiHari: Number(r.durasi_hari) || 1,
      periodeDisplay: `${formatDateShortId(tglMulai)} - ${formatDateShortId(tglSelesai)}`,
      items: sItems,
      barangDiPelanggan: barangSummary,
      totalTagihan,
      dpNominal,
      sisaTagihan,
      statusPengambilan: r.status_pengambilan,
      status: statusBayar,
      statusPembayaran: statusBayar,
      statusOperasional: r.status,
      statusPengembalian: r.status_pengembalian,
      tglKembaliDisplay: `${formatDateShortId(tglSelesai)} (s.d. 21.00)`,
      tglDiambilDisplay: r.waktu_pengambilan
        ? formatDateShortId(toJakartaDateString(r.waktu_pengambilan))
        : "-",
      biayaTambahan: totalBiayaTambahan > 0 ? totalBiayaTambahan : undefined,
      biayaTambahanKet: biayaKet,
      jaminanFisik: r.jaminan_jenis || undefined,
      statusJaminan: r.jaminan_dikembalikan_pada ? "dikembalikan" : "disimpan",
      metodePelunasan: pelunasanPay?.metode,
      waktuPengambilanAktual: formatIsoToShortSqlTime(r.waktu_pengambilan),
      dibuatOleh: (r.dibuat_oleh ? userMap.get(Number(r.dibuat_oleh)) : undefined) || "Admin Toko",
      waktuDibuat: formatIsoToShortSqlTime(r.dibuat_pada) || formatDateTimeDisplay(r.dibuat_pada),
      riwayat: [
        {
          waktu: formatDateTimeDisplay(r.dibuat_pada),
          user: (r.dibuat_oleh ? userMap.get(Number(r.dibuat_oleh)) : undefined) || "Admin Toko",
          aksi: r.booking_id
            ? `Transaksi dari Booking ${bKode || r.booking_id}`
            : "Transaksi Sewa Langsung Dibuat",
          catatan: r.catatan || undefined,
        },
      ],
    };
  });
}

export async function syncSaveBookingToSupabase(
  booking: BookingRecord,
  dpDiterimaSekarang?: number
): Promise<BookingRecord> {
  const client = createClient();
  if (!client) {
    throw new Error("Koneksi Supabase belum tersedia.");
  }

  const actor = await resolveFallbackStaffActor(client);
  const pelangganId = await resolveOrCreatePelangganId(client, booking.pelanggan);

  const startDate = booking.tanggalMulaiSewa || booking.tanggalPengambilan;
  const endDate = booking.tanggalPengembalian || booking.tanggalSelesaiSewa || startDate;
  const rawBookingDate = booking.tanggalBooking || startDate;
  // Memenuhi constraint DB: (tgl_mulai AT TIME ZONE 'Asia/Jakarta')::date >= tgl_booking
  const validBookingDate = rawBookingDate > startDate ? startDate : rawBookingDate;
  const tglMulaiIso = `${startDate}T08:00:00+07:00`;
  const tglSelesaiIso = `${endDate}T21:00:00+07:00`;

  const resolvedItems = await Promise.all(
    (booking.items || []).map((it) => resolveBookingOrSewaItemInsert(client, it, booking.durasiHari))
  );

  const isExisting = isNumericDbId(booking.id);
  const bookingPayload = {
    pelanggan_id: pelangganId,
    status: booking.status,
    tgl_booking: validBookingDate,
    tgl_mulai: tglMulaiIso,
    durasi_hari: Math.max(1, Math.round(booking.durasiHari)),
    tgl_selesai: tglSelesaiIso,
    diskon: 0,
    total_sewa: Math.max(0, Math.round(booking.totalBiaya)),
    dp_diwajibkan: booking.dpStatus !== "tidak_perlu" && booking.dpNominal > 0,
    dp_wajib_nominal: Math.max(0, Math.round(booking.dpNominal || 0)),
    dp_disepakati_nominal: Math.max(0, Math.round(booking.dpNominal || 0)),
    catatan: booking.catatan?.trim() || null,
    diubah_pada: new Date().toISOString(),
  };

  let bookingDbId: number;
  let savedKode = booking.kode;

  if (isExisting) {
    bookingDbId = Number(booking.id);
    const { data, error } = await client
      .from("booking")
      .update(bookingPayload)
      .eq("id", bookingDbId)
      .select("id, kode")
      .single<{ id: number; kode: string }>();
    if (error || !data) {
      throw new Error(`Gagal memperbarui booking: ${error?.message || "Unknown error"}`);
    }
    savedKode = data.kode;
    await client.from("booking_item").delete().eq("booking_id", bookingDbId);
  } else {
    const { data, error } = await client
      .from("booking")
      .insert({
        ...bookingPayload,
        dibuat_oleh: actor.id,
      })
      .select("id, kode")
      .single<{ id: number; kode: string }>();
    if (error || !data) {
      throw new Error(`Gagal menyimpan booking baru: ${error?.message || "Unknown error"}`);
    }
    bookingDbId = Number(data.id);
    savedKode = data.kode;
  }

  if (resolvedItems.length > 0) {
    const { error: itemErr } = await client
      .from("booking_item")
      .insert(resolvedItems.map((it) => ({ booking_id: bookingDbId, ...it })));
    if (itemErr) {
      throw new Error(`Gagal menyimpan rincian item booking: ${itemErr.message}`);
    }
  }

  // Kelola pembayaran DP jika dibayar
  const paidDpAmount =
    dpDiterimaSekarang !== undefined
      ? Math.max(0, Math.round(dpDiterimaSekarang))
      : booking.dpStatus === "lunas"
        ? Math.max(0, Math.round(booking.dpNominal || 0))
        : 0;

  await client
    .from("pembayaran")
    .delete()
    .eq("booking_id", bookingDbId)
    .eq("jenis", "dp")
    .is("sewa_id", null);

  if (paidDpAmount > 0) {
    const { error: payErr } = await client.from("pembayaran").insert({
      jenis: "dp",
      metode: booking.dpMetode || "tunai",
      nominal: paidDpAmount,
      booking_id: bookingDbId,
      keterangan: `DP booking ${savedKode}`,
      dicatat_oleh: actor.id,
    });
    if (payErr) {
      throw new Error(`Gagal mencatat DP booking: ${payErr.message}`);
    }
  }

  return {
    ...booking,
    id: String(bookingDbId),
    kode: savedKode,
  };
}

export async function syncCancelBookingInSupabase(
  bookingId: string,
  alasan: string
): Promise<void> {
  if (!isNumericDbId(bookingId) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const bId = Number(bookingId);
  const actor = await resolveFallbackStaffActor(client);
  const { data: cur } = await client
    .from("booking")
    .select("dp_dibayar")
    .eq("id", bId)
    .single<{ dp_dibayar: number }>();

  const dpDibayar = Number(cur?.dp_dibayar || 0);
  const { error } = await client
    .from("booking")
    .update({
      status: "dibatalkan",
      alasan_batal: alasan.trim(),
      dibatalkan_oleh: actor.id,
      dibatalkan_pada: new Date().toISOString(),
      dp_hangus: dpDibayar > 0,
      dp_hangus_nominal: dpDibayar,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", bId);

  if (error) {
    throw new Error(`Gagal membatalkan booking: ${error.message}`);
  }
}

export async function syncDeleteBookingInSupabase(bookingId: string): Promise<void> {
  if (!isNumericDbId(bookingId) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const bId = Number(bookingId);
  await client.from("pembayaran").delete().eq("booking_id", bId).is("sewa_id", null);

  const { error } = await client.from("booking").delete().eq("id", bId);
  if (error) {
    throw new Error(`Gagal menghapus booking: ${error.message}`);
  }
}

async function allocatePhysicalUnitsForSewa(
  client: SupabaseClient,
  sewaId: number,
  mulaiIso: string,
  selesaiIso: string,
  actorId: number | null
): Promise<void> {
  const { data: sewaItems } = await client
    .from("transaksi_sewa_item")
    .select("id, tipe, variasi_id, jumlah, isi_paket_snapshot")
    .eq("sewa_id", sewaId);

  if (!sewaItems || sewaItems.length === 0) return;

  for (const it of sewaItems as DbTransaksiSewaItemRow[]) {
    const reqList: Array<{ variasiId: number; qty: number }> = [];
    if (it.tipe === "barang" && it.variasi_id) {
      reqList.push({ variasiId: Number(it.variasi_id), qty: Number(it.jumlah) || 1 });
    } else if (it.tipe === "paket" && Array.isArray(it.isi_paket_snapshot)) {
      it.isi_paket_snapshot.forEach((comp) => {
        if (comp.variasi_id) {
          reqList.push({
            variasiId: Number(comp.variasi_id),
            qty: (Number(comp.jumlah) || 1) * (Number(it.jumlah) || 1),
          });
        }
      });
    }

    for (const req of reqList) {
      const { data: availableUnits } = await client
        .from("unit_barang")
        .select("id")
        .eq("variasi_id", req.variasiId)
        .eq("kondisi", "tersedia")
        .order("id", { ascending: true })
        .limit(req.qty);

      const unitsToAssign = (availableUnits || []) as Array<{ id: number }>;
      for (const u of unitsToAssign) {
        const { error: uInsErr } = await client.from("transaksi_sewa_unit").insert({
          sewa_item_id: it.id,
          unit_id: u.id,
          mulai: mulaiIso,
          selesai: selesaiIso,
        });
        if (!uInsErr) {
          await client
            .from("unit_barang")
            .update({ kondisi: "disewa" })
            .eq("id", u.id);
          await client.from("riwayat_kondisi_unit").insert({
            unit_id: u.id,
            kondisi_lama: "tersedia",
            kondisi_baru: "disewa",
            catatan: `Diserahkan untuk transaksi sewa #${sewaId}`,
            pengguna_id: actorId,
          });
        }
      }
    }
  }
}

export async function syncCreateTransaksiSewaToSupabase(
  tx: TransaksiSewaRecord,
  pelunasanNominal?: number
): Promise<TransaksiSewaRecord> {
  const client = createClient();
  if (!client) {
    throw new Error("Koneksi Supabase belum tersedia.");
  }

  const actor = await resolveFallbackStaffActor(client);
  const pelangganId = await resolveOrCreatePelangganId(client, tx.pelanggan);
  const bookingDbId = tx.bookingId && isNumericDbId(tx.bookingId) ? Number(tx.bookingId) : null;

  const tglMulaiIso = `${tx.tglMulai}T08:00:00+07:00`;
  const tglSelesaiIso = `${tx.tglSelesai}T21:00:00+07:00`;
  const isSudahDiambil = tx.statusPengambilan === "sudah_diambil";
  const resolvedItems = await Promise.all(
    (tx.items || []).map((it) =>
      resolveBookingOrSewaItemInsert(
        client,
        {
          id: it.id,
          nama: it.nama,
          tipe: it.tipe,
          jumlah: it.jumlah,
          hargaPerHari: it.hargaPerHari,
          subtotal: it.subtotal,
          itemsPaket: it.rincianPaket,
        },
        tx.durasiHari
      )
    )
  );

  const { data: sewaRow, error: sewaErr } = await client
    .from("transaksi_sewa")
    .insert({
      booking_id: bookingDbId,
      pelanggan_id: pelangganId,
      status: "aktif",
      status_pengambilan: tx.statusPengambilan,
      status_pengembalian: "belum_dikembalikan",
      status_pembayaran: "belum_lunas",
      tgl_booking: bookingDbId ? tx.tglMulai : null,
      tgl_mulai: tglMulaiIso,
      durasi_hari: Math.max(1, Math.round(tx.durasiHari)),
      tgl_selesai: tglSelesaiIso,
      waktu_pengambilan: isSudahDiambil ? new Date().toISOString() : null,
      diskon: 0,
      total_sewa: Math.max(0, Math.round(tx.totalTagihan)),
      jaminan_jenis: tx.jaminanFisik?.trim() || null,
      dibuat_oleh: actor.id,
    })
    .select("id, kode, total_dibayar")
    .single<{ id: number; kode: string; total_dibayar: number }>();

  if (sewaErr || !sewaRow) {
    throw new Error(`Gagal membuat transaksi sewa: ${sewaErr?.message || "Unknown error"}`);
  }

  const sewaId = Number(sewaRow.id);

  try {
    if (resolvedItems.length > 0) {
      const { error: itemErr } = await client
        .from("transaksi_sewa_item")
        .insert(resolvedItems.map((it) => ({ sewa_id: sewaId, ...it })));
      if (itemErr) {
        throw new Error(`Gagal menyimpan item transaksi sewa: ${itemErr.message}`);
      }
    }

    if (isSudahDiambil) {
      const bayarSekarang =
        pelunasanNominal !== undefined
          ? Math.max(0, Math.round(pelunasanNominal))
          : Math.max(0, Math.round(tx.totalTagihan - Number(sewaRow.total_dibayar || tx.dpNominal || 0)));

      if (bayarSekarang > 0) {
        const { error: payErr } = await client.from("pembayaran").insert({
          jenis: "pelunasan",
          metode: tx.metodePelunasan || "tunai",
          nominal: bayarSekarang,
          sewa_id: sewaId,
          keterangan: `Pelunasan transaksi ${sewaRow.kode}`,
          dicatat_oleh: actor.id,
        });
        if (payErr) {
          throw new Error(`Gagal mencatat pelunasan: ${payErr.message}`);
        }
      } else if (tx.totalTagihan === 0) {
        await client
          .from("transaksi_sewa")
          .update({ status_pembayaran: "lunas" })
          .eq("id", sewaId);
      }

      await allocatePhysicalUnitsForSewa(client, sewaId, tglMulaiIso, tglSelesaiIso, actor.id);
    }
  } catch (err) {
    await client.from("pembayaran").delete().eq("sewa_id", sewaId).is("booking_id", null);
    await client.from("transaksi_sewa").delete().eq("id", sewaId);
    throw err;
  }

  return {
    ...tx,
    id: String(sewaId),
    kode: sewaRow.kode,
  };
}

export async function syncUpdateTransaksiSewaToSupabase(
  tx: TransaksiSewaRecord
): Promise<void> {
  if (!isNumericDbId(tx.id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const sewaId = Number(tx.id);
  const pelangganId = await resolveOrCreatePelangganId(client, tx.pelanggan);
  const tglMulaiIso = `${tx.tglMulai}T08:00:00+07:00`;
  const tglSelesaiIso = `${tx.tglSelesai}T21:00:00+07:00`;

  const resolvedItems = await Promise.all(
    (tx.items || []).map((it) =>
      resolveBookingOrSewaItemInsert(
        client,
        {
          id: it.id,
          nama: it.nama,
          tipe: it.tipe,
          jumlah: it.jumlah,
          hargaPerHari: it.hargaPerHari,
          subtotal: it.subtotal,
          itemsPaket: it.rincianPaket,
        },
        tx.durasiHari
      )
    )
  );

  const { error: updErr } = await client
    .from("transaksi_sewa")
    .update({
      pelanggan_id: pelangganId,
      tgl_mulai: tglMulaiIso,
      durasi_hari: Math.max(1, Math.round(tx.durasiHari)),
      tgl_selesai: tglSelesaiIso,
      total_sewa: Math.max(0, Math.round(tx.totalTagihan)),
      jaminan_jenis: tx.jaminanFisik?.trim() || null,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", sewaId);

  if (updErr) {
    throw new Error(`Gagal memperbarui transaksi sewa: ${updErr.message}`);
  }

  await client.from("transaksi_sewa_item").delete().eq("sewa_id", sewaId);
  if (resolvedItems.length > 0) {
    const { error: insErr } = await client
      .from("transaksi_sewa_item")
      .insert(resolvedItems.map((it) => ({ sewa_id: sewaId, ...it })));
    if (insErr) {
      throw new Error(`Gagal memperbarui item transaksi sewa: ${insErr.message}`);
    }
  }
}

export async function syncHandoverTransaksiSewaToSupabase(
  tx: TransaksiSewaRecord,
  pelunasanNominal: number
): Promise<void> {
  if (!isNumericDbId(tx.id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const sewaId = Number(tx.id);
  const actor = await resolveFallbackStaffActor(client);
  const tglMulaiIso = `${tx.tglMulai}T08:00:00+07:00`;
  const tglSelesaiIso = `${tx.tglSelesai}T21:00:00+07:00`;

  const { error: updErr } = await client
    .from("transaksi_sewa")
    .update({
      status_pengambilan: "sudah_diambil",
      waktu_pengambilan: new Date().toISOString(),
      jaminan_jenis: tx.jaminanFisik?.trim() || null,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", sewaId);

  if (updErr) {
    throw new Error(`Gagal mencatat serah terima: ${updErr.message}`);
  }

  if (pelunasanNominal > 0) {
    const { error: payErr } = await client.from("pembayaran").insert({
      jenis: "pelunasan",
      metode: tx.metodePelunasan || "tunai",
      nominal: Math.round(pelunasanNominal),
      sewa_id: sewaId,
      keterangan: `Pelunasan serah terima ${tx.kode}`,
      dicatat_oleh: actor.id,
    });
    if (payErr) {
      throw new Error(`Gagal mencatat pembayaran pelunasan: ${payErr.message}`);
    }
  }

  await allocatePhysicalUnitsForSewa(client, sewaId, tglMulaiIso, tglSelesaiIso, actor.id);
}

export async function syncDeleteTransaksiSewaInSupabase(sewaId: string): Promise<void> {
  if (!isNumericDbId(sewaId) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const idNum = Number(sewaId);
  await client.from("pembayaran").delete().eq("sewa_id", idNum).is("booking_id", null);
  await client.from("pembayaran").update({ sewa_id: null }).eq("sewa_id", idNum);

  const { error } = await client.from("transaksi_sewa").delete().eq("id", idNum);
  if (error) {
    throw new Error(`Gagal menghapus transaksi sewa: ${error.message}`);
  }
}

export async function syncSelesaikanPengembalianToSupabase(
  trxId: string,
  data: {
    statusPengembalian: StatusPengembalian;
    biayaTambahan?: number;
    biayaTambahanKet?: string;
    catatan?: string;
    kembalikanJaminan: boolean;
    terlambatMenit?: number;
  }
): Promise<void> {
  if (!isNumericDbId(trxId) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const sewaId = Number(trxId);
  const actor = await resolveFallbackStaffActor(client);
  const nowIso = new Date().toISOString();

  const { data: kembaliRow, error: kemErr } = await client
    .from("pengembalian")
    .insert({
      sewa_id: sewaId,
      terlambat_menit: Math.max(0, Math.round(data.terlambatMenit || 0)),
      catatan: data.catatan?.trim() || null,
      dicatat_oleh: actor.id,
    })
    .select("id")
    .single<{ id: number }>();

  if (kemErr || !kembaliRow) {
    throw new Error(`Gagal mencatat pengembalian: ${kemErr?.message || "Unknown error"}`);
  }

  if (data.biayaTambahan && data.biayaTambahan > 0) {
    const ket = (data.biayaTambahanKet || "Denda keterlambatan / biaya tambahan").trim();
    const lowerKet = ket.toLowerCase();
    const jenisBiaya: "denda_keterlambatan" | "kerusakan" | "kehilangan" =
      lowerKet.includes("rusak")
        ? "kerusakan"
        : lowerKet.includes("hilang")
          ? "kehilangan"
          : "denda_keterlambatan";

    const { error: btErr } = await client.from("biaya_tambahan").insert({
      sewa_id: sewaId,
      pengembalian_id: kembaliRow.id,
      jenis: jenisBiaya,
      nominal: Math.round(data.biayaTambahan),
      alasan: ket,
      dicatat_oleh: actor.id,
    });
    if (btErr) {
      throw new Error(`Gagal mencatat biaya tambahan: ${btErr.message}`);
    }
  }

  const updateFields: Record<string, unknown> = {
    status_pengembalian: data.statusPengembalian,
    status: data.statusPengembalian === "seluruhnya" ? "selesai" : "aktif",
    diubah_pada: nowIso,
  };
  if (data.kembalikanJaminan) {
    updateFields.jaminan_dikembalikan_pada = nowIso;
  }

  const { error: updErr } = await client
    .from("transaksi_sewa")
    .update(updateFields)
    .eq("id", sewaId);
  if (updErr) {
    throw new Error(`Gagal memperbarui status pengembalian: ${updErr.message}`);
  }

  // Kembalikan unit fisik yang dialokasikan saat pengembalian penuh selesai
  if (data.statusPengembalian === "seluruhnya") {
    const { data: itemIds } = await client
      .from("transaksi_sewa_item")
      .select("id")
      .eq("sewa_id", sewaId);

    const sewaItemIds = ((itemIds || []) as Array<{ id: number }>).map((i) => i.id);
    if (sewaItemIds.length > 0) {
      const { data: unitLinks } = await client
        .from("transaksi_sewa_unit")
        .select("id, unit_id")
        .in("sewa_item_id", sewaItemIds)
        .is("waktu_kembali", null);

      for (const ul of (unitLinks || []) as Array<{ id: number; unit_id: number }>) {
        await client
          .from("transaksi_sewa_unit")
          .update({ waktu_kembali: nowIso, kondisi_kembali: "baik" })
          .eq("id", ul.id);

        await client.from("pengembalian_detail").insert({
          pengembalian_id: kembaliRow.id,
          sewa_unit_id: ul.id,
          kondisi: "baik",
          kondisi_setelah: "tersedia",
          keterangan: data.catatan?.trim() || null,
        });

        await client
          .from("unit_barang")
          .update({ kondisi: "tersedia" })
          .eq("id", ul.unit_id);

        await client.from("riwayat_kondisi_unit").insert({
          unit_id: ul.unit_id,
          kondisi_lama: "disewa",
          kondisi_baru: "tersedia",
          catatan: `Dikembalikan dari transaksi sewa #${sewaId}`,
          pengguna_id: actor.id,
        });
      }
    }
  }
}
