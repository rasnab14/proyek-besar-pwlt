"use client";

import { useSearchParams } from "next/navigation";
import DetailLaporanKeuanganContent from "./DetailLaporanKeuanganContent";
import DetailLaporanPenyewaanContent from "./DetailLaporanPenyewaanContent";

export default function DetailLaporanRouter() {
  const searchParams = useSearchParams();
  const jenis = searchParams.get("jenis");

  if (jenis === "penyewaan") {
    return <DetailLaporanPenyewaanContent />;
  }

  return <DetailLaporanKeuanganContent />;
}
