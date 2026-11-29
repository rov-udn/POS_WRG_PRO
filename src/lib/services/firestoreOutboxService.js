import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from '../../constants/firebaseConfig';

const AWALAN_KUNCI_ANTREAN = 'pos_wrg_firestore_outbox:store:';
const JENIS_ANTREAN = new Set(['produk', 'retur', 'kulakan', 'shift']);
const BATAS_BATCH_PRODUK = 500;
const KOLEKSI_PRODUK = ['products', 'produks'];
const ID_OPERASI_RESET_PRODUK = '__reset_produk__';
const kunciAktifPerToko = new Map();

const normalisasiStoreId = (storeId) => {
  const idToko = typeof storeId === 'string' ? storeId.trim() : '';
  if (!idToko) throw new Error('ID toko aktif tidak tersedia.');
  return idToko;
};

const buatKunciAntrean = (storeId) =>
  `${AWALAN_KUNCI_ANTREAN}${encodeURIComponent(normalisasiStoreId(storeId))}`;

const buatNamaLock = (storeId) =>
  `pos_warung_firestore_outbox:${encodeURIComponent(normalisasiStoreId(storeId))}`;

function jalankanDenganLock(storeId, pekerjaan) {
  const namaLock = buatNamaLock(storeId);
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(namaLock, pekerjaan);
  }

  const idToko = normalisasiStoreId(storeId);
  const sebelumnya = kunciAktifPerToko.get(idToko) || Promise.resolve();
  const janjiBerikutnya = sebelumnya.catch(() => {}).then(pekerjaan);
  kunciAktifPerToko.set(idToko, janjiBerikutnya);
  return janjiBerikutnya.finally(() => {
    if (kunciAktifPerToko.get(idToko) === janjiBerikutnya) {
      kunciAktifPerToko.delete(idToko);
    }
  });
}

function bacaAntrean(storeId) {
  const kunci = buatKunciAntrean(storeId);
  let data;
  try {
    const tersimpan = localStorage.getItem(kunci);
    data = tersimpan ? JSON.parse(tersimpan) : [];
  } catch (error) {
    throw new Error('Antrean Firebase tidak dapat dibaca dari penyimpanan lokal.', {
      cause: error
    });
  }

  if (!Array.isArray(data)) {
    throw new TypeError('Antrean Firebase tersimpan dalam format yang tidak valid.');
  }
  return data;
}

function simpanAntrean(storeId, antrean) {
  try {
    localStorage.setItem(buatKunciAntrean(storeId), JSON.stringify(antrean));
  } catch (error) {
    throw new Error('Antrean Firebase tidak dapat disimpan ke penyimpanan lokal.', {
      cause: error
    });
  }
}

function buatReferensiDokumen(storeId, item) {
  if (item.jenis === 'retur') {
    const idDokumen = `${encodeURIComponent(storeId)}__${item.idDokumen}`;
    return doc(db, 'retur_logs', idDokumen);
  }

  const namaKoleksi = {
    produk: 'products',
    kulakan: 'kulakan_history',
    shift: 'shifts'
  }[item.jenis];
  if (!namaKoleksi) throw new Error(`Jenis data Firebase tidak dikenal: ${item.jenis}`);
  return doc(db, 'stores', storeId, namaKoleksi, item.idDokumen);
}

function buatEntri(storeId, permintaan) {
  if (!permintaan || !JENIS_ANTREAN.has(permintaan.jenis)) {
    throw new TypeError('Jenis data Firebase tidak valid.');
  }
  const idDokumen = typeof permintaan.idDokumen === 'string'
    ? permintaan.idDokumen.trim()
    : '';
  if (!idDokumen) throw new Error('ID dokumen Firebase tidak tersedia.');

  const operasi = permintaan.operasi || 'set';
  if (
    !['set', 'delete', 'reset'].includes(operasi) ||
    (operasi === 'reset' &&
      (permintaan.jenis !== 'produk' || idDokumen !== ID_OPERASI_RESET_PRODUK))
  ) {
    throw new TypeError('Operasi antrean Firebase tidak valid.');
  }
  if (operasi === 'set' && (!permintaan.data || typeof permintaan.data !== 'object')) {
    throw new TypeError('Payload Firebase harus berupa objek.');
  }

  const bidangServerTimestamp = Array.isArray(permintaan.bidangServerTimestamp)
    ? permintaan.bidangServerTimestamp
    : [];
  const data = operasi === 'set'
    ? { ...permintaan.data, store_id: storeId }
    : null;
  bidangServerTimestamp.forEach((bidang) => {
    if (data) delete data[bidang];
  });

  return {
    jenis: permintaan.jenis,
    idDokumen,
    store_id: storeId,
    operasi,
    data,
    merge: Boolean(permintaan.merge),
    bidangServerTimestamp,
    status: 'pending',
    diperbaruiPada: new Date().toISOString(),
    pesanError: ''
  };
}

