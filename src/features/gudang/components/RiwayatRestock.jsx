import React, { useMemo, useState } from 'react';
import { useAppMode } from '../../../hooks/useAppMode';

const LABEL_ALASAN = {
  BARANG_MASUK: 'Barang masuk',
  RUSAK: 'Rusak',
  EXPIRED: 'Kedaluwarsa',
  HILANG: 'Hilang',
  UPDATE_HARGA_BELI: 'Harga beli diperbarui'
};

const formatRupiah = (nilai) =>
  `Rp${(Number(nilai) || 0).toLocaleString('id-ID')}`;

const formatDetailHarga = (log) => {
  const perubahanHarga = Number(log.perubahanHarga) || 0;
  const tandaPerubahan = perubahanHarga >= 0 ? '+' : '-';
  return `${log.satuanDipilih || 'Satuan'}: ${formatRupiah(log.hargaBeliSebelum)} → ${formatRupiah(log.hargaBeliSesudah)} (${tandaPerubahan}${formatRupiah(Math.abs(perubahanHarga))})`;
};

const tanggalUntukInput = (tanggal) => {
  const tahun = tanggal.getFullYear();
  const bulan = String(tanggal.getMonth() + 1).padStart(2, '0');
  const hari = String(tanggal.getDate()).padStart(2, '0');
  return `${tahun}-${bulan}-${hari}`;
};

const waktuKeMenit = (waktu) => {
  if (!waktu) return null;
  const [jam, menit] = waktu.split(':').map(Number);
  return Number.isFinite(jam) && Number.isFinite(menit)
    ? jam * 60 + menit
    : null;
};

