// app/admin/pelanggan/[id]/page.tsx
import { DetailPelangganContent } from "@/features/pelanggan";

interface AdminDetailPelangganPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function AdminDetailPelangganPage({ params }: AdminDetailPelangganPageProps) {
  const { id } = await params;
  return <DetailPelangganContent id={id} role="admin" />;
}