function identitasEntri(item) {
  return `${item.jenis}:${item.idDokumen}`;
}

function hitungTertunda(antrean, jenis) {
  return antrean.filter((item) =>
    (!jenis || item.jenis === jenis) && item.status !== 'synced'
  ).length;
}

function siapkanPayloadFirestore(item, storeId) {
  const payload = { ...item.data, store_id: storeId };
  item.bidangServerTimestamp.forEach((bidang) => {
    payload[bidang] = serverTimestamp();
  });
  return payload;
}

async function kirimBatchProduk(storeId, itemProduk) {
  const batch = writeBatch(db);
  itemProduk.forEach((item) => {
    const referensi = buatReferensiDokumen(storeId, item);
    if (item.operasi === 'delete') {
      batch.delete(referensi);
    } else {
      batch.set(referensi, siapkanPayloadFirestore(item, storeId), {
        merge: item.merge
      });
    }
  });
  await batch.commit();
}

async function kirimResetSemuaProduk(storeId) {
  for (const namaKoleksi of KOLEKSI_PRODUK) {
    const snapshotProduk = await getDocs(
      collection(db, 'stores', storeId, namaKoleksi)
    );
    for (let awal = 0; awal < snapshotProduk.docs.length; awal += BATAS_BATCH_PRODUK) {
      const batch = writeBatch(db);
      snapshotProduk.docs
        .slice(awal, awal + BATAS_BATCH_PRODUK)
        .forEach((dokumen) => batch.delete(dokumen.ref));
      await batch.commit();
    }
  }
}

async function prosesAntreanTerkunci(storeId, jenisYangDiproses) {
  let antrean = bacaAntrean(storeId);
  const apakahJenisDiproses = (item) =>
    !jenisYangDiproses || jenisYangDiproses.includes(item.jenis);

  antrean = antrean.map((item) => {
    if (
      apakahJenisDiproses(item) &&
      (item.status === 'syncing' || item.status === 'failed')
    ) {
      return {
        ...item,
        status: 'pending',
        diperbaruiPada: new Date().toISOString(),
        pesanError: ''
      };
    }
    return item;
  });
  simpanAntrean(storeId, antrean);

  let berhasil = 0;
  let gagal = 0;
  while (true) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      antrean = bacaAntrean(storeId);
      return {
        status: 'offline',
        berhasil,
        gagal,
        tertunda: hitungTertunda(antrean, jenisYangDiproses)
      };
    }

    antrean = bacaAntrean(storeId);
    const pending = antrean.filter(
      (item) => apakahJenisDiproses(item) && item.status === 'pending'
    );
    if (pending.length === 0) {
      const adaGagal = antrean.some(
        (item) => apakahJenisDiproses(item) && item.status === 'failed'
      );
      return {
        status: adaGagal || gagal > 0 ? 'failed' : 'synced',
        berhasil,
        gagal,
        tertunda: hitungTertunda(antrean, jenisYangDiproses)
      };
    }

    const kelompok = pending[0].jenis === 'produk' && pending[0].operasi !== 'reset'
      ? pending
        .filter((item) => item.jenis === 'produk' && item.operasi !== 'reset')
        .slice(0, BATAS_BATCH_PRODUK)
      : [pending[0]];
    const identitasKelompok = new Set(kelompok.map(identitasEntri));
    antrean = antrean.map((item) =>
      identitasKelompok.has(identitasEntri(item))
        ? {
            ...item,
            status: 'syncing',
            diperbaruiPada: new Date().toISOString(),
            pesanError: ''
          }
        : item
    );
    simpanAntrean(storeId, antrean);

    try {
      if (kelompok[0].jenis === 'produk') {
        if (kelompok[0].operasi === 'reset') {
          await kirimResetSemuaProduk(storeId);
        } else {
          await kirimBatchProduk(storeId, kelompok);
        }
      } else {
        const item = kelompok[0];
        const referensi = buatReferensiDokumen(storeId, item);
        if (item.operasi === 'delete') {
          await deleteDoc(referensi);
        } else {
          await setDoc(referensi, siapkanPayloadFirestore(item, storeId), {
            merge: item.merge
          });
        }
      }

      const berhasilDikirim = new Set(kelompok.map(identitasEntri));
      antrean = bacaAntrean(storeId).filter(
        (item) => !berhasilDikirim.has(identitasEntri(item))
      );
      simpanAntrean(storeId, antrean);
      berhasil += kelompok.length;
    } catch (error) {
      const pesanError = error instanceof Error ? error.message : String(error);
      console.error('Gagal mengirim antrean data operasional ke Firestore.', error);
      const gagalDikirim = new Set(kelompok.map(identitasEntri));
      antrean = bacaAntrean(storeId).map((item) =>
        gagalDikirim.has(identitasEntri(item))
          ? {
              ...item,
              status: 'failed',
              diperbaruiPada: new Date().toISOString(),
              pesanError
            }
          : item
      );
      simpanAntrean(storeId, antrean);
      gagal += kelompok.length;
    }
  }
}

