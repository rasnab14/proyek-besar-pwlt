// components/transaksi/SewaFilterBar.tsx
"use client";

import React from "react";
import { SewaDatePreset, SewaFilterState } from "./types";

interface SewaFilterBarProps {
  role: "admin" | "owner";
  filters: SewaFilterState;
  onFilterChange: (newFilters: Partial<SewaFilterState>) => void;
}

const JAKARTA_ISO_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getTodayWibIso(): string {
  return JAKARTA_ISO_FORMATTER.format(new Date());
}

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/** Memeriksa apakah tanggal mulai transaksi sewa memenuhi filter tanggal aktif. */
export function matchesSewaDateFilter(
  tglMulai: string | undefined,
  filters: SewaFilterState
): boolean {
  const preset: SewaDatePreset = filters.datePreset ?? "semua";
  if (preset === "semua") return true;

  const iso = (tglMulai || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;

  const todayIso = getTodayWibIso();
  if (preset === "hari_ini") return iso === todayIso;
  if (preset === "7_hari") {
    const startIso = shiftIsoDays(todayIso, -6);
    return iso >= startIso && iso <= todayIso;
  }
  if (preset === "bulan_ini") {
    return iso.slice(0, 7) === todayIso.slice(0, 7);
  }
  if (preset === "custom") {
    if (filters.startDate && iso < filters.startDate) return false;
    if (filters.endDate && iso > filters.endDate) return false;
    return true;
  }
  return true;
}

export function SewaFilterBar({ filters, onFilterChange }: SewaFilterBarProps) {
  const datePreset: SewaDatePreset = filters.datePreset ?? "semua";

  const handlePresetChange = (nextPreset: SewaDatePreset) => {
    const labelMap: Record<SewaDatePreset, string> = {
      semua: "Semua tanggal",
      hari_ini: "Hari ini",
      "7_hari": "7 hari terakhir",
      bulan_ini: "Bulan ini",
      custom: "Rentang kustom",
    };
    onFilterChange({
      datePreset: nextPreset,
      dateRange: labelMap[nextPreset],
      ...(nextPreset !== "custom" ? { startDate: "", endDate: "" } : {}),
    });
  };

  return (
    <div className="tx-filter-card" style={{ flexWrap: "wrap" }}>
      {/* Search Input */}
      <div className="tx-search-wrap">
        <svg
          className="tx-search-icon"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          className="tx-search-input"
          placeholder="Cari kode transaksi atau pelanggan"
          value={filters.searchQuery}
          onChange={(e) => onFilterChange({ searchQuery: e.target.value })}
        />
      </div>

      {/* Status Filter */}
      <select
        className="tx-select"
        value={filters.status}
        onChange={(e) => onFilterChange({ status: e.target.value })}
      >
        <option value="semua">Semua status</option>
        <option value="belum_lunas">Belum Lunas</option>
        <option value="lunas">Lunas</option>
      </select>

      {/* Date Preset Filter */}
      <select
        className="tx-select"
        aria-label="Filter tanggal transaksi penyewaan"
        value={datePreset}
        onChange={(e) => handlePresetChange(e.target.value as SewaDatePreset)}
      >
        <option value="semua">Semua tanggal</option>
        <option value="bulan_ini">Bulan ini</option>
        <option value="hari_ini">Hari ini</option>
        <option value="7_hari">7 hari terakhir</option>
        <option value="custom">Rentang tanggal</option>
      </select>

      {datePreset === "custom" && (
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <input
            type="date"
            aria-label="Tanggal mulai"
            className="tx-select"
            style={{ width: "auto", minWidth: "136px" }}
            value={filters.startDate || ""}
            onChange={(e) => onFilterChange({ startDate: e.target.value })}
          />
          <span style={{ fontSize: "12px", color: "#64748B", fontWeight: 600 }}>s/d</span>
          <input
            type="date"
            aria-label="Tanggal akhir"
            className="tx-select"
            style={{ width: "auto", minWidth: "136px" }}
            value={filters.endDate || ""}
            onChange={(e) => onFilterChange({ endDate: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}
