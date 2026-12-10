import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { beriTahuProdukDiperbarui, buatIdProduk } from '../utils/produkUtils';
import { buatKunciStorageProduk } from '../utils/produkStorage';
import {
  antrikanPerubahanProdukDanSinkronkan,
  sinkronkanProdukPending
} from '../../../lib/services/produkSyncService';
import { muatProdukToko } from '../../../lib/services/produkLoadService';

export function useProduk(storeId) {
  const kunciStorageProduk = buatKunciStorageProduk(storeId);
  const perubahanLokalRef = useRef(null);
  const pemuatanProdukPerTokoRef = useRef(new Map());
  const [daftarProdukAsli, setDaftarProdukAsli] = useState(() => {
    if (!kunciStorageProduk) return [];
    try {
      const dataSimpanan = localStorage.getItem(kunciStorageProduk);
      const produkTersimpan = dataSimpanan ? JSON.parse(dataSimpanan) : [];
      return Array.isArray(produkTersimpan) ? produkTersimpan : [];
    } catch (error) {
      console.error("Gagal memuat data dari localStorage:", error);
      return [];
    }
  });
  const [sedangMemuatProduk, setSedangMemuatProduk] = useState(false);
  const [pesanErrorMuatProduk, setPesanErrorMuatProduk] = useState('');

  // State untuk pencarian dipindahkan ke sini
  const [kataKunci, setKataKunci] = useState('');
  const [produkDipilih, setProdukDipilih] = useState(null);
  const [produkEdit, setProdukEdit] = useState(null);
  const [tampilkanForm, setTampilkanForm] = useState(false);
  const daftarProdukRef = useRef(null);

  const terapkanDaftarProduk = useCallback((produkTerbaru) => {
    if (
      daftarProdukRef.current &&
      JSON.stringify(daftarProdukRef.current) === JSON.stringify(produkTerbaru)
    ) return false;

    daftarProdukRef.current = produkTerbaru;
    setDaftarProdukAsli(produkTerbaru);
    setProdukDipilih((produkAktif) => produkAktif
      ? produkTerbaru.find((produk) => produk.idProduk === produkAktif.idProduk) || null
      : null);
    setProdukEdit((produkAktif) => produkAktif
      ? produkTerbaru.find((produk) => produk.idProduk === produkAktif.idProduk) || null
      : null);
    return true;
  }, []);

  const perbaruiDaftarProdukLokal = (perubahan) => {
    perubahanLokalRef.current = storeId;
    const produkSaatIni = daftarProdukRef.current || [];
    const produkTerbaru = typeof perubahan === 'function' ? perubahan(produkSaatIni) : perubahan;
    daftarProdukRef.current = produkTerbaru;
    setDaftarProdukAsli(produkTerbaru);
  };

  // Simpan ke lokal untuk semua sumber, tetapi antrekan hanya perubahan lokal.
  useEffect(() => {
    try {
      if (!kunciStorageProduk) return;
      daftarProdukRef.current = daftarProdukAsli;
      const dataSebelumnya = localStorage.getItem(kunciStorageProduk);
      let produkSebelumnya = [];
      if (dataSebelumnya) {
        const hasilBaca = JSON.parse(dataSebelumnya);
        if (Array.isArray(hasilBaca)) produkSebelumnya = hasilBaca;
      }
      localStorage.setItem(kunciStorageProduk, JSON.stringify(daftarProdukAsli));
      beriTahuProdukDiperbarui();
      if (perubahanLokalRef.current !== storeId) return;
      void antrikanPerubahanProdukDanSinkronkan(
        storeId,
        produkSebelumnya,
        daftarProdukAsli
      );
    } catch (error) {
      console.error("Gagal menyimpan data ke localStorage:", error);
    }
  }, [daftarProdukAsli, kunciStorageProduk, storeId]);

  useEffect(() => {
    const muatProdukTerbaru = () => {
      try {
        if (!kunciStorageProduk) return;
        const data = localStorage.getItem(kunciStorageProduk);
        const produkTerbaru = data ? JSON.parse(data) : [];
        if (!Array.isArray(produkTerbaru)) {
          throw new TypeError('Daftar produk tersimpan dalam format yang tidak valid.');
        }
        if (terapkanDaftarProduk(produkTerbaru)) {
          perubahanLokalRef.current = null;
        }
      } catch (error) {
        console.error('Gagal memuat produk yang diperbarui:', error);
      }
    };
    const tanganiStorage = (event) => {
      if (event.key === kunciStorageProduk) muatProdukTerbaru();
    };

    window.addEventListener('storage', tanganiStorage);
    window.addEventListener('pos-warung-produk-diperbarui', muatProdukTerbaru);
    return () => {
      window.removeEventListener('storage', tanganiStorage);
      window.removeEventListener('pos-warung-produk-diperbarui', muatProdukTerbaru);
    };
  }, [kunciStorageProduk, terapkanDaftarProduk]);

  useEffect(() => {
    let masihAktif = true;
    let pemuatanDimulai = false;
    const mulaiMemuatProduk = () => {
      if (
        !storeId ||
        pemuatanDimulai ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        return;
      }

      pemuatanDimulai = true;
      setSedangMemuatProduk(true);
      setPesanErrorMuatProduk('');
      let dataLokalSaatMulai;
      try {
        dataLokalSaatMulai = localStorage.getItem(kunciStorageProduk);
      } catch (error) {
        console.error('Gagal membaca produk lokal sebelum memuat Firestore:', error);
        setSedangMemuatProduk(false);
        return;
      }

      let permintaanMuat = pemuatanProdukPerTokoRef.current.get(storeId);
      if (!permintaanMuat) {
        permintaanMuat = sinkronkanProdukPending(storeId).then((hasilSinkronisasi) => {
          if (hasilSinkronisasi.status !== 'synced') {
            const error = new Error(
              hasilSinkronisasi.pesan ||
                'Perubahan produk lokal belum tersinkron ke Firestore.'
            );
            error.code = 'pending-local-sync';
            throw error;
          }
          return muatProdukToko(storeId);
        });
        pemuatanProdukPerTokoRef.current.set(storeId, permintaanMuat);
        permintaanMuat.then(
          () => {
            if (pemuatanProdukPerTokoRef.current.get(storeId) === permintaanMuat) {
              pemuatanProdukPerTokoRef.current.delete(storeId);
            }
          },
          () => {
            if (pemuatanProdukPerTokoRef.current.get(storeId) === permintaanMuat) {
              pemuatanProdukPerTokoRef.current.delete(storeId);
            }
          }
        );
      }

      permintaanMuat
        .then((produkFirestore) => {
          if (!masihAktif || perubahanLokalRef.current === storeId) return;
          const dataLokalSaatIni = localStorage.getItem(kunciStorageProduk);
          if (dataLokalSaatIni !== dataLokalSaatMulai) return;
          terapkanDaftarProduk(produkFirestore);
        })
        .catch((error) => {
          console.error('Gagal memuat produk dari Firestore:', error);
          if (!masihAktif) return;
          setPesanErrorMuatProduk(
            error?.code === 'permission-denied'
              ? 'Akses membaca produk toko ditolak. Produk lokal tetap ditampilkan; periksa izin Firestore.'
              : error?.code === 'pending-local-sync'
                ? 'Perubahan produk lokal belum tersinkron ke Firestore. Data lokal tetap ditampilkan; periksa koneksi atau izin lalu buka ulang Menu Produk.'
                : 'Produk gagal dimuat dari Firestore. Produk lokal tetap ditampilkan; periksa koneksi lalu coba lagi.'
          );
        })
        .finally(() => {
          if (masihAktif) setSedangMemuatProduk(false);
        });
    };

    mulaiMemuatProduk();
    window.addEventListener('online', mulaiMemuatProduk);

    return () => {
      masihAktif = false;
      window.removeEventListener('online', mulaiMemuatProduk);
    };
  }, [storeId, kunciStorageProduk, terapkanDaftarProduk]);

  // Logika penyaringan (produk tersaring) dipindah ke dalam hook
  const produkTersaring = useMemo(() => {
    if (!kataKunci.trim()) return daftarProdukAsli;
    return daftarProdukAsli.filter((item) =>
      item.namaProduk.toLowerCase().includes(kataKunci.toLowerCase())
    );
  }, [daftarProdukAsli, kataKunci]);

  const bukaFormTambah = () => {
    setProdukEdit(null);
    setTampilkanForm(true);
  };

  const bukaFormEdit = (produk) => {
    setProdukEdit(produk);
    setTampilkanForm(true);
  };

  const tutupForm = () => {
    setProdukEdit(null);
    setTampilkanForm(false);
  };

  const simpanProduk = (dataForm) => {
    if (dataForm.idProduk) {
      perbaruiDaftarProdukLokal((prev) =>
        prev.map((item) => (item.idProduk === dataForm.idProduk ? dataForm : item))
      );
      if (produkDipilih?.idProduk === dataForm.idProduk) {
        setProdukDipilih(dataForm);
      }
    } else {
      const produkBaru = {
        ...dataForm,
        idProduk: buatIdProduk()
      };
      perbaruiDaftarProdukLokal((prev) => [produkBaru, ...prev]);
    }
    tutupForm();
  };

  const hapusProduk = (idProduk) => {
    perbaruiDaftarProdukLokal((prev) => prev.filter((item) => item.idProduk !== idProduk));
    if (produkDipilih?.idProduk === idProduk) {
      setProdukDipilih(null);
    }
  };

  const pilihProduk = (produk) => {
    const produkClone = {
      ...produk,
      listSatuan: produk.listSatuan.map((s) => ({ ...s }))
    };
    setProdukDipilih(produkClone);
  };

  const tutupDetail = () => {
    setProdukDipilih(null);
  };

  return {
    daftarProduk: produkTersaring, // Mengembalikan data yang sudah difilter
    daftarProdukAsli,
    setDaftarProdukAsli: perbaruiDaftarProdukLokal,
    sedangMemuatProduk,
    pesanErrorMuatProduk,
    kataKunci,
    setKataKunci,
    produkDipilih,
    produkEdit,
    tampilkanForm,
    bukaFormTambah,
    bukaFormEdit,
    tutupForm,
    simpanProduk,
    hapusProduk,
    pilihProduk,
    tutupDetail
  };
}