export function antrikanDokumenOperasional(
  storeId,
  daftarPermintaan,
  jenisYangDiproses
) {
  const idToko = normalisasiStoreId(storeId);
  if (!Array.isArray(daftarPermintaan) || daftarPermintaan.length === 0) {
    return Promise.resolve({ status: 'synced', berhasil: 0, gagal: 0, tertunda: 0 });
  }
  if (
    jenisYangDiproses &&
    (!Array.isArray(jenisYangDiproses) ||
      jenisYangDiproses.some((jenis) => !JENIS_ANTREAN.has(jenis)))
  ) {
    throw new TypeError('Filter jenis antrean Firebase tidak valid.');
  }

  const entriBaru = daftarPermintaan.map((item) => buatEntri(idToko, item));
  return jalankanDenganLock(idToko, async () => {
    const antrean = bacaAntrean(idToko);
    const antreanPerId = new Map(antrean.map((item) => [identitasEntri(item), item]));
    entriBaru.forEach((item) => {
      antreanPerId.set(identitasEntri(item), item);
    });
    simpanAntrean(idToko, [...antreanPerId.values()]);
    try {
      return await prosesAntreanTerkunci(idToko, jenisYangDiproses);
    } catch (error) {
      console.error('Antrean data tersimpan lokal, tetapi sinkronisasi Firestore gagal.', error);
      return {
        status: 'failed',
        pesan: error instanceof Error ? error.message : String(error),
        tertunda: hitungTertunda(bacaAntrean(idToko), jenisYangDiproses)
      };
    }
  });
}

export function sinkronkanOperasionalPending(storeId) {
  const idToko = normalisasiStoreId(storeId);
  return jalankanDenganLock(idToko, async () => {
    try {
      return await prosesAntreanTerkunci(idToko);
    } catch (error) {
      console.error('Gagal melanjutkan antrean operasional Firestore.', error);
      return {
        status: 'failed',
        pesan: error instanceof Error ? error.message : String(error),
        tertunda: bacaAntrean(idToko).length
      };
    }
  });
}

export function sinkronkanProdukOutboxPending(storeId) {
  const idToko = normalisasiStoreId(storeId);
  return jalankanDenganLock(idToko, async () => {
    try {
      return await prosesAntreanTerkunci(idToko, ['produk']);
    } catch (error) {
      console.error('Gagal melanjutkan antrean produk Firestore.', error);
      return {
        status: 'failed',
        pesan: error instanceof Error ? error.message : String(error),
        tertunda: bacaAntrean(idToko).filter((item) => item.jenis === 'produk').length
      };
    }
  });
}

export function sinkronkanNonProdukPending(storeId) {
  const idToko = normalisasiStoreId(storeId);
  return jalankanDenganLock(idToko, async () => {
    try {
      return await prosesAntreanTerkunci(idToko, ['retur', 'kulakan', 'shift']);
    } catch (error) {
      console.error('Gagal melanjutkan antrean operasional Firestore.', error);
      return {
        status: 'failed',
        pesan: error instanceof Error ? error.message : String(error),
        tertunda: bacaAntrean(idToko).filter((item) => item.jenis !== 'produk').length
      };
    }
  });
}

export function hapusAntreanProdukOutbox(storeId) {
  const idToko = normalisasiStoreId(storeId);
  return jalankanDenganLock(idToko, () => {
    const antrean = bacaAntrean(idToko).filter((item) => item.jenis !== 'produk');
    simpanAntrean(idToko, antrean);
  });
}

export function resetAntreanProdukOutbox(storeId, persiapkanResetLokal) {
  const idToko = normalisasiStoreId(storeId);
  if (typeof persiapkanResetLokal !== 'function') {
    throw new TypeError('Persiapan reset lokal produk harus berupa fungsi.');
  }

  return jalankanDenganLock(idToko, async () => {
    const antrean = bacaAntrean(idToko).filter((item) => item.jenis !== 'produk');
    antrean.push(buatEntri(idToko, {
      jenis: 'produk',
      idDokumen: ID_OPERASI_RESET_PRODUK,
      operasi: 'reset'
    }));
    simpanAntrean(idToko, antrean);
    persiapkanResetLokal();
    return prosesAntreanTerkunci(idToko, ['produk']);
  });
}
