// src/features/profil/types.ts

export type ProfilRole = "admin" | "owner";

export type AvatarColor = "night" | "sky" | "forest" | "slate";

export interface ProfilAkunRecord {
  role: ProfilRole;
  namaLengkap: string;
  username: string;
  email: string;
  telepon: string;
  bio: string;
  cabang: string;
  fotoDataUrl?: string;
  avatarColor: AvatarColor;
  terakhirDiubah: string;
  terakhirUbahPassword: string;
  terakhirLogin: string;
}

export type ProfilMap = Record<ProfilRole, ProfilAkunRecord>;
