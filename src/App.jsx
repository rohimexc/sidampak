import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const useStudentGsap = (rootRef, deps = []) => {
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const root = rootRef.current;
    if (!root) return;
    const ctx = gsap.context(() => {
      if (root.querySelector('.gsap-mhs-hero')) {
        gsap.from('.gsap-mhs-hero', {
          y: 16,
          opacity: 0,
          duration: 0.45,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
      }
      if (root.querySelector('.gsap-mhs-summary')) {
        gsap.from('.gsap-mhs-summary', {
          y: 20,
          opacity: 0,
          duration: 0.5,
          delay: 0.08,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
      }
      if (root.querySelector('.gsap-mhs-reveal')) {
        ScrollTrigger.batch('.gsap-mhs-reveal', {
          start: 'top 92%',
          once: true,
          onEnter: (batch) =>
            gsap.fromTo(
              batch,
              { y: 18, opacity: 0 },
              { y: 0, opacity: 1, duration: 0.45, stagger: 0.08, ease: 'power2.out', clearProps: 'transform,opacity' },
            ),
        });
      }
      if (root.querySelector('.gsap-mk-card')) {
        ScrollTrigger.batch('.gsap-mk-card', {
          start: 'top 94%',
          once: true,
          onEnter: (batch) =>
            gsap.fromTo(
              batch,
              { y: 16, opacity: 0, scale: 0.97 },
              { y: 0, opacity: 1, scale: 1, duration: 0.4, stagger: 0.05, ease: 'power2.out', clearProps: 'transform,opacity' },
            ),
        });
      }
      ScrollTrigger.refresh();
    }, root);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
};
import { 
  User, Lock, BookOpen, Clock, FileText, Camera, MapPin, 
  CheckCircle, AlertCircle, Plus, ChevronLeft, LogOut, 
  Search, Calendar, Send, Info, Bell, BellOff, X, ChevronRight,
  TrendingUp, Activity, Pencil, Trash2, Download, Printer, ArrowUpDown, Filter, Loader2,
  Sun, Moon, Home, PhoneCallIcon, Eye, EyeOff, RefreshCw, HelpCircle, Smartphone
} from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';

import { api, session, localDrafts, theme, pingServer, DAILY_WRITE_WARNING, VAPID_PUBLIC_KEY } from './api';
import { mergePanduanContent, downloadPanduanPdf } from './panduanDefault';
import { useDelayedLoading, TopPreloaderBar, DashboardSkeleton, LogbookCardsSkeleton } from './LoadingSkeletons';
import { PhotoLightbox } from './PhotoLightbox';

const LocationPickerMap = React.lazy(() => import('./LocationPickerMap'));

// --- MOCK DATA & CONSTANTS (yang TIDAK datang dari server) ---
// Daftar ini dipakai sebagai fallback kalau getMasterData() belum selesai
// dimuat / gagal, supaya form tetap bisa diisi tanpa freeze.
const FAKULTAS_LIST_FALLBACK = [
  'Fakultas Keguruan dan Ilmu Pendidikan',
  'Fakultas Ilmu Sosial dan Ilmu Politik',
  'Fakultas Ekonomi dan Bisnis',
  'Fakultas Hukum',
  'Fakultas Pertanian',
  'Fakultas Teknik',
  'Fakultas Matematika dan Ilmu Pengetahuan Alam',
  'Fakultas Kehutanan',
  'Fakultas Peternakan dan Perikanan',
  'Fakultas Kesehatan Masyarakat',
  'Fakultas Kedokteran'
];
const PRODI_LIST_FALLBACK = [
  'Pendidikan Bahasa Indonesia', 'Pendidikan Bahasa Inggris', 'Bimbingan dan Konseling',
  'Pendidikan Guru Sekolah Dasar', 'Pendidikan Anak Usia Dini', 'Pendidikan Jasmani, Kesehatan dan Rekreasi',
  'Pendidikan Pancasila dan Kewarganegaraan', 'Pendidikan Sejarah', 'Pendidikan Geografi',
  'Pendidikan Fisika', 'Pendidikan Kimia', 'Pendidikan Matematika', 'Pendidikan Biologi',
  'MIPA', 'Pendidikan IPS', 'Ilmu Administrasi Publik', 'Ilmu Pemerintahan', 'Sosiologi',
  'Antropologi', 'Ilmu Komunikasi', 'Ilmu Ekonomi Pembangunan', 'Manajemen',
  'Akuntansi Sektor Publik', 'Akuntansi', 'Ilmu Hukum', 'Agroteknologi', 'Agribisnis', 'Proteksi Tanaman',
  'Teknik Sipil', 'Arsitektur', 'Teknik Mesin', 'Teknik Rekayasa Kelistrikan',
  'Teknik Elektro', 'Teknik Informatika', 'Teknik Geologi', 'Perencanaan Wilayah dan Kota',
  'Sistem Informasi', 'Fisika', 'Matematika', 'Statistika', 'Kimia', 'Biologi', 'Farmasi',
  'Teknik Geofisika', 'Kehutanan', 'Konservasi Hutan', 'Pendidikan Dokter', 'Peternakan',
  'Akuakultur', 'Sumber Daya Akuatik', 'Kesehatan Masyarakat', 'Gizi'
];
const PROGRAM_LIST_FALLBACK = [
  'Kampus Mengajar Berdampak', 'Magang Berdampak', 'Studi Independen Berdampak', 
  'Pertukaran Mahasiswa Berdampak', 'Bina Desa Berdampak', 'Kewirausahaan Berdampak',
  'Penelitian Berdampak', 'Proyek Kemanusiaan Berdampak'
];
const KEGIATAN_DEFAULT = [
  'Pembekalan', 'Rapat Koordinasi', 'Observasi Lapangan', 'Pengembangan Sistem', 
  'Pelatihan', 'Evaluasi', 'Laporan Mingguan'
];

// --- UTILITIES ---
const generateId = () => Math.random().toString(36).substr(2, 9);

// ---------------------------------------------------------------------
// Menggabungkan data Bagian 1-3 (sumber: Supabase, lihat
// api.getProfilBagian123) ke atas objek profil dari GAS (`base` --
// boleh null/belum lengkap). Dipakai di loadUserData supaya Dashboard,
// LogbookFormView, dsb ikut melihat data terbaru yang disimpan lewat
// tombol "Simpan Bagian Ini" di ProfileSetupView -- BUKAN cuma
// ProfileSetupView sendiri. Field yang TIDAK dikelola Supabase (mis.
// `dokumen`, status review, dsb) dibiarkan apa adanya dari `base`.
//
// Gagal-aman: kalau sesi Supabase tidak ada (password belum/sudah tidak
// tersimpan) atau RPC gagal, kembalikan `base` apa adanya -- dashboard
// tetap tampil pakai data GAS terakhir yang diketahui, tidak pernah
// gagal render gara-gara ini.
// ---------------------------------------------------------------------
async function mergeSupabaseBagian123(base, nim, prefetchedSbPromise = null) {
  const password = session.getPassword();
  if (!password || !nim) return base;
  try {
    const sb = prefetchedSbPromise
      ? await prefetchedSbPromise
      : await api.getProfilBagian123(nim, password);
    if (!sb) return base;
    return {
      ...(base || {}),
      nim: (base && base.nim) || sb.nim || nim,
      nama: sb.nama ?? base?.nama,
      wa: sb.wa ?? base?.wa,
      email: sb.email ?? base?.email,
      prodi: sb.prodi ?? base?.prodi,
      fakultas: sb.fakultas ?? base?.fakultas,
      jenisProgram: sb.jenisProgram ?? base?.jenisProgram,
      namaProgram: sb.namaProgram ?? base?.namaProgram,
      mitra: sb.mitra ?? base?.mitra,
      lokasi: sb.lokasi ?? base?.lokasi,
      tglAwal: sb.tglAwal ?? base?.tglAwal,
      tglAkhir: sb.tglAkhir ?? base?.tglAkhir,
      mataKuliah: (Array.isArray(sb.mataKuliah) && sb.mataKuliah.length > 0) ? sb.mataKuliah : (base?.mataKuliah || []),
      mentorNama: sb.mentorNama ?? base?.mentorNama,
      mentorJabatan: sb.mentorJabatan ?? base?.mentorJabatan,
      mentorWa: sb.mentorWa ?? base?.mentorWa,
      mentorEmail: sb.mentorEmail ?? base?.mentorEmail,
      dplNama: sb.dplNama ?? base?.dplNama,
      dplNuptk: sb.dplNuptk ?? base?.dplNuptk,
      dplWa: sb.dplWa ?? base?.dplWa,
      dplEmail: sb.dplEmail ?? base?.dplEmail,
    };
  } catch (err) {
    return base;
  }
}
const getWitaDateString = () => {
  const d = new Date();
  const witaTime = new Date(d.getTime() + (8 * 60 * 60 * 1000));
  const year = witaTime.getUTCFullYear();
  const month = String(witaTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(witaTime.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const parseSafeDate = (dateString) => {
  if (!dateString) return new Date();

  const strDate = String(dateString);

  // Kalau ini string ISO dengan informasi timezone (ada 'T' dan/atau 'Z'),
  // geser dulu ke WITA (UTC+8) SEBELUM memotong bagian tanggalnya.
  // Spreadsheet/GAS sering mengirim Date sebagai ISO UTC, misal
  // "2026-06-22T16:00:00.000Z" yang sebenarnya = 23 Juni 2026 00:00 WITA.
  // Tanpa pergeseran ini, split('T')[0] akan mengambil tanggal UTC (22),
  // bukan tanggal WITA yang dimaksud (23) -> bug "mundur 1 hari".
  if (strDate.includes('T') && (strDate.includes('Z') || /[+-]\d{2}:?\d{2}$/.test(strDate))) {
    const utcDate = new Date(strDate);
    if (!isNaN(utcDate.getTime())) {
      const witaTime = new Date(utcDate.getTime() + (8 * 60 * 60 * 1000));
      return new Date(
        witaTime.getUTCFullYear(),
        witaTime.getUTCMonth(),
        witaTime.getUTCDate()
      );
    }
  }

  // 2. Bersihkan embel-embel jam/timezone untuk kasus string biasa
  // (misal: "2026-06-23 00:00:00" tanpa Z, atau sudah berupa date-only)
  const justDate = strDate.split('T')[0].split(' ')[0];

  // 3. Jika formatnya YYYY-MM-DD
  if (justDate.includes('-')) {
    const [y, m, d] = justDate.split('-');
    return new Date(y, m - 1, parseInt(d, 10));
  }

  // 4. Jika format dari Spreadsheet berubah jadi DD/MM/YYYY
  if (justDate.includes('/')) {
    const parts = justDate.split('/');
    if (parts.length === 3) {
      return new Date(parts[2], parts[1] - 1, parts[0]);
    }
  }

  // 5. Fallback terakhir menggunakan bawaan JavaScript
  const fallbackDate = new Date(strDate);
  return isNaN(fallbackDate.getTime()) ? new Date() : fallbackDate;
};
const formatDateForInput = (rawDate) => {
  if (!rawDate) return ''; // Biarkan kosong jika data memang belum ada
  
  // Gunakan fungsi parseSafeDate milik Anda yang sudah ada
  const d = parseSafeDate(rawDate);
  
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  
  return `${y}-${m}-${day}`;
};
// Format tampilan tanggal ala Indonesia, contoh: "30 Juni 2026"
const formatDateIndo = (rawDate) => {
  if (!rawDate) return '-';
  const d = parseSafeDate(rawDate);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
};

// Versi pendek untuk kartu/list yang sempit, contoh: "30 Jun 2026"
const formatDateIndoShort = (rawDate) => {
  if (!rawDate) return '-';
  const d = parseSafeDate(rawDate);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};
// Drive seringkali memblokir tag <img> langsung (CORS/X-Frame-Options).
// Konversi ke endpoint lh3.googleusercontent.com yang lebih permisif untuk
// preview gambar. Data URL (base64, belum diupload) dibiarkan apa adanya.
const getSafeImageUrl = (url) => {
  if (!url) return '';
  if (String(url).startsWith('data:')) return url;

  const driveRegex = /[-\w]{25,}/;
  const match = String(url).match(driveRegex);

  if (match && String(url).includes('drive.google')) {
    return `https://lh3.googleusercontent.com/d/${match[0]}`;
  }

  return url;
};

// Ekstrak Drive fileId dari APA PUN bentuknya -- baik itu string ID
// mentah (kalau kolom Supabase memang cuma nyimpan ID), maupun URL
// lengkap getUrl() dari GAS (https://drive.google.com/file/d/<id>/view?...).
// Regex sama persis dengan yang dipakai getSafeImageUrl untuk foto logbook,
// supaya konsisten satu pola di seluruh app.
const extractDriveFileId = (value) => {
  if (!value) return '';
  const match = String(value).match(/[-\w]{25,}/);
  return match ? match[0] : '';
};

// Selalu bangun ulang jadi link /preview -- viewer Drive versi minimal
// (tanpa tombol share/edit/komentar), yang juga dipakai Drive untuk
// iframe embed. TIDAK ADA panggilan fetch/API sama sekali di sini --
// murni string di sisi client, baik value-nya cuma ID atau URL penuh,
// jadi tidak membebani kuota Supabase/GAS sama sekali.
const getDrivePreviewUrl = (value) => {
  const id = extractDriveFileId(value);
  return id ? `https://drive.google.com/file/d/${id}/preview` : value;
};

// Helper warna badge status logbook/laporan, dipakai di DashboardView,
// LogbookTableView, dan ReviewerView supaya konsisten di satu tempat.
const getStatusBadgeClass = (status) => {
  if (status === 'Disetujui')               return 'bg-emerald-100 text-emerald-700';
  if (status === 'Draf')                    return 'bg-slate-200 dark:bg-slate-600 text-slate-700 dark:text-slate-200';
  if (status === 'Revisi Mentor')           return 'bg-rose-100 text-rose-700';
  if (status === 'Revisi DPL')              return 'bg-orange-100 text-orange-700';
  if (status === 'Menunggu Persetujuan Mentor') return 'bg-amber-100 text-amber-700';
  if (status === 'Menunggu Persetujuan DPL')    return 'bg-indigo-100 text-indigo-700';
  return 'bg-slate-100 text-slate-500';
};

// Validasi REALTIME nomor WA: setiap ketikan langsung disaring supaya
// HANYA berisi angka dan SELALU diawali "628" (format internasional
// nomor Indonesia yang dipakai WhatsApp) -- mengantisipasi salah ketik
// format (mis. pakai "0812...", ada spasi/strip, atau huruf tidak
// sengaja ikut terketik). Kalau hasil pengeditan sampai menghapus/
// mengubah prefix "628", input dikembalikan ke "628" saja -- simpel dan
// predictable. Dipakai bersama di form Daftar (LoginView) DAN Setup
// Profil (ProfileSetupView, field WA mahasiswa/Mentor/DPL) supaya
// perilakunya konsisten di seluruh aplikasi.
const sanitizeWaNumber = (raw) => {
  const digitsOnly = raw.replace(/\D/g, ''); // buang semua selain angka
  if (!digitsOnly.startsWith('628')) return '628';
  return digitsOnly.slice(0, 15); // batas wajar panjang nomor WA Indonesia
};

// Validasi REALTIME format email -- dipakai untuk menampilkan pesan
// error langsung di bawah field begitu mahasiswa selesai mengetik
// sesuatu yang tidak berbentuk email (mis. lupa "@" atau domain), tanpa
// harus menunggu submit. String kosong dianggap "valid" di sini karena
// wajib-tidaknya field itu sendiri sudah ditangani terpisah oleh
// validateStep1/validateStep3 -- fungsi ini murni mengecek FORMAT.
const isValidEmailFormat = (email) => {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
};

// --- COMPONENTS ---

const urlBase64ToUint8Array = (base64String) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

// 1. Reusable UI Components
// Semua alert/toast (sukses maupun error) SEKARANG konsisten tampil DI
// TENGAH layar (fixed inset-0, flex items-center justify-center) --
// baik di mobile maupun desktop -- supaya pesan tidak pernah terlewat
// dan selalu mudah dilihat di area jangkauan jempol pada layar HP.
// Sebelumnya toast sukses muncul di pojok atas (mudah tertutup notch/
// status bar di sebagian HP) sementara hanya toast error yang di tengah;
// sekarang keduanya memakai wrapper & posisi yang sama, hanya beda ikon.
const Toast = ({ message, type = 'success', onClose }) => {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, type === 'warning' ? 8500 : 3000);
    return () => clearTimeout(timer);
  }, [message, type, onClose]);

  if (!message) return null;

  const isError = type === 'error';
  const isWarning = type === 'warning';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-6 pointer-events-none">
      <div className="bg-slate-900 text-white px-5 py-4 rounded-2xl shadow-2xl text-sm font-medium flex items-center gap-3 border border-slate-700/50 backdrop-blur-md w-11/12 max-w-sm animate-in zoom-in-95 fade-in duration-200">
        {isWarning ? <AlertCircle className="w-6 h-6 text-amber-300 shrink-0" /> : isError ? <AlertCircle className="w-6 h-6 text-rose-400 shrink-0" /> : <CheckCircle className="w-6 h-6 text-emerald-400 shrink-0" />}
        <span className="leading-tight">{message}</span>
      </div>
    </div>
  );
};

// Spinner full-page, dipakai saat fetch data utama (profil/logbook/laporan)
// sedang berlangsung sehingga halaman belum bisa dirender.
const PageLoader = ({ label = 'Memuat data...' }) => (
  <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 h-full">
    <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
    <p className="mt-4 text-slate-500 dark:text-slate-400 font-bold text-sm tracking-widest uppercase text-center px-8">{label}</p>
  </div>
);

// Spinner kecil untuk dipasang di dalam button saat proses submit berjalan,
// supaya tombol tidak terlihat freeze/diam saat menunggu respon server.
const ButtonSpinner = ({ className = '' }) => (
  <Loader2 className={`w-5 h-5 animate-spin ${className}`} />
);

// Tombol toggle light/dark mode, dipasang di pojok beberapa halaman
// (Login, header Dashboard). Ikon berganti sesuai mode AKTIF saat ini
// (matahari = sedang gelap, tekan untuk terang; bulan = sedang terang,
// tekan untuk gelap) -- ikon menunjukkan tujuan tekan, bukan status saat ini.
const ThemeToggle = ({ mode, onToggle, className = '' }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={mode === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
    className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors ${className}`}
  >
    {mode === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
  </button>
);

// showPasswordToggle: kalau true DAN type="password", tampilkan tombol
// mata di kanan input untuk toggle lihat/sembunyikan sandi. State lokal
// per-Input (bukan diangkat ke parent) supaya tiap field password
// (mis. Kata Sandi & Konfirmasi Kata Sandi) punya toggle sendiri-sendiri
// dan tidak saling memengaruhi.
const Input = ({ label, type = "text", error, disabled, icon: Icon, showPasswordToggle, ...props }) => {
  const [isRevealed, setIsRevealed] = useState(false);
  const isPasswordField = type === "password";
  const effectiveType = isPasswordField && showPasswordToggle && isRevealed ? "text" : type;

  return (
    <div className="mb-4 relative">
      <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-1.5 ml-1">{label}</label>
      <div className="relative">
        {Icon && <Icon className="absolute left-4 top-3.5 w-5 h-5 text-slate-400 dark:text-slate-500" />}
        <input 
          type={effectiveType} 
          disabled={disabled}
          className={`w-full p-3.5 ${Icon ? 'pl-11' : 'pl-4'} ${isPasswordField && showPasswordToggle ? 'pr-11' : 'pr-4'} bg-slate-50 dark:bg-slate-900 border rounded-2xl text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 transition-all duration-200 outline-none
          ${error ? 'border-rose-400 focus:ring-rose-500 bg-rose-50' : 'border-slate-200 dark:border-slate-600'} 
          ${disabled ? 'bg-slate-100 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-80 shadow-inner' : 'shadow-sm hover:border-slate-300'}`}
          {...props} 
        />
        {isPasswordField && showPasswordToggle && (
          <button
            type="button"
            onClick={() => setIsRevealed(v => !v)}
            disabled={disabled}
            tabIndex={-1}
            aria-label={isRevealed ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
            className="absolute right-3.5 top-3.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isRevealed ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        )}
      </div>
      {error && <p className="text-rose-500 text-xs mt-1.5 ml-1 font-medium flex items-center gap-1"><AlertCircle className="w-3 h-3"/> {error}</p>}
    </div>
  );
};

const SearchableSelect = ({ label, options, value, onChange, placeholder, onAddCustom, clearOnSelect, onSearchChange, isSearching, emptyText }) => {
  // 1. Berikan fallback string kosong saat inisialisasi awal
  const [searchTerm, setSearchTerm] = useState(value || '');
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    // 2. Pastikan value tidak null saat di-set ke state
    const safeValue = value || '';
    if (value !== undefined && safeValue !== searchTerm && !isOpen) {
      setSearchTerm(safeValue);
    }
  }, [value, searchTerm, isOpen]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // 3. Pastikan searchTerm aman (selalu string) sebelum difilter
  const safeSearchTerm = searchTerm || '';
  const filteredOptions = options.filter(opt => opt && opt.toLowerCase().includes(safeSearchTerm.toLowerCase()));
  const isExactMatch = options.some(opt => opt && opt.toLowerCase() === safeSearchTerm.toLowerCase());

  const handleSelect = (opt) => {
    onChange(opt);
    if (clearOnSelect) {
      setSearchTerm('');
    } else {
      setSearchTerm(opt || '');
    }
    setIsOpen(false);
  };

  const handleAddCustom = () => {
    if (safeSearchTerm.trim() && onAddCustom) {
      onAddCustom(safeSearchTerm.trim());
      onChange(safeSearchTerm.trim());
      if (clearOnSelect) setSearchTerm('');
      setIsOpen(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault(); 
      if (safeSearchTerm.trim() && !isExactMatch && onAddCustom) {
        handleAddCustom();
      } else if (filteredOptions.length > 0) {
        handleSelect(filteredOptions[0]);
      }
    }
  };

  return (
    <div className="mb-4 relative" ref={wrapperRef}>
      <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-1.5 ml-1">{label}</label>
      <div className="relative">
        <input
          type="text"
          className="w-full p-3.5 pl-4 pr-10 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-2xl shadow-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 transition-all outline-none"
          placeholder={placeholder}
          value={searchTerm || ''} // 4. Mencegah error React Warning "value should not be null"
          onChange={(e) => {
            setSearchTerm(e.target.value);
            if (onSearchChange) onSearchChange(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            if (onSearchChange) onSearchChange(searchTerm || '');
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        <Search className="absolute right-4 top-3.5 text-slate-400 dark:text-slate-500 w-5 h-5 pointer-events-none" />
      </div>
      {isOpen && (
        <div className="absolute z-20 w-full mt-2 bg-white/95 dark:bg-slate-800/95 backdrop-blur-xl border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl dark:shadow-slate-900/50 max-h-56 overflow-y-auto ring-1 ring-slate-900/5 dark:ring-white/5">
          {isSearching ? (
            <div className="px-4 py-3 text-sm text-slate-400 dark:text-slate-500 text-center italic">Mencari...</div>
          ) : filteredOptions.length > 0 ? (
            filteredOptions.map((opt, i) => (
              <div 
                key={i} 
                className="px-4 py-3 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors border-b border-slate-50 dark:border-slate-700/50 last:border-0"
                onClick={() => handleSelect(opt)}
              >
                {opt}
              </div>
            ))
          ) : (
            <div className="px-4 py-3 text-sm text-slate-400 dark:text-slate-500 text-center italic">{emptyText || 'Tidak ada di referensi.'}</div>
          )}
          
          {safeSearchTerm.trim() && !isExactMatch && onAddCustom && (
            <button 
              type="button"
              className="w-full p-3 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors flex justify-center items-center gap-2 border-t border-indigo-100 dark:border-indigo-800/50"
              onClick={handleAddCustom}
            >
              <Plus className="w-4 h-4"/> Input "{safeSearchTerm}" (Enter)
            </button>
          )}
        </div>
      )}
    </div>
  );
};
// 2. Auth View
const LoginView = ({ onLogin, themeMode, onToggleTheme }) => {
  const loginRootRef = useRef(null);
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  useStudentGsap(loginRootRef, []);

  // --- State form Login ---
  const [nim, setNim] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // --- State form Register ---
  const [regNim, setRegNim] = useState('');
  const [regNama, setRegNama] = useState('');
  const [regWa, setRegWa] = useState('628');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regError, setRegError] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  // --- State form Lupa Sandi ---
  const [forgotNim, setForgotNim] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);

  // Warm-up GAS begitu LoginView pertama tampil -- mahasiswa biasanya
  // perlu beberapa detik untuk mengetik NIM & password, waktu itu cukup
  // untuk "memanaskan" instance GAS di belakang sebelum tombol Mulai
  // Sesi ditekan. Lihat catatan lengkap di pingServer (api.js).
  useEffect(() => {
    pingServer();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!nim || !password) {
      setError('NIM dan Kata Sandi wajib diisi!');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      const result = await api.login(nim.trim(), password);
      // result: { nim, nama }
      onLogin(result.nim, result.nama, password);
    } catch (err) {
      setError(err.message || 'NIM atau kata sandi salah.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (!forgotNim.trim()) {
      setForgotError('NIM wajib diisi.');
      return;
    }
    setForgotError('');
    setForgotSuccess('');
    setIsSendingReset(true);
    try {
      const result = await api.requestPasswordReset(forgotNim.trim());
      setForgotSuccess(result.message || 'Link reset sudah dikirim ke WhatsApp terdaftar Anda.');
    } catch (err) {
      setForgotError(err.message || 'Gagal mengirim link reset.');
    } finally {
      setIsSendingReset(false);
    }
  };

  // Validasi realtime nomor WA (hanya angka, wajib diawali "628") dan
  // format email memakai helper level-modul sanitizeWaNumber &
  // isValidEmailFormat di atas, supaya konsisten dengan ProfileSetupView.

  const validateRegister = () => {
    if (!regNim.trim() || !regNama.trim() || !regPassword) {
      return 'NIM, Nama, dan Kata Sandi wajib diisi.';
    }
    if (regPassword.length < 6) {
      return 'Kata sandi minimal 6 karakter.';
    }
    if (regPassword !== regPasswordConfirm) {
      return 'Konfirmasi kata sandi tidak cocok.';
    }
    if (regWa && !String(regWa).startsWith('628')) {
      return 'Nomor WhatsApp wajib diawali 628.';
    }
    return '';
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateRegister();
    if (validationError) {
      setRegError(validationError);
      return;
    }

    setRegError('');
    setIsRegistering(true);
    try {
      const result = await api.register({
        nim: regNim.trim(),
        nama: regNama.trim(),
        password: regPassword,
        wa: regWa,
      });
      // Register sukses -> langsung login otomatis & lanjut ke Setup Profil.
      onLogin(result.nim, result.nama, regPassword);
    } catch (err) {
      setRegError(err.message || 'Gagal membuat akun. Coba lagi.');
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div ref={loginRootRef} className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 relative overflow-hidden">
    <div className="absolute top-0 left-0 w-full h-[450px] bg-gradient-to-br from-indigo-600 via-blue-600 to-indigo-800 dark:from-slate-800 dark:via-indigo-950 dark:to-slate-900 rounded-b-[3rem] shadow-lg dark:shadow-indigo-900/20 transform -skew-y-6 -translate-y-24"></div>

      <ThemeToggle 
        mode={themeMode} 
        onToggle={onToggleTheme} 
        className="absolute top-6 right-6 z-20 bg-white/15 text-white hover:bg-white/25 backdrop-blur-md border border-white/20"
      />
      
      <div className="flex-1 flex flex-col items-center justify-center p-8 relative z-10 overflow-y-auto">
        <div className="gsap-mhs-hero w-24 h-24 bg-white/90 backdrop-blur-xl rounded-3xl flex items-center justify-center mb-6 shadow-2xl border border-white/30 ring-4 ring-white/10 p-2 overflow-hidden shrink-0">
          <img 
            src="/untad.png" 
            alt="Logo UNTAD" 
            className="w-full h-full object-contain"
            onError={(e) => {
              e.target.onerror = null; 
              e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%234f46e5' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z'%3E%3C/path%3E%3Cpath d='M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'%3E%3C/path%3E%3C/svg%3E";
            }}
          />
        </div>
        
        <div className="gsap-mhs-hero text-center mb-8 shrink-0">
          <h1 className="text-4xl font-black text-white tracking-tight mb-2 drop-shadow-md">SIDAMPAK</h1>
          <p className="text-indigo-100 font-medium text-sm leading-relaxed px-2">
            Sistem Informasi Dokumentasi Aktivitas Kampus Berdampak<br/>
            <span className="font-bold text-white">Universitas Tadulako</span>
          </p>
        </div>
        
        <div className="gsap-mhs-summary w-full bg-white dark:bg-slate-800 rounded-[2rem] shadow-2xl shadow-indigo-900/10 p-8 border border-slate-100 dark:border-slate-700">

          {/* TOGGLE LOGIN / REGISTER -- disembunyikan saat mode Lupa Sandi */}
          {mode !== 'forgot' && (
          <div className="bg-slate-100 dark:bg-slate-700 rounded-2xl p-1 flex gap-1 mb-6">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 py-2.5 text-sm font-bold rounded-xl transition-all ${mode === 'login' ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-200 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex-1 py-2.5 text-sm font-bold rounded-xl transition-all ${mode === 'register' ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-200 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
            >
              Daftar
            </button>
          </div>
          )}

          {mode === 'login' ? (
            <div className="animate-in fade-in slide-in-from-left-2 duration-300">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-6 text-center">Masuk ke Akun Anda</h2>
              <form onSubmit={handleSubmit} className="w-full space-y-5">
                <Input 
                  label="Nomor Induk Mahasiswa (NIM)" 
                  placeholder="Contoh: G20118043" 
                  value={nim} 
                  onChange={(e) => setNim(e.target.value.toUpperCase())} 
                  error={error.includes('NIM') ? " " : ""}
                  icon={User}
                  disabled={isSubmitting}
                />
                <Input 
                  label="Kata Sandi" 
                  type="password" 
                  placeholder="Masukkan password..." 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  error={error}
                  icon={Lock}
                  disabled={isSubmitting}
                  showPasswordToggle
                />
                <div className="text-right -mt-2">
                  <button
                    type="button"
                    onClick={() => { setMode('forgot'); setForgotError(''); setForgotSuccess(''); }}
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:text-indigo-700 dark:hover:text-indigo-200 transition-colors"
                  >
                    Lupa Sandi?
                  </button>
                </div>
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 dark:from-indigo-800 dark:to-blue-800 text-white font-bold p-4 rounded-2xl mt-4 hover:shadow-lg hover:shadow-indigo-500/30 dark:hover:shadow-indigo-500/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {isSubmitting ? <><ButtonSpinner /> Memeriksa...</> : 'Mulai Sesi'}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-700 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Belum punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className="text-emerald-600 font-bold hover:text-emerald-700 transition-colors"
                  >
                    Daftar Sekarang
                  </button>
                </p>
              </div>
            </div>
          ) : mode === 'forgot' ? (
            <div className="animate-in fade-in slide-in-from-left-2 duration-300">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2 text-center">Lupa Kata Sandi</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center mb-6 leading-relaxed">
                Masukkan NIM Anda. Link untuk mengatur kata sandi baru akan dikirim ke nomor WhatsApp yang terdaftar (berlaku 15 menit).
              </p>

              {forgotSuccess ? (
                <div className="text-center space-y-5">
                  <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-500/20 rounded-2xl flex items-center justify-center mx-auto">
                    <FaWhatsapp className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed">{forgotSuccess}</p>
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setForgotSuccess(''); setForgotNim(''); }}
                    className="w-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold p-4 rounded-2xl hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
                  >
                    Kembali ke Login
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotSubmit} className="w-full space-y-5">
                  <Input
                    label="Nomor Induk Mahasiswa (NIM)"
                    placeholder="Contoh: G20118043"
                    value={forgotNim}
                    onChange={(e) => setForgotNim(e.target.value.toUpperCase())}
                    error={forgotError}
                    icon={User}
                    disabled={isSendingReset}
                  />
                  <button
                    type="submit"
                    disabled={isSendingReset}
                    className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 dark:from-indigo-800 dark:to-blue-800 text-white font-bold p-4 rounded-2xl mt-4 hover:shadow-lg hover:shadow-indigo-500/30 dark:hover:shadow-indigo-500/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70"
                  >
                    {isSendingReset ? <><ButtonSpinner /> Mengirim...</> : 'Kirim Link Reset ke WhatsApp/Email'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setForgotError(''); }}
                    disabled={isSendingReset}
                    className="w-full text-center text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors py-1"
                  >
                    Kembali ke Login
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="animate-in fade-in slide-in-from-right-2 duration-300">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2 text-center">Buat Akun Baru</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center mb-6 leading-relaxed">
                Pendaftaran untuk mahasiswa peserta Program Kampus Berdampak. Anda bisa melengkapi data profil lainnya setelah akun dibuat.
              </p>
              <form onSubmit={handleRegisterSubmit} className="w-full space-y-5">
                <Input 
                  label="Nomor Induk Mahasiswa (NIM)" 
                  placeholder="Contoh: G20118043" 
                  value={regNim} 
                  onChange={(e) => setRegNim(e.target.value.toUpperCase())} 
                  error={regError.includes('NIM') ? " " : ""}
                  icon={User}
                  disabled={isRegistering}
                />
                <Input 
                  label="Nama Lengkap" 
                  placeholder="Sesuai data SIGA-8" 
                  value={regNama} 
                  onChange={(e) => setRegNama(e.target.value)} 
                  error={regError.includes('Nama') ? " " : ""}
                  icon={User}
                  disabled={isRegistering}
                />
                <Input 
                  label="No WhatsApp" 
                  type="tel"
                  inputMode="numeric"
                  placeholder="628..." 
                  value={regWa} 
                  onChange={(e) => setRegWa(sanitizeWaNumber(e.target.value))} 
                  error={regError.includes('WhatsApp') ? " " : ""}
                  icon={FaWhatsapp}
                  disabled={isRegistering}
                />
                <Input 
                  label="Kata Sandi" 
                  type="password" 
                  placeholder="Minimal 6 karakter" 
                  value={regPassword} 
                  onChange={(e) => setRegPassword(e.target.value)} 
                  error={regError.includes('Kata sandi') && !regError.includes('cocok') ? " " : ""}
                  icon={Lock}
                  disabled={isRegistering}
                  showPasswordToggle
                />
                <Input 
                  label="Konfirmasi Kata Sandi" 
                  type="password" 
                  placeholder="Ulangi kata sandi..." 
                  value={regPasswordConfirm} 
                  onChange={(e) => setRegPasswordConfirm(e.target.value)} 
                  error={regError.includes('cocok') ? regError : ""}
                  icon={Lock}
                  disabled={isRegistering}
                  showPasswordToggle
                />
                {regError && !regError.includes('cocok') && (
                  <p className="text-rose-500 text-xs -mt-2 font-medium flex items-center gap-1"><AlertCircle className="w-3 h-3"/> {regError}</p>
                )}
                <button 
                  type="submit" 
                  disabled={isRegistering}
                  className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-bold p-4 rounded-2xl mt-4 hover:shadow-lg hover:shadow-emerald-500/30 transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {isRegistering ? <><ButtonSpinner /> Membuat akun...</> : 'Daftar & Lanjutkan'}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-700 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Sudah punya akun?{' '}
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="text-indigo-600 dark:text-indigo-200 font-bold hover:text-indigo-700 transition-colors"
                  >
                    Masuk di sini
                  </button>
                </p>
              </div>
            </div>
          )}
        </div>
        
        <div className="mt-8 text-center shrink-0">
          <p className="text-[10px] text-slate-400 dark:text-slate-500 font-extrabold tracking-widest uppercase">
            © PMM UNTAD 2026
          </p>
        </div>
      </div>
    </div>
  );
};

// 2b. Reset Password View (dibuka lewat link dari WhatsApp: ?resetToken=...)
const ResetPasswordView = ({ token, onDone }) => {
  const resetRootRef = useRef(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  useStudentGsap(resetRootRef, [success]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      await api.resetPassword(token, newPassword);
      setSuccess(true);
    } catch (err) {
      // Termasuk kasus link kadaluarsa (15 menit) / sudah pernah dipakai --
      // lihat handleResetPassword_ di Api.gs untuk pesan persisnya.
      setError(err.message || 'Gagal mengatur kata sandi baru. Link mungkin sudah kadaluarsa.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div ref={resetRootRef} className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-[450px] bg-gradient-to-br from-indigo-600 via-blue-600 to-indigo-800 dark:from-slate-800 dark:via-indigo-950 dark:to-slate-900 rounded-b-[3rem] shadow-lg dark:shadow-indigo-900/20 transform -skew-y-6 -translate-y-24"></div>

      <div className="flex-1 flex flex-col items-center justify-center p-8 relative z-10 overflow-y-auto">
        <div className="gsap-mhs-hero w-20 h-20 bg-white/90 backdrop-blur-xl rounded-3xl flex items-center justify-center mb-6 shadow-2xl border border-white/30 ring-4 ring-white/10 shrink-0">
          <Lock className="w-9 h-9 text-indigo-600" />
        </div>

        <div className="gsap-mhs-hero text-center mb-8 shrink-0">
          <h1 className="text-2xl font-black text-white tracking-tight mb-2 drop-shadow-md">Atur Kata Sandi Baru</h1>
          <p className="text-indigo-100 font-medium text-sm leading-relaxed px-2">SIDAMPAK -- Universitas Tadulako</p>
        </div>

        <div className="gsap-mhs-summary w-full max-w-sm bg-white dark:bg-slate-800 rounded-[2rem] shadow-2xl shadow-indigo-900/10 p-8 border border-slate-100 dark:border-slate-700">
          {success ? (
            <div className="text-center space-y-5">
              <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-500/20 rounded-2xl flex items-center justify-center mx-auto">
                <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                Kata sandi berhasil diubah. Silakan masuk dengan kata sandi baru Anda.
              </p>
              <button
                type="button"
                onClick={onDone}
                className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 dark:from-indigo-800 dark:to-blue-800 text-white font-bold p-4 rounded-2xl hover:shadow-lg hover:shadow-indigo-500/30 transition-all active:scale-[0.98]"
              >
                Ke Halaman Login
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="w-full space-y-5">
              <Input
                label="Kata Sandi Baru"
                type="password"
                placeholder="Minimal 6 karakter"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                error={error.includes('minimal') ? " " : ""}
                icon={Lock}
                disabled={isSubmitting}
              />
              <Input
                label="Konfirmasi Kata Sandi Baru"
                type="password"
                placeholder="Ulangi kata sandi baru"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={error}
                icon={Lock}
                disabled={isSubmitting}
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 dark:from-indigo-800 dark:to-blue-800 text-white font-bold p-4 rounded-2xl mt-4 hover:shadow-lg hover:shadow-indigo-500/30 dark:hover:shadow-indigo-500/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {isSubmitting ? <><ButtonSpinner /> Menyimpan...</> : 'Simpan Kata Sandi Baru'}
              </button>
              <button
                type="button"
                onClick={onDone}
                disabled={isSubmitting}
                className="w-full text-center text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors py-1"
              >
                Batal, kembali ke Login
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

const isMentorPlaceholder = (v) =>
  /^(-+|--|tidak\s*ada|tdk\s*ada|belum\s*ada|ga\s*ada|gak\s*ada|nggak\s*ada|none|null|n\/a|na|kosong|0+)$/i.test(String(v || '').trim());

// 3. Profile Setup View
const ProfileSetupView = ({ userProfile, currentNim, masterData, programSuggestions, logbooks = [], laporanAkhir = null, onSave, onBagianSaved, onDocUploaded, onSessionExpired, onBack, showToast }) => {
  const setupRootRef = useRef(null);
  const [step, setStep] = useState(1);
  useStudentGsap(setupRootRef, [step]);
  const [noMentor, setNoMentor] = useState(() =>
    !userProfile?.mentorNama && !userProfile?.mentorJabatan && !userProfile?.mentorWa && !userProfile?.mentorEmail
  );
  const [isSaving, setIsSaving] = useState(false); // khusus tombol "Simpan Berkas" (Bagian 4, lewat Apps Script)
  const [isReminding, setIsReminding] = useState(false);
  const [logbookFilter, setLogbookFilter] = useState('semua');
  const [dismissedInfo, setDismissedInfo] = useState(() => {
    try {
      const saved = localStorage.getItem('sidampak_dismissed_info');
      if (saved) return { step3Reminder: false, step3DplHelp: false, step4Docs: false, ...JSON.parse(saved) };
    } catch { /* ignore */ }
    return { step3Reminder: false, step3DplHelp: false, step4Docs: false };
  });
  const dismissBanner = (key) => {
    setDismissedInfo(prev => {
      const next = { ...prev, [key]: true };
      try { localStorage.setItem('sidampak_dismissed_info', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const [dirtySteps, setDirtySteps] = useState({ 1: false, 2: false, 3: false });
  // isSavingStep: loading terpisah per bagian (1/2/3) -- masing-masing
  // punya tombol "Simpan Bagian Ini" sendiri yang langsung ke Supabase,
  // TIDAK saling mengunci tombol bagian lain.
  const [isSavingStep, setIsSavingStep] = useState({ 1: false, 2: false, 3: false });

  const fakultasOptions = masterData?.fakultas?.length ? masterData.fakultas : FAKULTAS_LIST_FALLBACK;
  const prodiOptions = masterData?.prodi?.length ? masterData.prodi.map(p => p.nama) : PRODI_LIST_FALLBACK;
  const programOptions = masterData?.jenisProgram?.length ? masterData.jenisProgram : PROGRAM_LIST_FALLBACK;
  // Pencarian dosen dilakukan server-side (api.searchDosen) saat user mengetik
  // minimal 2 huruf agar tidak menarik ribuan baris tabel datadosen sekaligus.
  const [dosenQuery, setDosenQuery] = useState('');
  const [dosenList, setDosenList] = useState([]);
  const [isSearchingDosen, setIsSearchingDosen] = useState(false);
  const dosenCacheRef = useRef({});

  useEffect(() => {
    const term = (dosenQuery || '').trim();
    if (term.length < 2) {
      setDosenList([]);
      setIsSearchingDosen(false);
      return;
    }
    let cancelled = false;
    setIsSearchingDosen(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await api.searchDosen(term, { limit: 20 });
        if (cancelled) return;
        rows.forEach((d) => {
          if (d.nama) dosenCacheRef.current[d.nama] = d;
        });
        setDosenList(rows);
      } catch {
        if (!cancelled) setDosenList([]);
      } finally {
        if (!cancelled) setIsSearchingDosen(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dosenQuery]);

  const dosenOptions = (dosenList || [])
    .map(d => d.nama)
    .filter(Boolean); // buang null/undefined/''

  // Saran datalist Nama Program & Nama Mitra (lihat ProgramSuggestions di
  // api.js). Tidak ada fallback hardcode di sini -- belum ada data hanya
  // berarti belum ada saran yang muncul, field tetap berfungsi normal
  // sebagai input teks bebas (datalist HTML bersifat opsional, tidak
  // memvalidasi/membatasi nilai yang diketik).
  const namaProgramSuggestions = programSuggestions?.namaProgram || [];
  const mitraSuggestions = programSuggestions?.mitra || [];
  
  // PERBAIKAN: Memastikan object 'dokumen' selalu ada (Backward Compatibility)
  const [formData, setFormData] = useState(() => {
    const defaultDokumen = { kerjasama: '', rps: '', krs: '', suratTugas: '', skDpl: '' };
    if (userProfile) {
      return { 
        ...userProfile, 
        dokumen: userProfile.dokumen || defaultDokumen,
        // tambahkan fallback untuk field yang bisa null dari server:
        dplNuptk: userProfile.dplNuptk || '',
        dplNama: userProfile.dplNama || '',
        lokasi: userProfile.lokasi || '',
      };
    }
    return {
      nim: currentNim || '', nama: '', wa: '628', email: '', prodi: '', fakultas: '', jenisProgram: '', 
      namaProgram: '', mitra: '', lokasi: '', tglAwal: '', tglAkhir: '',
      mataKuliah: [], 
      mentorNama: '', mentorJabatan: '', mentorWa: '628', mentorEmail: '',
      dplNama: '', dplNuptk: '', dplJabatan: '', dplWa: '628', dplEmail: '',
      dokumen: defaultDokumen 
    };
  });

  // Status upload per dokumen (Bagian 4) -- 'idle' | 'uploading' | 'done' | 'error'.
  // Setiap dokumen sekarang diupload SATU-SATU begitu dipilih (lihat
  // handleDocUpload di bawah), BUKAN lagi menunggu tombol "Simpan Berkas"
  // untuk mengunggah semuanya sekaligus dalam satu request raksasa.
  const [docStatus, setDocStatus] = useState({});

  // --- Queue upload dokumen: maks 2 upload berjalan bersamaan supaya
  // tidak membebani eksekusi Apps Script kalau mahasiswa memilih
  // beberapa file dengan cepat berurutan.
  const MAX_CONCURRENT_UPLOADS = 2;
  const uploadQueueRef = useRef([]);
  const activeUploadsRef = useRef(0);

  const runNextInQueue = useCallback(() => {
    if (activeUploadsRef.current >= MAX_CONCURRENT_UPLOADS) return;
    const next = uploadQueueRef.current.shift();
    if (!next) return;
    activeUploadsRef.current += 1;
    next().finally(() => {
      activeUploadsRef.current -= 1;
      runNextInQueue();
    });
  }, []);

  const enqueueUpload = useCallback((task) => {
    uploadQueueRef.current.push(task);
    runNextInQueue();
  }, [runNextInQueue]);
  
  // Bagian 1-3 dimuat ULANG langsung dari Supabase begitu Setup Profil
  // dibuka (Supabase sekarang sumber kebenaran untuk bagian ini, BUKAN
  // lagi Apps Script/`userProfile`) -- menimpa field-field terkait di
  // formData begitu datang. `userProfile` (dari GAS) tetap dipakai untuk
  // nilai AWAL supaya form tidak kosong sekejap saat loading, dan tetap
  // satu-satunya sumber untuk `dokumen` (Bagian 4).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const password = session.getPassword();
      if (!password || !currentNim) {
        // Tidak ada password di sessionStorage (mis. tab baru/reload
        // lama) -- form tetap terisi dari userProfile (GAS) seperti
        // biasa, tapi Bagian 1-3 tidak bisa disimpan sampai login ulang.
        return;
      }
      try {
        const data = await api.getProfilBagian123(currentNim, password);
        if (cancelled || !data) return;
        setFormData(prev => ({
          ...prev,
          nama: data.nama ?? prev.nama,
          wa: data.wa ?? prev.wa,
          email: data.email ?? prev.email,
          prodi: data.prodi ?? prev.prodi,
          fakultas: data.fakultas ?? prev.fakultas,
          jenisProgram: data.jenisProgram ?? prev.jenisProgram,
          namaProgram: data.namaProgram ?? prev.namaProgram,
          mitra: data.mitra ?? prev.mitra,
          lokasi: data.lokasi ?? prev.lokasi,
          tglAwal: data.tglAwal ?? prev.tglAwal,
          tglAkhir: data.tglAkhir ?? prev.tglAkhir,
          mataKuliah: (Array.isArray(data.mataKuliah) && data.mataKuliah.length > 0) ? data.mataKuliah : prev.mataKuliah,
          mentorNama: data.mentorNama ?? prev.mentorNama,
          mentorJabatan: data.mentorJabatan ?? prev.mentorJabatan,
          mentorWa: data.mentorWa ?? prev.mentorWa,
          mentorEmail: data.mentorEmail ?? prev.mentorEmail,
          dplNama: data.dplNama ?? prev.dplNama,
          dplNuptk: data.dplNuptk ?? prev.dplNuptk,
          dplWa: data.dplWa ?? prev.dplWa,
          dplEmail: data.dplEmail ?? prev.dplEmail,
        }));
        const hasLoadedMentor = Boolean(data.mentorNama || data.mentorJabatan || data.mentorWa || data.mentorEmail);
        setNoMentor(!hasLoadedMentor);
      } catch (err) {
        showToast(err.message || 'Gagal memuat Bagian 1-3 dari Supabase.', 'error');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNim]);

  const [newMk, setNewMk] = useState({ kode: '', nama: '', sks: '' });

  // State untuk Modal Peta React-Leaflet
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [mapPinPos, setMapPinPos] = useState(null);
  const [tempLokasi, setTempLokasi] = useState('');

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setDirtySteps(prev => ({ ...prev, [step]: true }));
  };
  // Wrapper khusus field nomor WA (WA mahasiswa, WA Mentor, WA DPL) --
  // menerapkan sanitizeWaNumber (helper level-modul) supaya ketiganya
  // realtime hanya menerima angka dan selalu diawali "628", sama seperti
  // field No WhatsApp di form Daftar.
  const handleWaChange = (field, rawValue) => handleChange(field, sanitizeWaNumber(rawValue));
  const handleEmailChange = (field, rawValue) =>
    handleChange(field, String(rawValue || '').toLowerCase().replace(/\s+/g, ''));
  // Saat nama dosen dipilih dari daftar referensi (tabel Supabase
  // "datadosen"), NUPTK, WA, dan Email OTOMATIS ikut terisi kalau memang
  // ada datanya -- field-fieldnya TETAP input biasa (bukan disabled),
  // jadi mahasiswa bebas mengubahnya lagi sesudahnya kalau memang perlu.
  // Kalau pengguna mengetik nama bebas yang TIDAK ada di dosenByNama
  // (dosen tidak terdaftar di data referensi), NUPTK/WA/Email dikosongkan
  // (WA balik ke default '62') supaya tidak salah pasang dengan data
  // dosen lain yang sebelumnya sempat terisi otomatis.
  const handleSendReminder = async () => {
    if (!currentNim) {
      showToast('NIM tidak ditemukan. Silakan login ulang.', 'error');
      return;
    }
    setIsReminding(true);
    try {
      const result = await api.sendReminder(currentNim);
      showToast(result.message || 'Reminder terkirim.', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal mengirim reminder. Cek koneksi internet Anda.', 'error');
    } finally {
      setIsReminding(false);
    }
  };

  const handleDplNamaChange = (namaTerpilih) => {
    const found = dosenCacheRef.current[namaTerpilih];
    setFormData(prev => ({
      ...prev,
      dplNama: namaTerpilih || '',
      dplNuptk: found?.nuptk || '',
      dplWa: found?.wa || '62',
      dplEmail: found?.email ? String(found.email).trim().toLowerCase() : '',
    }));
    setDirtySteps(prev => ({ ...prev, 3: true }));
  };

  const addMataKuliah = () => {
    if (newMk.kode && newMk.nama && newMk.sks) {
      // Tolak Kode MK duplikat DI SINI juga (bukan cuma di server saat
      // "Simpan Bagian Ini") -- supaya mahasiswa langsung tahu saat itu
      // juga, bukan baru ketahuan setelah sempat masuk ke "Daftar
      // Tersimpan" lalu ditolak RPC save_profil_step2. Perbandingan
      // tanpa peduli besar/kecil huruf & spasi di ujung supaya "IF101"
      // dan "if101 " juga dianggap sama.
      const kodeBaru = newMk.kode.trim().toLowerCase();
      const sudahAda = formData.mataKuliah.some(mk => String(mk.kode || '').trim().toLowerCase() === kodeBaru);
      if (sudahAda) {
        showToast(`Kode MK "${newMk.kode}" sudah ada di daftar.`, 'error');
        return;
      }
      handleChange('mataKuliah', [...formData.mataKuliah, { ...newMk, id: generateId() }]);
      setNewMk({ kode: '', nama: '', sks: '' });
      showToast('Mata kuliah berhasil ditambahkan.');
    }
  };

  const removeMataKuliah = (id) => {
    handleChange('mataKuliah', formData.mataKuliah.filter(mk => mk.id !== id));
  };

  const handleGetLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((pos) => {
        handleChange('lokasi', `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
        showToast('Lokasi GPS berhasil diambil.');
      }, () => {
        showToast('Gagal mengambil lokasi. Izinkan akses GPS browser Anda.', 'error');
      });
    } else {
      showToast('GPS tidak didukung di perangkat ini.', 'error');
    }
  };

  // Upload dokumen: SEKARANG langsung diupload ke Drive begitu dipilih
  // (lewat api.uploadDokumen -> action 'uploadDokumen' di Api.gs), BUKAN
  // lagi disimpan sebagai base64 di state menunggu tombol "Simpan Berkas".
  // Ini menghilangkan bug "dokumen hilang setelah disimpan" (setiap file
  // sekarang jadi transaksi kecil independen, langsung dipersist ke
  // server begitu berhasil upload -- bukan bagian dari satu request
  // raksasa yang bisa gagal total di tengah jalan) DAN membuat "Simpan
  // Berkas" jadi jauh lebih cepat karena tidak lagi membawa payload file.
  const handleDocUpload = (docType, e) => {
    const file = e.target.files[0];
    e.target.value = ''; // supaya bisa pilih ulang file yang sama kalau mau retry
    if (!file) return;

    if (file.type !== 'application/pdf') {
      showToast('Hanya format PDF yang diizinkan', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Ukuran file maksimal 5MB', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const fileData = reader.result; // data URL base64

      setDocStatus(prev => ({ ...prev, [docType]: 'uploading' }));

      enqueueUpload(async () => {
        try {
          const result = await api.uploadDokumen({
            nim: currentNim,
            docType,
            fileName: file.name,
            mimeType: file.type,
            fileData,
          });
          setFormData(prev => ({
            ...prev,
            dokumen: { ...(prev.dokumen || {}), [docType]: result.url },
          }));
          setDocStatus(prev => ({ ...prev, [docType]: 'done' }));
          // Kabari App.jsx supaya `profile` global ikut ter-update
          // SEKARANG JUGA -- sama seperti pola onBagianSaved untuk
          // Bagian 1-3, supaya kalau mahasiswa tutup halaman ini
          // langsung sesudah upload, Dashboard tetap melihat data terbaru.
          onDocUploaded?.({ docType, url: result.url });
          showToast(`${file.name} berhasil diunggah.`);
        } catch (err) {
          setDocStatus(prev => ({ ...prev, [docType]: 'error' }));
          showToast(err.message || `Gagal mengunggah ${file.name}.`, 'error');
        }
      });
    };
    reader.readAsDataURL(file);
  };

  // Helper: tampilkan nama file kalau dokumen berupa link Drive (sudah
  // tersimpan), atau placeholder kalau kosong. Status "sedang diunggah"
  // ditampilkan lewat DocStatusBadge, bukan lagi lewat label ini.
  const getDocLabel = (docType) => {
    const val = formData.dokumen?.[docType];
    if (!val) return 'Pilih File PDF...';
    return 'Dokumen tersimpan (klik untuk ganti)';
  };

  const normWa = (v) => {
    const digits = String(v || '').replace(/\D/g, '');
    return digits.length > 3 ? digits : '';
  };
  const normEmail = (v) => String(v || '').trim().toLowerCase();

  const personalWa = normWa(formData.wa);
  const mentorWaNorm = normWa(formData.mentorWa);
  const dplWaNorm = normWa(formData.dplWa);
  const personalEmail = normEmail(formData.email);
  const mentorEmailNorm = normEmail(formData.mentorEmail);
  const dplEmailNorm = normEmail(formData.dplEmail);

  const studentWaSameAsMentor = Boolean(personalWa && mentorWaNorm && personalWa === mentorWaNorm);
  const studentWaSameAsDpl = Boolean(personalWa && dplWaNorm && personalWa === dplWaNorm);
  const studentEmailSameAsMentor = Boolean(personalEmail && mentorEmailNorm && personalEmail === mentorEmailNorm);
  const studentEmailSameAsDpl = Boolean(personalEmail && dplEmailNorm && personalEmail === dplEmailNorm);

  const hasStep1ContactConflict = studentWaSameAsMentor || studentWaSameAsDpl || studentEmailSameAsMentor || studentEmailSameAsDpl;
  const hasStep3ContactConflict = hasStep1ContactConflict;

  const validateStep1 = () =>
    formData.nama &&
    String(formData.wa || '').startsWith('628') &&
    formData.email &&
    isValidEmailFormat(formData.email) &&
    formData.prodi &&
    formData.fakultas &&
    formData.lokasi &&
    !hasStep1ContactConflict;

  const mentorNamaInvalidPlaceholder = !noMentor && isMentorPlaceholder(formData.mentorNama);
  const mentorJabatanInvalidPlaceholder = !noMentor && isMentorPlaceholder(formData.mentorJabatan);

  const validateStep3 = () =>
    (!formData.dplWa || String(formData.dplWa || '').startsWith('628')) &&
    (!formData.dplNama || !!formData.dplNuptk) &&
    (!formData.mentorEmail || isValidEmailFormat(formData.mentorEmail)) &&
    (!formData.dplEmail || isValidEmailFormat(formData.dplEmail)) &&
    !mentorNamaInvalidPlaceholder &&
    !mentorJabatanInvalidPlaceholder &&
    !hasStep3ContactConflict;

  // --- Simpan per Bagian -- LANGSUNG ke Supabase (Bagian 1, 2, 3), lihat
  // api.saveProfilStep1/2/3 & supabase_profil_rpc.sql. Setiap bagian
  // punya tombol & status loading sendiri-sendiri, tidak perlu menunggu
  // sampai Bagian 4 untuk tersimpan.
  const handleSaveStep1 = async () => {
    if (hasStep1ContactConflict) {
      showToast('Nomor WhatsApp dan Email pribadi tidak boleh sama dengan Mentor atau DPL.', 'error');
      return;
    }
    if (!validateStep1()) {
      showToast('Lengkapi data wajib (Nama, WA, Email, Prodi, & Lokasi)', 'error');
      return;
    }
    const password = session.getPassword();
    if (!password) {
      // Sesi login (password di sessionStorage) sudah hilang -- biasanya
      // karena tab/browser sempat ditutup lalu dibuka lagi (sessionStorage
      // ikut hilang, sementara sesi login 7 hari di localStorage masih
      // berlaku sehingga mahasiswa tetap otomatis masuk ke Dashboard).
      // JANGAN cuma tampilkan toast -- paksa logout & arahkan ke halaman
      // login supaya mahasiswa login ulang dan dapat password baru di
      // sessionStorage, bukan macet di sini tanpa jalan keluar yang jelas.
      showToast('Sesi Anda sudah tidak aktif. Silakan login ulang.', 'error');
      onSessionExpired?.();
      return;
    }
    setIsSavingStep(prev => ({ ...prev, 1: true }));
    try {
      await api.saveProfilStep1(currentNim, password, formData);
      setDirtySteps(prev => ({ ...prev, 1: false }));
      showToast('Bagian 1 (Data Diri & Penugasan) berhasil disimpan.');
      // Kabari App.jsx supaya Dashboard dkk langsung lihat data terbaru
      // ini -- tanpa ini, Dashboard tetap pakai data lama sampai reload.
      onBagianSaved?.({
        nama: formData.nama, wa: formData.wa, email: formData.email,
        prodi: formData.prodi, fakultas: formData.fakultas,
        jenisProgram: formData.jenisProgram, namaProgram: formData.namaProgram,
        mitra: formData.mitra, lokasi: formData.lokasi,
        tglAwal: formData.tglAwal, tglAkhir: formData.tglAkhir,
      });
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan Bagian 1.', 'error');
    } finally {
      setIsSavingStep(prev => ({ ...prev, 1: false }));
    }
  };

  const handleSaveStep2 = async () => {
    const password = session.getPassword();
    if (!password) {
      showToast('Sesi Anda sudah tidak aktif. Silakan login ulang.', 'error');
      onSessionExpired?.();
      return;
    }
    setIsSavingStep(prev => ({ ...prev, 2: true }));
    try {
      await api.saveProfilStep2(currentNim, password, formData.mataKuliah);
      setDirtySteps(prev => ({ ...prev, 2: false }));
      showToast('Bagian 2 (Mata Kuliah) berhasil disimpan.');
      onBagianSaved?.({ mataKuliah: formData.mataKuliah });
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan Bagian 2. Pastikan Bagian 1 sudah disimpan.', 'error');
    } finally {
      setIsSavingStep(prev => ({ ...prev, 2: false }));
    }
  };

  const handleSetNoMentor = (val) => {
    setNoMentor(val);
    if (val) {
      setFormData(prev => ({
        ...prev,
        mentorNama: '',
        mentorJabatan: '',
        mentorWa: '',
        mentorEmail: '',
      }));
      setDirtySteps(prev => ({ ...prev, 3: true }));
    }
  };

  const handleSaveStep3 = async () => {
    if (hasStep3ContactConflict) {
      showToast('Nomor WhatsApp dan Email Mentor/DPL tidak boleh sama dengan Informasi Pribadi Anda.', 'error');
      return;
    }
    if (mentorNamaInvalidPlaceholder || mentorJabatanInvalidPlaceholder) {
      showToast("Jangan isi '-' atau 'tidak ada'. Pilih 'Tidak Ada Mentor' di atas jika tidak punya mentor.", 'error');
      return;
    }
    if (!validateStep3()) {
      showToast('Cek kembali format WA dan NUPTK DPL', 'error');
      return;
    }
    const isClearingMentor = !String(formData.mentorNama || '').trim() && !String(formData.mentorEmail || '').trim();
    const pendingMentorCount =
      (logbooks || []).filter(l => l.status === 'Menunggu Persetujuan Mentor').length +
      (laporanAkhir?.status === 'Menunggu Persetujuan Mentor' ? 1 : 0);
    if (isClearingMentor && pendingMentorCount > 0) {
      const ok = window.confirm(
        `Anda memiliki ${pendingMentorCount} logbook/laporan yang masih menunggu persetujuan Mentor. Karena data Mentor dikosongkan, teruskan semuanya langsung ke DPL?`
      );
      if (!ok) return;
    }
    const password = session.getPassword();
    if (!password) {
      showToast('Sesi Anda sudah tidak aktif. Silakan login ulang.', 'error');
      onSessionExpired?.();
      return;
    }
    setIsSavingStep(prev => ({ ...prev, 3: true }));
    try {
      const payloadToSave = isClearingMentor
        ? { ...formData, mentorNama: '', mentorJabatan: '', mentorWa: '', mentorEmail: '' }
        : formData;
      const saveRes = await api.saveProfilStep3(currentNim, password, payloadToSave);
      setDirtySteps(prev => ({ ...prev, 3: false }));
      const totalForwarded = (saveRes?.forwardedLogbooks || 0) + (saveRes?.forwardedLaporan || 0);
      showToast(
        totalForwarded > 0
          ? `Data Mentor dikosongkan & ${totalForwarded} logbook/laporan diteruskan langsung ke DPL.`
          : 'Bagian 3 (Mentor & DPL) berhasil disimpan.'
      );
      onBagianSaved?.({
        mentorNama: payloadToSave.mentorNama, mentorJabatan: payloadToSave.mentorJabatan,
        mentorWa: payloadToSave.mentorWa, mentorEmail: payloadToSave.mentorEmail,
        dplNama: formData.dplNama, dplNuptk: formData.dplNuptk,
        dplWa: formData.dplWa, dplEmail: formData.dplEmail,
        _forwardedToDpl: totalForwarded > 0,
      });
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan Bagian 3.', 'error');
    } finally {
      setIsSavingStep(prev => ({ ...prev, 3: false }));
    }
  };

  const openMapPicker = () => {
    if (formData.lokasi) {
      const [lat, lng] = formData.lokasi.split(',').map(Number);
      if (!isNaN(lat) && !isNaN(lng)) {
        setMapPinPos({ lat, lng });
        setTempLokasi(formData.lokasi);
      }
    } else {
      setMapPinPos(null);
      setTempLokasi('');
    }
    setShowMapPicker(true);
  };

  // "Selesai" (dulu "Simpan Berkas") -- SEKARANG hanya menutup Setup
  // Profil. Dokumen sudah tersimpan satu-satu begitu diupload (lihat
  // handleDocUpload), jadi tidak ada lagi payload file yang perlu
  // dikirim di sini -- makanya tidak ada lagi loading lama seperti dulu.
  const handleFinish = () => {
    const stillUploading = Object.values(docStatus).some(s => s === 'uploading');
    if (stillUploading) {
      showToast('Tunggu proses unggah dokumen selesai terlebih dahulu.', 'error');
      return;
    }
    showToast('Setup profil selesai!');
    onSave();
  };

  return (
    <div ref={setupRootRef} className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 relative">
      <div className="gsap-mhs-hero bg-white/80 dark:bg-white/20 backdrop-blur-md px-6 pt-8 pb-4 shadow-sm border-b border-slate-100 dark:border-slate-700 sticky top-0 z-20 flex items-center gap-4">
        {onBack && (
          <button onClick={onBack} className="p-2 -ml-2 hover:bg-slate-100 dark:bg-slate-700 rounded-full transition-colors">
            <ChevronLeft className="w-6 h-6 text-slate-700 dark:text-slate-200" />
          </button>
        )}
        <h1 className="text-xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">Setup Profil</h1>
      </div>

      <div className="gsap-mhs-summary px-6 py-5 bg-white dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center relative z-10 shadow-sm overflow-hidden">
        <div className="absolute left-10 right-10 h-1 bg-slate-100 dark:bg-slate-700 top-1/2 -translate-y-1/2 -z-10 rounded-full"></div>
        <div className="absolute left-10 h-1 bg-indigo-500 top-1/2 -translate-y-1/2 -z-10 rounded-full transition-all duration-500 ease-out" 
             style={{ width: step === 1 ? '0%' : step === 2 ? '33%' : step === 3 ? '66%' : '100%' }}></div>
        
        {[1, 2, 3, 4].map(s => (
          <div key={s} className="flex flex-col items-center gap-1.5 bg-white dark:bg-slate-800 px-1">
            <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl flex items-center justify-center font-bold text-xs shadow-sm transition-all duration-300
              ${step === s ? 'bg-indigo-600 text-white scale-110 shadow-indigo-200 ring-2 sm:ring-4 ring-indigo-50' : 
                (step > s ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-400 dark:text-slate-500')}`}>
              {step > s ? <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5" /> : s}
            </div>
            <span className={`text-[8px] sm:text-[9px] font-bold uppercase tracking-wider ${step >= s ? 'text-slate-800 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'} text-center w-12 truncate`}>
              {s === 1 ? 'Data' : s === 2 ? 'Matkul' : s === 3 ? 'Review' : 'Berkas'}
            </span>
          </div>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-6 scroll-smooth pb-10">
        {step === 1 && (
          <div className="space-y-5">
            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-5 flex items-center gap-2">
                <User className="w-5 h-5 text-indigo-500" /> Informasi Pribadi
              </h2>
              <Input label="NIM (Tidak Bisa Diubah)" value={formData.nim} disabled title="NIM ditetapkan saat login" />
              <Input label="Nama Lengkap Sesuai Data SIGA-8" value={formData.nama} onChange={e => handleChange('nama', e.target.value)} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="No WhatsApp"
                  type="tel"
                  inputMode="numeric"
                  placeholder="628..."
                  value={formData.wa}
                  onChange={e => handleWaChange('wa', e.target.value)}
                  error={
                    !String(formData.wa || '').startsWith('628')
                      ? 'Wajib 628'
                      : studentWaSameAsMentor
                        ? 'Nomor WhatsApp tidak boleh sama dengan WhatsApp Mentor'
                        : studentWaSameAsDpl
                          ? 'Nomor WhatsApp tidak boleh sama dengan WhatsApp DPL'
                          : ''
                  }
                />
                <Input
                  label="Email Aktif"
                  type="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={formData.email}
                  onChange={e => handleEmailChange('email', e.target.value)}
                  error={
                    formData.email && !isValidEmailFormat(formData.email)
                      ? 'Format email tidak valid'
                      : studentEmailSameAsMentor
                        ? 'Email tidak boleh sama dengan Email Mentor'
                        : studentEmailSameAsDpl
                          ? 'Email tidak boleh sama dengan Email DPL'
                          : ''
                  }
                />
              </div>
            </div>

            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-5 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-indigo-500" /> Detail Penugasan
              </h2>
              <SearchableSelect label="Fakultas" options={fakultasOptions} value={formData.fakultas} onChange={v => handleChange('fakultas', v)} placeholder="Pilih Fakultas..." />
              <SearchableSelect label="Program Studi" options={prodiOptions} value={formData.prodi} onChange={v => handleChange('prodi', v)} placeholder="Pilih Prodi..." />
              <SearchableSelect label="Jenis Program MBKM" options={programOptions} value={formData.jenisProgram} onChange={v => handleChange('jenisProgram', v)} placeholder="Pilih Program..." />
              
              <Input
                label="Nama Spesifik Program"
                placeholder="Cth: Kampus Mengajar Batch 6"
                value={formData.namaProgram}
                onChange={e => handleChange('namaProgram', e.target.value)}
                list="datalist-nama-program"
                autoComplete="off"
              />
              <datalist id="datalist-nama-program">
                {namaProgramSuggestions.map(nama => <option key={nama} value={nama} />)}
              </datalist>

              <Input
                label="Nama Mitra Penugasan"
                placeholder="Cth: SD Negeri 1 Palu"
                value={formData.mitra}
                onChange={e => handleChange('mitra', e.target.value)}
                list="datalist-nama-mitra"
                autoComplete="off"
              />
              <datalist id="datalist-nama-mitra">
                {mitraSuggestions.map(nama => <option key={nama} value={nama} />)}
              </datalist>
              
              <div className="mb-4">
                <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-1.5 ml-1">Lokasi Penugasan (Wajib)</label>
                <div className="flex flex-col gap-3">
                  <input 
                    type="text" 
                    className={`w-full p-3.5 pl-4 bg-slate-50 dark:bg-slate-900 border rounded-2xl text-sm text-slate-800 dark:text-slate-100 outline-none transition-all ${!formData.lokasi ? 'border-rose-300 bg-rose-50' : 'border-slate-200 dark:border-slate-600'}`} 
                    value={formData.lokasi} 
                    readOnly 
                    placeholder="Pilih lokasi di bawah..." 
                  />
                  <div className="flex gap-2">
                    <button onClick={handleGetLocation} className="flex-1 py-3.5 bg-indigo-50 text-indigo-600 font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-indigo-100 transition-colors text-xs border border-indigo-100">
                      <MapPin className="w-4 h-4" /> GPS Saat Ini
                    </button>
                    <button 
                      onClick={openMapPicker} 
                      className="flex-1 py-3.5 bg-slate-800 text-white font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-slate-700 transition-colors text-xs shadow-md"
                    >
                      <Search className="w-4 h-4" /> Pilih di Peta
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 dark:border-slate-700 pt-5 mt-2">
                <Input 
                  label="Mulai Tugas" 
                  type="date" 
                  value={formatDateForInput(formData.tglAwal)} 
                  onChange={e => handleChange('tglAwal', e.target.value)} 
                />
                <Input 
                  label="Selesai Tugas" 
                  type="date" 
                  value={formatDateForInput(formData.tglAkhir)} 
                  onChange={e => handleChange('tglAkhir', e.target.value)} 
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="gsap-mhs-reveal bg-gradient-to-br from-indigo-500 to-blue-600 dark:from-indigo-800 dark:to-blue-900 border border-transparent dark:border-indigo-700/50 p-6 rounded-[2rem] text-white shadow-lg shadow-indigo-200 dark:shadow-indigo-900/40">
              <h2 className="text-xl font-bold mb-2 flex items-center gap-2">
                <BookOpen className="w-6 h-6" /> Rekognisi Matkul
              </h2>
              <p className="text-indigo-100 dark:text-indigo-200/90 text-sm leading-relaxed">
                Tambahkan matakuliah dari KRS yang akan direkognisi. Sistem menggunakan standar <b className="text-white dark:text-indigo-50">1 SKS = 45 Jam</b> aktivitas.
              </p>
            </div>
            
            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-4 uppercase tracking-wide">Form Tambah Baru</h3>
              <div className="grid grid-cols-3 gap-3 mb-3">
                <div className="col-span-1"><Input label="Kode" placeholder="MK01" value={newMk.kode} onChange={e => setNewMk({...newMk, kode: e.target.value})} /></div>
                <div className="col-span-1"><Input label="SKS" type="number" placeholder="3" value={newMk.sks} onChange={e => setNewMk({...newMk, sks: e.target.value})} /></div>
                <div className="col-span-3 -mt-3"><Input label="Nama Matakuliah" placeholder="Pemrograman Web" value={newMk.nama} onChange={e => setNewMk({...newMk, nama: e.target.value})} /></div>
              </div>
              <button onClick={addMataKuliah} className="w-full py-3.5 bg-slate-900 text-white font-bold rounded-2xl flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors shadow-md">
                <Plus className="w-5 h-5" /> Simpan Matakuliah
              </button>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wide ml-2">Daftar Tersimpan ({formData.mataKuliah.length})</h3>
              {formData.mataKuliah.map((mk) => (
                <div key={mk.id} className="group flex justify-between items-center p-4 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm hover:shadow-md transition-all">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-indigo-50 rounded-xl flex items-center justify-center font-bold text-indigo-600">
                      {mk.sks}
                    </div>
                    <div>
                      <p className="font-bold text-slate-800 dark:text-slate-100">{mk.nama}</p>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 tracking-wide">{mk.kode} • {mk.sks * 45} Jam Target</p>
                    </div>
                  </div>
                  <button onClick={() => removeMataKuliah(mk.id)} className="text-rose-400 p-2 hover:bg-rose-50 rounded-xl transition-colors"><X className="w-5 h-5" /></button>
                </div>
              ))}
              {formData.mataKuliah.length === 0 && (
                <div className="text-center p-8 border-2 border-dashed border-slate-200 dark:border-slate-600 rounded-[2rem] bg-slate-50/50">
                  <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Belum ada matakuliah yang ditambahkan.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            {!dismissedInfo.step3Reminder && (
              <div className="gsap-mhs-reveal bg-amber-50 dark:bg-amber-900/20 p-5 rounded-[2rem] border border-amber-100 dark:border-amber-800/50 flex gap-4 items-start shadow-sm">
                <Info className="w-6 h-6 text-amber-500 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="flex-1 text-sm text-amber-700 dark:text-amber-200 font-medium leading-relaxed space-y-2">
                  <p>
                    Data ini akan digunakan untuk mengirimkan <b className="text-amber-900 dark:text-amber-100">tautan review</b> kepada Mentor/DPL melalui WhatsApp atau email. Pastikan seluruh data yang dimasukkan sudah benar, termasuk nomor WhatsApp dan alamat email yang aktif.
                  </p>
                  <div>
                    <p className="font-bold text-amber-900 dark:text-amber-100 mb-1">Ketentuan Reminder:</p>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>Reminder hanya dapat dikirim 1 kali dalam 3 × 24 jam oleh salah satu perwakilan mahasiswa bimbingan untuk masing-masing Mentor/DPL.</li>
                      <li>Jika salah satu mahasiswa bimbingan telah mengirimkan reminder, mahasiswa lainnya tidak perlu mengirimkan kembali.</li>
                      <li>
                        Apabila setelah 3 × 24 jam tautan review belum diterima melalui WhatsApp maupun email Mentor/DPL, silakan{' '}
                        <button
                          type="button"
                          onClick={handleSendReminder}
                          disabled={isReminding}
                          className="font-bold underline text-amber-900 dark:text-amber-100 hover:text-indigo-600 dark:hover:text-indigo-300 disabled:opacity-50 disabled:cursor-not-allowed inline"
                        >
                          {isReminding ? 'mengirim reminder...' : 'kirim ulang reminder'}
                        </button>{' '}
                        setelah memastikan tidak ada kesalahan penulisan nomor WhatsApp dan alamat email.
                      </li>
                    </ul>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissBanner('step3Reminder')}
                  aria-label="Tutup informasi"
                  className="p-1.5 -mr-1 -mt-1 text-amber-500 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-800/40 rounded-xl transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-6 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <User className="w-5 h-5 text-indigo-500" /> Data Mentor (Mitra)
                </h2>
                {!noMentor && (formData.mentorNama || formData.mentorJabatan || formData.mentorWa || formData.mentorEmail) && (
                  <button
                    type="button"
                    onClick={() => handleSetNoMentor(true)}
                    className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 px-3 py-1.5 rounded-xl transition-colors"
                  >
                    Kosongkan Data Mentor
                  </button>
                )}
              </div>

              <div className="bg-slate-100 dark:bg-slate-900 p-1 rounded-xl flex gap-1 mb-5">
                <button
                  type="button"
                  onClick={() => handleSetNoMentor(false)}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${!noMentor ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
                >
                  Ada Mentor di Mitra
                </button>
                <button
                  type="button"
                  onClick={() => handleSetNoMentor(true)}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${noMentor ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
                >
                  Tidak Ada Mentor
                </button>
              </div>

              {noMentor ? (
                <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 rounded-2xl p-4 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 leading-relaxed">
                  Data Mentor dikosongkan. Seluruh Logbook & Laporan Akhir Anda akan langsung diteruskan ke <b>DPL</b> untuk disetujui (jangan lupa klik <b>Simpan Bagian Ini</b> di bawah).
                </div>
              ) : (
                <>
                  <Input
                    label="Nama Lengkap"
                    placeholder="Bpk. Budi Santoso"
                    value={formData.mentorNama}
                    onChange={e => handleChange('mentorNama', e.target.value)}
                    error={mentorNamaInvalidPlaceholder ? "Jangan isi '-' atau 'tidak ada'. Pilih 'Tidak Ada Mentor' di atas jika tidak punya mentor." : ''}
                  />
                  <Input
                    label="Jabatan di Mitra"
                    value={formData.mentorJabatan}
                    onChange={e => handleChange('mentorJabatan', e.target.value)}
                    error={mentorJabatanInvalidPlaceholder ? "Jangan isi '-' atau 'tidak ada'. Pilih 'Tidak Ada Mentor' di atas jika tidak punya mentor." : ''}
                  />
                  <Input
                    label="WhatsApp (Awali 628)"
                    type="tel"
                    inputMode="numeric"
                    placeholder="628..."
                    value={formData.mentorWa}
                    onChange={e => handleWaChange('mentorWa', e.target.value)}
                    error={studentWaSameAsMentor ? 'Nomor WhatsApp Mentor tidak boleh sama dengan WhatsApp pribadi Anda' : ''}
                  />
                  <Input
                    label="Email Aktif"
                    type="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={formData.mentorEmail}
                    onChange={e => handleEmailChange('mentorEmail', e.target.value)}
                    error={
                      formData.mentorEmail && !isValidEmailFormat(formData.mentorEmail)
                        ? 'Format email tidak valid'
                        : studentEmailSameAsMentor
                          ? 'Email Mentor tidak boleh sama dengan Email pribadi Anda'
                          : ''
                    }
                  />
                </>
              )}
            </div>

            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-6 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-5 flex items-center gap-2">
                <User className="w-5 h-5 text-emerald-500" /> Data DPL (Kampus)
              </h2>
              <SearchableSelect 
                label="Nama Lengkap & Gelar" 
                options={dosenOptions} 
                value={formData.dplNama} 
                onChange={handleDplNamaChange} 
                onSearchChange={setDosenQuery}
                isSearching={isSearchingDosen}
                emptyText={(dosenQuery || '').trim().length < 2 ? 'Ketik minimal 2 huruf nama/NUPTK dosen...' : 'Dosen tidak ditemukan.'}
                placeholder="Cari nama dosen..." 
              />

              {/* Bantuan pencarian DPL: kalau nama dosen tidak ketemu di
                  daftar referensi, arahkan mahasiswa untuk coba tanpa
                  gelar dulu, baru kalau tetap tidak ketemu hubungi Admin
                  PMM UNTAD lewat WhatsApp. Link wa.me di bawah sudah
                  membawa draft pesan (?text=...) berisi template kosong
                  Nama & NUPTK DPL yang tinggal diisi mahasiswa -- dibuat
                  dengan encodeURIComponent supaya newline/spasi aman
                  ter-encode di URL. */}
              {!dismissedInfo.step3DplHelp && (
                <div className="-mt-2 mb-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 flex gap-3 items-start">
                  <Info className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                  <p className="flex-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Jika Nama DPL-mu tidak ditemukan pada pilihan, silakan coba mencari dengan nama tanpa gelar terlebih dahulu. Jika masih juga tidak ditemukan, silakan menghubungi{' '}
                    <a
                      href={`https://wa.me/6285111355918?text=${encodeURIComponent('Dosen saya tidak ditemukan pada pilihan DPL di profil SIDAMPAK:\n\nNama Lengkap DPL:\nNUPTK DPL:')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 underline underline-offset-2"
                    >
                      WhatsApp Admin PMM UNTAD
                    </a>.
                  </p>
                  <button
                    type="button"
                    onClick={() => dismissBanner('step3DplHelp')}
                    aria-label="Tutup informasi"
                    className="p-1 -mr-1 -mt-1 text-slate-400 dark:text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <Input 
                label="NUPTK (Otomatis)" 
                type="text" 
                placeholder="Pilih nama dosen terlebih dahulu" 
                value={formData.dplNuptk} 
                disabled
                error={formData.dplNama && !formData.dplNuptk ? "Dosen tidak ditemukan di data, hubungi admin" : ""}
              />
              <Input
                label="WhatsApp (Awali 628)"
                type="tel"
                inputMode="numeric"
                placeholder="628..."
                value={formData.dplWa}
                onChange={e => handleWaChange('dplWa', e.target.value)}
                error={studentWaSameAsDpl ? 'Nomor WhatsApp DPL tidak boleh sama dengan WhatsApp pribadi Anda' : ''}
              />
              <Input
                label="Email Aktif"
                type="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={formData.dplEmail}
                onChange={e => handleEmailChange('dplEmail', e.target.value)}
                error={
                  formData.dplEmail && !isValidEmailFormat(formData.dplEmail)
                    ? 'Format email tidak valid'
                    : studentEmailSameAsDpl
                      ? 'Email DPL tidak boleh sama dengan Email pribadi Anda'
                      : ''
                }
              />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            {!dismissedInfo.step4Docs && (
              <div className="gsap-mhs-reveal bg-emerald-50 dark:bg-emerald-900/20 p-5 rounded-[2rem] border border-emerald-100 dark:border-emerald-800/50 flex gap-4 items-start shadow-sm">
                <FileText className="w-6 h-6 text-emerald-500 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                <p className="flex-1 text-sm text-emerald-700 dark:text-emerald-200 font-medium leading-relaxed">
                  Unggah berkas pendukung administrasi Anda (Opsional). Pastikan semua berkas berformat <b className="text-emerald-900 dark:text-emerald-100">PDF</b> (Maks 5MB per file). Setiap berkas langsung diunggah begitu dipilih -- tidak perlu menunggu tombol "Selesai" di bawah.
                </p>
                <button
                  type="button"
                  onClick={() => dismissBanner('step4Docs')}
                  aria-label="Tutup informasi"
                  className="p-1.5 -mr-1 -mt-1 text-emerald-500 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-800/40 rounded-xl transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-6 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700 space-y-5">

              <DocUploadRow
                label="Surat Tugas Mahasiswa"
                docType="suratTugas"
                value={formData.dokumen?.suratTugas}
                status={docStatus.suratTugas}
                labelText={getDocLabel('suratTugas')}
                onUpload={handleDocUpload}
              />

              <DocUploadRow
                label="SK Pengangkatan DPL"
                docType="skDpl"
                value={formData.dokumen?.skDpl}
                status={docStatus.skDpl}
                labelText={getDocLabel('skDpl')}
                onUpload={handleDocUpload}
              />

              <DocUploadRow
                label="Kerjasama Mitra - Prodi"
                docType="kerjasama"
                value={formData.dokumen?.kerjasama}
                status={docStatus.kerjasama}
                labelText={getDocLabel('kerjasama')}
                onUpload={handleDocUpload}
              />

              <DocUploadRow
                label="Rencana Pembelajaran (RPS)"
                docType="rps"
                value={formData.dokumen?.rps}
                status={docStatus.rps}
                labelText={getDocLabel('rps')}
                onUpload={handleDocUpload}
              />

              <DocUploadRow
                label="KRS SIGA-8"
                docType="krs"
                value={formData.dokumen?.krs}
                status={docStatus.krs}
                labelText={getDocLabel('krs')}
                onUpload={handleDocUpload}
              />

            </div>
          </div>
        )}

      </div>

      <div className="p-6 bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700 flex flex-col gap-3 shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.05)] relative z-20">
        {/* Tombol "Simpan Bagian Ini" -- Bagian 1, 2, 3 langsung ke Supabase,
            terpisah dari navigasi Kembali/Lanjut di bawahnya. Bagian 4 tidak
            punya tombol ini -- dokumennya sudah tersimpan satu-satu begitu
            diupload (lihat handleDocUpload), tidak perlu tombol simpan lagi. */}
        {step < 4 && (
          <button
            onClick={step === 1 ? handleSaveStep1 : step === 2 ? handleSaveStep2 : handleSaveStep3}
            disabled={isSavingStep[step]}
            className="w-full py-3.5 font-bold rounded-2xl border-2 border-indigo-200 dark:border-indigo-500/40 text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors flex justify-center items-center gap-2 disabled:opacity-60"
          >
            {isSavingStep[step] ? (
              <><ButtonSpinner /> Menyimpan Bagian {step}...</>
            ) : (
              <>
                <CheckCircle className="w-4 h-4" /> Simpan Bagian Ini
                {dirtySteps[step] && (
                  <span className="ml-1 px-2 py-0.5 text-[10px] rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-200">
                    Belum disimpan
                  </span>
                )}
              </>
            )}
          </button>
        )}

        <div className="flex gap-4">
          {step > 1 && (
            <button onClick={() => setStep(step - 1)} disabled={isSaving || isSavingStep[step]} className="px-6 py-4 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-2xl hover:bg-slate-200 dark:bg-slate-600 transition-colors disabled:opacity-50">
              Kembali
            </button>
          )}
          {step < 4 ? (
            <button 
              onClick={async () => {
                if (step === 1 && !validateStep1()) { 
                  showToast('Lengkapi data wajib (Nama, WA, Email, Prodi, & Lokasi)', 'error'); 
                  return; 
                }
                if (step === 3 && !validateStep3()) {
                  showToast('Cek kembali format WA dan NUPTK DPL', 'error');
                  return;
                }
                if (dirtySteps[step] && session.getPassword()) {
                  if (step === 1) await handleSaveStep1();
                  else if (step === 2) await handleSaveStep2();
                  else if (step === 3) await handleSaveStep3();
                }
                setStep(step + 1);
              }} 
              disabled={isSavingStep[step]}
              className={`flex-1 py-4 font-bold rounded-2xl text-white shadow-lg transition-all flex justify-center items-center gap-2 disabled:opacity-60
                ${(step === 1 && !validateStep1()) ? 'bg-slate-300 shadow-none' : 'bg-slate-900 shadow-slate-900/20 hover:bg-slate-800 active:scale-95'}`}
            >
              Lanjut Langkah {step + 1} <ChevronRight className="w-5 h-5" />
            </button>
          ) : (
            <button 
              onClick={handleFinish} 
              className="flex-1 py-4 font-bold rounded-2xl text-white shadow-lg transition-all flex justify-center items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 dark:from-emerald-400 dark:to-teal-400 shadow-emerald-500/30 dark:shadow-emerald-400/20 hover:shadow-emerald-500/50 dark:hover:shadow-emerald-400/40 active:scale-95"
            >
              <CheckCircle className="w-5 h-5" /> Selesai
            </button>
          )}
        </div>
      </div>

      {/* MODAL MAP PICKER (REACT-LEAFLET) */}
      {showMapPicker && (
        <div className="absolute inset-0 z-50 flex flex-col bg-white dark:bg-slate-800 animate-in slide-in-from-bottom-full duration-300">
          <div className="bg-slate-900 text-white px-4 py-4 flex items-center justify-between shadow-md relative z-20">
            <h3 className="font-bold text-sm tracking-wide">Tandai Titik Lokasi Peta</h3>
            <button onClick={() => setShowMapPicker(false)} className="p-1 hover:bg-slate-800 rounded-lg transition-colors"><X className="w-5 h-5"/></button>
          </div>
          
          <div className="flex-1 relative bg-slate-100 dark:bg-slate-700 z-10">
            <Suspense
              fallback={
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-300">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                  <span className="text-xs font-bold">Memuat peta...</span>
                </div>
              }
            >
              <LocationPickerMap
                position={mapPinPos}
                setPosition={setMapPinPos}
                setTempLokasi={setTempLokasi}
              />
            </Suspense>
             
            {!tempLokasi && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-2 bg-white/90 backdrop-blur-md rounded-full shadow-lg border border-slate-200 dark:border-slate-600 z-[1000] pointer-events-none animate-bounce">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">Ketuk area pada peta</span>
              </div>
            )}
          </div>
          
          <div className="p-5 bg-white dark:bg-slate-800 shadow-[0_-15px_30px_-15px_rgba(0,0,0,0.1)] relative z-30">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider mb-2">Koordinat Terpilih:</p>
            <div className="font-mono text-sm text-slate-700 dark:text-slate-200 font-bold mb-4 bg-slate-50 dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-600 flex items-center justify-between shadow-inner">
              {tempLokasi || <span className="text-slate-400 dark:text-slate-500 italic font-sans font-medium">Menunggu titik lokasi...</span>}
              {tempLokasi && <CheckCircle className="w-4 h-4 text-emerald-500" />}
            </div>
            <button 
              disabled={!tempLokasi}
              onClick={() => {
                handleChange('lokasi', tempLokasi);
                setShowMapPicker(false);
                showToast('Titik lokasi berhasil digunakan.');
              }} 
              className={`w-full py-3.5 font-bold rounded-xl flex items-center justify-center gap-2 transition-all
                ${tempLokasi ? 'bg-slate-900 text-white shadow-lg hover:bg-slate-800' : 'bg-slate-100 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed'}`}
            >
              <MapPin className="w-4 h-4"/> Konfirmasi Titik
            </button>
          </div>
        </div>
      )}

    </div>
  );
};

// Badge status upload per dokumen (Bagian 4) -- 'uploading' | 'done' | 'error'.
// Dipakai di dalam DocUploadRow, dipisah supaya mudah dipakai ulang di
// kelima baris dokumen tanpa duplikasi markup.
const DocStatusBadge = ({ status }) => {
  if (status === 'uploading') {
    return (
      <span className="flex items-center gap-1 text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded-lg shrink-0 whitespace-nowrap">
        <Loader2 className="w-3 h-3 animate-spin" /> Mengunggah...
      </span>
    );
  }
  if (status === 'done') {
    return (
      <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-1 rounded-lg shrink-0 whitespace-nowrap">
        <CheckCircle className="w-3 h-3" /> Tersimpan
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-1 rounded-lg shrink-0 whitespace-nowrap">
        <AlertCircle className="w-3 h-3" /> Gagal, coba lagi
      </span>
    );
  }
  return null;
};

// Satu baris upload dokumen pendukung (Bagian 4) -- upload file langsung
// memicu handleDocUpload(docType, e) di ProfileSetupView, yang akan
// mengunggah file itu SENDIRIAN ke server (lihat catatan di
// handleDocUpload) tanpa menunggu dokumen lain atau tombol "Selesai".
// Tombol Preview (ikon mata) di kanan hanya muncul kalau dokumen ini
// sudah punya link tersimpan -- klik langsung membuka viewer PDF minimal
// bawaan Google Drive di tab baru, TANPA fetch/API apa pun ke backend
// kita (Supabase/GAS) sama sekali, jadi tidak ada kuota yang terpakai.
//
// RAPIKAN TAMPILAN MOBILE: sebelumnya baris "nama label + badge status"
// bisa saling berdempetan/terpotong di layar sempit karena label & badge
// sama-sama tidak boleh menyusut (badge sudah shrink-0, tapi label belum
// punya min-w-0 sehingga tidak bisa truncate). Kotak nama file di dalam
// tombol upload juga rawan mendorong tombol mata (Eye) keluar layar kalau
// nama dokumennya panjang, karena flex child (div & span) tanpa min-w-0
// defaultnya TIDAK MAU menyusut di bawah lebar kontennya sendiri --
// truncate jadi tidak berfungsi walau class "truncate" sudah dipasang.
// Menambahkan min-w-0 di setiap level flex container/child di bawah ini
// memaksa teks label untuk benar-benar terpotong (...) alih-alih meluber,
// sehingga tombol preview (mata) SELALU tetap terlihat rapi di kanan,
// seukuran tetap (shrink-0), berapa pun panjang nama dokumennya.
const DocUploadRow = ({ label, docType, value, status, labelText, onUpload }) => (
  <div>
    <div className="flex items-center justify-between gap-2 mb-2">
      <label className="text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase truncate min-w-0">{label}</label>
      <DocStatusBadge status={status} />
    </div>
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="relative flex-1 min-w-0">
        <input
          type="file"
          accept=".pdf"
          disabled={status === 'uploading'}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 disabled:cursor-not-allowed"
          onChange={(e) => onUpload(docType, e)}
        />
        <div className={`p-3.5 sm:p-4 border border-slate-200 dark:border-slate-600 rounded-2xl flex items-center transition-colors ${value ? 'bg-indigo-50 border-indigo-200' : 'bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:bg-slate-700'}`}>
          <div className="flex items-center gap-2.5 min-w-0 w-full">
            <FileText className={`w-5 h-5 shrink-0 ${value ? 'text-indigo-500' : 'text-slate-400 dark:text-slate-500'}`} />
            <span className={`text-sm truncate font-medium min-w-0 ${value ? 'text-indigo-800' : 'text-slate-500 dark:text-slate-400'}`}>
              {labelText}
            </span>
          </div>
        </div>
      </div>

      {value && (
        <a
          href={getDrivePreviewUrl(value)}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          title="Pratinjau dokumen"
          aria-label="Pratinjau dokumen"
          className="relative z-20 shrink-0 w-11 h-11 sm:w-12 sm:h-12 bg-slate-800 hover:bg-slate-700 text-white rounded-2xl flex items-center justify-center transition-colors shadow-sm"
        >
          <Eye className="w-5 h-5" />
        </a>
      )}
    </div>
  </div>
);
const getLogbookFilterChips = (items) => [
  { id: 'semua', label: 'Semua' },
  { id: 'draf', label: 'Draf' },
  { id: 'menunggu_mentor', label: 'Menunggu Persetujuan Mentor' },
  { id: 'menunggu_dpl', label: 'Menunggu Persetujuan DPL' },
  { id: 'revisi', label: 'Revisi', count: (items || []).filter(l => (l.status || '').includes('Revisi')).length },
  { id: 'disetujui', label: 'Disetujui' },
];

const matchesLogbookStatusFilter = (lb, filterId) => {
  if (filterId === 'draf') return lb.status === 'Draf';
  if (filterId === 'menunggu_mentor') return lb.status === 'Menunggu Persetujuan Mentor';
  if (filterId === 'menunggu_dpl') return lb.status === 'Menunggu Persetujuan DPL';
  if (filterId === 'revisi') return (lb.status || '').includes('Revisi');
  if (filterId === 'disetujui') return lb.status === 'Disetujui';
  return true;
};

const STATUS_HELP_ITEMS_ = [
  { no: 1, badges: ['Draf'], desc: 'Logbook atau Laporan masih dalam tahap pengerjaan.', points: ['Hanya dapat dilihat oleh Mahasiswa.', 'Belum dapat dilihat oleh Mentor maupun DPL.'] },
  { no: 2, badges: ['Menunggu Persetujuan Mentor'], desc: 'Logbook atau Laporan telah dikirim dan sedang menunggu persetujuan dari Mentor.', points: ['Akan muncul di sisi Mentor pada tab Antrean Review.', 'Mentor juga dapat melihat Logbook atau Laporan mahasiswa tertentu melalui tab Mahasiswa, kemudian memilih mahasiswa bimbingannya.'] },
  { no: 3, badges: ['Menunggu Persetujuan DPL'], desc: 'Logbook atau Laporan telah melalui tahap persetujuan Mentor dan sedang menunggu persetujuan dari DPL.', points: ['Akan muncul di sisi DPL pada tab Antrean Review.', 'DPL juga dapat melihat Logbook atau Laporan mahasiswa tertentu melalui tab Mahasiswa, kemudian memilih mahasiswa bimbingannya.'] },
  { no: 4, badges: ['Disetujui'], desc: 'Logbook atau Laporan telah selesai melalui seluruh proses persetujuan.', points: ['Sudah disetujui oleh Mentor dan DPL.', 'Tidak ada tindakan lebih lanjut yang perlu dilakukan.'] },
  { no: 5, badges: ['Revisi Mentor', 'Revisi DPL'], desc: 'Logbook atau Laporan perlu diperbaiki berdasarkan masukan dari Mentor atau DPL.', points: ['Data yang berstatus Revisi akan hilang dari Antrean Review.', 'Logbook atau Laporan akan kembali ke sisi Mahasiswa untuk diperbaiki dan dikirim ulang.'] }
];

const StatusHelpModal = ({ onClose, panduanContent }) => {
  const [helpTab, setHelpTab] = useState('status');
  const c = mergePanduanContent(panduanContent);
  return (
  <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex flex-col justify-end sm:justify-center sm:items-center sm:p-6 transition-all duration-300">
    <div className="bg-white dark:bg-slate-800 rounded-t-[2rem] sm:rounded-[2rem] max-h-[90vh] w-full sm:max-w-lg md:max-w-xl flex flex-col shadow-2xl animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-8 duration-300 relative overflow-hidden">
      <div className="px-6 pt-6 pb-3 border-b border-slate-100 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-indigo-500 shrink-0" /> Pusat Bantuan & Panduan
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => downloadPanduanPdf(c)}
              title="Unduh / Cetak PDF"
              className="p-1.5 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 rounded-xl transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-1.5 bg-slate-50 dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 rounded-xl transition-colors">
              <X className="w-4 h-4 text-slate-500 dark:text-slate-300" />
            </button>
          </div>
        </div>
        <div className="bg-slate-100 dark:bg-slate-900 p-1 rounded-xl flex gap-1">
          <button
            type="button"
            onClick={() => setHelpTab('status')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${helpTab === 'status' ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
          >
            Status Logbook & Laporan
          </button>
          <button
            type="button"
            onClick={() => setHelpTab('panduan')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${helpTab === 'panduan' ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
          >
            Panduan Pelaporan & Nilai
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4 custom-scrollbar">
        {helpTab === 'status' ? (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-5">
              Logbook dan Laporan memiliki {(c.statusItems || []).length} status, yaitu:
            </p>

            <div className="space-y-6">
              {(c.statusItems || []).map(item => (
                <div key={item.no}>
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <span className="w-6 h-6 rounded-full bg-slate-900 dark:bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center shrink-0 shadow-sm">
                      {item.no}
                    </span>
                    {(item.badges || []).map(b => (
                      <span key={b} className={`text-[10px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(b)}`}>
                        {b}
                      </span>
                    ))}
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200 font-medium leading-relaxed mb-1.5 break-words">{item.desc}</p>
                  <ul className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed list-disc list-inside space-y-1 pl-1">
                    {(item.points || []).map((pt, i) => <li key={i} className="break-words">{pt}</li>)}
                  </ul>
                </div>
              ))}
            </div>

            <div className="h-px bg-slate-100 dark:bg-slate-700 my-6" />

            <h4 className="text-base font-extrabold text-slate-800 dark:text-slate-100 mb-4">Catatan Penting</h4>

            <div className="space-y-5">
              {(c.catatanStatus || []).map((note, idx) => {
                const title = note.title || note.judul;
                const body = note.body || note.isi;
                const bullets = note.bullets || note.poin;
                const tip = note.tip || note.saran;
                return (
                  <div key={idx}>
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-1">{title}</p>
                    {body && (
                      <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed break-words mb-2">
                        {body}
                      </p>
                    )}
                    {Array.isArray(bullets) && bullets.length > 0 && (
                      <ul className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed list-disc list-inside space-y-1 pl-1 mb-2">
                        {bullets.map((pt, i) => <li key={i} className="break-words">{pt}</li>)}
                      </ul>
                    )}
                    {tip && (
                      <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800/50 rounded-xl p-3.5 mt-3">
                        <p className="text-sm text-indigo-700 dark:text-indigo-300 leading-relaxed break-words font-medium">
                          {tip}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <div className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/50 rounded-2xl p-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 leading-snug">
                {c.panduanHeader}
              </p>
            </div>

            <div>
              <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 mb-2">
                {c.panduanBagian1Judul}
              </h4>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-2">
                {c.panduanBagian1Intro}
              </p>
              <ol className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed list-decimal list-inside space-y-1.5 pl-1">
                {(c.panduanBagian1Poin || []).map((pt, i) => <li key={i}>{pt}</li>)}
              </ol>
            </div>

            <div className="h-px bg-slate-100 dark:bg-slate-700" />

            <div>
              <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 mb-2">
                {c.panduanPenilaianJudul}
              </h4>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-2">
                {c.panduanPenilaianIntro}
              </p>
              <ol className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed list-decimal list-inside space-y-1.5 pl-1">
                {(c.panduanPenilaianPoin || []).map((pt, i) => <li key={i}>{pt}</li>)}
              </ol>
            </div>

            <div className="h-px bg-slate-100 dark:bg-slate-700" />

            <div>
              <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 mb-2">
                {c.panduanBagian2Judul}
              </h4>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-2">
                {c.panduanBagian2Intro}
              </p>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Langkah-langkah penginputan nilai:
              </p>
              <ol className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed list-decimal list-inside space-y-1.5 pl-1">
                {(c.panduanBagian2Langkah || []).map((st, i) => <li key={i}>{st}</li>)}
              </ol>
            </div>

            <div className="h-px bg-slate-100 dark:bg-slate-700" />

            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 rounded-2xl p-4 space-y-2.5">
              <h4 className="text-sm font-extrabold text-amber-900 dark:text-amber-200">{c.panduanCatatanJudul}</h4>
              <ol className="text-xs sm:text-sm text-amber-800 dark:text-amber-200/90 leading-relaxed list-decimal list-inside space-y-2">
                {(c.panduanCatatanPoin || []).map((pt, i) => <li key={i}>{pt}</li>)}
              </ol>
            </div>
          </div>
        )}
      </div>

      <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-700 shrink-0 bg-slate-50/50 dark:bg-slate-900/50">
        <button onClick={onClose} className="w-full py-3.5 bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold rounded-xl text-sm transition-colors active:scale-[0.98]">
          Mengerti & Tutup
        </button>
      </div>
    </div>
  </div>
  );
};

// 4. Dashboard View
const DashboardView = ({ profile, logbooks, isLogbooksLoading, isLaporanLoading, laporanAkhir = null, localDraftsList: localDraftsProp, timelineList = [], panduanContent = null, onNewLogbook, onEditProfile, onLogout, showToast, onEditLogbook, onDeleteLogbook, onEditLocalDraft, onDiscardLocalDraft, onViewLaporan, onViewAllLogs, onRefresh, themeMode, onToggleTheme }) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [isReminding, setIsReminding] = useState(false);
  const [logbookFilter, setLogbookFilter] = useState('semua');
  const [lightbox, setLightbox] = useState({ images: [], index: -1 });
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showAppModal, setShowAppModal] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [isStandaloneApp, setIsStandaloneApp] = useState(() =>
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true)
  );
  const [pushStatus, setPushStatus] = useState('checking');
  const [isTogglingPush, setIsTogglingPush] = useState(false);
  const [isTestingPush, setIsTestingPush] = useState(false);
  const dashboardRootRef = useRef(null);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsStandaloneApp(true);
      showToast('Aplikasi SIDAMPAK berhasil dipasang!', 'success');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && typeof navigator.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {});
    }
    const checkPush = async () => {
      if (typeof window === 'undefined') return;
      const ua = navigator.userAgent || '';
      const isInApp = /WhatsApp|FBAN|FBAV|Instagram|Line/i.test(ua);
      const isIos = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (isInApp) {
        setPushStatus('in-app-browser');
        return;
      }
      if (isIos && !isStandaloneApp) {
        setPushStatus('ios-needs-pwa');
        return;
      }
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setPushStatus('unsupported');
        return;
      }
      if (Notification.permission === 'denied') {
        setPushStatus('denied');
        return;
      }
      try {
        const reg = await navigator.serviceWorker.register('/sw-student.js');
        await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === 'granted') {
          setPushStatus('subscribed');
          if (profile?.nim) {
            api.studentSubscribePush(profile.nim, sub.toJSON()).catch(() => {});
          }
        } else {
          setPushStatus(Notification.permission === 'granted' ? 'unsubscribed' : 'default');
        }
      } catch {
        setPushStatus('unsupported');
      }
    };
    checkPush();
  }, [isStandaloneApp, profile?.nim]);

  const handleStudentInstall = async () => {
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setDeferredInstallPrompt(null);
          return;
        }
      } catch {
        // fallback ke panduan manual
      }
    }
    setShowAppModal(true);
  };

  const handleEnableStudentPush = async () => {
    if (pushStatus === 'ios-needs-pwa') {
      setShowAppModal(true);
      showToast('Di iPhone/iPad, tambahkan ke Layar Utama dulu lalu buka dari ikon tersebut.', 'warning');
      return;
    }
    if (pushStatus === 'in-app-browser') {
      showToast('Buka SIDAMPAK di Chrome atau Safari terlebih dahulu untuk mengaktifkan notifikasi.', 'warning');
      return;
    }
    if (pushStatus === 'denied') {
      showToast('Izin notifikasi diblokir browser. Aktifkan lewat Pengaturan Situs di browser Anda.', 'error');
      return;
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      showToast('Perangkat/browser ini belum mendukung notifikasi push.', 'error');
      return;
    }
    setIsTogglingPush(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setPushStatus(perm === 'denied' ? 'denied' : 'default');
        showToast('Izin notifikasi tidak diberikan.', 'warning');
        return;
      }
      const reg = await navigator.serviceWorker.register('/sw-student.js');
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }
      await api.studentSubscribePush(profile.nim, sub.toJSON());
      setPushStatus('subscribed');
      showToast('Notifikasi aktif! Anda akan diberi tahu saat Logbook/Laporan direview.', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal mengaktifkan notifikasi.', 'error');
    } finally {
      setIsTogglingPush(false);
    }
  };

  const handleDisableStudentPush = async () => {
    setIsTogglingPush(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw-student.js') || await navigator.serviceWorker.ready;
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await api.studentUnsubscribePush(profile.nim, sub.endpoint).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
      setPushStatus('unsubscribed');
      showToast('Notifikasi di perangkat ini dimatikan.', 'success');
    } catch {
      showToast('Gagal mematikan notifikasi.', 'error');
    } finally {
      setIsTogglingPush(false);
    }
  };

  const handleTestStudentPush = async () => {
    setIsTestingPush(true);
    try {
      const res = await api.studentTestPush(profile.nim);
      if (res?.sent > 0) {
        showToast('Notifikasi percobaan dikirim! Cek panel notifikasi perangkat Anda.', 'success');
      } else {
        showToast('Perangkat belum terdaftar. Coba aktifkan ulang notifikasi.', 'warning');
      }
    } catch (err) {
      showToast(err.message || 'Gagal mengirim notifikasi percobaan.', 'error');
    } finally {
      setIsTestingPush(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const root = dashboardRootRef.current;
    if (!root) return;
    const ctx = gsap.context(() => {
      gsap.from('.gsap-mhs-hero', {
        y: 16,
        opacity: 0,
        duration: 0.45,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
      gsap.from('.gsap-mhs-summary', {
        y: 20,
        opacity: 0,
        duration: 0.5,
        delay: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
      ScrollTrigger.batch('.gsap-mhs-reveal', {
        start: 'top 92%',
        once: true,
        onEnter: (batch) =>
          gsap.fromTo(
            batch,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.45, stagger: 0.08, ease: 'power2.out', clearProps: 'transform,opacity' },
          ),
      });
      ScrollTrigger.batch('.gsap-mk-card', {
        start: 'top 94%',
        once: true,
        onEnter: (batch) =>
          gsap.fromTo(
            batch,
            { y: 16, opacity: 0, scale: 0.97 },
            { y: 0, opacity: 1, scale: 1, duration: 0.4, stagger: 0.05, ease: 'power2.out', clearProps: 'transform,opacity' },
          ),
      });
    }, root);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const root = dashboardRootRef.current;
    if (!root) return;
    const ctx = gsap.context(() => {
      ScrollTrigger.batch('.gsap-logbook-card', {
        start: 'top 95%',
        once: true,
        onEnter: (batch) =>
          gsap.fromTo(
            batch,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.38, stagger: 0.06, ease: 'power2.out', clearProps: 'transform,opacity' },
          ),
      });
      ScrollTrigger.refresh();
    }, root);
    return () => ctx.revert();
  }, [logbooks.length, logbookFilter]);

  // Menghitung semua jam asalkan statusnya BUKAN 'Draf'
  const mkProgress = useMemo(() => {
    if (!profile?.mataKuliah) return [];
    return profile.mataKuliah.map(mk => {
      const targetHours = parseInt(mk.sks) * 45;
      const currentHours = logbooks.reduce((total, lb) => {
        // PENTING: cocokkan pakai kodeMk (Kode MK, stabil), BUKAN mkId
        // (ID baris MkRekognisi di database). ID baris berubah setiap
        // Bagian 2 disimpan ulang (lihat save_profil_step2), jadi kalau
        // dipakai sebagai kunci pemetaan, semua logbook lama akan
        // kehilangan pemetaannya begitu mahasiswa simpan ulang MK
        // rekognisi -- bahkan tanpa ada perubahan sama sekali.
        const mapped = lb.pemetaanMk?.find(m => m.kodeMk === mk.kode);
        return total + (mapped && lb.status !== 'Draf' ? Number(mapped.jam) : 0);
      }, 0);
      const percentage = Math.min(100, Math.round((currentHours / targetHours) * 100)) || 0;
      return { ...mk, targetHours, currentHours, percentage };
    });
  }, [profile, logbooks]);

  // Ringkasan keseluruhan: Target Total (Σ SKS semua matkul rekognisi × 45
  // jam) vs Jam Tercapai (Σ currentHours semua matkul), DIBANDINGKAN dengan
  // progres WAKTU penugasan (berapa hari sudah berjalan dari tglAwal ke
  // tglAkhir). Ini beda dari progress bar per-matakuliah di atas -- yang
  // itu soal rekognisi akademik per-matkul, ini soal apakah kecepatan
  // mengisi logbook sejalan dengan durasi waktu penugasan yang tersisa.
  const overallProgress = useMemo(() => {
    const totalTargetHours = mkProgress.reduce((acc, mk) => acc + mk.targetHours, 0);
    const totalCurrentHours = mkProgress.reduce((acc, mk) => acc + mk.currentHours, 0);
    const hoursPercentage = totalTargetHours > 0
      ? Math.min(100, Math.round((totalCurrentHours / totalTargetHours) * 100))
      : 0;

    let timePercentage = null;
    let daysElapsed = null;
    let daysTotal = null;
    let daysRemaining = null;

    if (profile?.tglAwal && profile?.tglAkhir) {
      const start = parseSafeDate(profile.tglAwal);
      const end = parseSafeDate(profile.tglAkhir);
      const today = new Date();
      // Normalisasi ke tengah malam supaya perhitungan hari bulat & konsisten.
      start.setHours(0, 0, 0, 0);
      end.setHours(0, 0, 0, 0);
      today.setHours(0, 0, 0, 0);

      const msPerDay = 24 * 60 * 60 * 1000;
      const totalSpan = Math.round((end - start) / msPerDay);
      if (totalSpan > 0) {
        daysTotal = totalSpan;
        const elapsed = Math.round((today - start) / msPerDay);
        daysElapsed = Math.max(0, Math.min(totalSpan, elapsed));
        daysRemaining = Math.max(0, totalSpan - daysElapsed);
        timePercentage = Math.min(100, Math.max(0, Math.round((daysElapsed / totalSpan) * 100)));
      }
    }

    return {
      totalTargetHours, totalCurrentHours, hoursPercentage,
      timePercentage, daysElapsed, daysTotal, daysRemaining,
    };
  }, [mkProgress, profile]);

  // Reminder WhatsApp ke Mentor & DPL -- server (handleSendReminder_ di
  // Api.gs) yang menentukan target, menyusun pesan + magic link, MENGIRIM
  // sungguhan lewat gateway WA, dan mengecek cooldown 12 jam. Frontend
  // di sini hanya menampilkan hasilnya -- tidak ada lagi simulasi
  // setTimeout/sessionStorage seperti versi sebelumnya (yang TIDAK
  // benar-benar mengirim apa pun).
  const showLogbookSkeleton = useDelayedLoading(isLogbooksLoading && logbooks.length === 0, 1000);
  const [reminderModal, setReminderModal] = useState({ isOpen: false, targetRole: 'auto', result: null, error: '' });

  const pendingMentorCount = useMemo(
    () => logbooks.filter(l => l.status === 'Menunggu Persetujuan Mentor').length,
    [logbooks],
  );
  const pendingDplCount = useMemo(
    () => logbooks.filter(l => l.status === 'Menunggu Persetujuan DPL').length,
    [logbooks],
  );

  const normWa = (v) => {
    let d = String(v || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return d;
  };
  const normEmail = (v) => String(v || '').trim().toLowerCase();

  const reminderContactConflict = useMemo(() => {
    const mhsWa = normWa(profile?.wa);
    const mhsEmail = normEmail(profile?.email);
    if (
      (mhsWa && normWa(profile?.mentorWa) === mhsWa) ||
      (mhsEmail && normEmail(profile?.mentorEmail) === mhsEmail)
    ) {
      return 'Keamanan: Nomor WhatsApp atau Email Mentor tidak boleh sama dengan data pribadi Anda. Perbaiki di Profil sebelum mengirim reminder.';
    }
    if (
      (mhsWa && normWa(profile?.dplWa) === mhsWa) ||
      (mhsEmail && normEmail(profile?.dplEmail) === mhsEmail)
    ) {
      return 'Keamanan: Nomor WhatsApp atau Email DPL tidak boleh sama dengan data pribadi Anda. Perbaiki data Profil atau hubungi admin.';
    }
    return '';
  }, [profile]);

  const openReminderModal = () => {
    setReminderModal({ isOpen: true, targetRole: 'auto', result: null, error: reminderContactConflict });
  };

  const handleSendReminder = async (targetRole = reminderModal.targetRole || 'auto') => {
    if (reminderContactConflict) {
      setReminderModal(prev => ({ ...prev, error: reminderContactConflict }));
      showToast(reminderContactConflict, 'error');
      return;
    }
    setIsReminding(true);
    setReminderModal(prev => ({ ...prev, error: '' }));
    try {
      const result = await api.sendReminder(profile.nim, targetRole);
      setReminderModal(prev => ({ ...prev, result, error: '' }));
      if (result?.anySuccess) {
        showToast(
          result?.dailyLimitReached
            ? 'Terkirim via Email (kuota harian WhatsApp bot 50 pesan/hari telah habis).'
            : 'Reminder berhasil dikirim.',
          result?.dailyLimitReached ? 'warning' : 'success',
        );
      } else if (result?.noPending) {
        showToast('Belum ada logbook/laporan yang menunggu persetujuan.', 'warning');
      } else if (result?.allSkipped && result?.dailyLimitReached) {
        showToast('Kuota harian WhatsApp bot (50 pesan/hari) telah habis untuk hari ini.', 'warning');
      } else if (result?.allSkipped) {
        showToast('Reminder sudah pernah dikirim dalam 3×24 jam terakhir.', 'warning');
      } else {
        showToast('Pengiriman reminder gagal. Periksa rincian status.', 'error');
      }
    } catch (err) {
      const msg = err.message || 'Gagal mengirim reminder. Cek koneksi internet Anda.';
      setReminderModal(prev => ({ ...prev, error: msg }));
      showToast(msg, 'error');
    } finally {
      setIsReminding(false);
    }
  };

  const handleConfirmDelete = async (id) => {
    setDeletingId(id);
    try {
      await onDeleteLogbook(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const totalJam = mkProgress.reduce((acc, curr) => acc + curr.currentHours, 0);
  const revisiCount = useMemo(
    () => logbooks.filter(lb => (lb.status || '').includes('Revisi')).length,
    [logbooks]
  );

  const timelineItems = useMemo(() => {
    const todayStr = getWitaDateString();
    const todayMs = Date.parse(todayStr);
    const sorted = [...(timelineList || [])].sort((a, b) => {
      const aMulai = a.tanggalMulai || '9999-12-31';
      const bMulai = b.tanggalMulai || '9999-12-31';
      if (aMulai !== bMulai) return aMulai.localeCompare(bMulai);
      const aSelesai = a.tanggalSelesai || aMulai;
      const bSelesai = b.tanggalSelesai || bMulai;
      return aSelesai.localeCompare(bSelesai);
    });
    return sorted.map((item) => {
      const start = item.tanggalMulai || '';
      const end = item.tanggalSelesai || start;
      const isPast = Boolean(end && todayStr > end);
      const isActive = Boolean(start && todayStr >= start && (!end || todayStr <= end));
      const daysUntilStart = start && !isPast && !isActive ? Math.round((Date.parse(start) - todayMs) / 86400000) : null;
      const daysLeft = isActive && end ? Math.max(0, Math.round((Date.parse(end) - todayMs) / 86400000)) : null;
      return { ...item, isPast, isActive, daysUntilStart, daysLeft };
    });
  }, [timelineList]);

  const visibleTimeline = useMemo(() => {
    if (showAllTimeline || timelineItems.length <= 4) return timelineItems;
    const pastItems = timelineItems.filter(i => i.isPast);
    const currentOrFuture = timelineItems.filter(i => !i.isPast);
    const lastPast = pastItems.length > 0 ? [pastItems[pastItems.length - 1]] : [];
    const combined = [...lastPast, ...currentOrFuture].slice(0, 4);
    return combined.length > 0 ? combined : timelineItems.slice(-3);
  }, [timelineItems, showAllTimeline]);

  const handleEditClick = (lb) => {
    if (lb?.status === 'Disetujui') {
      const ok = window.confirm('Logbook ini sudah berstatus Disetujui. Jika diubah, status persetujuan perlu ditinjau ulang oleh Reviewer. Lanjutkan edit?');
      if (!ok) return;
    }
    onEditLogbook(lb);
  };

  return (
    <div ref={dashboardRootRef} className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 pb-20 relative">
      <div className="bg-gradient-to-b from-slate-900 via-indigo-950 to-indigo-900 text-white rounded-b-[2.5rem] px-6 pt-6 sm:pt-8 pb-24 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/20 rounded-full blur-3xl mix-blend-screen"></div>
        <div className="gsap-mhs-hero max-w-6xl mx-auto w-full relative z-10 mb-2">
          <div className="flex items-center justify-between gap-3 mb-3">
            <p className="text-indigo-200 font-bold text-[11px] sm:text-xs tracking-wider uppercase whitespace-nowrap">
              Dashboard Mahasiswa
            </p>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Theme Toggle */}
              <ThemeToggle 
                mode={themeMode} 
                onToggle={onToggleTheme} 
                className="w-9 h-9 sm:w-11 sm:h-11 bg-white/10 dark:bg-slate-700/50 text-white dark:text-slate-200 hover:bg-white/20 dark:hover:bg-slate-700 backdrop-blur-md border border-white/20 dark:border-slate-600 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all"
              />

              {/* Tombol Bantuan Status Logbook & Laporan */}
              <button
                type="button"
                onClick={() => setShowHelpModal(true)}
                title="Status Logbook & Laporan"
                className="w-9 h-9 sm:w-11 sm:h-11 bg-white/10 dark:bg-slate-700/50 text-white dark:text-slate-200 hover:bg-white/20 dark:hover:bg-slate-700 backdrop-blur-md border border-white/20 dark:border-slate-600 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>

              {/* Tombol Instal Pintasan & Notifikasi */}
              <button
                type="button"
                onClick={() => setShowAppModal(true)}
                title="Instal Aplikasi & Notifikasi"
                className="relative w-9 h-9 sm:w-11 sm:h-11 bg-white/10 dark:bg-slate-700/50 text-white dark:text-slate-200 hover:bg-white/20 dark:hover:bg-slate-700 backdrop-blur-md border border-white/20 dark:border-slate-600 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all cursor-pointer"
              >
                <Smartphone className="w-4 h-4 sm:w-5 sm:h-5" />
                {pushStatus === 'subscribed' && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full border-2 border-slate-900"></span>
                )}
              </button>

              {/* Tombol Profil */}
              <button 
                onClick={onEditProfile} 
                title="Profil Saya" 
                className="w-9 h-9 sm:w-11 sm:h-11 bg-white/10 dark:bg-slate-700/50 text-white dark:text-slate-200 hover:bg-white/20 dark:hover:bg-slate-700 backdrop-blur-md border border-white/20 dark:border-slate-600 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all cursor-pointer"
              >
                <User className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>

              {/* Tombol Keluar */}
              <button 
                onClick={() => {
                  if (window.confirm('Yakin ingin keluar dari akun?')) onLogout();
                }} 
                title="Keluar" 
                className="ml-0.5 w-9 h-9 sm:w-11 sm:h-11 bg-rose-500/25 hover:bg-rose-500/80 text-rose-100 hover:text-white backdrop-blur-md border border-rose-400/30 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all cursor-pointer"
              >
                <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">{profile.nama || 'Mahasiswa'}</h1>
            <p className="text-xs sm:text-sm text-indigo-300 mt-1 flex items-center gap-1.5 font-medium">
              <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">{profile.mitra || 'Belum ada Mitra'}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="gsap-mhs-summary px-6 -mt-16 relative z-20 mb-6 max-w-6xl mx-auto w-full">
        <div 
          onClick={onViewAllLogs}
          role="button"
          tabIndex={0}
          className="bg-white dark:bg-slate-800 rounded-[2rem] p-6 shadow-xl shadow-indigo-900/5 border border-slate-100 dark:border-slate-700 flex justify-between items-center cursor-pointer hover:shadow-2xl hover:shadow-indigo-500/10 hover:-translate-y-1 active:scale-95 transition-all duration-300 group"
        >
          <div className="text-center flex-1">
            <div className="w-10 h-10 mx-auto bg-indigo-50 dark:bg-indigo-500/20 rounded-full flex items-center justify-center mb-2 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-500/30 transition-colors">
              <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="text-2xl font-black text-slate-800 dark:text-slate-100">{logbooks.filter(lb => lb.status === 'Disetujui').length}</p>
            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mt-1">Disetujui</p>
          </div>
          <div className="w-px h-16 bg-slate-100 dark:bg-slate-700 mx-2"></div>
          <div className="text-center flex-1">
            <div className="w-10 h-10 mx-auto bg-emerald-50 dark:bg-emerald-500/20 rounded-full flex items-center justify-center mb-2 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-500/30 transition-colors">
              <Clock className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-2xl font-black text-slate-800 dark:text-slate-100">{totalJam}</p>
            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mt-1">Tercatat</p>
          </div>
          <div className="w-px h-16 bg-slate-100 dark:bg-slate-700 mx-2"></div>
          <div className="text-center flex-1">
            <div className="w-10 h-10 mx-auto bg-amber-50 dark:bg-amber-500/20 rounded-full flex items-center justify-center mb-2 group-hover:bg-amber-100 dark:group-hover:bg-amber-500/30 transition-colors">
              <Activity className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="text-xl font-black text-slate-800 dark:text-slate-100">
              {logbooks.length}
            </p>
            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mt-1">Total Log</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-6 max-w-6xl mx-auto w-full">
        {revisiCount > 0 && (
          <div className="gsap-mhs-reveal mb-6 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-[1.75rem] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-900/50 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-rose-900 dark:text-rose-200">
                  Ada {revisiCount} logbook perlu diperbaiki
                </p>
                <p className="text-xs font-medium text-rose-700 dark:text-rose-300/90 mt-0.5">
                  Reviewer mengembalikan logbook Anda dengan catatan revisi. Segera periksa dan kirim ulang.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setLogbookFilter('revisi');
                document.getElementById('logbook-terbaru-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors shrink-0 self-start sm:self-center"
            >
              Lihat Logbook Revisi
            </button>
          </div>
        )}

        {(laporanAkhir?.status || '').includes('Revisi') && (
          <div className="gsap-mhs-reveal mb-6 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-[1.75rem] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-900/50 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-rose-900 dark:text-rose-200">
                  Laporan Akhir perlu diperbaiki ({laporanAkhir.status})
                </p>
                <p className="text-xs font-medium text-rose-700 dark:text-rose-300/90 mt-0.5">
                  {laporanAkhir.catatanRevisi ? `Catatan: "${laporanAkhir.catatanRevisi}"` : 'Reviewer mengembalikan Laporan Akhir Anda untuk diperbaiki.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onViewLaporan}
              className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors shrink-0 self-start sm:self-center"
            >
              Perbaiki Laporan
            </button>
          </div>
        )}

        <div className="flex flex-col lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
          {visibleTimeline.length > 0 && (
            <div className="gsap-mhs-reveal lg:col-start-6 lg:col-span-7 lg:row-start-1 mb-6 lg:mb-0">
              <div className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-500 shrink-0" />
                    Timeline Kegiatan
                  </h2>
                  {timelineItems.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllTimeline(v => !v)}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 px-3 py-1.5 rounded-xl transition-colors shrink-0"
                    >
                      {showAllTimeline ? 'Ringkas' : `Lihat Semua (${timelineItems.length})`}
                    </button>
                  )}
                </div>

                <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                  {visibleTimeline.map((item) => {
                    const dateLabel = item.tanggalMulai && item.tanggalSelesai && item.tanggalSelesai !== item.tanggalMulai
                      ? `${formatDateIndoShort(item.tanggalMulai)} – ${formatDateIndoShort(item.tanggalSelesai)}`
                      : (item.tanggalMulai ? formatDateIndoShort(item.tanggalMulai) : 'Pengumuman');

                    return (
                      <div
                        key={item.id}
                        className={`relative p-3.5 rounded-2xl border transition-all ${
                          item.isPast
                            ? 'bg-slate-50/70 dark:bg-slate-900/50 border-slate-100 dark:border-slate-700/60 opacity-60'
                            : item.isActive
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/60 shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-900/80 border-slate-100 dark:border-slate-700'
                        }`}
                      >
                        {item.isPast ? (
                          <span className="absolute -left-[24px] top-4 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                            <CheckCircle className="w-2.5 h-2.5" />
                          </span>
                        ) : item.isActive ? (
                          <span className="absolute -left-[23px] top-4 w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white dark:border-slate-800 ring-4 ring-indigo-500/20" />
                        ) : (
                          <span className="absolute -left-[22px] top-4 w-3 h-3 rounded-full bg-white dark:bg-slate-800 border-2 border-slate-400 dark:border-slate-500" />
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className={`text-[10px] font-bold ${item.isPast ? 'text-slate-400 dark:text-slate-500' : 'text-indigo-600 dark:text-indigo-400'}`}>
                            {dateLabel}
                          </span>
                          {item.isActive && (
                            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                              Berlangsung{item.daysLeft !== null ? (item.daysLeft === 0 ? ' • Hari terakhir' : ` • ${item.daysLeft} hari lagi`) : ''}
                            </span>
                          )}
                          {item.isPast && (
                            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                              Selesai
                            </span>
                          )}
                          {!item.isPast && !item.isActive && item.daysUntilStart !== null && item.daysUntilStart <= 7 && (
                            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                              H-{item.daysUntilStart}
                            </span>
                          )}
                          {item.kategori === 'penting' && !item.isPast && (
                            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300">
                              Penting
                            </span>
                          )}
                          {item.kategori === 'pengingat' && !item.isPast && (
                            <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                              Pengingat
                            </span>
                          )}
                        </div>

                        <p className={`text-sm font-bold leading-snug ${item.isPast ? 'text-slate-600 dark:text-slate-400' : 'text-slate-800 dark:text-slate-100'}`}>
                          {item.judul}
                        </p>
                        {item.deskripsi && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                            {item.deskripsi}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="lg:col-start-1 lg:col-span-5 lg:row-start-1 lg:row-span-2">
        <div className="flex justify-between items-center mb-4 mt-2">
          <h2 className="text-lg font-extrabold text-slate-800 dark:text-slate-100">Progres Rekognisi</h2>
          <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 rounded-lg uppercase tracking-wide">1 SKS = 45 Jam</span>
        </div>

        {/* Kartu Ringkas Status Laporan Akhir */}
        <button
          type="button"
          onClick={onViewLaporan}
          className="gsap-mhs-reveal w-full text-left bg-white dark:bg-slate-800 p-4 rounded-[1.5rem] shadow-sm border border-slate-100 dark:border-slate-700 hover:border-indigo-200 dark:hover:border-indigo-700 transition-colors mb-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              laporanAkhir?.status === 'Disetujui'
                ? 'bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400'
                : (laporanAkhir?.status || '').includes('Revisi')
                  ? 'bg-rose-50 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400'
                  : laporanAkhir?.status
                    ? 'bg-amber-50 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
            }`}>
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Laporan Akhir</p>
              <p className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 truncate">
                {isLaporanLoading ? 'Memuat...' : (laporanAkhir?.status || 'Belum Diunggah')}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0 flex items-center gap-0.5">
            {laporanAkhir ? 'Lihat' : 'Unggah'} <ChevronRight className="w-4 h-4" />
          </span>
        </button>

        {overallProgress.totalTargetHours > 0 && (
          <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700 mb-5">
            <div className="flex justify-between items-baseline mb-2">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Target Total Penugasan</p>
              <p className="text-xs font-bold text-indigo-600">{overallProgress.hoursPercentage}%</p>
            </div>
            <div className="flex items-baseline gap-1.5 mb-3">
              <span className="text-2xl font-black text-slate-800 dark:text-slate-100">{overallProgress.totalCurrentHours}</span>
              <span className="text-sm font-bold text-slate-400 dark:text-slate-500">/ {overallProgress.totalTargetHours} Jam</span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden mb-1">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-out ${overallProgress.hoursPercentage >= 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                style={{ width: `${overallProgress.hoursPercentage}%` }}
              ></div>
            </div>

            {overallProgress.timePercentage !== null && (
              <>
                <div className="border-t border-slate-100 dark:border-slate-700 mt-4 pt-4">
                  <div className="flex justify-between items-baseline mb-2">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" /> Progres Waktu Penugasan
                    </p>
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{overallProgress.timePercentage}%</p>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden mb-2">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-all duration-1000 ease-out"
                      style={{ width: `${overallProgress.timePercentage}%` }}
                    ></div>
                  </div>
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500">
                    Hari ke-{overallProgress.daysElapsed} dari {overallProgress.daysTotal} hari
                    {overallProgress.daysRemaining > 0 ? ` • ${overallProgress.daysRemaining} hari tersisa` : ' • Periode selesai'}
                  </p>
                </div>

                {overallProgress.hoursPercentage < overallProgress.timePercentage && (
                  <div className="mt-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800/40 rounded-xl px-3 py-2.5 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 leading-relaxed">
                      Progres jam ({overallProgress.hoursPercentage}%) masih di bawah progres waktu ({overallProgress.timePercentage}%). Pertimbangkan menambah intensitas pengisian logbook.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-2 gap-4 mb-8">
          {mkProgress.map(mk => (
            <div key={mk.id} className="gsap-mk-card bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700 flex flex-col items-center justify-center relative overflow-hidden group hover:shadow-md transition-shadow">
              <div className="relative w-20 h-20 mb-3">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path strokeDasharray="100, 100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#F1F5F9" strokeWidth="3" />
                  <path 
                    strokeDasharray={`${mk.percentage}, 100`} 
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" 
                    fill="none" 
                    stroke={mk.percentage === 100 ? "#10B981" : "#6366F1"} 
                    strokeWidth="3.5" 
                    strokeLinecap="round"
                    className="transition-all duration-1000 ease-out" 
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-black text-slate-800 dark:text-slate-100">{mk.percentage}%</span>
                </div>
              </div>
              <p className="text-xs font-bold text-center text-slate-700 dark:text-slate-200 line-clamp-2 h-8 leading-tight">{mk.nama}</p>
              <div className="mt-2 text-[10px] font-bold text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900 px-3 py-1 rounded-full w-full text-center">
                {mk.currentHours}/{mk.targetHours} Jam
              </div>
            </div>
          ))}
          {mkProgress.length === 0 && (
             <div className="col-span-2 text-center p-6 bg-slate-100 dark:bg-slate-700 rounded-[2rem] border-2 border-dashed border-slate-200 dark:border-slate-600">
                <BookOpen className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Belum ada matkul direkognisi.</p>
                <button onClick={onEditProfile} className="mt-3 text-xs font-bold text-indigo-600 bg-white dark:bg-slate-800 px-4 py-2 rounded-xl shadow-sm">Tambah Matkul</button>
             </div>
          )}
        </div>
          </div>

          <div className={`lg:col-start-6 lg:col-span-7 ${visibleTimeline.length > 0 ? 'lg:row-start-2' : 'lg:row-start-1'}`}>
        {localDraftsProp && localDraftsProp.length > 0 && (
          <div className="mb-8">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                Draf Tersimpan
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 rounded-lg">{localDraftsProp.length}</span>
              </h2>
              <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Belum dikirim</span>
            </div>
            <div className="space-y-3">
              {localDraftsProp.map(draft => (
                <div key={draft.localDraftId} className="bg-amber-50/70 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-200/80 dark:border-amber-800/50 flex items-center gap-3">
                  <div className="bg-white dark:bg-slate-800 w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 border border-amber-100 dark:border-amber-800/50">
                    <FileText className="w-5 h-5 text-amber-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                      {draft.kegiatan?.length ? draft.kegiatan.join(', ') : 'Logbook belum diberi judul'}
                    </p>
                    <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wide mt-0.5">
                      {formatDateIndoShort(draft.tanggal)} • Tersimpan di perangkat ini saja
                    </p>
                  </div>
                  <button 
                    onClick={() => onEditLocalDraft(draft)} 
                    className="px-3 py-2 bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700 rounded-xl text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors shrink-0"
                  >
                    Lanjutkan
                  </button>
                  <button 
                    onClick={() => onDiscardLocalDraft(draft.localDraftId)} 
                    className="p-2 text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors shrink-0"
                    title="Hapus draf"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div id="logbook-terbaru-section" className="flex justify-between items-center mb-3 scroll-mt-4">
          <h2 className="text-lg font-extrabold text-slate-800 dark:text-slate-100">Logbook Terbaru</h2>
          <div className="flex gap-2">
            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={isLogbooksLoading || isLaporanLoading}
                title="Muat ulang data terbaru"
                className="text-[10px] font-bold flex items-center gap-1 px-2.5 py-1.5 rounded-xl transition-colors bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${(isLogbooksLoading || isLaporanLoading) ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button 
              onClick={onViewAllLogs} 
              className="text-[10px] font-bold flex items-center gap-1 px-3 py-1.5 rounded-xl transition-colors bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:bg-slate-600"
            >
              Lihat Semua
            </button>
            <button 
              onClick={openReminderModal} 
              disabled={isReminding}
              className={`text-[10px] font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-colors
                ${isReminding ? 'bg-slate-200 dark:bg-slate-600 text-slate-500 dark:text-slate-400 cursor-not-allowed' : 'text-indigo-600 bg-indigo-50 hover:bg-indigo-100'}`}
            >
              <Bell className={`w-3.5 h-3.5 ${isReminding ? 'animate-bounce' : ''}`} /> 
              {isReminding ? 'Proses...' : 'Reminder'}
            </button>
          </div>
        </div>

        {logbooks.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3 no-scrollbar">
            {getLogbookFilterChips(logbooks).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setLogbookFilter(chip.id)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors flex items-center gap-1.5 ${
                  logbookFilter === chip.id
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {chip.label}
                {chip.count > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${logbookFilter === chip.id ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-300'}`}>
                    {chip.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-4">
          <TopPreloaderBar active={(isLogbooksLoading && logbooks.length === 0) || isLaporanLoading} />
          {showLogbookSkeleton && <LogbookCardsSkeleton count={3} />}
          {logbooks
            .filter((lb) => matchesLogbookStatusFilter(lb, logbookFilter))
            .slice(0, 5)
            .map(lb => (
            <div key={lb.id} className={`gsap-logbook-card relative bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border transition-colors group overflow-hidden
              ${lb.status.includes('Revisi') ? 'border-rose-200 shadow-rose-100/50' : 'border-slate-100 dark:border-slate-700 hover:border-indigo-100'}`}>
              
              {lb.status.includes('Revisi') && lb.catatanRevisi && (
                <div className="mb-4 bg-rose-50 dark:bg-rose-950/30 p-3.5 rounded-xl border border-rose-100 dark:border-rose-800/50 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0" />
                  <div>
                    <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-widest mb-1">Catatan Reviewer:</p>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200 leading-snug">{lb.catatanRevisi}</p>
                  </div>
                </div>
              )}

              <div className="flex gap-4">
                <div className="bg-slate-50 dark:bg-slate-900 group-hover:bg-indigo-50 w-14 h-14 rounded-2xl flex flex-col items-center justify-center flex-shrink-0 transition-colors border border-slate-100 dark:border-slate-700 group-hover:border-indigo-100">
                  <span className="text-base font-black text-slate-700 dark:text-slate-200 group-hover:text-indigo-600">{parseSafeDate(lb.tanggal).getDate()}</span>
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 group-hover:text-indigo-400 uppercase tracking-widest">{parseSafeDate(lb.tanggal).toLocaleString('id-ID', { month: 'short' })}</span>
                </div>
                <div className="flex-1 min-w-0 flex flex-col justify-center">
                  <h3 className="font-bold text-slate-800 dark:text-slate-100 truncate mb-1">{lb.kegiatan.join(', ')}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mb-2 font-medium">{lb.deskripsi}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-[9px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(lb.status)}`}>
                      {lb.status}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 flex items-center gap-1 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 rounded-md">
                      <Clock className="w-3 h-3" /> {lb.durasi} Jam
                    </span>
                  </div>
                </div>
              </div>

              {lb.foto && lb.foto.length > 0 && (
                <div className="flex gap-2 flex-wrap mt-3">
                  {lb.foto.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightbox({ images: lb.foto.map(getSafeImageUrl), index: idx })}
                      className="focus:outline-none group/thumb"
                      title="Lihat dokumentasi"
                    >
                      <img
                        loading="lazy"
                        src={getSafeImageUrl(img)}
                        alt={`Bukti ${idx + 1}`}
                        className="w-11 h-11 object-cover rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm group-hover/thumb:opacity-85 transition-opacity"
                      />
                    </button>
                  ))}
                </div>
              )}


              <div className="flex gap-2 mt-4 pt-4 border-t border-slate-50 dark:border-slate-700/70">
                  <button onClick={() => handleEditClick(lb)} className="flex-1 py-2.5 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors">
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button onClick={() => setConfirmDeleteId(lb.id)} className="flex-1 py-2.5 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors">
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
              </div>


              {confirmDeleteId === lb.id && (
                <div className="absolute inset-0 bg-white/95 dark:bg-slate-800/95 backdrop-blur-sm flex flex-col items-center justify-center gap-3 z-10 animate-in fade-in zoom-in-95 duration-200 rounded-[2rem] px-4 text-center">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {lb.status === 'Disetujui'
                      ? 'Perhatian: Logbook ini sudah Disetujui! Yakin hapus?'
                      : 'Yakin hapus logbook ini?'}
                  </p>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => handleConfirmDelete(lb.id)} 
                      disabled={deletingId === lb.id}
                      className="px-5 py-2.5 bg-rose-500 text-white text-xs font-bold rounded-xl shadow-sm hover:bg-rose-600 transition-colors flex items-center gap-2 disabled:opacity-70"
                    >
                      {deletingId === lb.id ? <ButtonSpinner className="w-4 h-4" /> : null} Ya, Hapus
                    </button>
                    <button onClick={() => setConfirmDeleteId(null)} disabled={deletingId === lb.id} className="px-5 py-2.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl hover:bg-slate-200 dark:bg-slate-600 transition-colors disabled:opacity-50">Batal</button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {!isLogbooksLoading && logbooks.length === 0 && (
            <div className="text-center p-8 sm:p-10 bg-white dark:bg-slate-800 rounded-[2rem] border-2 border-dashed border-slate-200 dark:border-slate-600 flex flex-col items-center">
              <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-900/20 rounded-full flex items-center justify-center mb-4">
                <FileText className="w-10 h-10 text-indigo-400 dark:text-indigo-500" />
              </div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-1">Belum ada aktivitas.</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 text-center max-w-[250px] leading-relaxed">
                Mulai catat kegiatanmu agar mempermudah dalam proses rekognisi.
              </p>
              <button 
                onClick={onNewLogbook}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3.5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition-all active:scale-95 w-full sm:w-auto"
              >
                <Plus className="w-5 h-5" /> Tulis Logbook Pertamamu
              </button>
            </div>
          )}
        </div>
          </div>
        </div>
      </div>

      {/* BOTTOM NAVIGATION BAR */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/90 dark:bg-slate-800/90 backdrop-blur-xl border-t border-slate-100 dark:border-slate-700 px-8 md:px-16 lg:px-24 py-3 flex justify-between items-center z-50 safe-area-bottom shadow-[0_-15px_30px_-15px_rgba(0,0,0,0.05)] print:hidden">
        
        {/* Tombol Beranda */}
        <button 
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} 
          className="flex flex-col items-center gap-1.5 text-indigo-600 dark:text-indigo-400 transition-colors"
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-bold uppercase tracking-wider">Beranda</span>
        </button>

        {/* Tombol FAB + Logbook */}
        <div className="relative -top-8">
            <button 
              onClick={onNewLogbook}
              className="w-16 h-16 bg-slate-900 dark:bg-indigo-600 text-white rounded-[2rem] shadow-xl shadow-slate-900/30 dark:shadow-indigo-900/40 flex items-center justify-center hover:bg-slate-800 dark:hover:bg-indigo-500 hover:scale-105 active:scale-95 transition-all ring-4 ring-slate-50 dark:ring-slate-900"
            >
              <Plus className="w-8 h-8" />
            </button>
            <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest whitespace-nowrap">
              Logbook
            </span>
        </div>

        {/* Tombol Laporan */}
        <button 
          onClick={onViewLaporan} 
          className="flex flex-col items-center gap-1.5 text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
        >
          <FileText className="w-5 h-5" />
          <span className="text-[10px] font-bold uppercase tracking-wider">Laporan</span>
        </button>
        
      </div>

      {reminderModal.isOpen && (
        <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-800 w-full sm:max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-6 shadow-2xl border border-slate-100 dark:border-slate-700 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <Bell className="w-5 h-5 text-indigo-500" /> Kirim Reminder Review
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tautan review akan dikirim lewat WhatsApp & Email ke pembimbing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isReminding && setReminderModal(prev => ({ ...prev, isOpen: false }))}
                className="p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-700 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">Menunggu Mentor:</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">{pendingMentorCount} logbook</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">Menunggu DPL:</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">{pendingDplCount} logbook</span>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-700 pt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                <p><span className="font-bold">Mentor:</span> {profile.mentorNama || '-'} ({profile.mentorWa || 'WA kosong'} • {profile.mentorEmail || 'Email kosong'})</p>
                <p><span className="font-bold">DPL:</span> {profile.dplNama || '-'} ({profile.dplWa || 'WA kosong'} • {profile.dplEmail || 'Email kosong'})</p>
              </div>
            </div>

            {(!profile.mentorEmail && !profile.dplNuptk) && (
              <div className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 rounded-2xl p-3.5 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
                <span>Data kontak Mentor & DPL belum lengkap di Profil.</span>
                <button
                  type="button"
                  onClick={() => { setReminderModal(prev => ({ ...prev, isOpen: false })); onEditProfile(); }}
                  className="px-3 py-1.5 bg-rose-600 text-white rounded-xl font-bold shrink-0"
                >
                  Lengkapi Profil
                </button>
              </div>
            )}

            {!reminderModal.result && (
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Pilih Tujuan Pengiriman</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'auto', label: 'Yang Menunggu' },
                    { id: 'mentor', label: 'Mentor Saja' },
                    { id: 'dpl', label: 'DPL Saja' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isReminding}
                      onClick={() => setReminderModal(prev => ({ ...prev, targetRole: opt.id }))}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-colors ${
                        reminderModal.targetRole === opt.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {reminderModal.error && (
              <div className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 rounded-2xl p-3.5 text-xs text-rose-700 dark:text-rose-200">
                {reminderModal.error}
              </div>
            )}

            {reminderModal.result && (
              <div className="space-y-2.5">
                {reminderModal.result.noPending ? (
                  <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                    {reminderModal.result.message}
                  </div>
                ) : (
                  (reminderModal.result.results || []).map((r, idx) => {
                    const via = r.type === 'wa' ? 'WhatsApp' : 'Email';
                    if (r.success) {
                      return (
                        <div key={idx} className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-3.5 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                          <p className="font-bold flex items-center gap-1.5 mb-1">
                            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" /> {r.role} • {via} Berhasil Dikirim
                          </p>
                          <p>
                            Terkirim ke <b>{r.nama}</b> ({r.target}) pada <b>{r.sentAtLabel}</b>.
                            {r.nextAllowedLabel && <> Pengiriman ulang dapat dilakukan setelah 3×24 jam, yaitu pada <b>{r.nextAllowedLabel}</b>.</>}
                          </p>
                        </div>
                      );
                    }
                    if (r.skipped) {
                      return (
                        <div key={idx} className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-2xl p-3.5 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                          <p className="font-bold flex items-center gap-1.5 mb-1">
                            <Clock className="w-4 h-4 text-amber-600 shrink-0" /> {r.role} • {via} {r.dailyLimitReached ? 'Kuota Harian Habis' : 'Sudah Pernah Dikirim'}
                          </p>
                          <p>
                            {r.error || 'Sudah dikirimi reminder dalam 3×24 jam terakhir.'}
                            {!r.dailyLimitReached && r.sisaJam ? ` (sekitar ${r.sisaJam} jam lagi)` : ''}
                          </p>
                        </div>
                      );
                    }
                    return (
                      <div key={idx} className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 rounded-2xl p-3.5 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                        <p className="font-bold flex items-center gap-1.5 mb-1">
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" /> {r.role} • {via} Gagal Terkirim
                        </p>
                        <p>
                          Pengiriman melalui <b>{via}</b> ke {r.target} saat ini tidak berfungsi atau gagal ({r.error || 'layanan bermasalah'}). Silakan coba lagi nanti atau periksa penulisan nomor/email di Profil.
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isReminding}
                onClick={() => setReminderModal(prev => ({ ...prev, isOpen: false }))}
                className="px-5 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={isReminding || !!reminderContactConflict || (!profile.mentorEmail && !profile.dplNuptk)}
                onClick={() => handleSendReminder(reminderModal.targetRole)}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isReminding ? <><ButtonSpinner className="w-4 h-4" /> Mengirim...</> : <><Send className="w-4 h-4" /> {reminderModal.result ? 'Kirim Ulang / Cek Lagi' : 'Kirim Reminder'}</>}
              </button>
            </div>
          </div>
        </div>
      )}
      <PhotoLightbox
        images={lightbox.images}
        index={lightbox.index}
        onClose={() => setLightbox({ images: [], index: -1 })}
        onChangeIndex={(idx) => setLightbox(prev => ({ ...prev, index: idx }))}
      />
      {showHelpModal && <StatusHelpModal onClose={() => setShowHelpModal(false)} panduanContent={panduanContent} />}
      {showAppModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[120] flex items-end sm:items-center justify-center sm:p-6">
          <div className="bg-white dark:bg-slate-800 rounded-t-[2rem] sm:rounded-[2rem] p-6 w-full sm:max-w-md shadow-2xl border border-slate-100 dark:border-slate-700 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-indigo-600 dark:text-indigo-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-slate-100">Instal Pintasan & Notifikasi</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Buka lebih cepat & terima info review otomatis</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAppModal(false)}
                className="p-1.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-xl text-slate-500 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Bagian Notifikasi */}
            <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 rounded-2xl p-4 space-y-2.5">
              <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-indigo-500" /> Notifikasi Status Review
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Aktifkan notifikasi agar langsung muncul di HP/laptop saat Mentor atau DPL menyetujui maupun meminta revisi Logbook & Laporan Akhir Anda.
              </p>
              {pushStatus === 'subscribed' ? (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 shrink-0" /> Notifikasi Aktif
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleTestStudentPush}
                      disabled={isTestingPush}
                      className="px-3 py-1.5 bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 text-emerald-800 dark:text-emerald-200 rounded-xl text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      {isTestingPush ? 'Mengirim...' : 'Tes Notifikasi'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisableStudentPush}
                      disabled={isTogglingPush}
                      title="Matikan notifikasi di perangkat ini"
                      className="p-1.5 text-slate-400 hover:text-rose-500 rounded-xl transition-colors"
                    >
                      <BellOff className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : pushStatus === 'ios-needs-pwa' ? (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-200">
                  Khusus iPhone/iPad: tambahkan SIDAMPAK ke <b>Layar Utama</b> terlebih dahulu (lihat langkah di bawah), lalu buka dari ikon tersebut untuk mengaktifkan notifikasi.
                </div>
              ) : pushStatus !== 'unsupported' && pushStatus !== 'checking' ? (
                <button
                  type="button"
                  onClick={handleEnableStudentPush}
                  disabled={isTogglingPush}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {isTogglingPush ? <ButtonSpinner className="w-4 h-4" /> : <Bell className="w-4 h-4 shrink-0" />}
                  {pushStatus === 'denied'
                    ? 'Notifikasi Diblokir (Cek Pengaturan Browser)'
                    : pushStatus === 'in-app-browser'
                      ? 'Buka di Chrome/Safari untuk Notifikasi'
                      : 'Aktifkan Notifikasi HP / Laptop'}
                </button>
              ) : (
                <p className="text-[11px] text-slate-400">Browser ini belum mendukung notifikasi push.</p>
              )}
            </div>

            {/* Bagian Instal Aplikasi / Buat Pintasan */}
            {!isStandaloneApp && (
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">Buat Pintasan / Instal Aplikasi</p>
                {deferredInstallPrompt && (
                  <button
                    type="button"
                    onClick={handleStudentInstall}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
                  >
                    <Smartphone className="w-4 h-4" /> Instal Aplikasi Sekarang
                  </button>
                )}
                <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700">
                    <p className="font-bold text-slate-800 dark:text-slate-100 mb-0.5">HP Android (Chrome)</p>
                    <p>Ketuk <b>titik tiga (⋮)</b> di kanan atas, lalu pilih <b>Tambahkan ke layar utama</b> atau <b>Instal aplikasi</b>.</p>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700">
                    <p className="font-bold text-slate-800 dark:text-slate-100 mb-0.5">iPhone / iPad (Safari)</p>
                    <p>Ketuk ikon <b>Bagikan (kotak panah ke atas)</b>, lalu pilih <b>Tambah ke Layar Utama</b>.</p>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700">
                    <p className="font-bold text-slate-800 dark:text-slate-100 mb-0.5">Laptop / Komputer</p>
                    <p>Klik ikon <b>Instal</b> di ujung kanan kolom alamat browser, atau tekan <b>Ctrl + D</b> untuk simpan Bookmark.</p>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAppModal(false)}
              className="w-full py-3 bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold rounded-xl text-xs sm:text-sm"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
// 4.5. Logbook Table View (Datatable)
const LogbookTableView = ({ logbooks, onBack, profile, onEditLogbook, onDeleteLogbook, showToast }) => {
  const tableRootRef = useRef(null);
  const [searchTerm, setSearchTerm] = useState('');
  useStudentGsap(tableRootRef, [searchTerm]);
  const [entriesPerPage, setEntriesPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState({ key: 'tanggal', direction: 'desc' });
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('semua');
  const [lightbox, setLightbox] = useState({ images: [], index: -1 });
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const handleEditClick = (lb) => {
    if (lb?.status === 'Disetujui') {
      const ok = window.confirm('Logbook ini sudah berstatus Disetujui. Jika diubah, status persetujuan perlu ditinjau ulang oleh Reviewer. Lanjutkan edit?');
      if (!ok) return;
    }
    onEditLogbook && onEditLogbook(lb);
  };
  const handleConfirmDelete = async (id) => {
    setDeletingId(id);
    try {
      await onDeleteLogbook(id);
      showToast && showToast('Logbook berhasil dihapus.', 'success');
    } catch (err) {
      showToast && showToast(err.message || 'Gagal menghapus logbook.', 'error');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const formatPemetaan = (pemetaanMk) => {
    if (!pemetaanMk || pemetaanMk.length === 0) return '-';
    return pemetaanMk.map(pem => {
      // Cocokkan pakai kodeMk (stabil), bukan mkId (ID baris, berubah
      // tiap Bagian 2 disimpan ulang) -- lihat catatan di mkProgress
      // DashboardView.
      const mk = profile?.mataKuliah?.find(m => m.kode === pem.kodeMk);
      return mk ? `${mk.nama} (${pem.jam} Jam)` : `Unknown (${pem.jam} Jam)`;
    }).join(', ');
  };

  const mkProgress = useMemo(() => {
    if (!profile?.mataKuliah) return [];
    return profile.mataKuliah.map(mk => {
      const targetHours = parseInt(mk.sks) * 45;
      const logbooksTerkait = logbooks.filter(lb => lb.status !== 'Draf' && lb.pemetaanMk?.some(m => m.kodeMk === mk.kode));
      
      const currentHours = logbooksTerkait.reduce((total, lb) => {
        const mapped = lb.pemetaanMk?.find(m => m.kodeMk === mk.kode);
        return total + (mapped ? Number(mapped.jam) : 0);
      }, 0);
      
      const percentage = Math.min(100, Math.round((currentHours / targetHours) * 100)) || 0;
      return { 
        ...mk, 
        targetHours, 
        currentHours, 
        percentage, 
        jumlahLogbook: logbooksTerkait.length 
      };
    });
  }, [profile, logbooks]);

  const sortedData = useMemo(() => {
    let sortableItems = [...logbooks];
    if (sortConfig !== null) {
      sortableItems.sort((a, b) => {
        let aValue = a[sortConfig.key];
        let bValue = b[sortConfig.key];
        
        if (sortConfig.key === 'kegiatan') {
          aValue = a.kegiatan.join(', ');
          bValue = b.kegiatan.join(', ');
        }
        
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return sortableItems;
  }, [logbooks, sortConfig]);

  const filteredData = useMemo(() => {
    const term = (searchTerm || '').toLowerCase();
    return sortedData.filter(log => {
      if (!matchesLogbookStatusFilter(log, statusFilter)) return false;
      return (
        (log.deskripsi || '').toLowerCase().includes(term) ||
        (log.kegiatan || []).join(', ').toLowerCase().includes(term) ||
        (log.status || '').toLowerCase().includes(term)
      );
    });
  }, [sortedData, searchTerm, statusFilter]);

  const indexOfLastEntry = currentPage * entriesPerPage;
  const indexOfFirstEntry = indexOfLastEntry - entriesPerPage;
  const currentEntries = entriesPerPage === 'all' ? filteredData : filteredData.slice(indexOfFirstEntry, indexOfLastEntry);
  const totalPages = entriesPerPage === 'all' ? 1 : Math.ceil(filteredData.length / entriesPerPage);
  const exportableData = useMemo(() => filteredData.filter(lb => lb.status !== 'Draf'), [filteredData]);

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const escapeCsvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const escapeHtml = (val) => String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const exportToCSV = () => {
    if (exportableData.length === 0) {
      showToast && showToast('Tidak ada logbook non-draf untuk diekspor.', 'error');
      return;
    }

    const profileInfo = [
      [escapeCsvCell('Nama Mahasiswa'), escapeCsvCell(profile.nama || '-')].join(','),
      [escapeCsvCell('NIM'), escapeCsvCell(profile.nim || '-')].join(','),
      [escapeCsvCell('Prodi'), escapeCsvCell(profile.prodi || '-')].join(','),
      [escapeCsvCell('Nama Mentor'), escapeCsvCell(profile.mentorNama || '-')].join(','),
      [escapeCsvCell('Nama DPL'), escapeCsvCell(profile.dplNama || '-')].join(','),
      [escapeCsvCell('Mitra Penugasan'), escapeCsvCell(profile.mitra || '-')].join(','),
      ''
    ];

    const headers = ['Tanggal', 'Kegiatan', 'Durasi (Jam)', 'Deskripsi', 'Dokumentasi', 'Pemetaan Matkul', 'Status', 'Paraf Mentor'].map(escapeCsvCell);
    const rows = exportableData.map(lb => [
      escapeCsvCell(formatDateIndoShort(lb.tanggal)),
      escapeCsvCell((lb.kegiatan || []).join(', ')),
      escapeCsvCell(lb.durasi),
      escapeCsvCell(lb.deskripsi),
      escapeCsvCell(lb.foto?.length ? `${lb.foto.length} Foto` : '-'),
      escapeCsvCell(formatPemetaan(lb.pemetaanMk)),
      escapeCsvCell(lb.status),
      escapeCsvCell('')
    ]);

    const rekapHeader = ['', '', '', '', '', '', '', ''];
    const rekapTitle = [escapeCsvCell('REKAPITULASI PROGRES REKOGNISI SKS'), '', '', '', '', '', '', ''];
    const rekapCols = ['Kode MK', 'Nama MK', 'SKS', 'Jumlah Logbook', 'Capaian Jam', 'Persentase (%)'].map(escapeCsvCell).concat(['', '']);
    const rekapRows = mkProgress.map(mk => [
      escapeCsvCell(mk.kode),
      escapeCsvCell(mk.nama),
      escapeCsvCell(mk.sks),
      escapeCsvCell(mk.jumlahLogbook),
      escapeCsvCell(`${mk.currentHours}/${mk.targetHours} Jam`),
      escapeCsvCell(`${mk.percentage}%`),
      '', ''
    ]);

    const footerInfo = [
      '',
      ['', '', '', '', '', '', '', escapeCsvCell('Mengetahui DPL,')].join(','),
      '',
      '',
      '',
      ['', '', '', '', '', '', '', escapeCsvCell(profile.dplNama || '-')].join(','),
      ['', '', '', '', '', '', '', escapeCsvCell(`NUPTK. ${profile.dplNuptk || '-'}`)].join(',')
    ];

    const csvContent = [
      ...profileInfo,
      headers.join(','),
      ...rows.map(r => r.join(',')),
      rekapHeader.join(','),
      rekapTitle.join(','),
      rekapCols.join(','),
      ...rekapRows.map(r => r.join(',')),
      ...footerInfo
    ].join('\r\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (profile.nama || 'Mahasiswa').replace(/[^a-zA-Z0-9_-]+/g, '_');
    link.setAttribute('href', url);
    link.setAttribute('download', `Data_Logbook_${safeName}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast && showToast(`File CSV (${exportableData.length} logbook) berhasil diunduh.`, 'success');
  };

  const exportToPDF = async () => {
    if (exportableData.length === 0) {
      showToast && showToast('Tidak ada logbook non-draf untuk dicetak ke PDF.', 'error');
      return;
    }
    if (isExportingPdf) return;
    setIsExportingPdf(true);

    try {
      let tableHtml = '<table class="data-table"><thead><tr><th width="70">Tanggal</th><th width="120">Kegiatan</th><th width="50">Durasi</th><th>Deskripsi</th><th width="100">Dokumentasi</th><th width="120">Pemetaan Matkul</th><th width="80">Status</th><th width="80">Paraf Mentor</th></tr></thead><tbody>';

      exportableData.forEach(lb => {
        let imagesHtml = '-';
        if (lb.foto && lb.foto.length > 0) {
          imagesHtml = `<div class="doc-images">${lb.foto.map(img => `<img src="${escapeHtml(getSafeImageUrl(img))}" />`).join('')}</div>`;
        }

        tableHtml += `
        <tr>
          <td style="text-align: center;">${escapeHtml(formatDateIndoShort(lb.tanggal))}</td>
          <td>${escapeHtml((lb.kegiatan || []).join(', '))}</td>
          <td style="text-align: center;">${escapeHtml(lb.durasi)} Jam</td>
          <td>${escapeHtml(lb.deskripsi)}</td>
          <td style="text-align: center;">${imagesHtml}</td>
          <td>${escapeHtml(formatPemetaan(lb.pemetaanMk))}</td>
          <td style="text-align: center;">${escapeHtml(lb.status)}</td>
          <td></td>
        </tr>`;
      });
      tableHtml += '</tbody></table>';

      let rekapHtml = `
        <table class="data-table">
          <thead>
            <tr>
              <th width="80">Kode MK</th>
              <th>Nama MK</th>
              <th width="60">SKS</th>
              <th width="120">Jumlah Logbook</th>
              <th width="200">Persentase Capaian (1 SKS = 45 Jam)</th>
            </tr>
          </thead>
          <tbody>
      `;

      if (mkProgress.length > 0) {
        mkProgress.forEach(mk => {
          rekapHtml += `
            <tr>
              <td style="text-align: center;">${escapeHtml(mk.kode)}</td>
              <td>${escapeHtml(mk.nama)}</td>
              <td style="text-align: center;">${escapeHtml(mk.sks)}</td>
              <td style="text-align: center;">${escapeHtml(mk.jumlahLogbook)} Aktivitas</td>
              <td style="text-align: center;">
                <strong>${escapeHtml(mk.percentage)}%</strong> <br/>
                <span style="font-size:10px; color:#555;">(${escapeHtml(mk.currentHours)} dari ${escapeHtml(mk.targetHours)} Jam)</span>
              </td>
            </tr>
          `;
        });
      } else {
        rekapHtml += `<tr><td colspan="5" style="text-align:center;">Belum ada matakuliah yang ditambahkan.</td></tr>`;
      }
      rekapHtml += `</tbody></table>`;

      const fullHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Export PDF Logbook - ${escapeHtml(profile.nama || 'Mahasiswa')}</title>
  <style>
    @page { size: landscape; margin: 15mm; }
    body { font-family: Arial, sans-serif; padding: 0; font-size: 11px; color: #000; }
    h2 { text-align: center; margin-bottom: 20px; font-size: 16px; text-transform: uppercase; }
    .header-table { width: 100%; margin-bottom: 20px; border: none; }
    .header-table td { padding: 3px 10px 3px 0; border: none; vertical-align: top; font-size: 12px; }
    .data-table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    .data-table tr { break-inside: avoid; page-break-inside: avoid; }
    .data-table th, .data-table td { border: 1px solid #000; padding: 8px; text-align: left; vertical-align: top; }
    .data-table th { background-color: #f2f2f2; font-weight: bold; text-align: center; }
    .doc-images { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; }
    .doc-images img { width: 60px; height: 60px; object-fit: cover; border: 1px solid #ddd; border-radius: 4px; }
    .footer-signature { width: 100%; margin-top: 40px; break-inside: avoid; page-break-inside: avoid; }
    .signature-box { float: right; text-align: left; width: 250px; font-size: 12px; }
    .signature-space { height: 70px; }
    .page-break { page-break-before: always; margin-top: 20px; }
    .clearfix::after { content: ""; clear: both; display: table; }
  </style>
</head>
<body>
  <h2>Logbook Pelaksanaan Kampus Berdampak</h2>
  <table class="header-table">
    <tr><td width="130"><strong>Nama Mahasiswa</strong></td><td width="10">:</td><td>${escapeHtml(profile.nama || '-')}</td></tr>
    <tr><td><strong>NIM</strong></td><td>:</td><td>${escapeHtml(profile.nim || '-')}</td></tr>
    <tr><td><strong>Prodi</strong></td><td>:</td><td>${escapeHtml(profile.prodi || '-')}</td></tr>
    <tr><td><strong>Nama Mentor</strong></td><td>:</td><td>${escapeHtml(profile.mentorNama || '-')}</td></tr>
    <tr><td><strong>Nama DPL</strong></td><td>:</td><td>${escapeHtml(profile.dplNama || '-')}</td></tr>
    <tr><td><strong>Mitra Penugasan</strong></td><td>:</td><td>${escapeHtml(profile.mitra || '-')}</td></tr>
  </table>
  ${tableHtml}
  <div class="page-break"></div>
  <h2>Rekapitulasi Progres Rekognisi SKS</h2>
  <p style="font-size: 12px; margin-bottom: 10px;">
    <strong>Nama:</strong> ${escapeHtml(profile.nama || '-')} &nbsp;|&nbsp;
    <strong>NIM:</strong> ${escapeHtml(profile.nim || '-')}
  </p>
  ${rekapHtml}
  <div class="footer-signature clearfix">
    <div class="signature-box">
      <p style="margin: 0;">Mengetahui DPL,</p>
      <div class="signature-space"></div>
      <p style="margin: 0; font-weight: bold; text-decoration: underline;">${escapeHtml(profile.dplNama || '________________________')}</p>
      <p style="margin: 0;">NUPTK. ${escapeHtml(profile.dplNuptk || '-')}</p>
    </div>
  </div>
</body>
</html>`;

      // Gunakan hidden iframe agar tidak terblokir pop-up blocker di HP/Desktop
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const cleanupIframe = () => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      };

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        cleanupIframe();
        const printWindow = window.open('', '', 'height=800,width=1200');
        if (!printWindow) {
          showToast && showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
          return;
        }
        printWindow.document.write(fullHtml);
        printWindow.document.close();
        printWindow.focus();
        const imgs = Array.from(printWindow.document.images);
        const imgPromises = imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; }));
        await Promise.race([Promise.all(imgPromises), new Promise(r => setTimeout(r, 5000))]);
        const approvedCount = exportableData.filter(lb => lb.status === 'Disetujui').length;
        const pendingOrRevisiCount = exportableData.length - approvedCount;
        printWindow.print();
        if (pendingOrRevisiCount > 0) {
          showToast && showToast(`Tampilan cetak PDF siap (${approvedCount} Disetujui, ${pendingOrRevisiCount} belum Disetujui).`, 'warning');
        } else {
          showToast && showToast(`Tampilan cetak PDF siap (${approvedCount} logbook Disetujui).`, 'success');
        }
        return;
      }

      doc.open();
      doc.write(fullHtml);
      doc.close();

      const imgs = Array.from(doc.images);
      const imgPromises = imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; }));
      await Promise.race([Promise.all(imgPromises), new Promise(r => setTimeout(r, 5000))]);

      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      const approvedCount = exportableData.filter(lb => lb.status === 'Disetujui').length;
      const pendingOrRevisiCount = exportableData.length - approvedCount;
      if (pendingOrRevisiCount > 0) {
        showToast && showToast(`Tampilan cetak PDF siap (${approvedCount} Disetujui, ${pendingOrRevisiCount} belum Disetujui).`, 'warning');
      } else {
        showToast && showToast(`Tampilan cetak PDF siap (${approvedCount} logbook Disetujui).`, 'success');
      }
      setTimeout(cleanupIframe, 60000);
    } catch (err) {
      console.error('Gagal export PDF:', err);
      showToast && showToast('Gagal menyiapkan tampilan cetak PDF.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div ref={tableRootRef} className="flex flex-col h-full bg-slate-50 dark:bg-slate-900">
      <div className="gsap-mhs-hero bg-white/90 dark:bg-white/20 backdrop-blur-md px-6 pt-8 pb-4 shadow-sm border-b border-slate-100 dark:border-slate-700 sticky top-0 z-20 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-4">
          <button onClick={onBack} className="p-2 -ml-2 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:bg-slate-700 rounded-2xl transition-colors">
            <ChevronLeft className="w-6 h-6 text-slate-700 dark:text-slate-200" />
          </button>
          <h1 className="text-xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">Semua Logbook</h1>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-10 space-y-4 print:p-0 print:overflow-visible">
        
        <div className="gsap-mhs-summary bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 flex flex-col gap-4 print:hidden">
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400 dark:text-slate-500" />
              <input 
                type="text" 
                placeholder="Cari kegiatan atau deskripsi..." 
                className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 outline-none"
                value={searchTerm}
                onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Show:</label>
              <select 
                className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl px-2 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                value={entriesPerPage}
                onChange={e => {
                  setEntriesPerPage(e.target.value === 'all' ? 'all' : Number(e.target.value));
                  setCurrentPage(1);
                }}
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value="all">Semua</option>
              </select>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {getLogbookFilterChips(logbooks).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => { setStatusFilter(chip.id); setCurrentPage(1); }}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors flex items-center gap-1.5 ${
                  statusFilter === chip.id
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {chip.label}
                {chip.count > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${statusFilter === chip.id ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-300'}`}>
                    {chip.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              onClick={exportToCSV}
              disabled={exportableData.length === 0}
              className="flex-1 flex justify-center items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 py-2.5 px-3 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Excel (CSV){exportableData.length > 0 ? ` (${exportableData.length})` : ''}</span>
            </button>
            <button
              onClick={exportToPDF}
              disabled={exportableData.length === 0 || isExportingPdf}
              className="flex-1 flex justify-center items-center gap-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 py-2.5 px-3 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isExportingPdf ? (
                <><ButtonSpinner className="w-4 h-4 shrink-0" /> <span>Menyiapkan PDF...</span></>
              ) : (
                <><Printer className="w-4 h-4 shrink-0" /> <span>PDF{exportableData.length > 0 ? ` (${exportableData.length})` : ''}</span></>
              )}
            </button>
          </div>
        </div>

        <div className="md:hidden space-y-3">
          {currentEntries.length > 0 ? (
            currentEntries.map(lb => (
              <div key={lb.id} className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">{formatDateIndoShort(lb.tanggal)}</p>
                    <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3" /> {lb.durasi} Jam
                    </p>
                  </div>
                  <span className={`text-[10px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(lb.status)}`}>
                    {lb.status}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{lb.kegiatan.join(', ')}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-3 leading-relaxed">{lb.deskripsi}</p>
                </div>

                {lb.pemetaanMk && lb.pemetaanMk.length > 0 && (
                  <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 px-3 py-1.5 rounded-xl">
                    {formatPemetaan(lb.pemetaanMk)}
                  </p>
                )}

                {lb.foto && lb.foto.length > 0 && (
                  <div className="flex gap-2 flex-wrap">
                    {lb.foto.map((img, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightbox({ images: lb.foto.map(getSafeImageUrl), index: idx })}
                        className="focus:outline-none"
                      >
                        <img loading="lazy" src={getSafeImageUrl(img)} alt={`Doc ${idx}`} className="h-12 w-12 object-cover rounded-xl shadow-sm border border-slate-200 dark:border-slate-600" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-700 print:hidden">
                  <button
                    onClick={() => handleEditClick(lb)}
                    className="flex-1 py-2 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    onClick={() => setConfirmDeleteId(lb.id)}
                    className="flex-1 py-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl text-center text-sm text-slate-400 dark:text-slate-500 border border-slate-100 dark:border-slate-700">
              Tidak ada data ditemukan.
            </div>
          )}
        </div>

        <div className="gsap-mhs-reveal hidden md:block bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-600">
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => requestSort('tanggal')}>
                    <div className="flex items-center gap-1">Tanggal <ArrowUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500" /></div>
                  </th>
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => requestSort('kegiatan')}>
                    <div className="flex items-center gap-1">Kegiatan <ArrowUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500" /></div>
                  </th>
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => requestSort('durasi')}>
                    <div className="flex items-center gap-1">Durasi <ArrowUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500" /></div>
                  </th>
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Deskripsi</th>
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Dokumentasi</th>
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Pemetaan Matkul</th>
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => requestSort('status')}>
                    <div className="flex items-center gap-1">Status <ArrowUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500" /></div>
                  </th>
                  <th className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide text-center print:hidden">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {currentEntries.length > 0 ? (
                  currentEntries.map(lb => (
                    <tr key={lb.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors">
                      <td className="p-3 text-sm font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">{formatDateIndoShort(lb.tanggal)}</td>
                      <td className="p-3 text-sm font-semibold text-slate-700 dark:text-slate-200 min-w-[120px]">{lb.kegiatan.join(', ')}</td>
                      <td className="p-3 text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">{lb.durasi} Jam</td>
                      <td className="p-3 text-xs text-slate-500 dark:text-slate-400 min-w-[200px]">{lb.deskripsi}</td>
                      
                      <td className="p-3 min-w-[100px]">
                        {lb.foto && lb.foto.length > 0 ? (
                          <div className="flex gap-1.5 flex-wrap">
                            {lb.foto.map((img, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setLightbox({ images: lb.foto.map(getSafeImageUrl), index: idx })}
                                className="focus:outline-none"
                              >
                                <img loading="lazy" src={getSafeImageUrl(img)} alt={`Doc ${idx}`} className="h-8 w-8 object-cover rounded shadow-sm border border-slate-200 dark:border-slate-600 hover:opacity-80 transition-opacity" />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">-</span>
                        )}
                      </td>

                      <td className="p-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300 min-w-[140px]">
                        {formatPemetaan(lb.pemetaanMk)}
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <span className={`text-[10px] px-2 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(lb.status)}`}>
                          {lb.status}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap print:hidden">
                        
                        <div className="flex gap-1.5 justify-center">
                            <button 
                              onClick={() => handleEditClick(lb)} 
                              className="p-2 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 rounded-lg transition-colors"
                              title="Edit"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button 
                              onClick={() => setConfirmDeleteId(lb.id)} 
                              className="p-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300 rounded-lg transition-colors"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                        </div>
                        
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" className="p-8 text-center text-sm text-slate-400 dark:text-slate-500">Tidak ada data ditemukan.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {entriesPerPage !== 'all' && totalPages > 1 && (
          <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-700 flex justify-between items-center bg-white dark:bg-slate-800 shadow-sm print:hidden">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Hal {currentPage} dari {totalPages}
            </span>
            <div className="flex gap-1">
              <button 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
              >
                Prev
              </button>
              <button 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {confirmDeleteId && (
        <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-6 print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-[2rem] p-6 max-w-sm w-full shadow-2xl animate-in zoom-in-95 duration-200">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-4 text-center">
              {logbooks.find(x => x.id === confirmDeleteId)?.status === 'Disetujui'
                ? 'Perhatian: Logbook ini sudah Disetujui! Yakin ingin menghapusnya?'
                : 'Yakin hapus logbook ini?'}
            </p>
            <div className="flex gap-3">
              <button 
                onClick={() => setConfirmDeleteId(null)} 
                disabled={deletingId === confirmDeleteId}
                className="flex-1 px-4 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-bold rounded-xl hover:bg-slate-200 dark:bg-slate-600 transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button 
                onClick={() => handleConfirmDelete(confirmDeleteId)} 
                disabled={deletingId === confirmDeleteId}
                className="flex-1 px-4 py-3 bg-rose-500 text-white text-sm font-bold rounded-xl shadow-sm hover:bg-rose-600 transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {deletingId === confirmDeleteId ? <ButtonSpinner className="w-4 h-4" /> : null} Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
      <PhotoLightbox
        images={lightbox.images}
        index={lightbox.index}
        onClose={() => setLightbox({ images: [], index: -1 })}
        onChangeIndex={(idx) => setLightbox(prev => ({ ...prev, index: idx }))}
      />
    </div>
  );
};
// 5. Logbook Form View (Langkah 2) - MULTIPLE IMAGES + SUBMIT ASYNC KE SERVER
const LogbookFormView = ({ profile, logbooks = [], onSave, onSaveLocalDraft, onDiscardLocalDraft, onBack, showToast, editingLogbook, lastLogbook }) => {
  const formRootRef = useRef(null);
  useStudentGsap(formRootRef, []);
  const initialFoto = editingLogbook 
  ? (Array.isArray(editingLogbook.foto) ? editingLogbook.foto : (editingLogbook.foto ? [editingLogbook.foto] : []))
  : [];

  // Bersihkan pemetaanMk dari kodeMk "yatim" (matkul yang sudah dihapus
  // dari profil setelah logbook ini pertama kali dibuat) -- dicocokkan
  // pakai kodeMk (Kode MK, stabil), SAMA seperti field yang dipakai di
  // handleMkMapChange & tampilan input di bawah. Sebelumnya filter ini
  // masih memakai mkId (field lama yang sudah tidak pernah ditulis lagi
  // ke pemetaanMk), sehingga selalu gagal mencocokkan apa pun dan
  // pemetaan lama selalu hilang setiap logbook dibuka untuk edit.
  const initialPemetaanMk = editingLogbook?.pemetaanMk
  ? editingLogbook.pemetaanMk.filter(pm => profile?.mataKuliah?.some(mk => mk.kode === pm.kodeMk))
  : [];

  const [formData, setFormData] = useState(editingLogbook ? { ...editingLogbook, foto: initialFoto, pemetaanMk: initialPemetaanMk } : {
  tanggal: getWitaDateString(),
  kegiatan: [],
  durasi: '',
  deskripsi: '',
  pemetaanMk: [], 
  foto: [],
  status: 'Menunggu Persetujuan Mentor'
  });
  
  const [kegiatanOptions, setKegiatanOptions] = useState(KEGIATAN_DEFAULT);
  const [lightbox, setLightbox] = useState({ images: [], index: -1 });
  const [isCompressingFoto, setIsCompressingFoto] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isEditMode = !!editingLogbook;
  const isServerLogbook = isEditMode && !editingLogbook.isLocalDraft;
  const isBusy = isSavingDraft || isSubmitting;

  const mkUsedHoursByKode = useMemo(() => {
    const map = {};
    (logbooks || []).forEach(lb => {
      if (lb.status === 'Draf') return;
      if (editingLogbook?.id && String(lb.id) === String(editingLogbook.id)) return;
      (lb.pemetaanMk || []).forEach(pm => {
        if (!pm?.kodeMk) return;
        map[pm.kodeMk] = (map[pm.kodeMk] || 0) + (Number(pm.jam) || 0);
      });
    });
    return map;
  }, [logbooks, editingLogbook]);

  // --- STATE BARU UNTUK AUTO-SAVE & DIRTY CHECK ---
  const initialDataRef = useRef(JSON.stringify(formData));
  const [lastSavedData, setLastSavedData] = useState(initialDataRef.current);
  const [isAutoSaving, setIsAutoSaving] = useState(false);

  // AUTO-SAVE LOGIC (Debounce 1 Detik)
  useEffect(() => {
    const currentDataString = JSON.stringify(formData);
    
    // Jangan jalankan jika data belum berubah, sedang submit, atau ini adalah logbook server
    if (currentDataString === lastSavedData || isSubmitting || isServerLogbook) return;

    const timer = setTimeout(async () => {
      setIsAutoSaving(true);
      try {
        // Buat ID draf jika belum ada
        const draftId = formData.localDraftId || editingLogbook?.localDraftId || generateId();
        
        if (!formData.localDraftId) {
          setFormData(prev => ({ ...prev, localDraftId: draftId }));
        }

        const draftData = {
          ...formData,
          status: 'Draf',
          localDraftId: draftId
        };

        // Simpan ke local storage di latar belakang (tanpa navigasi)
        await localDrafts.save(profile.nim, draftData);
        setLastSavedData(currentDataString);
      } catch (err) {
        console.error('Auto-save gagal:', err);
      } finally {
        setIsAutoSaving(false);
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [formData, lastSavedData, isSubmitting, isServerLogbook, profile.nim, editingLogbook]);

  // PROMPT KELUAR
  const handleBack = () => {
    const isDirty = JSON.stringify(formData) !== initialDataRef.current;
    if (isDirty && !isSubmitting && !isSavingDraft) {
      if (window.confirm("Ada perubahan yang belum disimpan. Yakin ingin keluar?")) {
        onBack();
      }
    } else {
      onBack();
    }
  };

  useEffect(() => {
    let targetStatus = formData.status === 'Draf' ? 'Menunggu Persetujuan Mentor' : formData.status;
    if (!profile.mentorNama && targetStatus === 'Menunggu Persetujuan Mentor') {
      targetStatus = 'Menunggu Persetujuan DPL';
    }
    if(formData.status !== targetStatus && formData.status !== 'Draf') {
       setFormData(prev => ({ ...prev, status: targetStatus }));
    }
  }, [profile]);

  const handleKegiatanSelect = (val) => {
    if (val && !formData.kegiatan.includes(val)) {
      setFormData(prev => ({ ...prev, kegiatan: [...prev.kegiatan, val] }));
    }
  };

  const handleCopyLastMeta = () => {
    if (!lastLogbook) return;
    const validCodes = new Set((profile?.mataKuliah || []).map(mk => mk.kode));
    const copiedPemetaan = (lastLogbook.pemetaanMk || [])
      .filter(pm => validCodes.has(pm.kodeMk))
      .map(pm => ({ ...pm }));
    const copiedKegiatan = Array.isArray(lastLogbook.kegiatan) ? [...lastLogbook.kegiatan] : [];
    setFormData(prev => ({
      ...prev,
      kegiatan: copiedKegiatan.length > 0 ? copiedKegiatan : prev.kegiatan,
      durasi: prev.durasi !== '' ? prev.durasi : (lastLogbook.durasi ?? ''),
      pemetaanMk: copiedPemetaan.length > 0 ? copiedPemetaan : prev.pemetaanMk,
    }));
    showToast && showToast('Kategori & pemetaan matkul dari logbook terakhir disalin.', 'success');
  };

  const removeKegiatan = (keg) => {
    setFormData(prev => ({ ...prev, kegiatan: prev.kegiatan.filter(k => k !== keg) }));
  };

  const handleDescChange = (e) => {
    const text = e.target.value;
    setFormData(prev => ({ ...prev, deskripsi: text }));
  };

  // Dipetakan pakai kodeMk (Kode MK, stabil) -- BUKAN mkId (ID baris
  // MkRekognisi, berubah tiap Bagian 2 disimpan ulang lewat
  // save_profil_step2). Lihat catatan di DashboardView.mkProgress.
  const handleMkMapChange = (kodeMk, jamStr) => {
    const jam = parseInt(jamStr) || 0;
    setFormData(prev => {
      const existing = prev.pemetaanMk.filter(m => m.kodeMk !== kodeMk);
      if (jam > 0) existing.push({ kodeMk, jam });
      return { ...prev, pemetaanMk: existing };
    });
  };

  const compressImageFile = (file, maxDimension = 1280, quality = 0.78) =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const originalDataUrl = reader.result;
        const img = new Image();
        img.onload = () => {
          try {
            let { width, height } = img;
            if (width > maxDimension || height > maxDimension) {
              const ratio = Math.min(maxDimension / width, maxDimension / height);
              width = Math.round(width * ratio);
              height = Math.round(height * ratio);
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(originalDataUrl);
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch {
            resolve(originalDataUrl);
          }
        };
        img.onerror = () => resolve(originalDataUrl);
        img.src = originalDataUrl;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });

  const handleImageCapture = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (formData.foto.length + files.length > 4) {
      showToast('Maksimal 4 dokumentasi diperbolehkan!', 'error');
      return;
    }

    setIsCompressingFoto(true);
    try {
      const compressed = (await Promise.all(files.map(f => compressImageFile(f)))).filter(Boolean);
      setFormData(prev => ({ ...prev, foto: [...prev.foto, ...compressed].slice(0, 4) }));
    } finally {
      setIsCompressingFoto(false);
    }
  };

  const removeFoto = (index) => {
    setFormData(prev => ({ ...prev, foto: prev.foto.filter((_, i) => i !== index) }));
  };

  const totalMapped = formData.pemetaanMk.reduce((acc, curr) => acc + curr.jam, 0);
  const isValidDuration = parseInt(formData.durasi) > 0 && parseInt(formData.durasi) <= 24;
  const isMappingValid = isValidDuration && totalMapped === parseInt(formData.durasi);
  const charCount = formData.deskripsi.length;
  const isValidDesc = charCount >= 100;
  const canSave = formData.kegiatan.length > 0 && isMappingValid && isValidDesc && formData.foto.length > 0 && formData.foto.length <= 4;

  const missingSubmitRequirements = [];
  if (formData.kegiatan.length === 0) missingSubmitRequirements.push('Kategori kegiatan');
  if (!isValidDuration) missingSubmitRequirements.push('Durasi (1–24 jam)');
  else if (!isMappingValid) missingSubmitRequirements.push('Pemetaan jam matkul');
  if (!isValidDesc) missingSubmitRequirements.push(`Deskripsi (${charCount}/100 karakter)`);
  if (formData.foto.length === 0) missingSubmitRequirements.push('Min. 1 foto bukti');

  const finalSubmitStatus = profile?.mentorNama ? 'Menunggu Persetujuan Mentor' : 'Menunggu Persetujuan DPL';

  const handleSaveDraft = async () => {
    if (isServerLogbook) {
      setIsSavingDraft(true);
      try {
        await onSave({ ...formData, status: 'Draf', id: formData.id });
        showToast('Disimpan ke draf.', 'success');
      } catch (err) {
        showToast(err.message || 'Gagal menyimpan draf.', 'error');
      } finally {
        setIsSavingDraft(false);
      }
      return;
    }

    setIsSavingDraft(true);
    try {
      await onSaveLocalDraft({
        ...formData,
        status: 'Draf',
        localDraftId: formData.localDraftId || editingLogbook?.localDraftId, 
      });
      showToast('Disimpan sebagai draf di perangkat ini.', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan draf ke perangkat ini.', 'error');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleSubmit = async () => {
    if (!canSave) return;
    setIsSubmitting(true);
    try {
      const finalId = isServerLogbook ? formData.id : generateId();
      await onSave({ ...formData, status: finalSubmitStatus, id: finalId, catatanRevisi: '' });

      if ((editingLogbook?.isLocalDraft && editingLogbook?.localDraftId) || formData.localDraftId) {
        onDiscardLocalDraft(formData.localDraftId || editingLogbook.localDraftId);
      }

      showToast(isServerLogbook ? 'Perubahan disimpan!' : 'Logbook berhasil dikirim!', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal mengirim logbook.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div ref={formRootRef} className="flex flex-col h-full bg-slate-50 dark:bg-slate-900">
      <div className="gsap-mhs-hero bg-white/90 dark:bg-white/20 backdrop-blur-md px-6 pt-8 pb-4 shadow-sm border-b border-slate-100 dark:border-slate-700 sticky top-0 z-20 flex items-center justify-between">
        <div className="flex items-center gap-4">
          {/* Ubah onClick di bawah ini menjadi handleBack */}
          <button onClick={handleBack} disabled={isBusy} className="p-2 -ml-2 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:bg-slate-700 rounded-2xl transition-colors disabled:opacity-50">
            <ChevronLeft className="w-6 h-6 text-slate-700 dark:text-slate-200" />
          </button>
          <h1 className="text-xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">{isEditMode ? 'Edit Logbook' : 'Tulis Logbook'}</h1>
        </div>
        
        {/* INDIKATOR AUTO SAVE */}
        <div className={`text-[10px] font-bold px-3 py-1.5 rounded-lg uppercase tracking-wider ${formData.status === 'Draf' ? 'bg-slate-200 dark:bg-slate-600 text-slate-700 dark:text-slate-200' : 'bg-indigo-50 text-indigo-600'}`}>
          {isAutoSaving ? (
            <span className="flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin text-indigo-500" /> Auto-save...</span>
          ) : (
            isEditMode ? formData.status : 'Baru'
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto w-full space-y-6">
        
        {isEditMode && formData.status.includes('Revisi') && formData.catatanRevisi && (
          <div className="gsap-mhs-reveal bg-rose-50 dark:bg-rose-950/30 p-4 rounded-2xl border border-rose-100 dark:border-rose-800/50 flex gap-3 shadow-sm">
            <AlertCircle className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0" />
            <div>
              <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-widest mb-1">Perbaiki Menurut Catatan Ini:</p>
              <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">{formData.catatanRevisi}</p>
            </div>
          </div>
        )}

        {!isEditMode && lastLogbook && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleCopyLastMeta}
              disabled={isBusy}
              className="px-3.5 py-2 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Salin Kategori & Matkul dari Logbook Terakhir
            </button>
          </div>
        )}

        <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
          <Input label="Tanggal Aktivitas" type="date" value={formData.tanggal} onChange={e => setFormData({...formData, tanggal: e.target.value})} icon={Calendar} disabled={isBusy} />
          
          <div className="mt-4">
            <SearchableSelect 
              label="Kategori Kegiatan" 
              options={kegiatanOptions} 
              value="" 
              clearOnSelect={true}
              onChange={handleKegiatanSelect} 
              placeholder="Ketik lalu tekan Enter..." 
              onAddCustom={(newVal) => setKegiatanOptions([...kegiatanOptions, newVal])}
            />
            {formData.kegiatan.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3 p-3 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-700">
                {formData.kegiatan.map((k, i) => (
                  <span key={i} className="bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-sm px-3 py-1.5 rounded-xl text-sm font-semibold flex items-center gap-2 border border-slate-200 dark:border-slate-600">
                    {k} 
                    <button onClick={() => removeKegiatan(k)} className="bg-rose-50 text-rose-500 rounded-full p-0.5 hover:bg-rose-100"><X className="w-3 h-3"/></button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
          <Input 
            label="Durasi Total (Maks 24 Jam)" 
            type="number" 
            max="24"
            placeholder="Cth: 8"
            value={formData.durasi} 
            onChange={e => setFormData({...formData, durasi: e.target.value})} 
            error={!isValidDuration && formData.durasi !== '' ? "Durasi tidak valid" : ""}
            icon={Clock}
            disabled={isBusy}
          />

          {isValidDuration && profile.mataKuliah && profile.mataKuliah.length > 0 && (() => {
            const parsedDur = parseFloat(formData.durasi) || 0;
            const diffHours = Number((parsedDur - totalMapped).toFixed(2));
            const statusText = diffHours > 0
              ? `Kurang ${diffHours} jam lagi`
              : diffHours < 0
                ? `Kelebihan ${Math.abs(diffHours)} jam`
                : `Sesuai (${totalMapped} / ${formData.durasi} Jam)`;
            return (
            <div className="bg-indigo-50/50 dark:bg-indigo-950/30 p-5 rounded-2xl border border-indigo-100 dark:border-indigo-800/50 mt-4">
              <div className="flex justify-between items-center gap-2 mb-3">
                <h3 className="text-xs font-bold text-indigo-900 dark:text-indigo-200 uppercase tracking-wide">Pemetaan Jam ke Matkul</h3>
                <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${isMappingValid ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300'}`}>
                  {statusText}
                </span>
              </div>
              
              <div className="space-y-3 mt-4">
                {profile.mataKuliah.map(mk => {
                  const mappedVal = formData.pemetaanMk.find(m => m.kodeMk === mk.kode)?.jam || '';
                  const targetHours = (parseInt(mk.sks, 10) || 0) * 45;
                  const usedBefore = mkUsedHoursByKode[mk.kode] || 0;
                  const currentInput = Number(mappedVal) || 0;
                  const totalAfter = usedBefore + currentInput;
                  const remaining = Math.max(0, targetHours - totalAfter);
                  return (
                    <div key={mk.id} className="flex items-center gap-3 bg-white dark:bg-slate-800 p-3 rounded-xl border border-indigo-50 dark:border-slate-700 shadow-sm">
                      <div className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{mk.nama}</span>
                        {targetHours > 0 && (
                          <span className={`block text-[10px] font-bold mt-0.5 ${remaining === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`}>
                            {remaining === 0
                              ? `Target terpenuhi (${totalAfter}/${targetHours} jam)`
                              : `Sisa ${remaining} jam (${totalAfter}/${targetHours} jam)`}
                          </span>
                        )}
                      </div>
                      <input 
                        type="number" 
                        disabled={isBusy}
                        className="w-16 p-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg text-center font-bold text-indigo-600 dark:text-indigo-400 outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50" 
                        placeholder="0" 
                        value={mappedVal}
                        onChange={(e) => handleMkMapChange(mk.kode, e.target.value)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            );
          })()}
        </div>

        <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
          <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-2 flex justify-between items-center">
            Cerita Logbook (5W+1H) 
            <span className={`px-2 py-1 rounded-lg ${isValidDesc ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{charCount}/100 Karakter</span>
          </label>
          <textarea 
            disabled={isBusy}
            className={`w-full p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl h-40 resize-none font-medium text-slate-700 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-800 outline-none transition-all disabled:opacity-50
              ${!isValidDesc && charCount > 0 ? 'border-2 border-rose-300 focus:ring-rose-500' : 'border border-slate-200 dark:border-slate-600 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500'}`}
            placeholder="Jelaskan secara detail: Apa kegiatan hari ini? Siapa saja yang terlibat? Di mana lokasinya? Mengapa ini penting? Bagaimana prosesnya berjalan? (Min. 100 Karakter)"
            value={formData.deskripsi}
            onChange={handleDescChange}
          />
        </div>

        <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
          <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-2 flex justify-between">
            Bukti Dokumentasi 
            <span className={`px-2 py-0.5 rounded text-[10px] ${formData.foto.length > 0 && formData.foto.length <= 4 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400'}`}>{formData.foto.length}/4</span>
          </label>
          
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 mt-3">
            {formData.foto.map((imgSrc, index) => (
              <div key={index} className="relative group rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-600 aspect-square">
                <img
                  loading="lazy"
                  src={getSafeImageUrl(imgSrc)}
                  alt={`Bukti ${index + 1}`}
                  onClick={() => setLightbox({ images: formData.foto.map(getSafeImageUrl), index })}
                  className="w-full h-full object-cover cursor-pointer"
                />
                <button 
                  onClick={() => removeFoto(index)}
                  disabled={isBusy}
                  className="absolute top-2 right-2 bg-rose-500/80 backdrop-blur-sm text-white p-1.5 rounded-full hover:bg-rose-600 transition-colors disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
            
            {formData.foto.length < 4 && (
              <div className="relative border-2 border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-2xl aspect-square flex flex-col items-center justify-center transition-all cursor-pointer">
                <input 
                  type="file" 
                  accept="image/*" 
                  multiple
                  disabled={isBusy || isCompressingFoto}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 disabled:cursor-not-allowed"
                  onChange={handleImageCapture}
                />
                {isCompressingFoto ? (
                  <>
                    <Loader2 className="w-7 h-7 text-indigo-500 animate-spin mb-2" />
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Mengompres...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-8 h-8 text-indigo-400 mb-2" />
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Tambah Foto</span>
                  </>
                )}
              </div>
            )}
          </div>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-3 text-center">Format: JPG/PNG. Maksimal 4 Foto (otomatis dikompres agar upload cepat).</p>
        </div>

        </div>
      </div>

      <div className="p-4 sm:p-6 bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700 shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.05)] relative z-20">
        <div className="max-w-3xl mx-auto w-full space-y-2.5">
        {!canSave && missingSubmitRequirements.length > 0 && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
            <span>Belum lengkap untuk Submit: {missingSubmitRequirements.join(' • ')}</span>
          </div>
        )}
        <div className="flex gap-4">
        <button 
          onClick={handleSaveDraft}
          disabled={isBusy || isCompressingFoto}
          className="px-4 py-4 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold rounded-2xl hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors shrink-0 flex items-center gap-2 disabled:opacity-70"
        >
          {isSavingDraft ? <ButtonSpinner className="w-4 h-4" /> : null} Simpan Draf
        </button>
        <button 
          disabled={!canSave || isBusy || isCompressingFoto}
          onClick={handleSubmit}
          className={`flex-1 py-4 font-bold rounded-2xl text-white shadow-lg transition-all flex items-center justify-center gap-2
            ${canSave && !isBusy && !isCompressingFoto ? 'bg-slate-900 dark:bg-indigo-600 shadow-slate-900/20 hover:bg-slate-800 dark:hover:bg-indigo-500 active:scale-95' : 'bg-slate-300 dark:bg-slate-700 shadow-none text-slate-500 dark:text-slate-400'}`}
        >
          {isSubmitting ? <><ButtonSpinner /> Mengirim...</> : <><Send className="w-5 h-5" /> Submit</>}
        </button>
        </div>
        </div>
      </div>
      <PhotoLightbox
        images={lightbox.images}
        index={lightbox.index}
        onClose={() => setLightbox({ images: [], index: -1 })}
        onChangeIndex={(idx) => setLightbox(prev => ({ ...prev, index: idx }))}
      />
    </div>
  );
};
// 6. Laporan Akhir View
const LaporanAkhirView = ({ laporanData, profile, onSave, onBack, showToast, onDelete }) => {
  const laporanRootRef = useRef(null);
  const [formData, setFormData] = useState(laporanData || {
    tanggal: getWitaDateString(),
    fileName: '',
    fileData: null,
    status: 'Belum Disubmit'
  });
  useStudentGsap(laporanRootRef, [formData.status]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.type !== 'application/pdf') {
        showToast('File harus berformat PDF', 'error');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast('Ukuran file maksimal 5MB', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData({ ...formData, fileName: file.name, fileData: reader.result });
      };
      reader.readAsDataURL(file);
    }
  };

  const isSubmitted = formData.status !== 'Belum Disubmit';
  const isApproved = formData.status === 'Disetujui';
  const isRevisi = (formData.status || '').includes('Revisi');
  const canSave = formData.tanggal && formData.fileName;

  const handleSubmitLaporan = async () => {
    setIsSubmitting(true);
    try {
      const nextStatus = profile?.mentorNama ? 'Menunggu Persetujuan Mentor' : 'Menunggu Persetujuan DPL';
      await onSave({ ...formData, status: nextStatus });
    } catch (err) {
      showToast(err.message || 'Gagal mengirim laporan.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteLaporan = async () => {
    if (!window.confirm('Yakin ingin menghapus Laporan Akhir ini?')) return;
    setIsDeleting(true);
    try {
      await onDelete();
      onBack();
    } catch (err) {
      showToast(err.message || 'Gagal menghapus laporan.', 'error');
      setIsDeleting(false);
    }
  };

  return (
    <div ref={laporanRootRef} className="flex flex-col h-full bg-slate-50 dark:bg-slate-900">
      <div className="gsap-mhs-hero bg-white/90 dark:bg-slate-800/90 backdrop-blur-md px-6 pt-8 pb-4 shadow-sm border-b border-slate-100 dark:border-slate-700 sticky top-0 z-20">
        <div className="max-w-3xl mx-auto w-full flex items-center gap-4">
          <button onClick={onBack} className="p-2 -ml-2 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-2xl transition-colors">
            <ChevronLeft className="w-6 h-6 text-slate-700 dark:text-slate-200" />
          </button>
          <h1 className="text-xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">Laporan Akhir</h1>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto w-full space-y-6">
        {isSubmitted ? (
          <div>
            <div className={`gsap-mhs-reveal ${isApproved ? 'bg-emerald-500' : isRevisi ? 'bg-rose-500' : 'bg-amber-500'} p-6 rounded-[2rem] text-white shadow-lg mb-6 text-center`}>
              {isRevisi ? <AlertCircle className="w-16 h-16 mx-auto mb-3 text-white" /> : <CheckCircle className="w-16 h-16 mx-auto mb-3 text-white" />}
              <h2 className="text-lg font-bold">
                {isApproved ? 'Laporan Disetujui' : isRevisi ? 'Laporan Perlu Revisi' : 'Laporan Disubmit'}
              </h2>
              {(isApproved || isRevisi) && (
                <p className="text-white/90 text-sm mt-1">
                  {isApproved
                    ? 'Laporan Anda sudah resmi disetujui.'
                    : 'Pembimbing mengembalikan laporan Anda untuk diperbaiki.'}
                </p>
              )}
            </div>

            {isRevisi && formData.catatanRevisi && (
              <div className="gsap-mhs-reveal bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-2xl p-4 mb-5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-300 mb-1">
                  Catatan Revisi Pembimbing
                </p>
                <p className="text-sm text-rose-900 dark:text-rose-100 leading-relaxed whitespace-pre-line">
                  {formData.catatanRevisi}
                </p>
              </div>
            )}
            
            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-6 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700 space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase">File Laporan</span>
                <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${getStatusBadgeClass(formData.status)}`}>
                  {formData.status}
                </span>
              </div>
              <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-700">
                <FileText className="w-8 h-8 text-indigo-500 shrink-0" />
                <div className="flex-1 min-w-0">
                  {formData.fileLink ? (
                    <a href={formData.fileLink} target="_blank" rel="noreferrer" className="text-sm font-bold text-indigo-700 dark:text-indigo-300 truncate hover:underline block">{formData.fileName}</a>
                  ) : (
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{formData.fileName}</p>
                  )}
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase mt-0.5">{formatDateIndo(formData.tanggal)}</p>
                </div>
              </div>

              {!isApproved && (
                <div className="flex gap-2 pt-2">
                  <button onClick={() => setFormData({...formData, status: 'Belum Disubmit'})} className="flex-1 py-3 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 font-bold rounded-xl text-xs hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors">
                    {isRevisi ? 'Upload Ulang Revisi' : 'Edit Laporan'}
                  </button>
                  <button 
                    onClick={handleDeleteLaporan} 
                    disabled={isDeleting}
                    className="flex-1 py-3 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 font-bold rounded-xl text-xs hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                  >
                    {isDeleting ? <ButtonSpinner className="w-4 h-4" /> : null} Hapus Laporan
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="gsap-mhs-reveal bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800/50 p-5 rounded-[2rem] flex flex-col items-center text-center mb-6">
              <div className="w-12 h-12 bg-white dark:bg-indigo-900/50 rounded-full flex items-center justify-center mb-3 shadow-sm text-indigo-600 dark:text-indigo-400">
                <Download className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-indigo-900 dark:text-indigo-100 mb-1">Template Laporan</h3>
              <p className="text-xs text-indigo-700 dark:text-indigo-300 mb-4">Gunakan format resmi Kampus Berdampak.</p>
              <a href="https://docs.google.com/document/d/1rzddp1bNLHwzPVHHQDL9itXZ1bc2CTbM/export?format=docx" target="_blank" rel="noreferrer" className="bg-indigo-600 dark:bg-indigo-500 hover:bg-indigo-700 dark:hover:bg-indigo-400 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-colors">
                Unduh Template (.docx)
              </a>
            </div>

            <div className="gsap-mhs-reveal bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
              <Input label="Tanggal Pembuatan" type="date" value={formData.tanggal} onChange={e => setFormData({...formData, tanggal: e.target.value})} icon={Calendar} disabled={isSubmitting} />

              <div className="mt-4">
                <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-2">Upload Laporan (PDF)</label>
                <div className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all relative overflow-hidden
                  ${formData.fileName ? 'border-emerald-300 dark:border-emerald-700/50 bg-emerald-50/30 dark:bg-emerald-900/20' : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                  <input 
                    type="file" 
                    accept=".pdf,application/pdf"
                    disabled={isSubmitting}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    onChange={handleFileUpload}
                  />
                  {formData.fileName ? (
                    <div className="flex flex-col items-center">
                      <FileText className="w-10 h-10 text-emerald-500 dark:text-emerald-400 mb-2" />
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{formData.fileName}</span>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-lg shadow-sm mt-3 border border-slate-100 dark:border-slate-700">Ganti File</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center py-4">
                      <FileText className="w-8 h-8 text-slate-400 dark:text-slate-500 mb-2" />
                      <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Pilih File PDF Laporan</span>
                      <span className="text-xs text-slate-400 dark:text-slate-500 mt-1 font-medium">Maksimal 5MB</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {!isSubmitted && (
        <div className="p-4 sm:p-6 bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700 shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.05)] relative z-20">
          <div className="max-w-3xl mx-auto w-full">
            <button 
              disabled={!canSave || isSubmitting}
              onClick={handleSubmitLaporan} 
              className={`w-full py-4 font-bold rounded-2xl text-white shadow-lg transition-all flex items-center justify-center gap-2
                ${canSave && !isSubmitting ? 'bg-emerald-500 shadow-emerald-500/20 hover:bg-emerald-600 active:scale-95' : 'bg-slate-300 dark:bg-slate-700 shadow-none text-slate-500 dark:text-slate-400'}`}
            >
              {isSubmitting ? <><ButtonSpinner /> Mengirim...</> : <><Send className="w-5 h-5" /> Submit Laporan Akhir</>}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// --- MAIN APP CONTAINER (khusus Mahasiswa) ---
// Portal Reviewer (Mentor/DPL) sudah dipisah ke ReviewerView.jsx +
// reviewer.html -- file ini TIDAK LAGI berisi logika reviewer sama
// sekali, kecuali 1 baris redirect untuk magic link LAMA di bawah.
export default function App() {
  const [view, setView] = useState('loading'); 
  // Token dari link "Lupa Sandi" (?resetToken=...) -- lihat useEffect di
  // bawah & ResetPasswordView. Terpisah dari `token` (magic link
  // reviewer, sudah redirect ke reviewer.html) supaya tidak tertukar.
  const [resetToken, setResetToken] = useState('');
  const [user, setUser] = useState(null);  // { nim, nama }
  // Penanda NIM yang SEDANG aktif -- dipakai untuk membuang response
  // async yang "basi" (mis. request milik mahasiswa A yang baru selesai
  // SETELAH mahasiswa B login di device/tab yang sama). Tanpa ini,
  // setProfile/setLogbooks dari request lama bisa menimpa data mahasiswa
  // yang sedang login sekarang -> gejala "login malah tampil akun orang
  // lain" di komputer/HP yang dipakai bergantian. Ref (bukan state)
  // supaya nilainya langsung ter-update sinkron begitu login/logout,
  // tidak menunggu re-render.
  const activeNimRef = useRef(null);
  const [profile, setProfile] = useState(null);
  const [logbooks, setLogbooks] = useState([]);
  const [editingLogbook, setEditingLogbook] = useState(null);
  const [localDraftsList, setLocalDraftsList] = useState([]); // draf logbook baru, tersimpan di localStorage saja
  const [laporanAkhir, setLaporanAkhir] = useState(null);
  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [masterData, setMasterData] = useState(null);
  const [timelineList, setTimelineList] = useState([]);
  const [panduanContent, setPanduanContent] = useState(null);
  const [programSuggestions, setProgramSuggestions] = useState(null);
  const [isLoadingDashboardData, setIsLoadingDashboardData] = useState(false);
  // Loading per-section: profil tidak lagi menunggu logbook/laporan untuk
  // tampil. Masing-masing punya status loading sendiri supaya DashboardView
  // bisa menampilkan skeleton kecil di section terkait, bukan blocking
  // seluruh halaman menunggu request yang paling lambat.
  const [isLogbooksLoading, setIsLogbooksLoading] = useState(false);
  const [isLaporanLoading, setIsLaporanLoading] = useState(false);
  // Tema: 'light' | 'dark'. Diinisialisasi dari preferensi tersimpan, atau
  // ikut preferensi sistem/OS kalau pengguna belum pernah memilih secara
  // eksplisit (lihat theme.getInitial() di api.js).
  const [themeMode, setThemeMode] = useState(() => theme.getInitial());

  const showToast = (message, type = 'success') => {
    setToast({ message, type: message === DAILY_WRITE_WARNING ? 'warning' : type });
  };

  // Setiap kali themeMode berubah: toggle class "dark" di elemen <html>
  // (supaya Tailwind dark: variant aktif di SELURUH halaman, bukan hanya
  // di dalam wrapper aplikasi) DAN simpan pilihannya secara permanen.
  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    theme.save(themeMode);
  }, [themeMode]);

  const toggleTheme = () => setThemeMode(prev => (prev === 'dark' ? 'light' : 'dark'));

  // Master data (Fakultas/Prodi/JenisProgram) jarang berubah -> cache 24
  // jam. onCacheHit membuatnya tampil instan kalau pernah dimuat sebelumnya;
  // fetch fresh tetap jalan di belakang untuk menjaga akurasi jangka panjang.
  useEffect(() => {
    api.getMasterData({ onCacheHit: setMasterData })
      .then(setMasterData)
      .catch(() => {}); // gagal refresh tidak fatal -- fallback hardcode tetap ada di component
    api.getTimeline({ onCacheHit: setTimelineList })
      .then((rows) => setTimelineList(Array.isArray(rows) ? rows : []))
      .catch(() => {});
    api.getPanduan({ onCacheHit: setPanduanContent })
      .then((row) => { if (row) setPanduanContent(row); })
      .catch(() => {});
  }, []);

  // Saran Nama Program & Nama Mitra (datalist) untuk ProfileSetupView --
  // hanya dimuat saat mahasiswa membuka halaman setup profil agar tidak
  // menembak GAS pada halaman login.
  useEffect(() => {
    if (view !== 'setup' || programSuggestions) return;
    api.getProgramSuggestions({ onCacheHit: setProgramSuggestions })
      .then(setProgramSuggestions)
      .catch(() => {});
  }, [view, programSuggestions]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');

    if (token) {
      // Magic link LAMA (format https://sidampak.my.id/?token=...) --
      // sejak ReviewerView dipisah ke reviewer.html, link yang SUDAH
      // TERLANJUR dikirim ke WA Mentor/DPL diarahkan otomatis ke sana,
      // supaya tidak perlu kirim ulang link baru ke siapa pun. Link BARU
      // seharusnya sudah langsung mengarah ke reviewer.html?token=...
      // (lihat FRONTEND_BASE_URL_/buildReviewerMagicLink_ di Api.gs).
      window.location.replace('/reviewer.html?token=' + encodeURIComponent(token));
      return;
    }

    const resetTokenParam = params.get('resetToken');
    if (resetTokenParam) {
      // Link "Lupa Sandi" dari WhatsApp -- tampilkan form atur kata
      // sandi baru, LEWATI pengecekan sesi login di bawah (mahasiswa
      // belum tentu, dan tidak perlu, login untuk reset kata sandi).
      setResetToken(resetTokenParam);
      setView('resetPassword');
      return;
    }

    // Lanjutkan sesi jika kredensial masih tersedia di tab ini.
    const cached = session.getValid();
    if (cached && session.getPassword()) {
      activeNimRef.current = cached.nim;
      setUser({ nim: cached.nim, nama: cached.nama });
      setLocalDraftsList(localDrafts.list(cached.nim));
      loadUserData(cached.nim);
    } else {
      activeNimRef.current = null;
      if (!cached) session.clear();
      setView('login');
    }
  }, []);

  // ---------------------------------------------------------------------
  // Memuat Profil, Logbook, dan Laporan secara INDEPENDEN -- masing-masing
  // tidak menunggu yang lain. Strategi "tampil instan, perbarui di
  // belakang":
  //   1. Profil menentukan kapan dashboard boleh dirender. Begitu profil
  //      siap (dari cache ATAU server, mana pun lebih dulu), dashboard
  //      langsung tampil -- TANPA menunggu logbook/laporan selesai.
  //   2. Logbook & laporan punya status loading sendiri-sendiri
  //      (isLogbooksLoading/isLaporanLoading) supaya section masing-masing
  //      bisa menampilkan skeleton kecil sambil data masih dimuat,
  //      sementara sisa dashboard sudah interaktif.
  // Kalau profil TIDAK ada cache (login pertama kali di perangkat ini),
  // baru tampilkan PageLoader sambil menunggu profil dari server -- karena
  // memang belum ada apa pun yang bisa ditampilkan.
  // ---------------------------------------------------------------------
  const loadUserData = async (nim) => {
    // Semua setState di bawah HARUS lewat guard ini dulu. Kalau user
    // sudah logout/login-jadi-orang-lain SEBELUM response nim ini
    // datang, response dianggap basi dan dibuang -- mencegah data
    // mahasiswa lain "menimpa" akun yang sedang aktif (lihat catatan
    // di activeNimRef).
    const isStale = () => activeNimRef.current !== nim;

    let gotProfileCacheHit = false;

    // Fungsi helper untuk mengecek apakah profil sudah lengkap (Detail Penugasan)
    const checkIsProfileComplete = (prof) => {
      return prof && prof.nama && prof.email && prof.prodi && prof.fakultas && prof.lokasi;
    };

    // ---------------------------------------------------------------
    // PROFIL -- menentukan kapan dashboard/setup boleh dirender.
    // ---------------------------------------------------------------
    const password = session.getPassword();
    const sbPromise = password
      ? api.getProfilBagian123(nim, password).catch(() => null)
      : Promise.resolve(null);

    const profilePromise = api.getProfile(nim, {
      onCacheHit: (cached) => {
        if (!cached || isStale()) return;
        gotProfileCacheHit = true;
        // Cache-hit render instan pakai data GAS apa adanya dulu (belum
        // digabung Supabase) supaya tetap terasa instan -- begitu fetch
        // fresh di bawah selesai, setProfile akan ditimpa versi gabungan.
        setProfile(cached);
        
        // CEK KELENGKAPAN PROFIL DARI CACHE
        if (checkIsProfileComplete(cached)) {
          setView('dashboard');
        } else {
          showToast('Silakan lengkapi Detail Penugasan Anda terlebih dahulu.', 'error');
          setView('setup');
        }
      },
    });

    // ---------------------------------------------------------------
    // LOGBOOK & LAPORAN -- berjalan independen
    // ---------------------------------------------------------------
    let gotLogbookCacheHit = false;
    setIsLogbooksLoading(true);
    const logbookPromise = api.getLogbooks(nim, {
      onCacheHit: (cached) => {
        if (isStale()) return;
        gotLogbookCacheHit = true;
        setLogbooks(cached || []);
      },
    });
    logbookPromise
      .then((data) => { if (!isStale()) setLogbooks(data || []); })
      .catch((error) => {
        if (isStale()) return;
        const message = error.message || 'Gagal memuat logbook.';
        showToast(gotLogbookCacheHit ? message + ' Menampilkan data tersimpan.' : message, 'error');
      })
      .finally(() => { if (!isStale()) setIsLogbooksLoading(false); });

    let gotLaporanCacheHit = false;
    setIsLaporanLoading(true);
    const laporanPromise = api.getLaporan(nim, {
      onCacheHit: (cached) => {
        if (isStale()) return;
        gotLaporanCacheHit = true;
        setLaporanAkhir(cached || null);
      },
    });
    laporanPromise
      .then((data) => { if (!isStale()) setLaporanAkhir(data || null); })
      .catch((error) => {
        if (isStale()) return;
        const message = error.message || 'Gagal memuat laporan.';
        showToast(gotLaporanCacheHit ? message + ' Menampilkan data tersimpan.' : message, 'error');
      })
      .finally(() => { if (!isStale()) setIsLaporanLoading(false); });

    await Promise.resolve();
    if (!gotProfileCacheHit && !isStale()) {
      setIsLoadingDashboardData(true);
      setView('loadingDashboard');
    }

    try {
      const profileDataRaw = await profilePromise;

      if (isStale()) return; // user sudah ganti akun -- buang hasil ini

      const profileData = await mergeSupabaseBagian123(profileDataRaw || { nim }, nim, sbPromise);

      if (isStale()) return; // user sudah ganti akun lagi selama merge berjalan

      const hasAnyProfileData = profileData && (profileData.nama || profileData.email || profileData.prodi);

      if (!hasAnyProfileData) {
        // Belum pernah isi profil sama sekali -> arahkan ke setup
        setProfile(null);
        setLogbooks([]);
        setLaporanAkhir(null);
        setView('setup');
        return;
      }

      setProfile(profileData);

      // CEK KELENGKAPAN PROFIL DARI SERVER SEGAR
      if (checkIsProfileComplete(profileData)) {
        setView('dashboard');
      } else {
        showToast('Silakan lengkapi Detail Penugasan Anda terlebih dahulu.', 'error');
        setView('setup');
      }
    } catch (err) {
      if (isStale()) return;
      if (gotProfileCacheHit) {
        showToast('Gagal memperbarui profil terbaru. Menampilkan data tersimpan.', 'error');
      } else {
        showToast(err.message || 'Gagal memuat data dari server.', 'error');
        session.clear();
        setUser(null);
        setView('login');
      }
    } finally {
      if (!isStale()) setIsLoadingDashboardData(false);
    }
  };

  const handleLogin = (nim, nama, password) => {
    activeNimRef.current = nim;
    session.save(nim, nama);
    // Disimpan HANYA di sessionStorage (hilang saat tab ditutup) --
    // dipakai ProfileSetupView untuk memanggil RPC Supabase Bagian 1-3
    // (lihat api.saveProfilStep1/2/3 & session.savePassword di api.js).
    if (password) session.savePassword(password);
    setUser({ nim, nama });
    showToast('Login berhasil!');
    setLocalDraftsList(localDrafts.list(nim));
    loadUserData(nim);
  };

  const handleLogout = () => {
    activeNimRef.current = null;
    session.clear();
    setUser(null);
    setProfile(null);
    setLogbooks([]);
    setLaporanAkhir(null);
    setLocalDraftsList([]);
    setView('login');
  };

  // Draf logbook BARU (belum pernah ada di server) -- simpan ke
  // localStorage saja, tidak ada panggilan API/upload Drive ke server.
  // Foto dikompresi otomatis di dalam localDrafts.save sebelum disimpan
  // (lihat catatan kompresi di api.js) supaya semua foto (1-4) konsisten
  // tersimpan tanpa melebihi kuota localStorage. Melempar error ke
  // pemanggil kalau tetap gagal -- TIDAK pernah gagal diam-diam.
  const handleSaveLocalDraft = async (draftData) => {
    await localDrafts.save(user.nim, draftData);
    setLocalDraftsList(localDrafts.list(user.nim));
    setEditingLogbook(null);
    setView('dashboard');
  };

  // Dipanggil setelah draf lokal berhasil disubmit ke server (sudah jadi
  // logbook server yang sesungguhnya), atau saat pengguna menghapusnya
  // manual dari Dashboard.
  const handleDiscardLocalDraft = (localDraftId) => {
    localDrafts.remove(user.nim, localDraftId);
    setLocalDraftsList(localDrafts.list(user.nim));
  };

  // handleSaveProfile SEKARANG hanya menutup Setup Profil & kembali ke
  // Dashboard -- TIDAK lagi memanggil api.saveProfile dengan payload
  // dokumen base64 (Bagian 4 sudah tersimpan satu-satu lewat
  // api.uploadDokumen begitu tiap file dipilih, lihat handleDocUpload
  // di ProfileSetupView). Profil selalu sudah up to date di sini lewat
  // onBagianSaved (Bagian 1-3) & onDocUploaded (Bagian 4) yang berjalan
  // sepanjang proses, jadi tidak perlu fetch ulang di titik ini.
  const handleSaveProfile = () => {
    setView('dashboard');
  };

  // Dipanggil ProfileSetupView SETELAH Bagian 1/2/3 berhasil disimpan
  // langsung ke Supabase -- supaya `profile` di sini (dipakai Dashboard,
  // LogbookFormView, dst) ikut ter-update SEKARANG JUGA, tanpa menunggu
  // reload/loadUserData berikutnya. Tanpa ini, Dashboard bisa terlihat
  // "kosong" walau Bagian 2 baru saja berhasil disimpan (data ada di
  // Supabase, tapi `profile` di App.jsx belum tahu).
  const handleBagianSaved = (partial) => {
    const { _forwardedToDpl, ...cleanPartial } = partial || {};
    setProfile(prev => ({ ...(prev || { nim: user?.nim }), ...cleanPartial }));
    if (_forwardedToDpl) {
      setLogbooks(prev =>
        (prev || []).map(lb =>
          lb.status === 'Menunggu Persetujuan Mentor' ? { ...lb, status: 'Menunggu Persetujuan DPL' } : lb
        )
      );
      setLaporanAkhir(prev =>
        prev && prev.status === 'Menunggu Persetujuan Mentor'
          ? { ...prev, status: 'Menunggu Persetujuan DPL' }
          : prev
      );
    }
  };

  // Dipanggil ProfileSetupView SETELAH satu dokumen pendukung (Bagian 4)
  // berhasil diupload ke Drive & dipersist ke server -- supaya `profile`
  // di sini ikut melihat link dokumen terbaru itu SEKARANG JUGA, sama
  // seperti pola onBagianSaved di atas untuk Bagian 1-3.
  const handleDocUploaded = ({ docType, url }) => {
    setProfile(prev => ({
      ...(prev || { nim: user?.nim }),
      dokumen: { ...((prev && prev.dokumen) || {}), [docType]: url },
    }));
  };

  // saveLogbook mengirim foto sebagai data URL base64 (file baru) atau URL
  // Drive lama (tidak diubah). Server menentukan mana yang perlu diupload,
  // LALU langsung mengembalikan SELURUH DAFTAR logbook terbaru (link foto
  // final dari Drive) di response yang sama -- TIDAK perlu memanggil
  // getLogbooks lagi sesudahnya. Menghapus satu round-trip GAS penuh.
  const handleSaveLogbook = async (logData) => {
    try {
      const payload = {
        ...logData,
        nim: user.nim,
        namaMahasiswa: profile?.nama,
        tahunAjaran: profile?.tahunAjaranId,
      };
      const freshLogbooks = await api.saveLogbook(payload);
      setLogbooks(freshLogbooks || []);
      setEditingLogbook(null);
      setView('dashboard');

      if (!editingLogbook && logData.status !== 'Draf' && "Notification" in window && Notification.permission === "granted") {
        new Notification("Logbook Terkirim", {
          body: "Data berhasil disimpan dan diteruskan ke DPL/Mentor."
        });
      }
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan logbook.', 'error');
      throw err;
    }
  };

  // saveLaporan -- server langsung mengembalikan object laporan lengkap
  // terbaru (termasuk fileLink final dari Drive) di response yang sama,
  // TIDAK perlu memanggil getLaporan lagi sesudahnya.
  const handleSaveLaporan = async (data) => {
    try {
      const payload = {
        ...data,
        nim: user.nim,
        namaMahasiswa: profile?.nama,
        tahunAjaran: profile?.tahunAjaranId,
      };
      const freshLaporan = await api.saveLaporan(payload);
      setLaporanAkhir(freshLaporan);
      setView('dashboard');
      showToast('Laporan Akhir berhasil disubmit!', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan laporan.', 'error');
      throw err;
    }
  };

  const handleDeleteLogbook = async (id) => {
    try {
      await api.deleteLogbook({ id, nim: user.nim, namaMahasiswa: profile?.nama, tahunAjaran: profile?.tahunAjaranId });
      setLogbooks(prev => prev.filter(lb => lb.id !== id));
      showToast('Logbook berhasil dihapus', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal menghapus logbook.', 'error');
      throw err;
    }
  };

  const handleDeleteLaporan = async () => {
    try {
      await api.deleteLaporan({ nim: user.nim });
      setLaporanAkhir(null);
      showToast('Laporan berhasil dihapus', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal menghapus laporan.', 'error');
      throw err;
    }
  };

  const showDashboardSkeleton = useDelayedLoading(view === 'loadingDashboard', 1000);

  useEffect(() => {
    if (view === 'dashboard' && "Notification" in window && Notification.permission !== "denied") {
      Notification.requestPermission();
    }
  }, [view]);

  return (
    <div className="bg-slate-100 dark:bg-slate-950 min-h-screen font-sans flex justify-center">
      <div className="w-full max-w-7xl bg-white dark:bg-slate-800 min-h-screen shadow-2xl overflow-hidden relative flex flex-col">
        <TopPreloaderBar active={view === 'loadingDashboard' || view === 'loading'} />
        <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'success' })} />

        {view === 'loading' && <PageLoader label="Memuat Sistem..." />}
        {view === 'loadingDashboard' && (showDashboardSkeleton ? <DashboardSkeleton /> : <div className="flex-1 bg-slate-50 dark:bg-slate-950" />)}
        {view === 'login' && <LoginView onLogin={handleLogin} themeMode={themeMode} onToggleTheme={toggleTheme} />}
        {view === 'resetPassword' && (
          <ResetPasswordView
            token={resetToken}
            onDone={() => {
              // Bersihkan ?resetToken=... dari address bar supaya kalau
              // halaman di-refresh/link dibagikan lagi, tidak nyangkut di
              // form reset yang sama (token sekali pakai sudah terpakai).
              window.history.replaceState({}, '', window.location.pathname);
              setResetToken('');
              setView('login');
            }}
          />
        )}
        
        {view === 'setup' && (
          <ProfileSetupView 
            userProfile={profile} 
            currentNim={user?.nim} 
            masterData={masterData}
            programSuggestions={programSuggestions}
            logbooks={logbooks}
            laporanAkhir={laporanAkhir}
            onSave={handleSaveProfile} 
            onBagianSaved={handleBagianSaved}
            onDocUploaded={handleDocUploaded}
            onSessionExpired={handleLogout}
            // Tombol "Kembali" hanya muncul kalau profil SUDAH benar-benar lengkap
            onBack={(profile && profile.nama && profile.email && profile.prodi && profile.fakultas && profile.lokasi) ? () => setView('dashboard') : null} 
            showToast={showToast} 
          />
        )}
        
        {view === 'dashboard' && profile && (
          <DashboardView 
            profile={profile} 
            logbooks={logbooks} 
            isLogbooksLoading={isLogbooksLoading}
            isLaporanLoading={isLaporanLoading}
            laporanAkhir={laporanAkhir}
            localDraftsList={localDraftsList}
            timelineList={timelineList}
            panduanContent={panduanContent}
            onNewLogbook={() => { setEditingLogbook(null); setView('logbookForm'); }} 
            onEditLogbook={(lb) => { setEditingLogbook(lb); setView('logbookForm'); }} 
            onEditLocalDraft={(draft) => { setEditingLogbook(draft); setView('logbookForm'); }}
            onDeleteLogbook={handleDeleteLogbook} 
            onDiscardLocalDraft={handleDiscardLocalDraft}
            onEditProfile={() => setView('setup')} 
            onLogout={handleLogout} 
            showToast={showToast} 
            onViewLaporan={() => setView('laporanAkhir')} 
            onViewAllLogs={() => setView('logbookTable')} 
            onRefresh={() => {
              if (!user?.nim) return;
              api.clearStudentCache(user.nim);
              loadUserData(user.nim);
            }}
            themeMode={themeMode}
            onToggleTheme={toggleTheme}
          />
        )}
        {view === 'logbookTable' && (
          <LogbookTableView 
            logbooks={logbooks} 
            onBack={() => setView('dashboard')} 
            profile={profile} 
            onEditLogbook={(lb) => { setEditingLogbook(lb); setView('logbookForm'); }}
            onDeleteLogbook={handleDeleteLogbook}
            showToast={showToast}
          />
        )}
        {view === 'logbookForm' && (
          <LogbookFormView 
            key={editingLogbook ? (editingLogbook.id || editingLogbook.localDraftId) : 'new'} 
            profile={profile} 
            logbooks={logbooks}
            editingLogbook={editingLogbook}
            lastLogbook={logbooks[0] || null}
            onSave={handleSaveLogbook} 
            onSaveLocalDraft={handleSaveLocalDraft}
            onDiscardLocalDraft={handleDiscardLocalDraft}
            onBack={() => { 
              // Refresh state draf lokal jika terjadi auto-save
              setLocalDraftsList(localDrafts.list(user.nim)); 
              setEditingLogbook(null); 
              setView('dashboard'); 
            }} 
            showToast={showToast} 
          />
        )}
        {view === 'laporanAkhir' && (
          <LaporanAkhirView 
            laporanData={laporanAkhir} 
            profile={profile}
            onSave={handleSaveLaporan} 
            onDelete={handleDeleteLaporan} 
            onBack={() => setView('dashboard')} 
            showToast={showToast} 
          />
          )}
      </div>
    </div>
  );
}