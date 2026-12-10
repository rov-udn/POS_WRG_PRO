import React from 'react';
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

export default function RiwayatRestock({ riwayatRestock }) {
  const { fitur } = useAppMode();
  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-gray-800">Riwayat Log Gudang (Restock & Penyesuaian)</h2>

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
            {riwayatRestock.map((log) => (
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
            {riwayatRestock.length === 0 && (
              <tr>
                <td colSpan={fitur.lihatStok ? 7 : 5} className="p-6 text-center text-gray-400 text-sm">
                  Belum ada riwayat aktivitas gudang.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}