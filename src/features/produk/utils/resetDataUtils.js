import { buatKunciStorageProduk } from './produkStorage';
import { resetProdukDanSinkronkan } from '../../../lib/services/produkSyncService';

export async function resetDataProduk(storeId) {
  const kunciStorageProduk = buatKunciStorageProduk(storeId);
  if (!kunciStorageProduk) {
    throw new Error('ID toko aktif tidak tersedia. Data produk tidak dihapus.');
  }

  try {
    await resetProdukDanSinkronkan(storeId);
  } catch (error) {
    console.error('Gagal mengantrekan reset data produk toko aktif.', error);
    throw new Error('Data produk tidak berhasil disiapkan untuk dibersihkan.', { cause: error });
  }
}
