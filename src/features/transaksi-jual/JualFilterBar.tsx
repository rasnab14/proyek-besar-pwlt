// components/transaksi-jual/JualFilterBar.tsx
"use client";

import React from "react";
import { JualFilterState } from "./types";

interface JualFilterBarProps {
  filters: JualFilterState;
  onFilterChange: (newFilters: Partial<JualFilterState>) => void;
}

export function JualFilterBar({ filters, onFilterChange }: JualFilterBarProps) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        background: "#FFFFFF",
        padding: "10px 14px",
        borderRadius: "10px",
        border: "1px solid #E2E8F0",
        flexWrap: "wrap",
      }}
    >
      {/* Search Input */}
      <div style={{ flex: "1 1 200px", minWidth: 0, display: "flex", alignItems: "center", gap: "8px" }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input
          type="text"
          placeholder="Cari kode transaksi atau pelanggan..."
          value={filters.searchQuery}
          onChange={(e) => onFilterChange({ searchQuery: e.target.value })}
          style={{
            border: "none",
            outline: "none",
            width: "100%",
            fontSize: "13px",
            color: "#0F172A",
          }}
        />
      </div>

      {/* Filter Status */}
      <select
        value={filters.status}
        onChange={(e) => onFilterChange({ status: e.target.value as JualFilterState["status"] })}
        style={{
          border: "1px solid #CBD5E1",
          borderRadius: "6px",
          padding: "6px 10px",
          fontSize: "12.5px",
          color: "#334155",
          background: "#FFFFFF",
          outline: "none",
          cursor: "pointer",
        }}
      >
        <option value="semua">Semua status</option>
        <option value="selesai">Selesai (Lunas)</option>
        <option value="belum_lunas">Belum Lunas</option>
        <option value="dibatalkan">Dibatalkan</option>
      </select>

      {/* Filter Metode Pembayaran */}
      <select
        value={filters.metode}
        onChange={(e) => onFilterChange({ metode: e.target.value as JualFilterState["metode"] })}
        style={{
          border: "1px solid #CBD5E1",
          borderRadius: "6px",
          padding: "6px 10px",
          fontSize: "12.5px",
          color: "#334155",
          background: "#FFFFFF",
          outline: "none",
          cursor: "pointer",
        }}
      >
        <option value="semua">Semua pembayaran</option>
        <option value="tunai">Tunai</option>
        <option value="qris">QRIS</option>
        <option value="transfer">Transfer</option>
      </select>

      {/* Filter Rentang Tanggal */}
      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
        <select
          value={filters.datePreset || "semua"}
          onChange={(e) => {
            const preset = e.target.value as "bulan_ini" | "7_hari" | "semua" | "custom";
            const fmt = new Intl.DateTimeFormat("en-CA", {
              timeZone: "Asia/Jakarta",
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            });
            const today = fmt.format(new Date());
            if (preset === "semua") {
              onFilterChange({
                datePreset: "semua",
                startDate: "",
                endDate: "",
                dateRange: "Semua tanggal",
              });
            } else if (preset === "bulan_ini") {
              const startMonth = `${today.slice(0, 7)}-01`;
              onFilterChange({
                datePreset: "bulan_ini",
                startDate: startMonth,
                endDate: today,
                dateRange: `${startMonth} s/d ${today}`,
              });
            } else if (preset === "7_hari") {
              const weekAgo = fmt.format(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
              onFilterChange({
                datePreset: "7_hari",
                startDate: weekAgo,
                endDate: today,
                dateRange: `${weekAgo} s/d ${today}`,
              });
            } else {
              onFilterChange({
                datePreset: "custom",
                dateRange: "Rentang Kustom",
              });
            }
          }}
          style={{
            border: "1px solid #CBD5E1",
            borderRadius: "6px",
            padding: "6px 10px",
            fontSize: "12.5px",
            color: "#334155",
            background: "#FFFFFF",
            outline: "none",
            cursor: "pointer",
          }}
        >
          <option value="semua">Semua tanggal</option>
          <option value="bulan_ini">Bulan ini</option>
          <option value="7_hari">7 hari terakhir</option>
          <option value="custom">Pilih tanggal</option>
        </select>

        {(filters.datePreset === "custom" || filters.startDate || filters.endDate) && (
          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
            <input
              type="date"
              value={filters.startDate || ""}
              onChange={(e) =>
                onFilterChange({
                  datePreset: "custom",
                  startDate: e.target.value,
                  dateRange: `${e.target.value || "..."} s/d ${filters.endDate || "..."}`,
                })
              }
              style={{
                border: "1px solid #CBD5E1",
                borderRadius: "6px",
                padding: "5px 8px",
                fontSize: "12px",
                color: "#334155",
                background: "#FFFFFF",
              }}
            />
            <span style={{ fontSize: "12px", color: "#64748B" }}>–</span>
            <input
              type="date"
              value={filters.endDate || ""}
              onChange={(e) =>
                onFilterChange({
                  datePreset: "custom",
                  endDate: e.target.value,
                  dateRange: `${filters.startDate || "..."} s/d ${e.target.value || "..."}`,
                })
              }
              style={{
                border: "1px solid #CBD5E1",
                borderRadius: "6px",
                padding: "5px 8px",
                fontSize: "12px",
                color: "#334155",
                background: "#FFFFFF",
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
