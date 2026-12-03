"use client";

import { useEffect, useState } from "react";
import { formatRupiah } from "./keuanganEngine";
import { CetakOptions, RingkasanLaporanKeuangan } from "./types";

interface CetakLaporanModalProps {
  isOpen: boolean;
  judulLaporan: string;
  periodeLabel: string;
  ringkasan?: RingkasanLaporanKeuangan;
  previewStats?: { label: string; value: string }[];
  previewRows?: { left: string; right: string }[];
  jumlahBaris: number;
  onClose: () => void;
  onPrinted?: (message: string) => void;
}

function CetakLaporanInner({
  judulLaporan,
  periodeLabel,
  ringkasan,
  previewStats,
  previewRows,
  jumlahBaris,
  onClose,
  onPrinted,
}: Omit<CetakLaporanModalProps, "isOpen">) {
  const [options, setOptions] = useState<CetakOptions>({
    ukuranKertas: "A4",
    orientasi: "potret",
    tampilRingkasan: true,
    tampilRincian: true,
    tampilKopTtd: true,
    salinan: 1,
  });

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const resolvedStats =
    previewStats ??
    (ringkasan
      ? [
          { label: "Diterima", value: formatRupiah(ringkasan.totalPembayaranDiterima) },
          { label: "Keluar", value: formatRupiah(ringkasan.totalPengeluaran) },
          { label: "Selisih", value: formatRupiah(ringkasan.selisih) },
        ]
      : []);

  const resolvedRows =
    previewRows ??
    (ringkasan
      ? ringkasan.barisDetail.slice(0, 3).map((b) => ({
          left: `${b.tanggalDisplay} · ${b.kode}`,
          right: b.keluar > 0 ? `- ${formatRupiah(b.keluar)}` : formatRupiah(b.diterima),
        }))
      : []);

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
    onPrinted?.(
      `Menyiapkan cetakan ${judulLaporan} (${options.ukuranKertas}, ${options.orientasi}, ${options.salinan} salinan).`
    );
    onClose();
  };

  return (
    <div
      className="lp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lp-cetak-title"
      onClick={onClose}
    >
      <div className="lp-modal lp-modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="lp-modal-head">
          <div>
            <h2 id="lp-cetak-title" className="lp-modal-title">
              Pengaturan Cetak Laporan
            </h2>
            <p className="lp-modal-sub">
              {judulLaporan} · {periodeLabel}
            </p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="lp-modal-body lp-print-grid">
          <div className="lp-form-col">
            <div className="lp-field-group">
              <span className="lp-label">Ukuran kertas</span>
              <div className="lp-opt-row">
                {(["A4", "Letter"] as const).map((kertas) => (
                  <button
                    key={kertas}
                    type="button"
                    className={`lp-opt-btn ${options.ukuranKertas === kertas ? "is-active" : ""}`}
                    onClick={() => setOptions((prev) => ({ ...prev, ukuranKertas: kertas }))}
                  >
                    {kertas}
                  </button>
                ))}
              </div>
            </div>

            <div className="lp-field-group">
              <span className="lp-label">Orientasi</span>
              <div className="lp-opt-row">
                {(
                  [
                    { id: "potret", label: "Potret" },
                    { id: "lanskap", label: "Lanskap" },
                  ] as const
                ).map((ori) => (
                  <button
                    key={ori.id}
                    type="button"
                    className={`lp-opt-btn ${options.orientasi === ori.id ? "is-active" : ""}`}
                    onClick={() => setOptions((prev) => ({ ...prev, orientasi: ori.id }))}
                  >
                    {ori.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lp-field-group">
              <span className="lp-label">Isi cetakan</span>
              <label className="lp-check-item">
                <input
                  type="checkbox"
                  checked={options.tampilRingkasan}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, tampilRingkasan: e.target.checked }))
                  }
                />
                <span>Ringkasan angka utama</span>
              </label>
              <label className="lp-check-item">
                <input
                  type="checkbox"
                  checked={options.tampilRincian}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, tampilRincian: e.target.checked }))
                  }
                />
                <span>Rincian tabel ({jumlahBaris} baris transaksi)</span>
              </label>
              <label className="lp-check-item">
                <input
                  type="checkbox"
                  checked={options.tampilKopTtd}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, tampilKopTtd: e.target.checked }))
                  }
                />
                <span>Kop toko &amp; kolom tanda tangan Owner</span>
              </label>
            </div>

            <div className="lp-field-group">
              <label htmlFor="lp-salinan" className="lp-label">
                Jumlah salinan
              </label>
              <input
                id="lp-salinan"
                type="number"
                min={1}
                max={10}
                className="lp-num-input"
                value={options.salinan}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(10, Number(e.target.value) || 1));
                  setOptions((prev) => ({ ...prev, salinan: val }));
                }}
              />
            </div>
          </div>

          <div className="lp-preview-col">
            <span className="lp-label">Pratinjau halaman</span>
            <div
              className={`lp-sheet-preview ${
                options.orientasi === "lanskap" ? "is-landscape" : "is-portrait"
              }`}
            >
              {options.tampilKopTtd && (
                <div className="lp-sheet-kop">
                  <strong>19 SUMMIT ADVENTURE</strong>
                  <span>Laporan Resmi Operasional Toko</span>
                </div>
              )}

              <div className="lp-sheet-title">
                <strong>{judulLaporan}</strong>
                <span>{periodeLabel}</span>
              </div>

              {options.tampilRingkasan && resolvedStats.length > 0 && (
                <div className="lp-sheet-summary">
                  {resolvedStats.slice(0, 3).map((st) => (
                    <div key={st.label}>
                      <span>{st.label}</span>
                      <strong>{st.value}</strong>
                    </div>
                  ))}
                </div>
              )}

              {options.tampilRincian && (
                <div className="lp-sheet-table">
                  <div className="lp-sheet-table-head">
                    <span>Data</span>
                    <span>Nilai</span>
                  </div>
                  {resolvedRows.slice(0, 3).map((row, idx) => (
                    <div key={`${row.left}-${idx}`} className="lp-sheet-table-row">
                      <span>{row.left}</span>
                      <span>{row.right}</span>
                    </div>
                  ))}
                  {jumlahBaris > 3 && (
                    <div className="lp-sheet-more">+ {jumlahBaris - 3} baris lainnya</div>
                  )}
                </div>
              )}

              {options.tampilKopTtd && (
                <div className="lp-sheet-ttd">
                  <span>Mengetahui,</span>
                  <div className="lp-sheet-ttd-line">Pemilik Toko (Owner)</div>
                </div>
              )}

              <div className="lp-sheet-meta">
                {options.ukuranKertas} · {options.orientasi === "potret" ? "Potret" : "Lanskap"} ·{" "}
                {options.salinan} salinan
              </div>
            </div>
          </div>
        </div>

        <div className="lp-modal-foot">
          <span className="lp-hint">Mengeluarkan dokumen cetak melalui dialog printer perangkat.</span>
          <div className="lp-modal-foot-actions">
            <button type="button" className="btn" onClick={onClose}>
              Batal
            </button>
            <button
              type="button"
              className="btn pri"
              onClick={handlePrint}
              disabled={!options.tampilRingkasan && !options.tampilRincian}
            >
              Cetak sekarang
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CetakLaporanModal(props: CetakLaporanModalProps) {
  if (!props.isOpen) return null;
  return (
    <CetakLaporanInner
      key={`${props.judulLaporan}-${props.periodeLabel}`}
      judulLaporan={props.judulLaporan}
      periodeLabel={props.periodeLabel}
      ringkasan={props.ringkasan}
      previewStats={props.previewStats}
      previewRows={props.previewRows}
      jumlahBaris={props.jumlahBaris}
      onClose={props.onClose}
      onPrinted={props.onPrinted}
    />
  );
}
