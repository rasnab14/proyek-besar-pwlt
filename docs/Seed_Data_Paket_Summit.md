# Seed Data PostgreSQL — Katalog Inventaris 19 Summit Adventure

Data awal (*dummy*) untuk **Sistem Informasi Penyewaan Perlengkapan Kemah Berbasis Web** yang disesuaikan sepenuhnya dengan dokumen **Katalog Inventaris 19 Summit Adventure** (disinkronkan ke Supabase lewat migrasi `sync_seed_katalog_inventaris_19_summit_pdf`).

## Keterangan Data

- **Data asli:** Nama kelompok produk, harga atau rentang harga, durasi, 7 paket sewa, dan 4 produk jual, sesuai daftar asli yang diberikan.
- **Data simulasi/usulan:** Seluruh merek (`17 merek`), tipe/model, spesifikasi, dan pembagian **154 variasi** pada daftar sewa satuan. Data ini bukan konfirmasi stok atau kepemilikan barang oleh 19 Summit Adventure, dan nama model belum diverifikasi ke katalog resmi merek.
- **Harga bertanda `†`:** Harga usulan yang diambil dari rentang harga asli, tetapi penempatannya pada variasi tertentu bukan harga resmi 19 Summit Adventure. Harga tanpa tanda mengikuti harga tunggal pada data asli.
- **Aturan durasi:** Jika sewa lebih dari 1 hari, dapat ditambahkan dengan harga yang tertera sesuai produk (`durasi_hari = 1` = 2 hari 1 malam; khusus `Gas` maksimal 5 hari 4 malam).
- **Stok (`unit_barang` & `stok_jual`):** Tidak dibuatkan stok unit fisik dummy (`unit_barang = 0`, `stok_jual = 0`) karena data simulasi ini belum merupakan konfirmasi stok riil toko.
- **Komponen internal paket:** Paket `Grill kit` membutuhkan `Grill Pan` pada tabel `paket_isi`, sehingga `SEED-GRILL-PAN` (`GRP-STD`) disimpan sebagai komponen penyusun paket.

---

## A. Produk Sewa Satuan (35 Produk Asli — 154 Variasi Spesifik)

### Produk asli 1: Jaket Size S–XLL | Harga data asli: Rp15.000–25.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 1 | `JKT-CSN-S` | Consina Alpine Jacket Size S | Consina | Alpine | Size S | 2 hari 1 malam | Rp15.000 † |
| 2 | `JKT-CSN-M` | Consina Alpine Jacket Size M | Consina | Alpine | Size M | 2 hari 1 malam | Rp15.000 † |
| 3 | `JKT-CSN-L` | Consina Alpine Jacket Size L | Consina | Alpine | Size L | 2 hari 1 malam | Rp15.000 † |
| 4 | `JKT-CSN-XL` | Consina Alpine Jacket Size XL | Consina | Alpine | Size XL | 2 hari 1 malam | Rp15.000 † |
| 5 | `JKT-CSN-XXL` | Consina Alpine Jacket Size XXL | Consina | Alpine | Size XXL | 2 hari 1 malam | Rp15.000 † |
| 6 | `JKT-ARE-S` | Arei Outdoor Windproof Jacket Size S | Arei | Outdoor Windproof | Size S | 2 hari 1 malam | Rp20.000 † |
| 7 | `JKT-ARE-M` | Arei Outdoor Windproof Jacket Size M | Arei | Outdoor Windproof | Size M | 2 hari 1 malam | Rp20.000 † |
| 8 | `JKT-ARE-L` | Arei Outdoor Windproof Jacket Size L | Arei | Outdoor Windproof | Size L | 2 hari 1 malam | Rp20.000 † |
| 9 | `JKT-ARE-XL` | Arei Outdoor Windproof Jacket Size XL | Arei | Outdoor Windproof | Size XL | 2 hari 1 malam | Rp20.000 † |
| 10 | `JKT-ARE-XXL` | Arei Outdoor Windproof Jacket Size XXL | Arei | Outdoor Windproof | Size XXL | 2 hari 1 malam | Rp20.000 † |
| 11 | `JKT-EIG-S` | Eiger Mountaineering Jacket Size S | Eiger | Mountaineering | Size S | 2 hari 1 malam | Rp25.000 † |
| 12 | `JKT-EIG-M` | Eiger Mountaineering Jacket Size M | Eiger | Mountaineering | Size M | 2 hari 1 malam | Rp25.000 † |
| 13 | `JKT-EIG-L` | Eiger Mountaineering Jacket Size L | Eiger | Mountaineering | Size L | 2 hari 1 malam | Rp25.000 † |
| 14 | `JKT-EIG-XL` | Eiger Mountaineering Jacket Size XL | Eiger | Mountaineering | Size XL | 2 hari 1 malam | Rp25.000 † |
| 15 | `JKT-EIG-XXL` | Eiger Mountaineering Jacket Size XXL | Eiger | Mountaineering | Size XXL | 2 hari 1 malam | Rp25.000 † |

