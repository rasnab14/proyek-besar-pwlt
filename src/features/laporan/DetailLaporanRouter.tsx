"use client";

import { useSearchParams } from "next/navigation";
import DetailLaporanKeuanganContent from "./DetailLaporanKeuanganContent";
import DetailLaporanPenjualanContent from "./DetailLaporanPenjualanContent";
import DetailLaporanPenyewaanContent from "./DetailLaporanPenyewaanContent";
import DetailLaporanStokContent from "./DetailLaporanStokContent";

export default function DetailLaporanRouter() {
  const searchParams = useSearchParams();
  const jenis = searchParams.get("jenis");

  if (jenis === "penyewaan") {
    return <DetailLaporanPenyewaanContent />;
  }

  if (jenis === "penjualan") {
    return <DetailLaporanPenjualanContent />;
  }

  if (jenis === "stok") {
    return <DetailLaporanStokContent />;
  }

  return <DetailLaporanKeuanganContent />;
}
