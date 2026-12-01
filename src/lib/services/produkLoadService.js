import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../constants/firebaseConfig';

export async function muatProdukToko(storeId) {
  const idToko = typeof storeId === 'string' ? storeId.trim() : '';
  if (!idToko) throw new Error('ID toko aktif tidak tersedia.');

  const snapshotProduk = await getDocs(
    collection(db, 'stores', idToko, 'products')
  );
  return snapshotProduk.docs.map((dokumen) => {
    const dataProduk = dokumen.data();
    return {
      ...dataProduk,
      idProduk: dataProduk.idProduk || dokumen.id
    };
  });
}
