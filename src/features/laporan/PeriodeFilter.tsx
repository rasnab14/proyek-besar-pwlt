"use client";

import {
  canStepPeriodeForward,
  getMonthOptions,
  getTodayIso,
  stepPeriode,
} from "./keuanganEngine";
import { PeriodeMode, PeriodeState } from "./types";

interface PeriodeFilterProps {
  value: PeriodeState;
  onChange: (next: PeriodeState) => void;
}

export default function PeriodeFilter({ value, onChange }: PeriodeFilterProps) {
  const todayIso = getTodayIso();
  const activeValue = value.mode === "harian" ? value.tanggal : value.bulan;
  const canForward = canStepPeriodeForward(value.mode, activeValue);
  const monthOptions = getMonthOptions(12, value.bulan);

  const handleModeChange = (nextMode: PeriodeMode) => {
    if (nextMode === value.mode) return;
    onChange({
      ...value,
      mode: nextMode,
    });
  };

  const handleStep = (delta: -1 | 1) => {
    const { nextValue } = stepPeriode(value.mode, activeValue, delta);
    if (value.mode === "harian") {
      onChange({ ...value, tanggal: nextValue });
    } else {
      onChange({ ...value, bulan: nextValue });
    }
  };

  return (
    <div className="lp-period-ctrl" role="group" aria-label="Filter periode laporan">
      <div className="lp-seg">
        <button
          type="button"
          className={`lp-seg-btn ${value.mode === "harian" ? "is-active" : ""}`}
          onClick={() => handleModeChange("harian")}
        >
          Harian
        </button>
        <button
          type="button"
          className={`lp-seg-btn ${value.mode === "bulanan" ? "is-active" : ""}`}
          onClick={() => handleModeChange("bulanan")}
        >
          Bulanan
        </button>
      </div>

      <div className="lp-period-nav">
        <button
          type="button"
          className="btn sm lp-step-btn"
          onClick={() => handleStep(-1)}
          aria-label={value.mode === "harian" ? "Hari sebelumnya" : "Bulan sebelumnya"}
          title={value.mode === "harian" ? "Hari sebelumnya" : "Bulan sebelumnya"}
        >
          &lt;
        </button>

        {value.mode === "harian" ? (
          <input
            type="date"
            className="lp-date-input"
            value={value.tanggal}
            max={todayIso}
            onChange={(e) => {
              const raw = e.target.value;
              if (!raw) return;
              const clamped = raw > todayIso ? todayIso : raw;
              onChange({ ...value, tanggal: clamped });
            }}
            aria-label="Pilih tanggal laporan"
          />
        ) : (
          <select
            className="lp-month-select"
            value={value.bulan}
            onChange={(e) => onChange({ ...value, bulan: e.target.value })}
            aria-label="Pilih bulan laporan"
          >
            {monthOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          className="btn sm lp-step-btn"
          disabled={!canForward}
          onClick={() => handleStep(1)}
          aria-label={value.mode === "harian" ? "Hari berikutnya" : "Bulan berikutnya"}
          title={
            canForward
              ? value.mode === "harian"
                ? "Hari berikutnya"
                : "Bulan berikutnya"
              : "Periode tidak dapat melebihi hari/bulan berjalan"
          }
        >
          &gt;
        </button>
      </div>
    </div>
  );
}
