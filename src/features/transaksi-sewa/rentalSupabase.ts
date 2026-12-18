import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createClient,
  getBrowserSessionUser,
  getCachedStaffActor,
  getCachedStaffDirectory,
  isSupabaseConfigured,
} from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import type {
  BookingItem,
  BookingPembayaranEntry,
  BookingRecord,
  BookingStatus,
  DPMethod,
  DPStatus,
} from "@/features/booking/types";
import type {
  MetodePembayaran,
  SewaAssignedUnit,
  SewaAuditLog,
  SewaBiayaTambahanEntry,
  SewaItem,
  SewaPembayaranEntry,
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
  status: BookingStatus;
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

interface DbVariasiKategoriRow {
  id: number;
  barang:
    | {
        kategori_barang: { nama: string } | Array<{ nama: string }> | null;
      }
    | Array<{
        kategori_barang: { nama: string } | Array<{ nama: string }> | null;
      }>
    | null;
}

function buildKategoriByVariasiMap(rows: DbVariasiKategoriRow[]): Map<number, string> {
  const map = new Map<number, string>();
  for (const row of rows) {
    const barangObj = Array.isArray(row.barang) ? row.barang[0] : row.barang;
    const katObj = barangObj
      ? Array.isArray(barangObj.kategori_barang)
        ? barangObj.kategori_barang[0]
        : barangObj.kategori_barang
      : null;
    if (katObj?.nama) {
      map.set(Number(row.id), katObj.nama);
    }
  }
  return map;
}

const BULAN_PENDEK = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

const JAKARTA_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toJakartaDateString(iso: string | null | undefined): string {
  if (!iso) return JAKARTA_DATE_FORMATTER.format(new Date());
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  // Format sebagai tanggal Asia/Jakarta (YYYY-MM-DD)
  return JAKARTA_DATE_FORMATTER.format(d);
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
  const actor = await getCachedStaffActor(client, "Staf Admin");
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
  const normalizeDigits = (val: string) => val.replace(/\D/g, "");
  const phoneDigits = normalizeDigits(phoneClean);

  if (phoneClean && phoneClean !== "-") {
    const { data: byPhone, error: phoneErr } = await client
      .from("pelanggan")
      .select("id")
      .eq("telepon", phoneClean)
      .maybeSingle<{ id: number }>();
    if (!phoneErr && byPhone) return Number(byPhone.id);

    if (phoneDigits.length >= 6) {
      const { data: allPhones } = await client
        .from("pelanggan")
        .select("id, telepon")
        .limit(500);
      const matched = (allPhones || []).find(
        (row) => normalizeDigits(String(row.telepon || "")) === phoneDigits
      );
      if (matched) return Number(matched.id);
    }
  }

  const { data: byName, error: nameErr } = await client
    .from("pelanggan")
    .select("id")
    .ilike("nama", namaClean)
    .maybeSingle<{ id: number }>();
  if (!nameErr && byName) return Number(byName.id);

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

  if (error && error.code === "23505") {
    const { data: retryByPhone } = await client
      .from("pelanggan")
      .select("id")
      .eq("telepon", safePhone)
      .maybeSingle<{ id: number }>();
    if (retryByPhone) return Number(retryByPhone.id);
  }

  if (error || !created) {
    throw new Error(`Gagal menyimpan data pelanggan: ${error?.message || "Unknown error"}`);
  }
  return Number(created.id);
}

interface ResolvedBookingOrSewaItemInsert {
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

async function resolveBookingOrSewaItemsBatch(
  client: SupabaseClient,
  items: Array<{
    id: string;
    nama: string;
    tipe: "satuan" | "paket";
    jumlah: number;
    hargaPerHari: number;
    subtotal: number;
    itemsPaket?: string[];
  }>,
  durasiHari: number
): Promise<ResolvedBookingOrSewaItemInsert[]> {
  const paketIds: number[] = [];
  for (const item of items) {
    if (item.tipe === "paket") {
      const pId = extractPaketNumericId(item.id);
      if (!pId) {
        throw new Error(`Paket "${item.nama}" belum terdaftar di database.`);
      }
      if (!paketIds.includes(pId)) paketIds.push(pId);
    }
  }

  const snapshotByPaket = new Map<
    number,
    Array<{ variasi_id: number; nama: string; jumlah: number }>
  >();

  if (paketIds.length > 0) {
    const { data } = await client
      .from("paket_isi")
      .select("paket_id, variasi_id, jumlah, variasi_barang(kode_variasi, spesifikasi, barang(nama))")
      .in("paket_id", paketIds);

    for (const row of (data || []) as unknown as Array<{
      paket_id: number;
      variasi_id: number;
      jumlah: number;
      variasi_barang: {
        kode_variasi: string | null;
        spesifikasi: Record<string, unknown> | null;
        barang: { nama: string } | null;
      } | null;
    }>) {
      const pId = Number(row.paket_id);
      const specText = row.variasi_barang?.spesifikasi
        ? Object.values(row.variasi_barang.spesifikasi).filter(Boolean).join(" ")
        : "";
      const nama = row.variasi_barang?.barang?.nama
        ? `${row.variasi_barang.barang.nama}${specText ? ` (${specText})` : ""}`
        : row.variasi_barang?.kode_variasi || `Variasi #${row.variasi_id}`;
      const list = snapshotByPaket.get(pId) || [];
      list.push({
        variasi_id: Number(row.variasi_id),
        nama,
        jumlah: Number(row.jumlah) || 1,
      });
      snapshotByPaket.set(pId, list);
    }
  }

  const safeDurasi = Math.max(1, Math.round(durasiHari));
  return items.map((item) => {
    if (item.tipe === "paket") {
      const pId = extractPaketNumericId(item.id)!;
      const dbSnap = snapshotByPaket.get(pId);
      const snapshot =
        dbSnap && dbSnap.length > 0
          ? dbSnap
          : (item.itemsPaket || []).map((label, idx) => ({
              variasi_id: idx + 1,
              nama: label,
              jumlah: 1,
            }));
      return {
        tipe: "paket",
        variasi_id: null,
        paket_id: pId,
        nama_snapshot: item.nama,
        jumlah: Math.max(1, Math.round(item.jumlah)),
        harga_satuan: Math.max(0, Math.round(item.hargaPerHari)),
        durasi_hari: safeDurasi,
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
      durasi_hari: safeDurasi,
      subtotal: Math.max(0, Math.round(item.subtotal)),
      isi_paket_snapshot: null,
    };
  });
}

export async function fetchAllBookingsFromSupabase(): Promise<BookingRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const user = await getBrowserSessionUser(client);
  if (!user) return null;

  const [bookRes, itemRes, payRes, pelRes, staffDir, varKatRes] =
    await Promise.all([
      client
        .from("booking")
        .select(
          "id, kode, pelanggan_id, status, tgl_booking, tgl_mulai, durasi_hari, tgl_selesai, diskon, total_sewa, dp_diwajibkan, dp_wajib_nominal, dp_disepakati_nominal, dp_dibayar, status_pembayaran, catatan, dp_hangus, dp_hangus_nominal, dibatalkan_pada, dibatalkan_oleh, alasan_batal, dihapus_pada, dibuat_oleh, dibuat_pada, diubah_pada"
        )
        .is("dihapus_pada", null)
        .order("id", { ascending: false }),
      client
        .from("booking_item")
        .select(
          "id, booking_id, tipe, variasi_id, paket_id, nama_snapshot, jumlah, harga_satuan, durasi_hari, subtotal, isi_paket_snapshot"
        )
        .order("id", { ascending: true }),
      client
        .from("pembayaran")
        .select("id, jenis, metode, nominal, waktu, booking_id, sewa_id")
        .not("booking_id", "is", null)
        .order("id", { ascending: false }),
      client.from("pelanggan").select("id, nama, telepon, alamat"),
      getCachedStaffDirectory(client),
      client
        .from("variasi_barang")
        .select("id, barang(kategori_barang(nama))"),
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
  const users = staffDir as DbPenggunaRow[];
  const katByVariasiMap = buildKategoriByVariasiMap(
    (varKatRes.data || []) as unknown as DbVariasiKategoriRow[]
  );

  const pelMap = new Map<number, DbPelangganRow>();
  pels.forEach((p) => pelMap.set(Number(p.id), p));

  const userMap = new Map<number, string>();
  users.forEach((u) => userMap.set(Number(u.id), u.nama_lengkap));

  const itemsByBooking = new Map<number, BookingItem[]>();
  items.forEach((it) => {
    const bId = Number(it.booking_id);
    const isPaket = it.tipe === "paket";
    let kategori = isPaket ? "Paket Sewa" : "Perlengkapan";
    if (!isPaket && it.variasi_id) {
      kategori = katByVariasiMap.get(Number(it.variasi_id)) || kategori;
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

  const paysByBooking = new Map<number, DbPembayaranRow[]>();
  pays.forEach((p) => {
    if (p.booking_id) {
      const bId = Number(p.booking_id);
      const list = paysByBooking.get(bId) || [];
      list.push(p);
      paysByBooking.set(bId, list);
    }
  });

  const todayWib = toJakartaDateString(new Date().toISOString());

  return rows.map((r) => {
    const idNum = Number(r.id);
    const pel = pelMap.get(Number(r.pelanggan_id));
    const bItems = itemsByBooking.get(idNum) || [];
    const bookingPays = paysByBooking.get(idNum) || [];
    const dpPay = bookingPays[0];
    const dpPembayaranList: BookingPembayaranEntry[] = [...bookingPays]
      .sort((a, b) => a.waktu.localeCompare(b.waktu))
      .map((p) => ({
        id: String(p.id),
        nominal: Number(p.nominal) || 0,
        metode: p.metode as DPMethod,
        tanggalIso: toJakartaDateString(p.waktu),
        waktuIso: p.waktu,
      }));
    const tglMulai = toJakartaDateString(r.tgl_mulai);
    const tglSelesai = toJakartaDateString(r.tgl_selesai);
    const totalBiaya = Number(r.total_sewa) || 0;
    const diskon = Number(r.diskon) || 0;
    const dpDibayar = Number(r.dp_dibayar) || 0;
    const dpDisepakati = Number(r.dp_disepakati_nominal) || Number(r.dp_wajib_nominal) || dpDibayar;

    let dpStatus: DPStatus = "belum";
    if (r.dp_hangus || r.status === "dibatalkan" || r.status === "hangus") {
      dpStatus =
        dpDibayar > 0 || r.dp_hangus
          ? "hangus"
          : r.dp_diwajibkan
            ? "belum"
            : "tidak_perlu";
    } else if (!r.dp_diwajibkan && dpDisepakati === 0 && dpDibayar === 0) {
      dpStatus = "tidak_perlu";
    } else if (
      r.status_pembayaran === "dp_lunas" ||
      r.status_pembayaran === "lunas" ||
      (dpDisepakati > 0 && dpDibayar >= dpDisepakati)
    ) {
      dpStatus = "lunas";
    } else if (r.status_pembayaran === "dp_sebagian" || dpDibayar > 0) {
      dpStatus = "sebagian";
    }

    const dpNominalShown =
      dpStatus === "hangus"
        ? Number(r.dp_hangus_nominal) || dpDibayar
        : dpStatus === "lunas" && dpDibayar > 0
          ? dpDibayar
          : dpDisepakati > 0
            ? dpDisepakati
            : dpDibayar;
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
              : r.status === "hangus"
                ? "Booking Hangus"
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
      diskon,
      dpPersen,
      dpNominal: dpNominalShown,
      dpDibayar,
      dpDisepakati,
      dpStatus,
      dpMetode: dpPay?.metode as DPMethod | undefined,
      dpPembayaranList: dpPembayaranList.length > 0 ? dpPembayaranList : undefined,
      sisaPelunasan: Math.max(0, totalBiaya - dpDibayar),
      status: r.status,
      catatan: r.catatan || undefined,
      dibuatOleh: (r.dibuat_oleh ? userMap.get(Number(r.dibuat_oleh)) : undefined) || "Staf Admin",
      waktuDibuat: formatDateTimeDisplay(r.dibuat_pada),
      riwayat,
      alasanPembatalan: r.alasan_batal || undefined,
      waktuPembatalan: r.dibatalkan_pada ? formatDateTimeDisplay(r.dibatalkan_pada) : undefined,
      waktuPembatalanIso: r.dibatalkan_pada ? toJakartaDateString(r.dibatalkan_pada) : undefined,
      userPembatalan: r.dibatalkan_oleh ? userMap.get(Number(r.dibatalkan_oleh)) : undefined,
      isTodayPickup: r.status === "selesai" && tglMulai === todayWib,
    };
  });
}

export async function fetchAllTransaksiSewaFromSupabase(): Promise<TransaksiSewaRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const user = await getBrowserSessionUser(client);
  if (!user) return null;

  const [
    sewaRes,
    itemRes,
    payRes,
    biayaRes,
    kembaliRes,
    sewaUnitRes,
    pelRes,
    staffDir,
    bookRes,
    varKatRes,
  ] = await Promise.all([
    client
      .from("transaksi_sewa")
      .select(
        "id, kode, booking_id, pelanggan_id, status, status_pengambilan, status_pengembalian, status_pembayaran, tgl_booking, tgl_mulai, durasi_hari, tgl_selesai, waktu_pengambilan, diskon, total_sewa, total_biaya_tambahan, total_dibayar, jaminan_jenis, jaminan_dikembalikan_pada, catatan, dibuat_oleh, dibuat_pada, diubah_pada"
      )
      .order("id", { ascending: false }),
    client
      .from("transaksi_sewa_item")
      .select(
        "id, sewa_id, tipe, variasi_id, paket_id, nama_snapshot, jumlah, harga_satuan, durasi_hari, subtotal, isi_paket_snapshot"
      )
      .order("id", { ascending: true }),
    client
      .from("pembayaran")
      .select("id, jenis, metode, nominal, waktu, booking_id, sewa_id")
      .or("sewa_id.not.is.null,booking_id.not.is.null")
      .order("id", { ascending: false }),
    client
      .from("biaya_tambahan")
      .select("id, sewa_id, jenis, nominal, alasan, waktu")
      .order("id", { ascending: true }),
    client
      .from("pengembalian")
      .select("id, sewa_id, waktu, terlambat_menit, catatan, dicatat_oleh")
      .order("id", { ascending: false }),
    client
      .from("transaksi_sewa_unit")
      .select("id, sewa_item_id, unit_id, batal, waktu_kembali, kondisi_kembali, unit_barang(kode_unit)")
      .eq("batal", false)
      .order("id", { ascending: true }),
    client.from("pelanggan").select("id, nama, telepon, alamat"),
    getCachedStaffDirectory(client),
    client.from("booking").select("id, kode, dp_dibayar"),
    client
      .from("variasi_barang")
      .select("id, barang(kategori_barang(nama))"),
  ]);

  if (sewaRes.error) {
    throw new Error(`Gagal memuat transaksi penyewaan: ${sewaRes.error.message}`);
  }
  if (itemRes.error) {
    throw new Error(`Gagal memuat item penyewaan: ${itemRes.error.message}`);
  }
  if (payRes.error) {
    console.warn("[rentalSupabase] Gagal memuat pembayaran sewa:", payRes.error.message);
  }
  if (biayaRes.error) {
    console.warn("[rentalSupabase] Gagal memuat biaya tambahan:", biayaRes.error.message);
  }
  if (kembaliRes.error) {
    console.warn("[rentalSupabase] Gagal memuat data pengembalian:", kembaliRes.error.message);
  }

  const rows = (sewaRes.data || []) as DbTransaksiSewaRow[];
  const items = (itemRes.data || []) as DbTransaksiSewaItemRow[];
  const pays = (payRes.data || []) as DbPembayaranRow[];
  const biayas = (biayaRes.data || []) as DbBiayaTambahanRow[];
  const kembalis = (kembaliRes.data || []) as Array<{
    id: number;
    sewa_id: number;
    waktu: string;
    terlambat_menit: number;
    catatan: string | null;
    dicatat_oleh: number | null;
  }>;
  const sewaUnitsRaw = (sewaUnitRes.data || []) as Array<{
    id: number;
    sewa_item_id: number;
    unit_id: number;
    batal: boolean;
    waktu_kembali: string | null;
    kondisi_kembali: string | null;
    unit_barang: { kode_unit: string } | Array<{ kode_unit: string }> | null;
  }>;
  const pels = (pelRes.data || []) as DbPelangganRow[];
  const users = staffDir as DbPenggunaRow[];
  const books = (bookRes.data || []) as Array<{ id: number; kode: string; dp_dibayar?: number }>;
  const katByVariasiMap = buildKategoriByVariasiMap(
    (varKatRes.data || []) as unknown as DbVariasiKategoriRow[]
  );

  const pelMap = new Map<number, DbPelangganRow>();
  pels.forEach((p) => pelMap.set(Number(p.id), p));

  const userMap = new Map<number, string>();
  users.forEach((u) => userMap.set(Number(u.id), u.nama_lengkap));

  const bookCodeMap = new Map<number, string>();
  const bookDpMap = new Map<number, number>();
  books.forEach((b) => {
    bookCodeMap.set(Number(b.id), b.kode);
    bookDpMap.set(Number(b.id), Number(b.dp_dibayar) || 0);
  });

  const itemsBySewa = new Map<number, SewaItem[]>();
  items.forEach((it) => {
    const sId = Number(it.sewa_id);
    const isPaket = it.tipe === "paket";
    let kategori = isPaket ? "Paket Sewa" : "Perlengkapan";
    if (!isPaket && it.variasi_id) {
      kategori = katByVariasiMap.get(Number(it.variasi_id)) || kategori;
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
  const unlinkedBookingPays = new Map<number, DbPembayaranRow[]>();
  pays.forEach((p) => {
    if (p.sewa_id) {
      const sId = Number(p.sewa_id);
      const list = paysBySewa.get(sId) || [];
      list.push(p);
      paysBySewa.set(sId, list);
    } else if (p.booking_id) {
      const bId = Number(p.booking_id);
      const list = unlinkedBookingPays.get(bId) || [];
      list.push(p);
      unlinkedBookingPays.set(bId, list);
    }
  });

  const biayaBySewa = new Map<number, DbBiayaTambahanRow[]>();
  biayas.forEach((b) => {
    const sId = Number(b.sewa_id);
    const list = biayaBySewa.get(sId) || [];
    list.push(b);
    biayaBySewa.set(sId, list);
  });

  const itemMetaById = new Map<number, { sewaId: number; nama: string }>();
  items.forEach((it) => {
    itemMetaById.set(Number(it.id), {
      sewaId: Number(it.sewa_id),
      nama: it.nama_snapshot,
    });
  });

  const assignedUnitsBySewa = new Map<number, SewaAssignedUnit[]>();
  sewaUnitsRaw.forEach((su) => {
    const meta = itemMetaById.get(Number(su.sewa_item_id));
    if (!meta) return;
    const ubObj = Array.isArray(su.unit_barang) ? su.unit_barang[0] : su.unit_barang;
    const list = assignedUnitsBySewa.get(meta.sewaId) || [];
    list.push({
      sewaUnitId: String(su.id),
      unitId: String(su.unit_id),
      kodeUnit: ubObj?.kode_unit || `UNIT-${su.unit_id}`,
      namaBarang: meta.nama,
      waktuKembali: su.waktu_kembali,
      kondisiKembali: su.kondisi_kembali,
    });
    assignedUnitsBySewa.set(meta.sewaId, list);
  });

  const kembaliBySewa = new Map<number, typeof kembalis>();
  kembalis.forEach((km) => {
    const sId = Number(km.sewa_id);
    const list = kembaliBySewa.get(sId) || [];
    list.push(km);
    kembaliBySewa.set(sId, list);
  });

  return rows.map((r) => {
    const sId = Number(r.id);
    const pel = pelMap.get(Number(r.pelanggan_id));
    const sItems = itemsBySewa.get(sId) || [];
    const directPays = paysBySewa.get(sId) || [];
    const extraBookingPays = r.booking_id ? unlinkedBookingPays.get(Number(r.booking_id)) || [] : [];
    const seenPayIds = new Set<number>();
    const sPays: DbPembayaranRow[] = [];
    for (const p of [...directPays, ...extraBookingPays]) {
      const pid = Number(p.id);
      if (seenPayIds.has(pid)) continue;
      seenPayIds.add(pid);
      sPays.push(p);
    }
    const sBiayas = biayaBySewa.get(sId) || [];
    const sKembalis = kembaliBySewa.get(sId) || [];
    const sAssignedUnits = assignedUnitsBySewa.get(sId) || [];
    const bKode = r.booking_id ? bookCodeMap.get(Number(r.booking_id)) : undefined;
    const bDpDibayar = r.booking_id ? bookDpMap.get(Number(r.booking_id)) || 0 : 0;

    const maxTerlambatMenit = sKembalis.reduce(
      (max, km) => Math.max(max, Number(km.terlambat_menit) || 0),
      0
    );
    const terlambatHari =
      maxTerlambatMenit > 0 ? Math.max(1, Math.ceil(maxTerlambatMenit / (24 * 60))) : undefined;

    const tglMulai = toJakartaDateString(r.tgl_mulai);
    const tglSelesai = toJakartaDateString(r.tgl_selesai);
    const totalSewa = Number(r.total_sewa) || 0;
    const totalBiayaTambahan = Number(r.total_biaya_tambahan) || 0;
    const totalTagihan = totalSewa + totalBiayaTambahan;

    const dpFromPays = sPays
      .filter((p) => p.jenis === "dp")
      .reduce((sum, p) => sum + Number(p.nominal || 0), 0);
    const dpNominal = dpFromPays > 0 ? dpFromPays : bDpDibayar;

    const totalDibayar = Math.max(Number(r.total_dibayar) || 0, dpNominal);
    const sisaTagihan = Math.max(0, totalTagihan - totalDibayar);
    const pelunasanPay = sPays.find((p) => p.jenis === "pelunasan") || sPays[0];

    const barangSummary =
      sItems.length > 0
        ? sItems.map((it) => `${it.nama} ×${it.jumlah}`).join(", ")
        : "-";

    const statusBayar = sisaTagihan === 0 || r.status_pembayaran === "lunas" ? "lunas" : "belum_lunas";
    const biayaKet = sBiayas.length > 0 ? sBiayas.map((b) => b.alasan).join("; ") : undefined;

    const creatorName =
      (r.dibuat_oleh ? userMap.get(Number(r.dibuat_oleh)) : undefined) || "Admin Toko";
    const riwayat: SewaAuditLog[] = [
      {
        waktu: formatDateTimeDisplay(r.dibuat_pada),
        user: creatorName,
        aksi: r.booking_id
          ? `Transaksi dari Booking ${bKode || r.booking_id}`
          : "Transaksi Sewa Langsung Dibuat",
        catatan: r.catatan || undefined,
      },
    ];
    if (r.waktu_pengambilan) {
      riwayat.unshift({
        waktu: formatDateTimeDisplay(r.waktu_pengambilan),
        user: creatorName,
        aksi: "Serah Terima & Pengambilan Barang",
        catatan: r.jaminan_jenis ? `Jaminan: ${r.jaminan_jenis}` : undefined,
      });
    }
    sKembalis.forEach((km) => {
      riwayat.unshift({
        waktu: formatDateTimeDisplay(km.waktu),
        user: (km.dicatat_oleh ? userMap.get(Number(km.dicatat_oleh)) : undefined) || "Admin Toko",
        aksi:
          r.status_pengembalian === "seluruhnya"
            ? "Pengembalian Barang Selesai"
            : "Pengembalian Barang Sebagian",
        catatan: km.catatan || undefined,
      });
    });

    const pembayaranList: SewaPembayaranEntry[] = [...sPays]
      .filter((p) => p.jenis !== "penjualan")
      .sort((a, b) => a.waktu.localeCompare(b.waktu))
      .map((p) => ({
        id: String(p.id),
        jenis: p.jenis as "dp" | "pelunasan" | "biaya_tambahan",
        metode: p.metode,
        nominal: Number(p.nominal) || 0,
        tanggalIso: toJakartaDateString(p.waktu),
        waktuIso: p.waktu,
      }));

    const biayaTambahanList: SewaBiayaTambahanEntry[] = [...sBiayas]
      .sort((a, b) => a.waktu.localeCompare(b.waktu))
      .map((b) => ({
        id: String(b.id),
        jenis: b.jenis,
        nominal: Number(b.nominal) || 0,
        alasan: b.alasan,
        tanggalIso: toJakartaDateString(b.waktu),
        waktuIso: b.waktu,
      }));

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
      assignedUnits: sAssignedUnits.length > 0 ? sAssignedUnits : undefined,
      barangDiPelanggan: barangSummary,
      diskon: Number(r.diskon) || 0,
      totalSewa,
      totalTagihan,
      dpNominal,
      totalDibayar,
      sisaTagihan,
      pembayaranList: pembayaranList.length > 0 ? pembayaranList : undefined,
      biayaTambahanList: biayaTambahanList.length > 0 ? biayaTambahanList : undefined,
      statusPengambilan: r.status_pengambilan,
      status: statusBayar,
      statusPembayaran: statusBayar,
      statusOperasional: r.status,
      statusPengembalian: r.status_pengembalian,
      terlambatHari,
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
      dibuatOleh: creatorName,
      waktuDibuat: formatIsoToShortSqlTime(r.dibuat_pada) || formatDateTimeDisplay(r.dibuat_pada),
      riwayat,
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

  const startDate = booking.tanggalMulaiSewa || booking.tanggalPengambilan;
  const endDate = booking.tanggalPengembalian || booking.tanggalSelesaiSewa || startDate;
  const rawBookingDate = booking.tanggalBooking || startDate;
  // Memenuhi constraint DB: (tgl_mulai AT TIME ZONE 'Asia/Jakarta')::date >= tgl_booking
  const validBookingDate = rawBookingDate > startDate ? startDate : rawBookingDate;
  const tglMulaiIso = `${startDate}T08:00:00+07:00`;
  const tglSelesaiIso = `${endDate}T21:00:00+07:00`;

  const [actor, pelangganId, resolvedItems] = await Promise.all([
    resolveFallbackStaffActor(client),
    resolveOrCreatePelangganId(client, booking.pelanggan),
    resolveBookingOrSewaItemsBatch(client, booking.items || [], booking.durasiHari),
  ]);

  const targetDpNominal = Math.max(0, Math.round(booking.dpDisepakati ?? booking.dpNominal ?? 0));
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
    dp_diwajibkan: booking.dpStatus !== "tidak_perlu" && targetDpNominal > 0,
    dp_wajib_nominal: booking.dpStatus !== "tidak_perlu" ? targetDpNominal : 0,
    dp_disepakati_nominal: targetDpNominal,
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

  try {
    if (resolvedItems.length > 0) {
      const { error: itemErr } = await client
        .from("booking_item")
        .insert(resolvedItems.map((it) => ({ booking_id: bookingDbId, ...it })));
      if (itemErr) {
        throw new Error(`Gagal menyimpan rincian item booking: ${itemErr.message}`);
      }
    }

    // Kelola pembayaran DP: hanya timpa jika caller secara eksplisit mengirim dpDiterimaSekarang
    const hasExplicitDpAmount = dpDiterimaSekarang !== undefined;
    const paidDpAmount = hasExplicitDpAmount
      ? Math.max(0, Math.round(dpDiterimaSekarang))
      : !isExisting && booking.dpStatus === "lunas"
        ? targetDpNominal
        : !isExisting && booking.dpDibayar !== undefined
          ? Math.max(0, Math.round(booking.dpDibayar))
          : null;

    if (isExisting && (hasExplicitDpAmount || booking.dpStatus === "belum")) {
      await client
        .from("pembayaran")
        .delete()
        .eq("booking_id", bookingDbId)
        .eq("jenis", "dp");
    }

    if (paidDpAmount !== null && paidDpAmount > 0) {
      const { data: linkedSewa } = isExisting
        ? await client
            .from("transaksi_sewa")
            .select("id")
            .eq("booking_id", bookingDbId)
            .maybeSingle<{ id: number }>()
        : { data: null };

      const { error: payErr } = await client.from("pembayaran").insert({
        jenis: "dp",
        metode: booking.dpMetode || "tunai",
        nominal: paidDpAmount,
        booking_id: bookingDbId,
        sewa_id: linkedSewa?.id || null,
        keterangan: `DP booking ${savedKode}`,
        dicatat_oleh: actor.id,
      });
      if (payErr) {
        throw new Error(`Gagal mencatat DP booking: ${payErr.message}`);
      }
    }
  } catch (err) {
    if (!isExisting) {
      await client.from("pembayaran").delete().eq("booking_id", bookingDbId).is("sewa_id", null);
      await client.from("booking").delete().eq("id", bookingDbId);
    }
    throw err;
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

export async function syncDeleteBookingInSupabase(
  bookingId: string,
  alasan: string = "Dihapus oleh Admin"
): Promise<void> {
  if (!isNumericDbId(bookingId) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const bId = Number(bookingId);
  const { data: bookingRow, error: fetchErr } = await client
    .from("booking")
    .select("id, status, kode")
    .eq("id", bId)
    .maybeSingle<{ id: number; status: BookingStatus; kode: string }>();

  if (fetchErr) {
    throw new Error(`Gagal memeriksa data booking: ${fetchErr.message}`);
  }
  if (!bookingRow) return;

  // Draft memakai soft-delete sesuai constraint DB ck_booking_hapus
  if (bookingRow.status === "draft") {
    const { error: softErr } = await client
      .from("booking")
      .update({
        dihapus_pada: new Date().toISOString(),
        alasan_hapus: alasan.trim() || "Dihapus oleh Admin",
        diubah_pada: new Date().toISOString(),
      })
      .eq("id", bId);
    if (softErr) {
      throw new Error(`Gagal menghapus draft booking: ${softErr.message}`);
    }
    return;
  }

  const { data: linkedSewa } = await client
    .from("transaksi_sewa")
    .select("id, kode, status_pengambilan")
    .eq("booking_id", bId)
    .maybeSingle<{ id: number; kode: string; status_pengambilan: string }>();

  if (linkedSewa) {
    throw new Error(
      `Booking ${bookingRow.kode} sudah terhubung dengan Transaksi Sewa ${linkedSewa.kode}. Hapus atau selesaikan transaksinya terlebih dahulu.`
    );
  }

  await client.from("pembayaran").delete().eq("booking_id", bId).is("sewa_id", null);

  const { error } = await client.from("booking").delete().eq("id", bId);
  if (error) {
    throw new Error(`Gagal menghapus booking: ${error.message}`);
  }
}

async function releaseAllocatedUnitsBySewaId(
  client: SupabaseClient,
  sewaId: number,
  actorId: number | null,
  reasonNote: string
): Promise<void> {
  const { data: sewaItems } = await client
    .from("transaksi_sewa_item")
    .select("id")
    .eq("sewa_id", sewaId);

  const sewaItemIds = ((sewaItems || []) as Array<{ id: number }>).map((i) => i.id);
  if (sewaItemIds.length === 0) return;

  const { data: unitLinks } = await client
    .from("transaksi_sewa_unit")
    .select("id, unit_id")
    .in("sewa_item_id", sewaItemIds)
    .eq("batal", false)
    .is("waktu_kembali", null);

  const links = (unitLinks || []) as Array<{ id: number; unit_id: number }>;
  if (links.length === 0) return;

  const linkIds = links.map((ul) => ul.id);
  const unitIds = Array.from(new Set(links.map((ul) => ul.unit_id)));

  await Promise.all([
    client.from("transaksi_sewa_unit").update({ batal: true }).in("id", linkIds),
    client.from("unit_barang").update({ kondisi: "tersedia" }).in("id", unitIds),
    client.from("riwayat_kondisi_unit").insert(
      links.map((ul) => ({
        unit_id: ul.unit_id,
        kondisi_lama: "disewa",
        kondisi_baru: "tersedia",
        catatan: reasonNote,
        pengguna_id: actorId,
      }))
    ),
  ]);
}

async function allocatePhysicalUnitsForSewa(
  client: SupabaseClient,
  sewaId: number,
  mulaiIso: string,
  selesaiIso: string,
  actorId: number | null
): Promise<void> {
  const { data: sewaItems, error: itemsErr } = await client
    .from("transaksi_sewa_item")
    .select("id, tipe, variasi_id, nama_snapshot, jumlah, isi_paket_snapshot")
    .eq("sewa_id", sewaId);

  if (itemsErr) {
    throw new Error(`Gagal membaca item transaksi untuk alokasi unit: ${itemsErr.message}`);
  }
  if (!sewaItems || sewaItems.length === 0) return;

  const requirements: Array<{
    sewaItemId: number;
    variasiId: number;
    qty: number;
    label: string;
  }> = [];

  for (const it of sewaItems as DbTransaksiSewaItemRow[]) {
    if (it.tipe === "barang" && it.variasi_id) {
      requirements.push({
        sewaItemId: Number(it.id),
        variasiId: Number(it.variasi_id),
        qty: Math.max(1, Number(it.jumlah) || 1),
        label: it.nama_snapshot,
      });
    } else if (it.tipe === "paket" && Array.isArray(it.isi_paket_snapshot)) {
      it.isi_paket_snapshot.forEach((comp) => {
        if (comp.variasi_id) {
          requirements.push({
            sewaItemId: Number(it.id),
            variasiId: Number(comp.variasi_id),
            qty: (Number(comp.jumlah) || 1) * (Number(it.jumlah) || 1),
            label: `${it.nama_snapshot} (${comp.nama})`,
          });
        }
      });
    }
  }

  if (requirements.length === 0) return;

  const uniqueVariasiIds = Array.from(new Set(requirements.map((r) => r.variasiId)));
  const { data: availableUnits, error: availErr } = await client
    .from("unit_barang")
    .select("id, variasi_id")
    .in("variasi_id", uniqueVariasiIds)
    .eq("kondisi", "tersedia")
    .order("id", { ascending: true });

  if (availErr) {
    throw new Error(`Gagal mengecek stok unit tersedia: ${availErr.message}`);
  }

  const poolByVariasi = new Map<number, number[]>();
  for (const u of (availableUnits || []) as Array<{ id: number; variasi_id: number }>) {
    const vId = Number(u.variasi_id);
    const list = poolByVariasi.get(vId) || [];
    list.push(Number(u.id));
    poolByVariasi.set(vId, list);
  }

  const assignments: Array<{ sewaItemId: number; unitId: number; label: string }> = [];
  for (const req of requirements) {
    const pool = poolByVariasi.get(req.variasiId) || [];
    if (pool.length < req.qty) {
      throw new Error(
        `Stok unit fisik "${req.label}" berstatus Tersedia tidak mencukupi (dibutuhkan ${req.qty}, tersedia ${pool.length}).`
      );
    }
    const picked = pool.splice(0, req.qty);
    for (const unitId of picked) {
      assignments.push({
        sewaItemId: req.sewaItemId,
        unitId,
        label: req.label,
      });
    }
  }

  if (assignments.length === 0) return;

  let insertedSewaUnitIds: number[] = [];
  const assignedUnitIds = assignments.map((a) => a.unitId);

  try {
    const { data: insertedLinks, error: uInsErr } = await client
      .from("transaksi_sewa_unit")
      .insert(
        assignments.map((a) => ({
          sewa_item_id: a.sewaItemId,
          unit_id: a.unitId,
          mulai: mulaiIso,
          selesai: selesaiIso,
        }))
      )
      .select("id");

    if (uInsErr || !insertedLinks || insertedLinks.length !== assignments.length) {
      throw new Error(
        `Gagal mengalokasikan unit fisik: ${uInsErr?.message || "Bentrok jadwal unit."}`
      );
    }

    insertedSewaUnitIds = (insertedLinks as Array<{ id: number }>).map((r) => Number(r.id));

    const [{ error: uUpdErr }, { error: histErr }] = await Promise.all([
      client
        .from("unit_barang")
        .update({ kondisi: "disewa" })
        .in("id", assignedUnitIds),
      client.from("riwayat_kondisi_unit").insert(
        assignedUnitIds.map((unitId) => ({
          unit_id: unitId,
          kondisi_lama: "tersedia",
          kondisi_baru: "disewa",
          catatan: `Diserahkan untuk transaksi sewa #${sewaId}`,
          pengguna_id: actorId,
        }))
      ),
    ]);

    if (uUpdErr) {
      throw new Error(`Gagal memperbarui kondisi unit: ${uUpdErr.message}`);
    }
    if (histErr) {
      console.warn("[rentalSupabase] Gagal mencatat riwayat kondisi unit:", histErr.message);
    }
  } catch (err) {
    const rollbackOps: Array<PromiseLike<unknown>> = [
      client.from("unit_barang").update({ kondisi: "tersedia" }).in("id", assignedUnitIds),
    ];
    if (insertedSewaUnitIds.length > 0) {
      rollbackOps.push(
        client.from("transaksi_sewa_unit").delete().in("id", insertedSewaUnitIds)
      );
    }
    await Promise.all(rollbackOps);
    throw err;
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

  const bookingDbId = tx.bookingId && isNumericDbId(tx.bookingId) ? Number(tx.bookingId) : null;

  const [actor, pelangganId, existingByBookingRes, resolvedItems] = await Promise.all([
    resolveFallbackStaffActor(client),
    resolveOrCreatePelangganId(client, tx.pelanggan),
    bookingDbId
      ? client
          .from("transaksi_sewa")
          .select("id, kode")
          .eq("booking_id", bookingDbId)
          .maybeSingle<{ id: number; kode: string }>()
      : Promise.resolve({ data: null }),
    resolveBookingOrSewaItemsBatch(
      client,
      (tx.items || []).map((it) => ({
        id: it.id,
        nama: it.nama,
        tipe: it.tipe,
        jumlah: it.jumlah,
        hargaPerHari: it.hargaPerHari,
        subtotal: it.subtotal,
        itemsPaket: it.rincianPaket,
      })),
      tx.durasiHari
    ),
  ]);

  if (existingByBookingRes.data) {
    return {
      ...tx,
      id: String(existingByBookingRes.data.id),
      kode: existingByBookingRes.data.kode,
    };
  }

  const tglMulaiIso = `${tx.tglMulai}T08:00:00+07:00`;
  const tglSelesaiIso = `${tx.tglSelesai}T21:00:00+07:00`;
  const isSudahDiambil = tx.statusPengambilan === "sudah_diambil";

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
    await releaseAllocatedUnitsBySewaId(
      client,
      sewaId,
      actor.id,
      `Rollback gagal simpan transaksi #${sewaId}`
    );
    await client
      .from("pembayaran")
      .update({ sewa_id: null })
      .eq("sewa_id", sewaId)
      .not("booking_id", "is", null);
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
  const tglMulaiIso = `${tx.tglMulai}T08:00:00+07:00`;
  const tglSelesaiIso = `${tx.tglSelesai}T21:00:00+07:00`;

  const [pelangganId, resolvedItems] = await Promise.all([
    resolveOrCreatePelangganId(client, tx.pelanggan),
    resolveBookingOrSewaItemsBatch(
      client,
      (tx.items || []).map((it) => ({
        id: it.id,
        nama: it.nama,
        tipe: it.tipe,
        jumlah: it.jumlah,
        hargaPerHari: it.hargaPerHari,
        subtotal: it.subtotal,
        itemsPaket: it.rincianPaket,
      })),
      tx.durasiHari
    ),
  ]);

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

  // Sinkronkan ulang status_pembayaran setelah total_sewa berubah
  const { data: sewaMeta } = await client
    .from("transaksi_sewa")
    .select("total_sewa, total_biaya_tambahan, total_dibayar")
    .eq("id", sewaId)
    .maybeSingle<{ total_sewa: number; total_biaya_tambahan: number; total_dibayar: number }>();

  if (sewaMeta) {
    const totalDue = Number(sewaMeta.total_sewa || 0) + Number(sewaMeta.total_biaya_tambahan || 0);
    const totalPaid = Number(sewaMeta.total_dibayar || 0);
    const nextStatusPembayaran =
      totalPaid <= 0 ? "belum_dibayar" : totalPaid >= totalDue ? "lunas" : "belum_lunas";
    await client
      .from("transaksi_sewa")
      .update({ status_pembayaran: nextStatusPembayaran })
      .eq("id", sewaId);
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

  let insertedPaymentId: number | null = null;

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

  try {
    if (pelunasanNominal > 0) {
      const { data: payRow, error: payErr } = await client
        .from("pembayaran")
        .insert({
          jenis: "pelunasan",
          metode: tx.metodePelunasan || "tunai",
          nominal: Math.round(pelunasanNominal),
          sewa_id: sewaId,
          keterangan: `Pelunasan serah terima ${tx.kode}`,
          dicatat_oleh: actor.id,
        })
        .select("id")
        .single<{ id: number }>();
      if (payErr) {
        throw new Error(`Gagal mencatat pembayaran pelunasan: ${payErr.message}`);
      }
      insertedPaymentId = payRow ? Number(payRow.id) : null;
    }

    await allocatePhysicalUnitsForSewa(client, sewaId, tglMulaiIso, tglSelesaiIso, actor.id);
  } catch (err) {
    if (insertedPaymentId) {
      await client.from("pembayaran").delete().eq("id", insertedPaymentId);
    }
    await client
      .from("transaksi_sewa")
      .update({
        status_pengambilan: "belum_diambil",
        waktu_pengambilan: null,
        diubah_pada: new Date().toISOString(),
      })
      .eq("id", sewaId);
    throw err;
  }
}

export async function syncDeleteTransaksiSewaInSupabase(sewaId: string): Promise<void> {
  if (!isNumericDbId(sewaId) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const idNum = Number(sewaId);
  const actor = await resolveFallbackStaffActor(client);

  // Lepaskan seluruh unit fisik yang belum dikembalikan kembali ke Tersedia sebelum transaksi dihapus
  await releaseAllocatedUnitsBySewaId(
    client,
    idNum,
    actor.id,
    `Transaksi sewa #${idNum} dihapus — unit dilepas kembali ke Tersedia`
  );

  // Putuskan tautan DP booking agar trigger/FK pembayaran tidak menghalangi penghapusan
  await client
    .from("pembayaran")
    .update({ sewa_id: null })
    .eq("sewa_id", idNum)
    .not("booking_id", "is", null);
  await client.from("pembayaran").delete().eq("sewa_id", idNum).is("booking_id", null);
  await client.from("biaya_tambahan").delete().eq("sewa_id", idNum);
  await client.from("pengembalian").delete().eq("sewa_id", idNum);

  const { error } = await client.from("transaksi_sewa").delete().eq("id", idNum);
  if (error) {
    throw new Error(`Gagal menghapus transaksi sewa: ${error.message}`);
  }
}

export type KondisiKembaliDb =
  | "baik"
  | "perlu_cuci"
  | "perlu_persiapan"
  | "rusak"
  | "hilang"
  | "tidak_lengkap";

export type KondisiSetelahDb = "tersedia" | "dicuci" | "persiapan" | "rusak" | "perawatan";

export async function syncSelesaikanPengembalianToSupabase(
  trxId: string,
  data: {
    statusPengembalian: StatusPengembalian;
    biayaTambahan?: number;
    biayaTambahanKet?: string;
    biayaTambahanDibayar?: boolean;
    metodeBiayaTambahan?: MetodePembayaran;
    kondisiUnit?: KondisiKembaliDb;
    kondisiSetelah?: KondisiSetelahDb;
    returnedSewaUnitIds?: number[];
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
    const nominalBulat = Math.round(data.biayaTambahan);

    const { error: btErr } = await client.from("biaya_tambahan").insert({
      sewa_id: sewaId,
      pengembalian_id: kembaliRow.id,
      jenis: jenisBiaya,
      nominal: nominalBulat,
      alasan: ket,
      dicatat_oleh: actor.id,
    });
    if (btErr) {
      throw new Error(`Gagal mencatat biaya tambahan: ${btErr.message}`);
    }

    if (data.biayaTambahanDibayar !== false) {
      const { error: payBtErr } = await client.from("pembayaran").insert({
        jenis: "biaya_tambahan",
        metode: data.metodeBiayaTambahan || "tunai",
        nominal: nominalBulat,
        sewa_id: sewaId,
        keterangan: `Pembayaran biaya tambahan: ${ket}`,
        dicatat_oleh: actor.id,
      });
      if (payBtErr) {
        throw new Error(`Gagal mencatat pembayaran biaya tambahan: ${payBtErr.message}`);
      }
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

  const [{ error: updErr }, { data: itemIds }] = await Promise.all([
    client
      .from("transaksi_sewa")
      .update(updateFields)
      .eq("id", sewaId),
    client
      .from("transaksi_sewa_item")
      .select("id")
      .eq("sewa_id", sewaId),
  ]);
  if (updErr) {
    throw new Error(`Gagal memperbarui status pengembalian: ${updErr.message}`);
  }

  // Perbarui kondisi unit fisik yang dikembalikan (seluruhnya atau bertahap/sebagian) secara bulk
  const sewaItemIds = ((itemIds || []) as Array<{ id: number }>).map((i) => i.id);
  if (sewaItemIds.length > 0) {
    const { data: unitLinks } = await client
      .from("transaksi_sewa_unit")
      .select("id, unit_id")
      .in("sewa_item_id", sewaItemIds)
      .eq("batal", false)
      .is("waktu_kembali", null);

    const pendingLinks = (unitLinks || []) as Array<{ id: number; unit_id: number }>;
    const targetLinks =
      data.statusPengembalian === "seluruhnya"
        ? pendingLinks
        : data.returnedSewaUnitIds && data.returnedSewaUnitIds.length > 0
          ? pendingLinks.filter((ul) => data.returnedSewaUnitIds!.includes(Number(ul.id)))
          : [];

    if (targetLinks.length > 0) {
      const kondisiKembali: KondisiKembaliDb = data.kondisiUnit || "baik";
      const kondisiSetelah: KondisiSetelahDb =
        data.kondisiSetelah ||
        (kondisiKembali === "rusak" || kondisiKembali === "hilang" || kondisiKembali === "tidak_lengkap"
          ? "rusak"
          : kondisiKembali === "perlu_cuci"
            ? "dicuci"
            : kondisiKembali === "perlu_persiapan"
              ? "persiapan"
              : "tersedia");

      const targetLinkIds = targetLinks.map((ul) => ul.id);
      const targetUnitIds = Array.from(new Set(targetLinks.map((ul) => ul.unit_id)));
      const catatanClean = data.catatan?.trim() || null;

      await Promise.all([
        client
          .from("transaksi_sewa_unit")
          .update({ waktu_kembali: nowIso, kondisi_kembali: kondisiKembali })
          .in("id", targetLinkIds),
        client.from("pengembalian_detail").insert(
          targetLinks.map((ul) => ({
            pengembalian_id: kembaliRow.id,
            sewa_unit_id: ul.id,
            kondisi: kondisiKembali,
            kondisi_setelah: kondisiSetelah,
            keterangan: catatanClean,
          }))
        ),
        client
          .from("unit_barang")
          .update({ kondisi: kondisiSetelah })
          .in("id", targetUnitIds),
        client.from("riwayat_kondisi_unit").insert(
          targetLinks.map((ul) => ({
            unit_id: ul.unit_id,
            kondisi_lama: "disewa",
            kondisi_baru: kondisiSetelah,
            catatan: `Dikembalikan (${kondisiKembali}) dari transaksi sewa #${sewaId}`,
            pengguna_id: actor.id,
          }))
        ),
      ]);
    }
  }
}