### Produk asli 2: Sepatu Size 37–45 | Harga data asli: Rp20.000–25.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 16 | `SPT-CSN-37` | Consina Trekking Shoes Size 37 | Consina | Trekking Shoes | EU 37 | 2 hari 1 malam | Rp20.000 † |
| 17 | `SPT-CSN-38` | Consina Trekking Shoes Size 38 | Consina | Trekking Shoes | EU 38 | 2 hari 1 malam | Rp20.000 † |
| 18 | `SPT-CSN-39` | Consina Trekking Shoes Size 39 | Consina | Trekking Shoes | EU 39 | 2 hari 1 malam | Rp20.000 † |
| 19 | `SPT-CSN-40` | Consina Trekking Shoes Size 40 | Consina | Trekking Shoes | EU 40 | 2 hari 1 malam | Rp20.000 † |
| 20 | `SPT-CSN-41` | Consina Trekking Shoes Size 41 | Consina | Trekking Shoes | EU 41 | 2 hari 1 malam | Rp20.000 † |
| 21 | `SPT-CSN-42` | Consina Trekking Shoes Size 42 | Consina | Trekking Shoes | EU 42 | 2 hari 1 malam | Rp20.000 † |
| 22 | `SPT-CSN-43` | Consina Trekking Shoes Size 43 | Consina | Trekking Shoes | EU 43 | 2 hari 1 malam | Rp20.000 † |
| 23 | `SPT-CSN-44` | Consina Trekking Shoes Size 44 | Consina | Trekking Shoes | EU 44 | 2 hari 1 malam | Rp20.000 † |
| 24 | `SPT-CSN-45` | Consina Trekking Shoes Size 45 | Consina | Trekking Shoes | EU 45 | 2 hari 1 malam | Rp20.000 † |
| 25 | `SPT-EIG-37` | Eiger Hiking Boots Size 37 | Eiger | Hiking Boots | EU 37 | 2 hari 1 malam | Rp25.000 † |
| 26 | `SPT-EIG-38` | Eiger Hiking Boots Size 38 | Eiger | Hiking Boots | EU 38 | 2 hari 1 malam | Rp25.000 † |
| 27 | `SPT-EIG-39` | Eiger Hiking Boots Size 39 | Eiger | Hiking Boots | EU 39 | 2 hari 1 malam | Rp25.000 † |
| 28 | `SPT-EIG-40` | Eiger Hiking Boots Size 40 | Eiger | Hiking Boots | EU 40 | 2 hari 1 malam | Rp25.000 † |
| 29 | `SPT-EIG-41` | Eiger Hiking Boots Size 41 | Eiger | Hiking Boots | EU 41 | 2 hari 1 malam | Rp25.000 † |
| 30 | `SPT-EIG-42` | Eiger Hiking Boots Size 42 | Eiger | Hiking Boots | EU 42 | 2 hari 1 malam | Rp25.000 † |
| 31 | `SPT-EIG-43` | Eiger Hiking Boots Size 43 | Eiger | Hiking Boots | EU 43 | 2 hari 1 malam | Rp25.000 † |
| 32 | `SPT-EIG-44` | Eiger Hiking Boots Size 44 | Eiger | Hiking Boots | EU 44 | 2 hari 1 malam | Rp25.000 † |
| 33 | `SPT-EIG-45` | Eiger Hiking Boots Size 45 | Eiger | Hiking Boots | EU 45 | 2 hari 1 malam | Rp25.000 † |

### Produk asli 3: Sleeping Bag (berbagai jenis) | Harga data asli: Rp8.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 34 | `SLB-CSN-PLR` | Consina Polar Mummy Sleeping Bag Nyaman ±15°C | Consina | Polar Mummy | Nyaman ±15°C | 2 hari 1 malam | Rp8.000 |
| 35 | `SLB-EIG-MUM` | Eiger Mummy Compact Sleeping Bag Nyaman ±10°C | Eiger | Mummy Compact | Nyaman ±10°C | 2 hari 1 malam | Rp8.000 |
| 36 | `SLB-ARE-DCR` | Arei Dacron Envelope Sleeping Bag Nyaman ±18°C | Arei | Dacron Envelope | Nyaman ±18°C | 2 hari 1 malam | Rp8.000 |
| 37 | `SLB-NH-LW180` | Naturehike LW180 Envelope Sleeping Bag Nyaman ±13°C | Naturehike | LW180 Envelope | Nyaman ±13°C | 2 hari 1 malam | Rp8.000 |

