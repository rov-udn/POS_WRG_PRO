import React, { useState } from 'react';
import BaseModal from '../../../components/ui/BaseModal';
import { formatQuantity, roundQuantity } from '../../../utils/formatQuantity';
import { normalisasiVarianProduk } from '../../produk/utils/produkUtils';

export default function DaftarProdukBelanja({
  daftarProduk,
  kataKunci,
  kategoriAktif,
  onPilihProduk
}) {
  const [produkDipilih, setProdukDipilih] = useState(null);
  const [idSatuanDipilih, setIdSatuanDipilih] = useState('');
  const [varianDipilih, setVarianDipilih] = useState('');
  const [jumlah, setJumlah] = useState('1');

  const produkTersaring = daftarProduk.filter((produk) => {
    const q = kataKunci.trim().toLocaleLowerCase('id-ID');
    const cocokNama = produk.namaProduk?.toLowerCase().includes(q);
    const cocokBarcode = produk.listSatuan?.some((s) =>
      s.barcode?.toLowerCase().includes(q)
    );
    const cocokKategori = !kategoriAktif ||
      String(produk.kategori || '').trim().toLocaleLowerCase('id-ID') ===
        kategoriAktif.toLocaleLowerCase('id-ID');
    return cocokKategori && (cocokNama || cocokBarcode);
  });

  const bukaPengaturanProduk = (produk) => {
    const listSatuan = produk.listSatuan || [];
    const satuanDefault = listSatuan[0] || {};
    const daftarVarian = normalisasiVarianProduk(produk.varian);
    setProdukDipilih(produk);
    setIdSatuanDipilih(satuanDefault.idSatuan || '');
    setVarianDipilih(daftarVarian[0] || '');
    setJumlah('1');
  };

  const tambahProduk = () => {
    const listSatuan = produkDipilih?.listSatuan || [];
    const satuan = listSatuan.find((item) => item.idSatuan === idSatuanDipilih);
    const kuantitas = Number(jumlah);
    if (!satuan || !Number.isFinite(kuantitas) || roundQuantity(kuantitas) <= 0) return;

    onPilihProduk(
      produkDipilih,
      satuan,
      roundQuantity(kuantitas),
      varianDipilih
    );
    setProdukDipilih(null);
  };

  if (produkTersaring.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center text-gray-400 bg-white rounded-2xl border-2 border-dashed border-gray-200">
        <span className="text-3xl mb-1">🔍</span>
        <p className="font-medium text-xs">Produk tidak ditemukan</p>
      </div>
    );
  }

  const stokModal = Number(produkDipilih?.stokUtama) || 0;
  const daftarVarianModal = normalisasiVarianProduk(produkDipilih?.varian);

  return (
    <>
      <div className="flex flex-col space-y-2">
        {produkTersaring.map((produk) => {
          const stok = Number(produk.stokUtama) || 0;
          const satuanHarga = produk.listSatuan?.[0] || {};
          const satuanStok = produk.listSatuan?.find((satuan) => satuan.isBase) || satuanHarga;

          return (
            <button
              key={produk.idProduk}
              type="button"
              onClick={() => bukaPengaturanProduk(produk)}
              className="relative w-full rounded-2xl border border-gray-200 bg-white p-3 pr-12 text-left transition-all hover:border-emerald-500 hover:shadow-sm active:scale-[0.99]"
              aria-label={`Pilih ${produk.namaProduk}`}
            >
              <span
                aria-hidden="true"
                className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-lg font-black text-emerald-700"
              >
                +
              </span>
              <span className="block break-words [overflow-wrap:anywhere] font-bold text-gray-800 text-sm md:text-base leading-snug">
                {produk.namaProduk}
              </span>
              <span className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="font-black text-emerald-700 text-base md:text-lg">
                  Rp{(Number(satuanHarga.hargaBeli) || 0).toLocaleString('id-ID')}
                  <span className="ml-1 text-[11px] font-semibold text-gray-500">
                    / {satuanHarga.namaSatuan || 'Pcs'}
                  </span>
                </span>
                <span className={`text-xs font-bold ${
                  stok <= 10 ? 'text-amber-700' : 'text-gray-600'
                }`}>
                  Stok {formatQuantity(stok)} {satuanStok?.namaSatuan || produk.satuanTerkecil || 'Pcs'}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <BaseModal
        isOpen={Boolean(produkDipilih)}
        onClose={() => setProdukDipilih(null)}
        title="Atur barang belanja"
        subtitle={produkDipilih?.namaProduk}
        size="sm"
      >
        {produkDipilih && (
          <div className="space-y-4">
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
              Stok saat ini: {formatQuantity(stokModal)} {produkDipilih.satuanTerkecil || 'Pcs'}
            </p>

            {(produkDipilih.listSatuan || []).length > 1 && (
              <label className="block space-y-1.5">
                <span className="text-sm font-bold text-gray-700">Satuan beli</span>
                <select
                  value={idSatuanDipilih}
                  onChange={(event) => setIdSatuanDipilih(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"
                >
                  {produkDipilih.listSatuan.map((satuan) => (
                    <option key={satuan.idSatuan} value={satuan.idSatuan}>
                      {satuan.namaSatuan} · Rp{(Number(satuan.hargaBeli) || 0).toLocaleString('id-ID')}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {daftarVarianModal.length > 0 && (
              <label className="block space-y-1.5">
                <span className="text-sm font-bold text-gray-700">Varian</span>
                <select
                  value={varianDipilih}
                  onChange={(event) => setVarianDipilih(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"
                >
                  {daftarVarianModal.map((varian) => (
                    <option key={varian} value={varian}>{varian}</option>
                  ))}
                </select>
              </label>
            )}

            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-gray-700">Jumlah</span>
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={jumlah}
                onChange={(event) => setJumlah(event.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setProdukDipilih(null)}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={tambahProduk}
                disabled={!Number.isFinite(Number(jumlah)) || roundQuantity(jumlah) <= 0}
                className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300"
              >
                Tambahkan
              </button>
            </div>
          </div>
        )}
      </BaseModal>
    </>
  );
}
