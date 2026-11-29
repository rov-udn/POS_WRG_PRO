import {
  bacaArrayStorageKasir,
  buatKunciStorageKasir
} from '../../kasir/utils/kasirStorage';
import { antrikanDokumenOperasional } from '../../../lib/services/firestoreOutboxService';

const AWALAN_KUNCI_STORAGE_SHIFT = 'pos_warung_shift_data';

export function buatKunciStorageShift(storeId) {
  const idToko = typeof storeId === 'string' ? storeId.trim() : '';
  return idToko
    ? `${AWALAN_KUNCI_STORAGE_SHIFT}:${encodeURIComponent(idToko)}`
    : null;
}

function bacaDataShift(storeId) {
  const kunciStorageShift = buatKunciStorageShift(storeId);
  if (!kunciStorageShift) throw new Error('ID toko aktif tidak tersedia.');

  const data = localStorage.getItem(kunciStorageShift);
  if (!data) return { shiftAktif: {}, shiftTertutup: [] };

  const hasil = JSON.parse(data);
  if (
    !hasil ||
    typeof hasil !== 'object' ||
    !hasil.shiftAktif ||
    !Array.isArray(hasil.shiftTertutup)
  ) {
    throw new Error('Format data shift tidak valid.');
  }
  return hasil;
}

export function mulaiShiftJikaBelumAda(idKasir, namaKasir, storeId) {
  if (!idKasir || !buatKunciStorageShift(storeId)) {
    throw new Error('Identitas kasir atau toko tidak tersedia.');
  }

  const dataShift = bacaDataShift(storeId);
  if (dataShift.shiftAktif[idKasir]) return dataShift.shiftAktif[idKasir];

  const shiftBaru = {
    idShift: `SHIFT-${Date.now()}-${idKasir}`,
    idKasir,
    namaKasir,
    mulai: new Date().toISOString(),
    cashStart: 0
  };
  dataShift.shiftAktif[idKasir] = shiftBaru;
  localStorage.setItem(buatKunciStorageShift(storeId), JSON.stringify(dataShift));
  return shiftBaru;
}

export async function tutupShift({ idKasir, cashActual, storeId }) {
  if (
    !idKasir ||
    (typeof storeId !== 'string' || !storeId.trim()) ||
    !Number.isSafeInteger(cashActual) ||
    cashActual < 0
  ) {
    throw new Error('Data penutupan shift tidak valid.');
  }

  const dataShift = bacaDataShift(storeId);
  const shiftAktif = dataShift.shiftAktif[idKasir];
  if (!shiftAktif) throw new Error('Shift aktif tidak ditemukan.');

  const kunciTransaksi = buatKunciStorageKasir('transactions', { storeId, idKasir });
  const transaksi = bacaArrayStorageKasir(kunciTransaksi, 'Riwayat transaksi untuk tutup shift');

  const waktuMulai = new Date(shiftAktif.mulai).getTime();
  const waktuTutup = Date.now();
  const transaksiShift = transaksi.filter((item) => {
    const waktuTransaksi = new Date(item.tanggal).getTime();
    return Number.isFinite(waktuTransaksi) && waktuTransaksi >= waktuMulai && waktuTransaksi <= waktuTutup;
  });

  const totalTunaiMasuk = transaksiShift.reduce((total, item) => {
    if (item.tipeTransaksi === 'RETUR_TUKAR') {
      return total + (Number(item.arusKasMasuk) || 0);
    }
    return total + (item.metodePembayaran === 'CASH' ? Number(item.totalBayar) || 0 : 0);
  }, 0);
  const kasKeluar = transaksiShift.reduce(
    (total, item) => total + (Number(item.arusKasKeluar) || 0),
    0
  );
  const cashExpected = shiftAktif.cashStart + totalTunaiMasuk - kasKeluar;
  const rekapShift = {
    idShift: shiftAktif.idShift,
    idKasir: shiftAktif.idKasir,
    namaKasir: shiftAktif.namaKasir,
    waktuMulai: shiftAktif.mulai,
    waktuTutup: new Date(waktuTutup).toISOString(),
    cashStart: shiftAktif.cashStart,
    totalTunaiMasuk,
    kasKeluar,
    cashExpected,
    cashActual,
    selisih: cashActual - cashExpected
  };

  dataShift.shiftTertutup = [rekapShift, ...dataShift.shiftTertutup];
  delete dataShift.shiftAktif[idKasir];
  localStorage.setItem(buatKunciStorageShift(storeId), JSON.stringify(dataShift));
  const hasilSinkronisasi = await antrikanDokumenOperasional(storeId, [{
    jenis: 'shift',
    idDokumen: rekapShift.idShift,
    data: rekapShift
  }], ['shift']);
  if (hasilSinkronisasi.status === 'failed') {
    console.error('Rekap shift tersimpan lokal dan menunggu sinkronisasi Firestore.', hasilSinkronisasi);
  }
  return rekapShift;
}

export function ambilShiftTertutup(storeId) {
  return bacaDataShift(storeId).shiftTertutup;
}
