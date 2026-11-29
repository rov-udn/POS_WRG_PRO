import React, { useState, useEffect } from 'react';
import RingkasanStatistik from './components/RingkasanStatistik';
import RekapPembayaran from './components/RekapPembayaran';
import ProdukTerlaris from './components/ProdukTerlaris';
import { ambilShiftTertutup, buatKunciStorageShift } from './utils/shiftStorage';
import {
  bacaArrayStorageKasir,
  buatKunciStorageKasir
} from '../kasir/utils/kasirStorage';

export default function LaporanPage({ role, storeId, idKasir }) {
  const kunciStorageShift = buatKunciStorageShift(storeId);
  const kunciStorageTransaksi = buatKunciStorageKasir('transactions', { storeId, idKasir });
  const [daftarTransaksi] = useState(() => {
    try {
      return bacaArrayStorageKasir(kunciStorageTransaksi, 'Riwayat transaksi untuk laporan');
    } catch (error) {
      console.error('Gagal memuat data transaksi untuk laporan:', error);
      return [];
    }
  });
  const [dataShiftLaporan, setDataShiftLaporan] = useState(() => {
    if (role !== 'admin') return { daftarShift: [], pesanError: '' };
    try {
      return { daftarShift: ambilShiftTertutup(storeId), pesanError: '' };
    } catch (error) {
      console.error('Gagal memuat rekap shift untuk laporan admin:', error);
      return {
        daftarShift: [],
        pesanError: 'Rekap shift gagal dimuat. Periksa data penyimpanan.'
      };
    }
  });
  const { daftarShift, pesanError: pesanErrorShift } = dataShiftLaporan;
  const [periode, setPeriode] = useState('SEMUA'); // 'HARI_INI' | 'BULAN_INI' | 'SEMUA'

  useEffect(() => {
    if (role !== 'admin') return undefined;
    const muatShiftTertutup = (event) => {
      if (event?.key && event.key !== kunciStorageShift) return;
      try {
        setDataShiftLaporan({ daftarShift: ambilShiftTertutup(storeId), pesanError: '' });
      } catch (error) {
        console.error('Gagal memuat rekap shift untuk laporan admin:', error);
        setDataShiftLaporan({
          daftarShift: [],
          pesanError: 'Rekap shift gagal dimuat. Periksa data penyimpanan.'
        });
      }
    };
    window.addEventListener('storage', muatShiftTertutup);
    return () => window.removeEventListener('storage', muatShiftTertutup);
  }, [role, storeId, kunciStorageShift]);

  // Filter transaksi berdasarkan periode pilihan
  const transaksiTersaring = daftarTransaksi.filter((trx) => {
    const tglTrx = new Date(trx.tanggal);
    const sekarang = new Date();

    if (periode === 'HARI_INI') {
      return (
        tglTrx.getDate() === sekarang.getDate() &&
        tglTrx.getMonth() === sekarang.getMonth() &&
        tglTrx.getFullYear() === sekarang.getFullYear()
      );
    }

    if (periode === 'BULAN_INI') {
      return (
        tglTrx.getMonth() === sekarang.getMonth() &&
        tglTrx.getFullYear() === sekarang.getFullYear()
      );
    }

    return true; // SEMUA
  });

  const shiftTersaring = daftarShift.filter((shift) => {
    const tanggalTutup = new Date(shift.waktuTutup);
    const sekarang = new Date();
    if (periode === 'HARI_INI') {
      return tanggalTutup.toDateString() === sekarang.toDateString();
    }
    if (periode === 'BULAN_INI') {
      return tanggalTutup.getMonth() === sekarang.getMonth() &&
        tanggalTutup.getFullYear() === sekarang.getFullYear();
    }
    return true;
  });
  if (role !== 'admin') {
    return (
      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Laporan hanya dapat diakses oleh Admin.
      </p>
    );
  }

  // --- Perhitungan Kalkulasi Otomatis ---
  let totalOmzet = 0;
  let totalTunaiMasuk = 0;
  let totalKasKeluar = 0;
  let totalNonTunai = 0;
  const petaProduk = {};

  transaksiTersaring.forEach((trx) => {
    totalOmzet += trx.totalBayar || 0;

    // Rekap Jalur Pembayaran
    if (trx.tipeTransaksi === 'RETUR_TUKAR') {
      totalTunaiMasuk += trx.arusKasMasuk || 0;
      totalKasKeluar += trx.arusKasKeluar || 0;
      totalNonTunai += trx.arusKasMasukNonTunai || 0;
    } else if (trx.metodePembayaran === 'CASH') {
      totalTunaiMasuk += trx.totalBayar || 0;
    } else {
      totalNonTunai += trx.totalBayar || 0;
    }

    // Rekap barang terjual dan pendapatan.
    if (trx.items && Array.isArray(trx.items)) {
      trx.items.forEach((item) => {
        const idProduk = item.idProduk || item.namaProduk;
        const tanda = item.arah === 'MASUK' ? -1 : 1;
        const qtyBertanda = (item.qty || 0) * tanda;

        if (!petaProduk[idProduk]) {
          petaProduk[idProduk] = {
            namaProduk: item.namaProduk,
            totalQty: 0,
            totalOmzet: 0
          };
        }

        petaProduk[idProduk].totalQty += qtyBertanda;
        petaProduk[idProduk].totalOmzet += (item.subtotal || 0) * tanda;
      });
    }
  });

  // Mengurutkan produk berdasarkan jumlah terjual.
  const daftarProdukTerlaris = Object.values(petaProduk)
    .sort((a, b) => b.totalQty - a.totalQty);

  return (
    <div className="space-y-6">
      {/* Header & Filter Periode Ringkas */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Laporan Keuangan & Penjualan</h2>
          <p className="text-xs text-gray-500">
            Ringkasan pendapatan, arus kas, dan performa barang terlaris.
          </p>
        </div>

        {/* Tombol Pilihan Periode Cepat */}
        <div className="bg-gray-100 p-1 rounded-lg flex text-xs font-medium border">
          <button
            onClick={() => setPeriode('HARI_INI')}
            className={`px-3 py-1.5 rounded-md transition-all ${
              periode === 'HARI_INI'
                ? 'bg-white font-bold text-blue-600 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Hari Ini
          </button>
          <button
            onClick={() => setPeriode('BULAN_INI')}
            className={`px-3 py-1.5 rounded-md transition-all ${
              periode === 'BULAN_INI'
                ? 'bg-white font-bold text-blue-600 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Bulan Ini
          </button>
          <button
            onClick={() => setPeriode('SEMUA')}
            className={`px-3 py-1.5 rounded-md transition-all ${
              periode === 'SEMUA'
                ? 'bg-white font-bold text-blue-600 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Semua
          </button>
        </div>
      </div>

      {/* Ringkasan pendapatan transaksi. */}
      <RingkasanStatistik omzetKotor={totalOmzet} />

      {/* 2. Grid Dua Kolom: Rekap Arus Kas & Produk Terlaris */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <RekapPembayaran
            totalTunaiMasuk={totalTunaiMasuk}
            totalKasKeluar={totalKasKeluar}
            totalNonTunai={totalNonTunai}
            transaksiCount={transaksiTersaring.length}
          />
        </div>

        <div className="lg:col-span-2">
          <ProdukTerlaris produkList={daftarProdukTerlaris} />
        </div>
      </div>

      <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div>
          <h3 className="text-base font-bold text-gray-800">Rekonsiliasi Tutup Shift</h3>
          <p className="text-xs text-gray-500">Rincian kas fisik dan selisih hanya tersedia untuk Admin.</p>
        </div>
        {pesanErrorShift && <p role="alert" className="text-sm text-red-700">{pesanErrorShift}</p>}
        <div className="overflow-x-auto">
          <table className="min-w-[900px] w-full text-left text-xs">
            <thead className="border-b bg-gray-50 text-gray-600">
              <tr>
                <th className="px-3 py-2">Waktu Tutup</th>
                <th className="px-3 py-2">Nama Kasir</th>
                <th className="px-3 py-2 text-right">Cash Start</th>
                <th className="px-3 py-2 text-right">Tunai Masuk</th>
                <th className="px-3 py-2 text-right">Kas Keluar</th>
                <th className="px-3 py-2 text-right">Cash Expected</th>
                <th className="px-3 py-2 text-right">Cash Actual</th>
                <th className="px-3 py-2 text-right">Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {shiftTersaring.map((shift) => (
                <tr key={shift.idShift}>
                  <td className="whitespace-nowrap px-3 py-2">{new Date(shift.waktuTutup).toLocaleString('id-ID')}</td>
                  <td className="px-3 py-2">{shift.namaKasir}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(shift.cashStart)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(shift.totalTunaiMasuk)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(shift.kasKeluar)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(shift.cashExpected)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(shift.cashActual)}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${shift.selisih < 0 ? 'text-red-700' : shift.selisih > 0 ? 'text-green-700' : 'text-gray-700'}`}>
                    {formatRupiah(shift.selisih)}
                  </td>
                </tr>
              ))}
              {shiftTersaring.length === 0 && (
                <tr>
                  <td colSpan="8" className="px-3 py-6 text-center text-gray-500">
                    Belum ada data shift yang ditutup pada periode ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function formatRupiah(angka) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(Number(angka) || 0);
}