export default function RiwayatRestock({ riwayatRestock }) {
  const { fitur } = useAppMode();
  const [filterAksi, setFilterAksi] = useState('semua');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalAkhir, setTanggalAkhir] = useState('');
  const [waktuMulai, setWaktuMulai] = useState('');
  const [waktuAkhir, setWaktuAkhir] = useState('');

  const riwayatTersaring = useMemo(() => {
    const mulaiTimestamp = tanggalMulai
      ? new Date(`${tanggalMulai}T00:00:00`).getTime()
      : null;
    const akhirTimestamp = tanggalAkhir
      ? new Date(`${tanggalAkhir}T23:59:59.999`).getTime()
      : null;
    const mulaiMenit = waktuKeMenit(waktuMulai);
    const akhirMenit = waktuKeMenit(waktuAkhir);

    return riwayatRestock.filter((log) => {
      if (filterAksi === 'restock' && log.tipeAksi !== 'PENAMBAHAN') return false;
      if (filterAksi === 'harga' && log.tipeAksi !== 'UPDATE_HARGA') return false;

      if (
        mulaiTimestamp === null &&
        akhirTimestamp === null &&
        mulaiMenit === null &&
        akhirMenit === null
      ) {
        return true;
      }

      const waktuLog = new Date(log.tanggal);
      const timestampLog = waktuLog.getTime();
      if (!Number.isFinite(timestampLog)) return false;
      if (mulaiTimestamp !== null && timestampLog < mulaiTimestamp) return false;
      if (akhirTimestamp !== null && timestampLog > akhirTimestamp) return false;

      if (mulaiMenit !== null || akhirMenit !== null) {
        const menitLog = waktuLog.getHours() * 60 + waktuLog.getMinutes();
        if (mulaiMenit !== null && akhirMenit !== null) {
          const dalamRentangJam = mulaiMenit <= akhirMenit
            ? menitLog >= mulaiMenit && menitLog <= akhirMenit
            : menitLog >= mulaiMenit || menitLog <= akhirMenit;
          if (!dalamRentangJam) return false;
        } else if (mulaiMenit !== null && menitLog < mulaiMenit) {
          return false;
        } else if (akhirMenit !== null && menitLog > akhirMenit) {
          return false;
        }
      }

      return true;
    });
  }, [
    riwayatRestock,
    filterAksi,
    tanggalMulai,
    tanggalAkhir,
    waktuMulai,
    waktuAkhir
  ]);

  const pilihHariIni = () => {
    const hariIni = tanggalUntukInput(new Date());
    setTanggalMulai(hariIni);
    setTanggalAkhir(hariIni);
  };

  const pilihTujuhHariTerakhir = () => {
    const hariIni = new Date();
    const tujuhHariLalu = new Date(hariIni);
    tujuhHariLalu.setDate(tujuhHariLalu.getDate() - 6);
    setTanggalMulai(tanggalUntukInput(tujuhHariLalu));
    setTanggalAkhir(tanggalUntukInput(hariIni));
  };

  const resetFilter = () => {
    setFilterAksi('semua');
    setTanggalMulai('');
    setTanggalAkhir('');
    setWaktuMulai('');
    setWaktuAkhir('');
  };

  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-gray-800">
        Riwayat Log Gudang (Restock, Update Harga & Penyesuaian)
      </h2>

      <section className="space-y-3 rounded-lg border bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-600">Jenis informasi:</span>
          {[
            ['semua', 'Semua'],
            ['restock', 'Restock'],
            ['harga', 'Update Harga']
          ].map(([nilai, label]) => (
            <button
              key={nilai}
              type="button"
              aria-pressed={filterAksi === nilai}
              onClick={() => setFilterAksi(nilai)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filterAksi === nilai
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-xs text-gray-500">
            {riwayatTersaring.length} dari {riwayatRestock.length} log
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="space-y-1 text-xs font-medium text-gray-600">
            <span>Tanggal mulai</span>
            <input
              type="date"
              value={tanggalMulai}
              onChange={(event) => setTanggalMulai(event.target.value)}
              className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-800"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-gray-600">
            <span>Tanggal akhir</span>
            <input
              type="date"
              value={tanggalAkhir}
              onChange={(event) => setTanggalAkhir(event.target.value)}
              className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-800"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-gray-600">
            <span>Jam mulai</span>
            <input
              type="time"
              value={waktuMulai}
              onChange={(event) => setWaktuMulai(event.target.value)}
              className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-800"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-gray-600">
            <span>Jam akhir</span>
            <input
              type="time"
              value={waktuAkhir}
              onChange={(event) => setWaktuAkhir(event.target.value)}
              className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-800"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-600">Rentang cepat:</span>
          <button
            type="button"
            onClick={pilihHariIni}
            className="rounded-md border px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
          >
            Hari ini
          </button>
          <button
            type="button"
            onClick={pilihTujuhHariTerakhir}
            className="rounded-md border px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
          >
            7 hari terakhir
          </button>
          <button
            type="button"
            onClick={resetFilter}
            className="ml-auto rounded-md px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
          >
            Reset filter
          </button>
          <span className="w-full text-[11px] text-gray-400">
            Filter jam diterapkan pada setiap tanggal; rentang yang melewati tengah malam didukung.
          </span>
        </div>
      </section>

      <div className="bg-white border rounded-lg shadow-sm overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 border-b text-xs font-semibold text-gray-600 uppercase">
              <th className="p-3">Tanggal</th>
              <th className="p-3">Produk</th>
              <th className="p-3">Aksi / Keterangan</th>
              <th className="p-3">Rincian</th>
              {fitur.lihatStok && <th className="p-3">Perubahan (Pcs)</th>}
              {fitur.lihatStok && <th className="p-3">Stok Akhir</th>}
              <th className="p-3">Catatan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-sm">
            {riwayatTersaring.map((log) => (
              <tr key={log.idLog} className="hover:bg-gray-50">
                <td className="p-3 text-xs text-gray-500">
                  {new Date(log.tanggal).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                </td>
                <td className="p-3 font-medium text-gray-800">{log.namaProduk}</td>
                <td className="p-3">
                  <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                    log.tipeAksi === 'PENAMBAHAN'
                      ? 'bg-green-100 text-green-700'
                      : log.tipeAksi === 'UPDATE_HARGA'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-red-100 text-red-700'
                  }`}>
                    {log.tipeAksi === 'PENAMBAHAN'
                      ? 'Restock'
                      : log.tipeAksi === 'UPDATE_HARGA'
                        ? 'Update harga'
                        : log.tipeAksi === 'PENGURANGAN'
                          ? 'Penyesuaian stok'
                          : log.tipeAksi || 'Aktivitas gudang'}
                    {log.alasan && ` · ${LABEL_ALASAN[log.alasan] || log.alasan}`}
                  </span>
                </td>
                <td className="p-3 text-xs text-gray-600">
                  {log.tipeAksi === 'UPDATE_HARGA' ? (
                    formatDetailHarga(log)
                  ) : (
                    <span>
                      {log.jumlahInput !== undefined && (
                        <>{log.jumlahInput} {log.satuanDipilih || 'satuan'}</>
                      )}
                      {log.totalPerubahanPcs !== undefined && (
                        <> · {log.tipeAksi === 'PENAMBAHAN' ? '+' : '-'}
                          {log.totalPerubahanPcs} pcs</>
                      )}
                    </span>
                  )}
                </td>
                {fitur.lihatStok && (
                  <td className={`p-3 font-bold ${
                    log.tipeAksi === 'PENAMBAHAN'
                      ? 'text-green-600'
                      : log.tipeAksi === 'PENGURANGAN'
                        ? 'text-red-600'
                        : 'text-gray-400'
                  }`}>
                    {log.totalPerubahanPcs === undefined
                      ? '—'
                      : `${log.tipeAksi === 'PENAMBAHAN' ? '+' : log.tipeAksi === 'PENGURANGAN' ? '-' : ''}${log.totalPerubahanPcs}`}
                  </td>
                )}
                {fitur.lihatStok && (
                  <td className="p-3 text-gray-700 font-semibold">
                    {log.stokSesudah === undefined ? '—' : log.stokSesudah}
                  </td>
                )}
                <td className="p-3 text-xs text-gray-500">{log.catatan}</td>
              </tr>
            ))}
            {riwayatTersaring.length === 0 && (
              <tr>
                <td colSpan={fitur.lihatStok ? 7 : 5} className="p-6 text-center text-gray-400 text-sm">
                  {riwayatRestock.length === 0
                    ? 'Belum ada riwayat aktivitas gudang.'
                    : 'Tidak ada log yang cocok dengan filter aktif.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}