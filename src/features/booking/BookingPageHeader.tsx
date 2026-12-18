// components/booking/BookingPageHeader.tsx
"use client";

import React from "react";
import Link from "next/link";

interface BookingPageHeaderProps {
  role: "admin" | "owner";
  onCreateBooking?: () => void;
}

export function BookingPageHeader({
  role,
  onCreateBooking,
}: BookingPageHeaderProps) {
  if (role === "admin") {
    return (
      <section className="booking-hero">
        <div className="booking-hero-left">
          <span className="booking-breadcrumb">ADMIN · BOOKING</span>
          <h1 className="booking-title">Booking</h1>
          <p className="booking-desc">
            Catat pemesanan hasil kesepakatan via WhatsApp atau langsung di toko.
          </p>
        </div>
        <div className="booking-hero-actions">
          <Link
            href="/admin/transaksi/sewa"
            className="btn sm"
            style={{
              background: "rgba(255, 255, 255, 0.12)",
              color: "#ffffff",
              border: "1px solid rgba(255, 255, 255, 0.22)",
            }}
          >
            Pelunasan (Transaksi Sewa)
          </Link>
          <Link
            href="/admin/booking/baru"
            className="btn pri sm"
          >
            + Catat Booking
          </Link>
        </div>

        {/* Mountain Contour Graphic */}
        <div className="hero-ridge" aria-hidden="true" />
      </section>
    );
  }

  // Owner View
  return (
    <section className="booking-hero">
      <div className="booking-hero-left">
        <span className="booking-breadcrumb">OWNER · MONITORING BOOKING</span>
        <h1 className="booking-title">Monitoring Booking</h1>
        <p className="booking-desc">
          Hanya dilihat. Pembatalan booking terkonfirmasi dilakukan pengguna berwenang dengan alasan.
        </p>
      </div>
      <div className="booking-hero-actions">
        <Link
          href="/owner/dashboard"
          className="btn sm"
          style={{
            background: "rgba(255, 255, 255, 0.12)",
            color: "#ffffff",
            border: "1px solid rgba(255, 255, 255, 0.22)",
          }}
        >
          ← Dashboard Owner
        </Link>
      </div>

      <div className="hero-ridge" aria-hidden="true" />
    </section>
  );
}
