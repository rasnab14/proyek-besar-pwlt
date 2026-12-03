import { Suspense } from "react";
import { DetailLaporanKeuanganContent } from "@/features/laporan";

export default function OwnerDetailLaporanKeuanganPage() {
  return (
    <Suspense fallback={<div className="main" />}>
      <DetailLaporanKeuanganContent />
    </Suspense>
  );
}
