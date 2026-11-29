import {
  antrikanDokumenOperasional,
  hapusAntreanProdukOutbox,
  resetAntreanProdukOutbox,
  sinkronkanProdukOutboxPending
} from './firestoreOutboxService';
import { buatKunciStorageProduk } from '../../features/produk/utils/produkStorage';

const AKHIRAN_KUNCI_ANTREAN_LAMA = ':sinkronisasi-tertunda';

const normalisasiStoreId = (storeId) => {
  const idToko = typeof storeId === 'string' ? storeId.trim() : '';
  if (!idToko) throw new Error('ID toko aktif tidak tersedia.');
  return idToko;
};

const buatKunciAntreanLama = (storeId) => {
  const kunciProduk = buatKunciStorageProduk(normalisasiStoreId(storeId));
  return kunciProduk ? `${kunciProduk}${AKHIRAN_KUNCI_ANTREAN_LAMA}` : null;
};

function bacaProdukLokal(storeId) {
  const kunciProduk = buatKunciStorageProduk(normalisasiStoreId(storeId));
  if (!kunciProduk) throw new Error('ID toko aktif tidak tersedia.');

  let produk;
  try {
    const data = localStorage.getItem(kunciProduk);
    produk = data ? JSON.parse(data) : [];
  } catch (error) {
    throw new Error('Daftar produk tidak dapat dibaca untuk sinkronisasi.', { cause: error });
  }
  if (!Array.isArray(produk)) {
    throw new TypeError('Daftar produk tersimpan dalam format yang tidak valid.');
  }
  return produk;
}

async function migrasikanAntreanProdukLama(storeId) {
  const kunciLama = buatKunciAntreanLama(storeId);
  if (!kunciLama) return;

  let antreanLama;
  try {
    const data = localStorage.getItem(kunciLama);
    antreanLama = data ? JSON.parse(data) : [];
  } catch (error) {
    throw new Error('Antrean sinkronisasi produk lama tidak dapat dibaca.', { cause: error });
  }
  if (!Array.isArray(antreanLama)) {
    throw new TypeError('Antrean sinkronisasi produk lama tidak valid.');
  }
  if (antreanLama.length === 0) return;

  const produkPerId = new Map(
    bacaProdukLokal(storeId)
      .filter((produk) => produk?.idProduk)
      .map((produk) => [produk.idProduk, produk])
  );
  const permintaan = antreanLama.map((nilai) => {
    const idProduk = typeof nilai === 'string' ? nilai : nilai?.idProduk;
    if (!idProduk) {
      throw new TypeError('ID produk pada antrean lama tidak valid.');
    }
    const produk = produkPerId.get(idProduk);
    return {
      jenis: 'produk',
      idDokumen: idProduk,
      operasi: produk ? 'set' : 'delete',
      data: produk || undefined,
      merge: true
    };
  });

  await antrikanDokumenOperasional(storeId, permintaan, ['produk']);
  try {
    localStorage.removeItem(kunciLama);
  } catch (error) {
    throw new Error('Antrean sinkronisasi produk lama tidak dapat dibersihkan.', {
      cause: error
    });
  }
}

function buatPermintaanProduk(storeId, daftarProduk) {
  const produkPerId = new Map(
    bacaProdukLokal(storeId)
      .filter((produk) => produk?.idProduk)
      .map((produk) => [produk.idProduk, produk])
  );
  const permintaanPerId = new Map();

  daftarProduk.forEach((produk) => {
    const idProduk = typeof produk === 'string' ? produk : produk?.idProduk;
    if (!idProduk) return;

    const dataProduk = typeof produk === 'string'
      ? produkPerId.get(idProduk)
      : produk;
    permintaanPerId.set(idProduk, {
      jenis: 'produk',
      idDokumen: idProduk,
      operasi: dataProduk ? 'set' : 'delete',
      data: dataProduk || undefined,
      merge: true
    });
  });

  return [...permintaanPerId.values()];
}