### Produk asli 4: Matras Spons | Harga data asli: Rp3.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 38 | `MTR-CSN-BSC` | Consina Basic Foam Matras Spons 180×60 cm, 4 mm | Consina | Basic Foam | 180×60 cm, 4 mm | 2 hari 1 malam | Rp3.000 |
| 39 | `MTR-ARE-ALU` | Arei Aluminium Foil Foam Matras Spons 180×60 cm, 6 mm | Arei | Aluminium Foil Foam | 180×60 cm, 6 mm | 2 hari 1 malam | Rp3.000 |
| 40 | `MTR-EIG-FLD` | Eiger Folding Foam Matras Spons 180×55 cm, 10 mm | Eiger | Folding Foam | 180×55 cm, 10 mm | 2 hari 1 malam | Rp3.000 |

### Produk asli 5: Carrier 55–60L | Harga data asli: Rp15.000–20.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 41 | `C60-ARE-T55` | Arei Toba Carrier 55L | Arei | Toba | 55L | 2 hari 1 malam | Rp15.000 † |
| 42 | `C60-CSN-T55` | Consina Tarebbi Carrier 55L | Consina | Tarebbi | 55L | 2 hari 1 malam | Rp15.000 † |
| 43 | `C60-CSN-T60` | Consina Tarebbi Carrier 60L | Consina | Tarebbi | 60L | 2 hari 1 malam | Rp17.000 † |
| 44 | `C60-REI-T60` | Rei Trekking Series Carrier 60L | Rei | Trekking Series | 60L | 2 hari 1 malam | Rp17.000 † |
| 45 | `C60-EIG-R60` | Eiger Rhinos Carrier 60L | Eiger | Rhinos | 60L | 2 hari 1 malam | Rp20.000 † |
| 46 | `C60-OSP-R58` | Osprey Rook Carrier 58L | Osprey | Rook | 58L | 2 hari 1 malam | Rp20.000 † |

### Produk asli 6: Carrier 45L | Harga data asli: Rp13.000–15.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 47 | `C45-ARE-EXP` | Arei Explorer Carrier 45L | Arei | Explorer | 45L | 2 hari 1 malam | Rp13.000 † |
| 48 | `C45-CSN-ALP` | Consina Alpinist Carrier 45L | Consina | Alpinist | 45L | 2 hari 1 malam | Rp13.000 † |
| 49 | `C45-EIG-WND` | Eiger Wanderlust Carrier 45L | Eiger | Wanderlust | 45L | 2 hari 1 malam | Rp15.000 † |
| 50 | `C45-DEU-FTR` | Deuter Futura Carrier 45L | Deuter | Futura | 45L | 2 hari 1 malam | Rp15.000 † |

### Produk asli 7: Headlamp (berbagai jenis) | Harga data asli: Rp3.000–6.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 51 | `HDL-ARE-080` | Arei LED Basic Headlamp 80 lumen, AAA | Arei | LED Basic | 80 lumen, AAA | 2 hari 1 malam | Rp3.000 † |
| 52 | `HDL-EIG-120` | Eiger LED Outdoor Headlamp 120 lumen, AAA | Eiger | LED Outdoor | 120 lumen, AAA | 2 hari 1 malam | Rp4.000 † |
| 53 | `HDL-ENG-200` | Energizer Vision Headlamp 200 lumen, AAA | Energizer | Vision | 200 lumen, AAA | 2 hari 1 malam | Rp5.000 † |
| 54 | `HDL-PTZ-300` | Petzl Tikkina Headlamp 300 lumen, AAA | Petzl | Tikkina | 300 lumen, AAA | 2 hari 1 malam | Rp6.000 † |

### Produk asli 8: Hydropack | Harga data asli: Rp10.000–15.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 55 | `HYD-CSN-05L` | Consina Hydro Lite Hydropack 5L + bladder 2L | Consina | Hydro Lite | 5L + bladder 2L | 2 hari 1 malam | Rp10.000 † |
| 56 | `HYD-ARE-08L` | Arei Trail Run Hydropack 8L + bladder 2L | Arei | Trail Run | 8L + bladder 2L | 2 hari 1 malam | Rp12.000 † |
| 57 | `HYD-EIG-10L` | Eiger Hydration Pack Hydropack 10L + bladder 2L | Eiger | Hydration Pack | 10L + bladder 2L | 2 hari 1 malam | Rp15.000 † |

### Produk asli 9: Daypack 10L | Harga data asli: Rp10.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 58 | `DYP-CSN-10L` | Consina City Trek Daypack 10L | Consina | City Trek | 10L | 2 hari 1 malam | Rp10.000 |
| 59 | `DYP-EIG-10L` | Eiger Compact Daypack 10L | Eiger | Compact | 10L | 2 hari 1 malam | Rp10.000 |
| 60 | `DYP-ARE-10L` | Arei Foldable Daypack 10L | Arei | Foldable | 10L | 2 hari 1 malam | Rp10.000 |

