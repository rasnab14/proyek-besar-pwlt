import { Suspense } from "react";
import { LaporanKeuanganContent } from "@/features/laporan";

export default function OwnerLaporanKeuanganPage() {
  return (
    <Suspense fallback={<div className="main" />}>
      <LaporanKeuanganContent />
    </Suspense>
  );
}
