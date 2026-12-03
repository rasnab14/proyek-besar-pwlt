"use client";

import { useEffect, useState } from "react";
import {
  buildKeuanganCsv,
  buildKeuanganExcelHtml,
  downloadFileContent,
} from "./keuanganEngine";
import {
  BarisDetailKeuangan,
  RingkasanLaporanKeuangan,
  UnduhFormat,
  UnduhIsi,
} from "./types";

interface UnduhLaporanModalProps {
  isOpen: boolean;
  modalTitle?: string;
  slugPrefix: string;
  periodeValue: string;
  periodeLabel: string;
  ringkasan?: RingkasanLaporanKeuangan;
  rows?: BarisDetailKeuangan[];
  rowCount?: number;
  buildCsv?: () => string;
  buildExcel?: (includeSummary: boolean) => string;
  onClose: () => void;
  onDownloaded?: (message: string) => void;
}

function UnduhLaporanInner({
  modalTitle = "Unduh Laporan Keuangan",
  slugPrefix,
  periodeValue,
  periodeLabel,
  ringkasan,
  rows = [],
  rowCount,
  buildCsv,
  buildExcel,
  onClose,
  onDownloaded,
}: Omit<UnduhLaporanModalProps, "isOpen">) {
  const [format, setFormat] = useState<UnduhFormat>("pdf");
  const [isi, setIsi] = useState<UnduhIsi>("ringkasan_rincian");

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleFormatChange = (nextFormat: UnduhFormat) => {
    setFormat(nextFormat);
    if (nextFormat === "csv") {
      setIsi("rincian_saja");
    }
  };

  const totalBaris = rowCount ?? rows.length;
  const ext = format === "excel" ? "xls" : format;
  const previewFilename = `${slugPrefix}-${periodeValue}.${ext}`;

  const handleDownload = () => {
    if (format === "csv") {
      const csv = buildCsv ? buildCsv() : buildKeuanganCsv(rows);
      downloadFileContent(csv, previewFilename, "text/csv;charset=utf-8;");
      onDownloaded?.(`Berkas "${previewFilename}" (${totalBaris} baris) berhasil diunduh.`);
      onClose();
      return;
    }

    if (format === "excel") {
      const includeSummary = isi === "ringkasan_rincian";
      const html = buildExcel
        ? buildExcel(includeSummary)
        : ringkasan
          ? buildKeuanganExcelHtml(ringkasan, rows, periodeLabel, includeSummary)
          : "";
      downloadFileContent(html, previewFilename, "application/vnd.ms-excel;charset=utf-8;");
      onDownloaded?.(`Berkas Excel "${previewFilename}" berhasil diunduh.`);
      onClose();
      return;
    }

    if (typeof window !== "undefined") {
      window.print();
    }
    onDownloaded?.(`Pilih "Simpan sebagai PDF" pada dialog untuk menyimpan "${previewFilename}".`);
    onClose();
  };

  return (
    <div
      className="lp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lp-unduh-title"
      onClick={onClose}
    >
      <div className="lp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lp-modal-head">
          <div>
            <h2 id="lp-unduh-title" className="lp-modal-title">
              {modalTitle}
            </h2>
            <p className="lp-modal-sub">
              Simpan laporan periode {periodeLabel} sebagai berkas di perangkat.
            </p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="lp-modal-body">
          <div className="lp-field-group">
            <span className="lp-label">Format berkas</span>
            <div className="lp-opt-row">
              {(
                [
                  { id: "pdf", label: "PDF" },
                  { id: "excel", label: "Excel (.xls)" },
                  { id: "csv", label: "CSV" },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  className={`lp-opt-btn ${format === fmt.id ? "is-active" : ""}`}
                  onClick={() => handleFormatChange(fmt.id)}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lp-field-group">
            <span className="lp-label">Isi berkas</span>
            <label
              className={`lp-radio-card ${isi === "ringkasan_rincian" ? "is-checked" : ""} ${
                format === "csv" ? "is-disabled" : ""
              }`}
            >
              <input
                type="radio"
                name="lp-unduh-isi"
                checked={isi === "ringkasan_rincian"}
                disabled={format === "csv"}
                onChange={() => setIsi("ringkasan_rincian")}
              />
              <div>
                <strong>Ringkasan dan rincian</strong>
                <span>Mencakup rekap angka utama beserta tabel rincian transaksi.</span>
              </div>
            </label>

            <label className={`lp-radio-card ${isi === "rincian_saja" ? "is-checked" : ""}`}>
              <input
                type="radio"
                name="lp-unduh-isi"
                checked={isi === "rincian_saja"}
                onChange={() => setIsi("rincian_saja")}
              />
              <div>
                <strong>Rincian saja ({totalBaris} baris)</strong>
                <span>Hanya tabel transaksi pembentuk angka untuk analisis di spreadsheet.</span>
              </div>
            </label>

            {format === "csv" && (
              <span className="lp-hint">
                Format CSV hanya memuat rincian tabel terstruktur tanpa blok ringkasan.
              </span>
            )}
          </div>

          <div className="lp-filename-preview">
            <span className="lp-hint">Pratinjau nama berkas</span>
            <code>{previewFilename}</code>
          </div>
        </div>

        <div className="lp-modal-foot">
          <span className="lp-hint">Periode: {periodeLabel}</span>
          <div className="lp-modal-foot-actions">
            <button type="button" className="btn" onClick={onClose}>
              Batal
            </button>
            <button type="button" className="btn pri" onClick={handleDownload}>
              Unduh berkas
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function UnduhLaporanModal(props: UnduhLaporanModalProps) {
  if (!props.isOpen) return null;
  return (
    <UnduhLaporanInner
      key={`${props.slugPrefix}-${props.periodeValue}`}
      modalTitle={props.modalTitle}
      slugPrefix={props.slugPrefix}
      periodeValue={props.periodeValue}
      periodeLabel={props.periodeLabel}
      ringkasan={props.ringkasan}
      rows={props.rows}
      rowCount={props.rowCount}
      buildCsv={props.buildCsv}
      buildExcel={props.buildExcel}
      onClose={props.onClose}
      onDownloaded={props.onDownloaded}
    />
  );
}