### Produk asli 10: Flysheet (berbagai size) | Harga data asli: Rp10.000–12.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 61 | `FLY-CSN-3X3` | Consina Waterproof Tarp Flysheet 3×3 m | Consina | Waterproof Tarp | 3×3 m | 2 hari 1 malam | Rp10.000 † |
| 62 | `FLY-ARE-3X4` | Arei Waterproof Tarp Flysheet 3×4 m | Arei | Waterproof Tarp | 3×4 m | 2 hari 1 malam | Rp10.000 † |
| 63 | `FLY-EIG-3X4` | Eiger Rainshelter Flysheet 3×4 m | Eiger | Rainshelter | 3×4 m | 2 hari 1 malam | Rp12.000 † |
| 64 | `FLY-NH-4X4` | Naturehike Girder Tarp Flysheet 4×4 m | Naturehike | Girder Tarp | 4×4 m | 2 hari 1 malam | Rp12.000 † |

### Produk asli 11: Hammock | Harga data asli: Rp8.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 65 | `HMK-CSN-260` | Consina Parachute Single Hammock 260×140 cm | Consina | Parachute Single | 260×140 cm | 2 hari 1 malam | Rp8.000 |
| 66 | `HMK-EIG-270` | Eiger Single Lite Hammock 270×150 cm | Eiger | Single Lite | 270×150 cm | 2 hari 1 malam | Rp8.000 |
| 67 | `HMK-ARE-300` | Arei Parachute Double Hammock 300×200 cm | Arei | Parachute Double | 300×200 cm | 2 hari 1 malam | Rp8.000 |

### Produk asli 12: Tikar Lipat | Harga data asli: Rp5.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 68 | `TKR-ARE-100` | Arei Aluminium Foil Tikar Lipat 100×150 cm | Arei | Aluminium Foil | 100×150 cm | 2 hari 1 malam | Rp5.000 |
| 69 | `TKR-CSN-150` | Consina Picnic Mat Tikar Lipat 150×200 cm | Consina | Picnic Mat | 150×200 cm | 2 hari 1 malam | Rp5.000 |
| 70 | `TKR-NH-200` | Naturehike Moisture Pad Tikar Lipat 200×200 cm | Naturehike | Moisture Pad | 200×200 cm | 2 hari 1 malam | Rp5.000 |

### Produk asli 13: Sarung Tangan L–XL | Harga data asli: Rp5.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 71 | `SRT-CSN-L` | Consina Trekking Gloves Size L | Consina | Trekking | Size L | 2 hari 1 malam | Rp5.000 |
| 72 | `SRT-CSN-XL` | Consina Trekking Gloves Size XL | Consina | Trekking | Size XL | 2 hari 1 malam | Rp5.000 |
| 73 | `SRT-EIG-L` | Eiger Riding Outdoor Gloves Size L | Eiger | Riding Outdoor | Size L | 2 hari 1 malam | Rp5.000 |
| 74 | `SRT-EIG-XL` | Eiger Riding Outdoor Gloves Size XL | Eiger | Riding Outdoor | Size XL | 2 hari 1 malam | Rp5.000 |
| 75 | `SRT-ARE-L` | Arei Polar Gloves Size L | Arei | Polar | Size L | 2 hari 1 malam | Rp5.000 |
| 76 | `SRT-ARE-XL` | Arei Polar Gloves Size XL | Arei | Polar | Size XL | 2 hari 1 malam | Rp5.000 |

### Produk asli 14: Topi Rimba | Harga data asli: Rp5.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 77 | `TPR-CSN-JNG` | Consina Jungle Hat Topi Rimba All Size (57–60 cm) | Consina | Jungle Hat | All Size (57–60 cm) | 2 hari 1 malam | Rp5.000 |
| 78 | `TPR-EIG-BON` | Eiger Boonie Topi Rimba All Size (57–60 cm) | Eiger | Boonie | All Size (57–60 cm) | 2 hari 1 malam | Rp5.000 |
| 79 | `TPR-ARE-QDR` | Arei Quick Dry Topi Rimba All Size (56–59 cm) | Arei | Quick Dry | All Size (56–59 cm) | 2 hari 1 malam | Rp5.000 |

### Produk asli 15: Lampu Tenda | Harga data asli: Rp3.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 80 | `LMP-ARE-060` | Arei Bulb LED Lampu Tenda 60 lumen, AAA | Arei | Bulb LED | 60 lumen, AAA | 2 hari 1 malam | Rp3.000 |
| 81 | `LMP-CSN-100` | Consina Camp Lantern Lampu Tenda 100 lumen, AA | Consina | Camp Lantern | 100 lumen, AA | 2 hari 1 malam | Rp3.000 |
| 82 | `LMP-NH-120` | Naturehike Hanging Light Lampu Tenda 120 lumen, USB | Naturehike | Hanging Light | 120 lumen, USB | 2 hari 1 malam | Rp3.000 |

