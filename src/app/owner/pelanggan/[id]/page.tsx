// app/owner/pelanggan/[id]/page.tsx
import { DetailPelangganContent } from "@/features/pelanggan";

interface OwnerDetailPelangganPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function OwnerDetailPelangganPage({ params }: OwnerDetailPelangganPageProps) {
  const { id } = await params;
  return <DetailPelangganContent id={id} role="owner" />;
}
