// src/features/laporan/penyewaanEngine.ts
import { hitungMasaSewa } from "@/features/pengembalian/pengembalianStore";
import { formatTanggalSingkat, KeuanganSources, parseDateToIso } from "./keuanganEngine";
import {
  BarisBookingDibatalkan,
  BarisLaporanPenyewaan,
  FilterStatusLaporanSewa,
  FrekuensiBarangSewaItem,
  FrekuensiPaketSewaItem,
  PeriodeState,
  RingkasanLaporanPenyewaan,
  StatusBayarLaporanSewa,
} from "./types";

function matchesPeriode(rawDate: string | undefined, periode: PeriodeState): boolean {
  if (!rawDate) return false;
  const iso = rawDate.slice(0, 10);
  if (periode.mode === "harian") {
    return iso === periode.tanggal;
  }
  return iso.slice(0, 7) === periode.bulan;
}

export function buildLaporanPenyewaan(
  sources: KeuanganSources,
  periode: PeriodeState,
  filter: { query: string; status: FilterStatusLaporanSewa }
): RingkasanLaporanPenyewaan {
  const q = filter.query.trim().toLowerCase();

  let jumlahSelesai = 0;
  let jumlahAktif = 0;
  let pendapatanSewa = 0;
  let totalBarangTersewa = 0;
  let dendaKeterlambatan = 0;
  let biayaKerusakan = 0;
  let biayaKehilangan = 0;

  const barangAgg = new Map<
    string,
    { kategori: string; kaliDisewa: number; totalUnit: number; pendapatan: number }
  >();
  const paketAgg = new Map<string, { kaliDisewa: number; pendapatan: number }>();

  const barisTransaksi: BarisLaporanPenyewaan[] = [];

  for (const tx of sources.sewa) {
    if (tx.statusOperasional === "batal") continue;

    const tanggalMulaiIso = (tx.tglMulai || tx.waktuDibuat || "").slice(0, 10);
    if (!matchesPeriode(tanggalMulaiIso, periode)) continue;

    const sumItems = Array.isArray(tx.items)
      ? tx.items.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)
      : 0;
    const tambahan = Number(tx.biayaTambahan) || 0;
    const nilaiSewa =
      typeof tx.totalSewa === "number"
        ? tx.totalSewa
        : Number(tx.totalTagihan) > 0
          ? Math.max(0, (Number(tx.totalTagihan) || 0) - tambahan)
          : Math.max(0, sumItems - (Number(tx.diskon) || 0));

    const isLunas = tx.status === "lunas" || tx.statusPembayaran === "lunas";
    const sisaTagihan = isLunas
      ? 0
      : Math.min(nilaiSewa, Math.max(0, Number(tx.sisaTagihan) || 0));
    const diterima = Math.max(0, nilaiSewa - sisaTagihan);

    let statusBayar: StatusBayarLaporanSewa = "belum_lunas";
    if (isLunas || sisaTagihan === 0) {
      statusBayar = "lunas";
    } else if (diterima === 0) {
      statusBayar = "belum_dibayar";
    }

    let hariTerlambat = Number(tx.terlambatHari) || 0;
    if (tx.statusPengambilan === "sudah_diambil" && tx.statusPengembalian !== "seluruhnya") {
      const masa = hitungMasaSewa(tx.tglSelesai, tx.statusPengembalian);
      hariTerlambat = Math.max(hariTerlambat, masa.hariTerlambat);
    }

    const itemsNama = (tx.items || []).map((it) => it.nama);
    if (q) {
      const matchKode = tx.kode.toLowerCase().includes(q);
      const matchPelanggan =
        (tx.pelanggan?.nama || "").toLowerCase().includes(q) ||
        (tx.pelanggan?.telepon || "").toLowerCase().includes(q);
      const matchBarang =
        (tx.barangDiPelanggan || "").toLowerCase().includes(q) ||
        itemsNama.some((n) => n.toLowerCase().includes(q));
      if (!matchKode && !matchPelanggan && !matchBarang) continue;
    }

    if (filter.status === "terlambat") {
      if (hariTerlambat <= 0) continue;
    } else if (filter.status !== "semua" && statusBayar !== filter.status) {
      continue;
    }

    if (tx.statusPengembalian === "seluruhnya") {
      jumlahSelesai += 1;
    } else {
      jumlahAktif += 1;
    }

    pendapatanSewa += nilaiSewa;

    if (tambahan > 0) {
      const ketLower = (tx.biayaTambahanKet || "").toLowerCase();
      if (ketLower.includes("hilang")) {
        biayaKehilangan += tambahan;
      } else if (ketLower.includes("rusak")) {
        biayaKerusakan += tambahan;
      } else {
        dendaKeterlambatan += tambahan;
      }
    }

    let itemCountTx = 0;
    for (const it of tx.items || []) {
      const qty = Math.max(1, Number(it.jumlah) || 1);
      const sub = Number(it.subtotal) || 0;
      itemCountTx += qty;
      totalBarangTersewa += qty;

      if (it.tipe === "paket") {
        const prev = paketAgg.get(it.nama) || { kaliDisewa: 0, pendapatan: 0 };
        paketAgg.set(it.nama, {
          kaliDisewa: prev.kaliDisewa + qty,
          pendapatan: prev.pendapatan + sub,
        });
      } else {
        const prev = barangAgg.get(it.nama) || {
          kategori: it.kategori || "Perlengkapan",
          kaliDisewa: 0,
          totalUnit: 0,
          pendapatan: 0,
        };
        barangAgg.set(it.nama, {
          kategori: prev.kategori,
          kaliDisewa: prev.kaliDisewa + 1,
          totalUnit: prev.totalUnit + qty,
          pendapatan: prev.pendapatan + sub,
        });
      }
    }

    barisTransaksi.push({
      id: tx.id,
      kode: tx.kode,
      tanggalMulaiIso,
      tanggalMulaiDisplay: formatTanggalSingkat(tanggalMulaiIso),
      tanggalSelesaiDisplay: tx.tglKembaliDisplay || formatTanggalSingkat(tx.tglSelesai),
      durasiHari: tx.durasiHari || 1,
      pelangganNama: tx.pelanggan?.nama || "Pelanggan Sewa",
      pelangganTelepon: tx.pelanggan?.telepon || "—",
      ringkasanBarang:
        tx.barangDiPelanggan && tx.barangDiPelanggan !== "-"
          ? tx.barangDiPelanggan
          : itemsNama.join(", ") || "—",
      totalItem: itemCountTx,
      nilaiSewa,
      diterima,
      sisaTagihan,
      biayaTambahan: tambahan,
      biayaTambahanKet: (tx.biayaTambahanKet || "").replace(/^\(|\)$/g, ""),
      statusBayar,
      statusPengambilan: tx.statusPengambilan,
      statusPengembalian: tx.statusPengembalian,
      hariTerlambat,
      itemsNama,
    });
  }

  barisTransaksi.sort((a, b) =>
    a.tanggalMulaiIso < b.tanggalMulaiIso ? 1 : a.tanggalMulaiIso > b.tanggalMulaiIso ? -1 : 0
  );

  const frekuensiBarang: FrekuensiBarangSewaItem[] = Array.from(barangAgg.entries())
    .map(([nama, v]) => ({
      nama,
      kategori: v.kategori,
      kaliDisewa: v.kaliDisewa,
      totalUnit: v.totalUnit,
      pendapatan: v.pendapatan,
    }))
    .sort((a, b) => b.kaliDisewa - a.kaliDisewa || b.pendapatan - a.pendapatan);

  const frekuensiPaket: FrekuensiPaketSewaItem[] = Array.from(paketAgg.entries())
    .map(([nama, v]) => ({
      nama,
      kaliDisewa: v.kaliDisewa,
      pendapatan: v.pendapatan,
    }))
    .sort((a, b) => b.kaliDisewa - a.kaliDisewa || b.pendapatan - a.pendapatan);

  // Riwayat Booking Dibatalkan (§L.2.18) — terpisah dari omzet & jumlah sewa aktif
  const bookingDibatalkan: BarisBookingDibatalkan[] = [];
  let totalDpHangusBatal = 0;

  for (const bk of sources.bookings) {
    if (bk.status !== "dibatalkan") continue;
    const tglIso =
      bk.waktuPembatalanIso ||
      parseDateToIso(bk.waktuPembatalan) ||
      (bk.tanggalBooking || bk.tanggalPengambilan || "").slice(0, 10);
    if (!matchesPeriode(tglIso, periode)) continue;

    if (q) {
      const matchKode = bk.kode.toLowerCase().includes(q);
      const matchPel =
        (bk.pelanggan?.nama || "").toLowerCase().includes(q) ||
        (bk.pelanggan?.telepon || "").toLowerCase().includes(q);
      const matchItem = (bk.items || []).some((it) => it.nama.toLowerCase().includes(q));
      if (!matchKode && !matchPel && !matchItem) continue;
    }

    const dpHangus = bk.dpStatus === "hangus" ? Number(bk.dpDibayar ?? bk.dpNominal) || 0 : 0;
    totalDpHangusBatal += dpHangus;

    bookingDibatalkan.push({
      id: bk.id,
      kode: bk.kode,
      tanggalBatalIso: tglIso,
      tanggalBatalDisplay: bk.waktuPembatalan || formatTanggalSingkat(tglIso),
      pelangganNama: bk.pelanggan?.nama || "Pelanggan",
      pelangganTelepon: bk.pelanggan?.telepon || "—",
      totalBiaya: Number(bk.totalBiaya) || 0,
      dpHangus,
      alasanPembatalan: bk.alasanPembatalan || bk.catatan || "Dibatalkan tanpa catatan tambahan",
      userPembatalan: bk.userPembatalan || bk.dibuatOleh || "Admin",
    });
  }

  return {
    jumlahTransaksi: barisTransaksi.length,
    jumlahSelesai,
    jumlahAktif,
    pendapatanSewa,
    totalBarangTersewa,
    totalPenerimaanTambahan: dendaKeterlambatan + biayaKerusakan + biayaKehilangan,
    dendaKeterlambatan,
    biayaKerusakan,
    biayaKehilangan,
    frekuensiBarang,
    frekuensiPaket,
    barisTransaksi,
    bookingDibatalkan,
    totalDpHangusBatal,
  };
}