### Produk asli 16: Tenda Kapasitas 4–5 | Harga data asli: Rp45.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 83 | `TD4-CSN-4P` | Consina Magnum Tent 4P | Consina | Magnum | 4P | 2 hari 1 malam | Rp45.000 |
| 84 | `TD4-EIG-4P` | Eiger Dome Tent 4P | Eiger | Dome | 4P | 2 hari 1 malam | Rp45.000 |
| 85 | `TD4-ARE-5P` | Arei Family Dome Tent 5P | Arei | Family Dome | 5P | 2 hari 1 malam | Rp45.000 |
| 86 | `TD4-REI-5P` | Rei Camp Dome Tent 5P | Rei | Camp Dome | 5P | 2 hari 1 malam | Rp45.000 |

### Produk asli 17: Tenda Kapasitas 3–4 | Harga data asli: Rp40.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 87 | `TD3-EIG-3P` | Eiger Storm Tent 3P | Eiger | Storm | 3P | 2 hari 1 malam | Rp40.000 |
| 88 | `TD3-ARE-3P` | Arei Outdoor Dome Tent 3P | Arei | Outdoor Dome | 3P | 2 hari 1 malam | Rp40.000 |
| 89 | `TD3-CSN-4P` | Consina Summer Time Tent 4P | Consina | Summer Time | 4P | 2 hari 1 malam | Rp40.000 |
| 90 | `TD3-NH-4P` | Naturehike P-Series Tent 4P | Naturehike | P-Series | 4P | 2 hari 1 malam | Rp40.000 |

### Produk asli 18: Tenda Kapasitas 2 | Harga data asli: Rp30.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 91 | `TD2-CSN-2P` | Consina Sumatera Tent 2P | Consina | Sumatera | 2P | 2 hari 1 malam | Rp30.000 |
| 92 | `TD2-EIG-2P` | Eiger Shelter Tent 2P | Eiger | Shelter | 2P | 2 hari 1 malam | Rp30.000 |
| 93 | `TD2-NH-2P` | Naturehike Cloud Up Tent 2P | Naturehike | Cloud Up | 2P | 2 hari 1 malam | Rp30.000 |
| 94 | `TD2-ARE-2P` | Arei Ultralight Tent 2P | Arei | Ultralight | 2P | 2 hari 1 malam | Rp30.000 |

### Produk asli 19: Kompor Mawar | Harga data asli: Rp9.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 95 | `KPM-DHL-WND` | Dhaulagiri Windproof Kompor Mawar Tungku lipat | Dhaulagiri | Windproof | Tungku lipat | 2 hari 1 malam | Rp9.000 |
| 96 | `KPM-KVA-SPD` | Kovea Spider Kompor Mawar Tungku dengan selang | Kovea | Spider | Tungku dengan selang | 2 hari 1 malam | Rp9.000 |
| 97 | `KPM-CSN-FLW` | Consina Flower Burner Kompor Mawar Tungku lipat | Consina | Flower Burner | Tungku lipat | 2 hari 1 malam | Rp9.000 |

### Produk asli 20: Kompor Grill | Harga data asli: Rp20.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 98 | `KPG-HCK-BBQ` | Hi-Cook BBQ Portable Kompor Grill Plat Ø30 cm | Hi-Cook | BBQ Portable | Plat Ø30 cm | 2 hari 1 malam | Rp20.000 |
| 99 | `KPG-PRG-MLT` | Progas Multi Grill Kompor Grill Plat Ø33 cm | Progas | Multi Grill | Plat Ø33 cm | 2 hari 1 malam | Rp20.000 |

### Produk asli 21: Kompor Kotak | Harga data asli: Rp7.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 100 | `KPK-HCK-PRT` | Hi-Cook Portable 1 Tungku Kompor Kotak Canister 230 g | Hi-Cook | Portable 1 Tungku | Canister 230 g | 2 hari 1 malam | Rp7.000 |
| 101 | `KPK-PRG-CMP` | Progas Compact 1 Tungku Kompor Kotak Canister 230 g | Progas | Compact 1 Tungku | Canister 230 g | 2 hari 1 malam | Rp7.000 |
| 102 | `KPK-KVA-SLM` | Kovea Slim 1 Tungku Kompor Kotak Canister 230 g | Kovea | Slim 1 Tungku | Canister 230 g | 2 hari 1 malam | Rp7.000 |