export async function antrikanProdukUntukSinkronisasi(storeId, daftarProduk) {
  const idToko = normalisasiStoreId(storeId);
  await migrasikanAntreanProdukLama(idToko);
  const permintaan = buatPermintaanProduk(idToko, daftarProduk);
  return antrikanDokumenOperasional(idToko, permintaan, ['produk']);
}

export async function sinkronkanProdukPending(storeId) {
  const idToko = normalisasiStoreId(storeId);
  await migrasikanAntreanProdukLama(idToko);
  return sinkronkanProdukOutboxPending(idToko);
}

export async function antrikanDanSinkronkanProduk(storeId, daftarProduk) {
  try {
    const hasil = await antrikanProdukUntukSinkronisasi(storeId, daftarProduk);
    if (hasil.status === 'offline') {
      return {
        ...hasil,
        pesan: 'Tersimpan lokal; sinkronisasi menunggu koneksi online.'
      };
    }
    if (hasil.status === 'failed') {
      return {
        ...hasil,
        pesan: `Tersimpan lokal, tetapi sinkronisasi tertunda${hasil.pesan ? `: ${hasil.pesan}` : '.'}`
      };
    }
    return hasil;
  } catch (error) {
    console.error('Sinkronisasi produk ke Firestore gagal; data tetap tersimpan lokal.', error);
    return {
      status: 'failed',
      pesan: `Tersimpan lokal, tetapi sinkronisasi tertunda: ${error.message}`
    };
  }
}

export async function antrikanPerubahanProdukDanSinkronkan(
  storeId,
  produkSebelumnya,
  produkTerbaru
) {
  try {
    const idToko = normalisasiStoreId(storeId);
    const produkLamaPerId = new Map(
      (Array.isArray(produkSebelumnya) ? produkSebelumnya : [])
        .filter((produk) => produk?.idProduk)
        .map((produk) => [produk.idProduk, produk])
    );
    const produkBaruPerId = new Map(
      (Array.isArray(produkTerbaru) ? produkTerbaru : [])
        .filter((produk) => produk?.idProduk)
        .map((produk) => [produk.idProduk, produk])
    );
    const idProdukBerubah = new Set([
      ...produkLamaPerId.keys(),
      ...produkBaruPerId.keys()
    ]);
    const permintaan = [...idProdukBerubah]
      .filter(
        (idProduk) =>
          JSON.stringify(produkLamaPerId.get(idProduk)) !==
          JSON.stringify(produkBaruPerId.get(idProduk))
      )
      .map((idProduk) => {
        const produk = produkBaruPerId.get(idProduk);
        return {
          jenis: 'produk',
          idDokumen: idProduk,
          operasi: produk ? 'set' : 'delete',
          data: produk,
          merge: true
        };
      });

    if (permintaan.length === 0) {
      return { status: 'synced', berhasil: 0, gagal: 0, tertunda: 0 };
    }

    await migrasikanAntreanProdukLama(idToko);
    return antrikanDokumenOperasional(idToko, permintaan, ['produk']);
  } catch (error) {
    console.error('Sinkronisasi perubahan produk gagal.', error);
    return {
      status: 'failed',
      pesan: `Sinkronisasi produk tertunda: ${error.message}`
    };
  }
}

export async function hapusAntreanProdukPending(storeId) {
  const idToko = normalisasiStoreId(storeId);
  await hapusAntreanProdukOutbox(idToko);
  const kunciLama = buatKunciAntreanLama(idToko);
  if (kunciLama) localStorage.removeItem(kunciLama);
}

export async function resetProdukDanSinkronkan(storeId) {
  const idToko = normalisasiStoreId(storeId);
  const kunciProduk = buatKunciStorageProduk(idToko);
  const kunciLama = buatKunciAntreanLama(idToko);
  return resetAntreanProdukOutbox(idToko, () => {
    localStorage.removeItem(kunciProduk);
    if (kunciLama) localStorage.removeItem(kunciLama);
  });
}