function escCsv(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildPenyewaanCsv(rows: BarisLaporanPenyewaan[]): string {
  const header = [
    "Tanggal Mulai",
    "Kode",
    "Pelanggan",
    "Telepon",
    "Barang / Paket",
    "Total Item",
    "Nilai Sewa",
    "Diterima",
    "Sisa Tagihan",
    "Tambahan",
    "Status Pembayaran",
    "Keterlambatan",
  ];
  const statusMap = {
    lunas: "Lunas",
    belum_lunas: "Belum lunas",
    belum_dibayar: "Belum dibayar",
  };
  const lines = [
    header.map(escCsv).join(","),
    ...rows.map((r) =>
      [
        r.tanggalMulaiIso,
        r.kode,
        r.pelangganNama,
        r.pelangganTelepon,
        r.ringkasanBarang,
        r.totalItem,
        r.nilaiSewa,
        r.diterima,
        r.sisaTagihan,
        r.biayaTambahan,
        statusMap[r.statusBayar],
        r.hariTerlambat > 0 ? `${r.hariTerlambat} hari` : "-",
      ]
        .map(escCsv)
        .join(",")
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildPenyewaanExcelHtml(
  ringkasan: RingkasanLaporanPenyewaan,
  periodeLabel: string,
  includeSummary: boolean
): string {
  const esc = (str: string) =>
    str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const summaryHtml = includeSummary
    ? `
      <table border="1">
        <tr><th colspan="2">Ringkasan Laporan Penyewaan (${esc(periodeLabel)})</th></tr>
        <tr><td>Jumlah Transaksi Sewa</td><td>${ringkasan.jumlahTransaksi}</td></tr>
        <tr><td>Pendapatan Sewa Pokok</td><td>${ringkasan.pendapatanSewa}</td></tr>
        <tr><td>Barang Tersewa (Item)</td><td>${ringkasan.totalBarangTersewa}</td></tr>
        <tr><td>Penerimaan Tambahan (Denda/Kerusakan/Kehilangan)</td><td>${ringkasan.totalPenerimaanTambahan}</td></tr>
        <tr><td>Booking Dibatalkan (Non-Omzet)</td><td>${ringkasan.bookingDibatalkan.length} (DP Hangus: ${ringkasan.totalDpHangusBatal})</td></tr>
      </table><br/>`
    : "";

  const rowsHtml = ringkasan.barisTransaksi
    .map(
      (r) =>
        `<tr>
          <td>${esc(r.tanggalMulaiIso)}</td>
          <td>${esc(r.kode)}</td>
          <td>${esc(r.pelangganNama)}</td>
          <td>${esc(r.ringkasanBarang)}</td>
          <td>${r.totalItem}</td>
          <td>${r.nilaiSewa}</td>
          <td>${r.diterima}</td>
          <td>${r.biayaTambahan}</td>
          <td>${esc(r.statusBayar)}</td>
          <td>${r.hariTerlambat > 0 ? `${r.hariTerlambat} hari` : "-"}</td>
        </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
  ${summaryHtml}
  <table border="1">
    <thead>
      <tr>
        <th>Tanggal</th>
        <th>Kode</th>
        <th>Pelanggan</th>
        <th>Barang / Paket</th>
        <th>Jumlah Item</th>
        <th>Nilai Sewa</th>
        <th>Diterima</th>
        <th>Tambahan</th>
        <th>Pembayaran</th>
        <th>Keterlambatan</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;
}