### Produk asli 22: Cooking Set | Harga data asli: Rp5.000–9.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 103 | `CKS-DHL-200` | Dhaulagiri DS-200 Cooking Set 1–2 orang | Dhaulagiri | DS-200 | 1–2 orang | 2 hari 1 malam | Rp5.000 † |
| 104 | `CKS-DHL-308` | Dhaulagiri DS-308 Cooking Set 2–3 orang | Dhaulagiri | DS-308 | 2–3 orang | 2 hari 1 malam | Rp7.000 † |
| 105 | `CKS-NH-CMP` | Naturehike Camping Cookware Cooking Set 2–3 orang | Naturehike | Camping Cookware | 2–3 orang | 2 hari 1 malam | Rp7.000 † |
| 106 | `CKS-CSN-FAM` | Consina Family Cookset Cooking Set 4–5 orang | Consina | Family Cookset | 4–5 orang | 2 hari 1 malam | Rp9.000 † |

### Produk asli 23: Wadah Telur | Harga data asli: Rp4.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 107 | `WDT-ARE-06` | Arei Egg Box Wadah Telur 6 butir | Arei | Egg Box | 6 butir | 2 hari 1 malam | Rp4.000 |
| 108 | `WDT-CSN-10` | Consina Egg Holder Wadah Telur 10 butir | Consina | Egg Holder | 10 butir | 2 hari 1 malam | Rp4.000 |
| 109 | `WDT-EIG-12` | Eiger Egg Case Wadah Telur 12 butir | Eiger | Egg Case | 12 butir | 2 hari 1 malam | Rp4.000 |

### Produk asli 24: Penahan Angin | Harga data asli: Rp7.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 110 | `PNA-DHL-08P` | Dhaulagiri Aluminium Foldable Penahan Angin 8 panel | Dhaulagiri | Aluminium Foldable | 8 panel | 2 hari 1 malam | Rp7.000 |
| 111 | `PNA-NH-10P` | Naturehike Windscreen Penahan Angin 10 panel | Naturehike | Windscreen | 10 panel | 2 hari 1 malam | Rp7.000 |

### Produk asli 25: Meja Lipat | Harga data asli: Rp15.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 112 | `MJL-ARE-40` | Arei Aluminium Compact Meja Lipat 40×35 cm | Arei | Aluminium Compact | 40×35 cm | 2 hari 1 malam | Rp15.000 |
| 113 | `MJL-CSN-60` | Consina Camp Table Meja Lipat 60×40 cm | Consina | Camp Table | 60×40 cm | 2 hari 1 malam | Rp15.000 |
| 114 | `MJL-NH-90` | Naturehike Egg Roll Table Meja Lipat 90×60 cm | Naturehike | Egg Roll Table | 90×60 cm | 2 hari 1 malam | Rp15.000 |

### Produk asli 26: Kursi Lipat L–XXL | Harga data asli: Rp12.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 115 | `KRL-ARE-L` | Arei Folding Chair Size L | Arei | Folding | Size L | 2 hari 1 malam | Rp12.000 |
| 116 | `KRL-ARE-XL` | Arei Folding Chair Size XL | Arei | Folding | Size XL | 2 hari 1 malam | Rp12.000 |
| 117 | `KRL-ARE-XXL` | Arei Folding Chair Size XXL | Arei | Folding | Size XXL | 2 hari 1 malam | Rp12.000 |
| 118 | `KRL-CSN-L` | Consina Camp Chair Size L | Consina | Camp | Size L | 2 hari 1 malam | Rp12.000 |
| 119 | `KRL-CSN-XL` | Consina Camp Chair Size XL | Consina | Camp | Size XL | 2 hari 1 malam | Rp12.000 |
| 120 | `KRL-CSN-XXL` | Consina Camp Chair Size XXL | Consina | Camp | Size XXL | 2 hari 1 malam | Rp12.000 |
| 121 | `KRL-NH-L` | Naturehike Moon Chair Size L | Naturehike | Moon | Size L | 2 hari 1 malam | Rp12.000 |
| 122 | `KRL-NH-XL` | Naturehike Moon Chair Size XL | Naturehike | Moon | Size XL | 2 hari 1 malam | Rp12.000 |
| 123 | `KRL-NH-XXL` | Naturehike Moon Chair Size XXL | Naturehike | Moon | Size XXL | 2 hari 1 malam | Rp12.000 |

### Produk asli 27: Tripod | Harga data asli: Rp20.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 124 | `TRP-TKR-193` | Takara ECO-193A Tripod Tinggi maks. ±130 cm | Takara | ECO-193A | Tinggi maks. ±130 cm | 2 hari 1 malam | Rp20.000 |
| 125 | `TRP-WFG-311` | Weifeng WT-3110A Tripod Tinggi maks. ±102 cm | Weifeng | WT-3110A | Tinggi maks. ±102 cm | 2 hari 1 malam | Rp20.000 |
| 126 | `TRP-EXC-PRM` | Excell Promoss Tripod Tinggi maks. ±160 cm | Excell | Promoss | Tinggi maks. ±160 cm | 2 hari 1 malam | Rp20.000 |

