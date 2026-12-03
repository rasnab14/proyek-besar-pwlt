// src/features/laporan/penjualanEngine.ts
import { formatTanggalSingkat, KeuanganSources } from "./keuanganEngine";
import {
  BarisDetailPenjualan,
  FilterMetodeJual,
  PeriodeState,
  ProdukTerjualItem,
  RingkasanLaporanPenjualan,
  RiwayatPelangganJualItem,
  SortProdukJual,
} from "./types";

function matchesPeriode(rawDate: string | undefined, periode: PeriodeState): boolean {
  if (!rawDate) return false;
  const iso = rawDate.slice(0, 10);
  if (periode.mode === "harian") {
    return iso === periode.tanggal;
  }
  return iso.slice(0, 7) === periode.bulan;
}

export function buildLaporanPenjualan(
  sources: KeuanganSources,
  periode: PeriodeState,
  filter: { query: string; metode: FilterMetodeJual; sortBy: SortProdukJual }
): RingkasanLaporanPenjualan {
  const q = filter.query.trim().toLowerCase();

  let totalPendapatan = 0;
  let totalDiskon = 0;
  let totalProdukTerjual = 0;

  const produkAgg = new Map<
    string,
    { kode: string; nama: string; kategori: string; jumlah: number; nilaiPenjualan: number }
  >();
  const pelangganAgg = new Map<
    string,
    { nama: string; telepon: string; produkSet: Set<string>; jumlahTransaksi: number; totalNilai: number }
  >();
  const barisTransaksi: BarisDetailPenjualan[] = [];

  for (const tx of sources.jual) {
    if (tx.status === "dibatalkan") continue;

    const tanggalIso = (tx.waktu || "").slice(0, 10);
    if (!matchesPeriode(tanggalIso, periode)) continue;

    if (filter.metode !== "semua" && tx.metodeBayar !== filter.metode) continue;

    if (q) {
      const matchKode = tx.kode.toLowerCase().includes(q);
      const matchPel =
        (tx.pelanggan?.nama || "").toLowerCase().includes(q) ||
        (tx.pelanggan?.telepon || "").toLowerCase().includes(q);
      const matchBarang =
        (tx.barangRingkasan || "").toLowerCase().includes(q) ||
        (tx.items || []).some(
          (it) => it.nama.toLowerCase().includes(q) || it.kode.toLowerCase().includes(q)
        );
      if (!matchKode && !matchPel && !matchBarang) continue;
    }

    const total = Number(tx.total) || 0;
    const diskon = Number(tx.diskon) || 0;
    totalPendapatan += total;
    totalDiskon += diskon;

    let txQty = 0;
    const txProdukNames: string[] = [];

    for (const it of tx.items || []) {
      const qty = Math.max(1, Number(it.jumlah) || 1);
      const sub = Number(it.subtotal) || 0;
      txQty += qty;
      totalProdukTerjual += qty;
      txProdukNames.push(it.nama);

      const prodKey = (it.kode || it.nama).toLowerCase();
      const prevProd = produkAgg.get(prodKey) || {
        kode: it.kode || "—",
        nama: it.nama,
        kategori: it.kategori || "Retail",
        jumlah: 0,
        nilaiPenjualan: 0,
      };
      produkAgg.set(prodKey, {
        ...prevProd,
        jumlah: prevProd.jumlah + qty,
        nilaiPenjualan: prevProd.nilaiPenjualan + sub,
      });
    }

    const pelNama = tx.pelanggan?.nama?.trim() || "Pelanggan Walk-in";
    const pelTel = tx.pelanggan?.telepon?.trim() || "—";
    const pelKey = `${pelNama.toLowerCase()}||${pelTel}`;
    const prevPel = pelangganAgg.get(pelKey) || {
      nama: pelNama,
      telepon: pelTel,
      produkSet: new Set<string>(),
      jumlahTransaksi: 0,
      totalNilai: 0,
    };
    txProdukNames.forEach((n) => prevPel.produkSet.add(n));
    prevPel.jumlahTransaksi += 1;
    prevPel.totalNilai += total;
    pelangganAgg.set(pelKey, prevPel);

    barisTransaksi.push({
      id: tx.id,
      kode: tx.kode,
      tanggalIso,
      tanggalDisplay: formatTanggalSingkat(tanggalIso),
      pelangganNama: pelNama,
      pelangganTelepon: pelTel,
      barangRingkasan: tx.barangRingkasan || txProdukNames.join(", ") || "—",
      totalQty: txQty,
      metodeBayar: tx.metodeBayar,
      diskon,
      total,
      kasir: tx.kasir || "Admin Toko",
    });
  }

  barisTransaksi.sort((a, b) =>
    a.tanggalIso < b.tanggalIso ? 1 : a.tanggalIso > b.tanggalIso ? -1 : 0
  );

  const rawProdukList: ProdukTerjualItem[] = Array.from(produkAgg.values());
  const topByQty = [...rawProdukList].sort(
    (a, b) => b.jumlah - a.jumlah || b.nilaiPenjualan - a.nilaiPenjualan
  )[0];
  const produkTerlarisNama = topByQty ? `${topByQty.nama} (${topByQty.jumlah} pcs)` : "—";

  const produkTerjual = [...rawProdukList].sort((a, b) => {
    if (filter.sortBy === "nilai") {
      return b.nilaiPenjualan - a.nilaiPenjualan || b.jumlah - a.jumlah;
    }
    if (filter.sortBy === "nama") {
      return a.nama.localeCompare(b.nama, "id");
    }
    return b.jumlah - a.jumlah || b.nilaiPenjualan - a.nilaiPenjualan;
  });

  const riwayatPelanggan: RiwayatPelangganJualItem[] = Array.from(pelangganAgg.values())
    .map((p) => {
      const list = Array.from(p.produkSet);
      const produkRingkas =
        list.length <= 3 ? list.join(", ") : `${list.slice(0, 3).join(", ")} +${list.length - 3} lainnya`;
      return {
        nama: p.nama,
        telepon: p.telepon,
        produkRingkas: produkRingkas || "—",
        jumlahTransaksi: p.jumlahTransaksi,
        totalNilai: p.totalNilai,
      };
    })
    .sort((a, b) => b.totalNilai - a.totalNilai || b.jumlahTransaksi - a.jumlahTransaksi);

  return {
    totalPendapatan,
    totalDiskon,
    jumlahTransaksi: barisTransaksi.length,
    totalProdukTerjual,
    produkTerlarisNama,
    produkTerjual,
    riwayatPelanggan,
    barisTransaksi,
  };
}