### Produk asli 28: Tracking Pole | Harga data asli: Rp10.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 127 | `TPL-CSN-ANT` | Consina Anti Shock Trekking Pole 65–135 cm | Consina | Anti Shock | 65–135 cm | 2 hari 1 malam | Rp10.000 |
| 128 | `TPL-EIG-STK` | Eiger Hiking Stick Trekking Pole 65–135 cm | Eiger | Hiking Stick | 65–135 cm | 2 hari 1 malam | Rp10.000 |
| 129 | `TPL-NH-ST01` | Naturehike ST01 Trekking Pole 63–135 cm | Naturehike | ST01 | 63–135 cm | 2 hari 1 malam | Rp10.000 |

### Produk asli 29: Gaiter | Harga data asli: Rp9.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 130 | `GTR-CSN-M` | Consina Waterproof Gaiter Size M | Consina | Waterproof | Size M | 2 hari 1 malam | Rp9.000 |
| 131 | `GTR-CSN-L` | Consina Waterproof Gaiter Size L | Consina | Waterproof | Size L | 2 hari 1 malam | Rp9.000 |
| 132 | `GTR-EIG-M` | Eiger Mountain Gaiter Size M | Eiger | Mountain | Size M | 2 hari 1 malam | Rp9.000 |
| 133 | `GTR-EIG-L` | Eiger Mountain Gaiter Size L | Eiger | Mountain | Size L | 2 hari 1 malam | Rp9.000 |
| 134 | `GTR-ARE-M` | Arei Trail Gaiter Size M | Arei | Trail | Size M | 2 hari 1 malam | Rp9.000 |
| 135 | `GTR-ARE-L` | Arei Trail Gaiter Size L | Arei | Trail | Size L | 2 hari 1 malam | Rp9.000 |

### Produk asli 30: Cover Bag | Harga data asli: Rp3.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 136 | `CVB-CSN-40L` | Consina Raincover Cover Bag 30–40L | Consina | Raincover | 30–40L | 2 hari 1 malam | Rp3.000 |
| 137 | `CVB-EIG-45L` | Eiger Raincover Cover Bag 45L | Eiger | Raincover | 45L | 2 hari 1 malam | Rp3.000 |
| 138 | `CVB-ARE-60L` | Arei Raincover Cover Bag 55–60L | Arei | Raincover | 55–60L | 2 hari 1 malam | Rp3.000 |
| 139 | `CVB-REI-80L` | Rei Raincover Cover Bag 70–80L | Rei | Raincover | 70–80L | 2 hari 1 malam | Rp3.000 |

### Produk asli 31: Drigen Lipat | Harga data asli: Rp4.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 140 | `DRG-ARE-05L` | Arei Foldable Water Jerigen Lipat 5L | Arei | Foldable Water | 5L | 2 hari 1 malam | Rp4.000 |
| 141 | `DRG-CSN-10L` | Consina Water Carrier Jerigen Lipat 10L | Consina | Water Carrier | 10L | 2 hari 1 malam | Rp4.000 |
| 142 | `DRG-NH-15L` | Naturehike PE Water Bag Jerigen Lipat 15L | Naturehike | PE Water Bag | 15L | 2 hari 1 malam | Rp4.000 |

### Produk asli 32: Gelas Stainless | Harga data asli: Rp3.000–5.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 143 | `GLS-DHL-220` | Dhaulagiri Camp Mug Gelas Stainless 220 ml | Dhaulagiri | Camp Mug | 220 ml | 2 hari 1 malam | Rp3.000 † |
| 144 | `GLS-CSN-300` | Consina Carabiner Mug Gelas Stainless 300 ml | Consina | Carabiner Mug | 300 ml | 2 hari 1 malam | Rp4.000 † |
| 145 | `GLS-NH-450` | Naturehike Double Wall Mug Gelas Stainless 450 ml | Naturehike | Double Wall Mug | 450 ml | 2 hari 1 malam | Rp5.000 † |

### Produk asli 33: Buff | Harga data asli: Rp5.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 146 | `BUF-CSN-MLT` | Consina Multifunction Buff All Size | Consina | Multifunction | All Size | 2 hari 1 malam | Rp5.000 |
| 147 | `BUF-EIG-TBL` | Eiger Tubular Buff All Size | Eiger | Tubular | All Size | 2 hari 1 malam | Rp5.000 |
| 148 | `BUF-ARE-QDR` | Arei Quick Dry Buff All Size | Arei | Quick Dry | All Size | 2 hari 1 malam | Rp5.000 |