function escCsv(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildPenjualanCsv(rows: BarisDetailPenjualan[]): string {
  const header = [
    "Tanggal",
    "Kode",
    "Pelanggan",
    "Telepon",
    "Produk Terjual",
    "Qty",
    "Metode Bayar",
    "Diskon",
    "Total",
    "Kasir",
  ];
  const lines = [
    header.map(escCsv).join(","),
    ...rows.map((r) =>
      [
        r.tanggalIso,
        r.kode,
        r.pelangganNama,
        r.pelangganTelepon,
        r.barangRingkasan,
        r.totalQty,
        r.metodeBayar.toUpperCase(),
        r.diskon,
        r.total,
        r.kasir,
      ]
        .map(escCsv)
        .join(",")
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildPenjualanExcelHtml(
  ringkasan: RingkasanLaporanPenjualan,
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
        <tr><th colspan="2">Ringkasan Laporan Penjualan (${esc(periodeLabel)})</th></tr>
        <tr><td>Total Pendapatan Penjualan</td><td>${ringkasan.totalPendapatan}</td></tr>
        <tr><td>Jumlah Transaksi</td><td>${ringkasan.jumlahTransaksi}</td></tr>
        <tr><td>Produk Terjual (pcs)</td><td>${ringkasan.totalProdukTerjual}</td></tr>
        <tr><td>Produk Terlaris</td><td>${esc(ringkasan.produkTerlarisNama)}</td></tr>
        <tr><td>Total Diskon</td><td>${ringkasan.totalDiskon}</td></tr>
      </table><br/>`
    : "";

  const rowsHtml = ringkasan.barisTransaksi
    .map(
      (r) =>
        `<tr>
          <td>${esc(r.tanggalIso)}</td>
          <td>${esc(r.kode)}</td>
          <td>${esc(r.pelangganNama)}</td>
          <td>${esc(r.barangRingkasan)}</td>
          <td>${r.totalQty}</td>
          <td>${esc(r.metodeBayar.toUpperCase())}</td>
          <td>${r.diskon}</td>
          <td>${r.total}</td>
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
        <th>Produk Terjual</th>
        <th>Qty</th>
        <th>Metode</th>
        <th>Diskon</th>
        <th>Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;
}