### Produk asli 34: Gas | Harga data asli: Rp10.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 149 | `GAS-HCK-230` | Hi-Cook Butane Gas Canister 230 g | Hi-Cook | Butane | 230 g | Maks. 5 hari 4 malam | Rp10.000 |
| 150 | `GAS-PRG-230` | Progas Butane Gas Canister 230 g | Progas | Butane | 230 g | Maks. 5 hari 4 malam | Rp10.000 |
| 151 | `GAS-WNG-230` | Winn Gas Butane Gas Canister 230 g | Winn Gas | Butane | 230 g | Maks. 5 hari 4 malam | Rp10.000 |

### Produk asli 35: Pasak Tenda Dome 10 pcs | Harga data asli: Rp5.000
| No | Kode Variasi | Nama Barang Spesifik | Merek | Tipe/Model | Ukuran/Kapasitas | Durasi Sewa | Harga |
|---:|---|---|---|---|---|---|---:|
| 152 | `PSK-CSN-18` | Consina Aluminium Round Pasak Tenda (10 pcs) 18 cm | Consina | Aluminium Round | 18 cm | 2 hari 1 malam | Rp5.000 |
| 153 | `PSK-ARE-20` | Arei Steel Peg Pasak Tenda (10 pcs) 20 cm | Arei | Steel Peg | 20 cm | 2 hari 1 malam | Rp5.000 |
| 154 | `PSK-NH-18` | Naturehike Aluminium Y-Peg Pasak Tenda (10 pcs) 18 cm | Naturehike | Aluminium Y-Peg | 18 cm | 2 hari 1 malam | Rp5.000 |

---

## B. Paket Sewa (Data Asli, Tidak Diubah)

| No | Kode | Nama Paket | Produk | Durasi | Harga |
|---:|---|---|---|---|---:|
| 1 | `PK-101` | Procamp *(cocok untuk mendaki bareng 4 teman)* | Gas, Cooking set, Kompor anti angin *(Kompor Kotak + Penahan Angin)*, Tenda, Lampu tenda, Matras (4), Sleeping bag (4), Meja lipat, Kursi lipat (2) | Per 2 hari 1 malam | Rp135.000 |
| 2 | `PK-102` | Paket 4 Sekawan *(cocok untuk camping Bersama 4 teman)* | Tenda, Lampu tenda, Matras (4), Sleeping bag (4) | Per 2 hari 1 malam | Rp75.000 |
| 3 | `PK-103` | Duo Camper *(cocok untuk camping hanya dua orang)* | Tenda kapasitas 2 orang, Matras (2), Sleeping bag (2), Lampu tenda, Kursi lipat (2), Meja lipat | Per 2 hari 1 malam | Rp85.000 |
| 4 | `PK-104` | Senja | Gas, Cooking set, Kompor anti angin *(Kompor Kotak + Penahan Angin)*, Meja lipat, Kursi lipat (2) | Per 2 hari 1 malam | Rp60.000 |
| 5 | `PK-105` | Tektok | Hydropack, Sepatu, Sarung Tangan, Tracking Pole, Headlamp | Per 2 hari 1 malam | Rp50.000 |
| 6 | `PK-106` | Grill kit | Kompor grill, Gas, Grill pan | Per 2 hari 1 malam | Rp35.000 |
| 7 | `PK-107` | Solo Hiking | Carrier 60L, Cover bag, Sleeping bag, Headlamp, Matras, Sarung tangan | Per 2 hari 1 malam | Rp40.000 |

---

## C. Produk yang Dijual (Data Asli, Tidak Diubah)

| No | Kode Variasi | Nama Produk | Quantity | Harga |
|---:|---|---|---:|---:|
| 1 | `JSH-STD` | Jas Hujan (berbagai jenis) | 1 | Rp10.000 |
| 2 | `EMB-STD` | Emergency Blanket | 1 | Rp10.000 |
| 3 | `HWR-STD` | Hand Warmer | 2 | Rp12.000 |
| 4 | `BTR-STD` | Baterai | 1 | Rp2.500 |

---

## Query Verifikasi di Supabase

```sql
SELECT
  (SELECT count(*) FROM public.merek) AS merek,
  (SELECT count(*) FROM public.barang WHERE jenis = 'sewa') AS barang_sewa,
  (SELECT count(*) FROM public.barang WHERE jenis = 'jual') AS barang_jual,
  (SELECT count(*) FROM public.variasi_barang v JOIN public.barang b ON b.id = v.barang_id WHERE b.jenis = 'sewa') AS variasi_sewa,
  (SELECT count(*) FROM public.variasi_barang v JOIN public.barang b ON b.id = v.barang_id WHERE b.jenis = 'jual') AS variasi_jual,
  (SELECT count(*) FROM public.unit_barang) AS unit_fisik,
  (SELECT count(*) FROM public.paket) AS paket,
  (SELECT count(*) FROM public.paket_isi) AS paket_isi;
```
