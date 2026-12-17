import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Lock, Users, FileText, CheckCircle, AlertCircle, Download, Search,
  Loader2, Filter, ChevronDown, ChevronLeft, ChevronRight, TrendingUp,
  MapPin, GraduationCap, X, FileWarning, LogOut, LayoutDashboard,
  Building2, BookOpen, KeyRound, Plus, Trash2, Pencil, Copy, Check,
  Eye, EyeOff, RefreshCw, Mail, Sun, Moon, Menu, Calendar, HelpCircle
} from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';

import { api, theme } from './api'; // lihat catatan kontrak backend di bagian bawah file ini
import { DEFAULT_PANDUAN_CONTENT, mergePanduanContent } from './panduanDefault';
import {
  useDelayedLoading,
  TopPreloaderBar,
  SuperAdminRingkasanSkeleton,
  SuperAdminTableSkeleton,
  DetailModalSkeleton,
} from './LoadingSkeletons';

// =====================================================================
// UTIL LOKAL -- file ini MANDIRI, sama seperti AdminFakultasView.jsx
// =====================================================================
const parseSafeDate = (dateString) => {
  if (!dateString) return new Date();
  const strDate = String(dateString);
  if (strDate.includes('T') && (strDate.includes('Z') || /[+-]\d{2}:?\d{2}$/.test(strDate))) {
    const utcDate = new Date(strDate);
    if (!isNaN(utcDate.getTime())) {
      const wita = new Date(utcDate.getTime() + 8 * 60 * 60 * 1000);
      return new Date(wita.getUTCFullYear(), wita.getUTCMonth(), wita.getUTCDate());
    }
  }
  const justDate = strDate.split('T')[0].split(' ')[0];
  if (justDate.includes('-')) {
    const [y, m, d] = justDate.split('-');
    return new Date(y, m - 1, parseInt(d, 10));
  }
  const fb = new Date(strDate);
  return isNaN(fb.getTime()) ? new Date() : fb;
};
const formatDateIndoShort = (raw) => {
  if (!raw) return '-';
  const d = parseSafeDate(raw);
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};
const getStatusBadgeClass = (status) => {
  if (status === 'Disetujui') return 'bg-emerald-100 text-emerald-700 dark:text-emerald-400';
  if (status === 'Draf') return 'bg-slate-200 dark:bg-slate-600 text-slate-700 dark:text-slate-200';
  if (status === 'Revisi Mentor') return 'bg-rose-100 text-rose-700 dark:text-rose-400';
  if (status === 'Revisi DPL') return 'bg-orange-100 text-orange-700';
  if (status === 'Menunggu Persetujuan Mentor') return 'bg-amber-100 text-amber-700 dark:text-amber-400';
  if (status === 'Menunggu Persetujuan DPL') return 'bg-indigo-100 text-indigo-700 dark:text-indigo-400';
  return 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400';
};
const waLink = (wa, text) => {
  if (!wa) return null;
  const number = String(wa).replace(/[^0-9]/g, '');
  return text ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : `https://wa.me/${number}`;
};

const PageLoader = ({ label = 'Memuat data...' }) => (
  <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 h-screen">
    <Loader2 className="w-10 h-10 text-indigo-600 dark:text-indigo-400 animate-spin" />
    <p className="mt-4 text-slate-500 dark:text-slate-400 font-bold text-sm tracking-widest uppercase text-center px-8">{label}</p>
  </div>
);

const ButtonSpinner = ({ className = '' }) => <Loader2 className={`w-4 h-4 animate-spin ${className}`} />;

const Toast = ({ message, type = 'success', onClose }) => {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [message, onClose]);
  if (!message) return null;
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-11/12 max-w-sm pointer-events-none animate-in slide-in-from-top-4 fade-in duration-300">
      <div className="bg-slate-900 text-white px-5 py-3 rounded-2xl shadow-2xl text-sm font-medium flex items-center gap-3 border border-slate-700/50">
        {type === 'success' ? <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" /> : <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />}
        <span className="leading-tight">{message}</span>
      </div>
    </div>
  );
};

// Tombol toggle light/dark, ikon menunjukkan TUJUAN tekan (bukan status
// saat ini) -- sama persis pola yang dipakai App.jsx (Mahasiswa).
const ThemeToggle = ({ mode, onToggle, className = '' }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={mode === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
    className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors shrink-0 ${className}`}
  >
    {mode === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
  </button>
);


const SESSION_KEY = 'sidampak_superadmin_session';
const superAdminSession = {
  save(token, nama, email) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ token, nama, email, savedAt: Date.now() }));
  },
  get() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  },
  clear() { localStorage.removeItem(SESSION_KEY); },
};

// =====================================================================
// LOGIN VIEW
// =====================================================================
const SuperAdminLoginView = ({ onLoggedIn, themeMode, onToggleTheme }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) { setError('Email dan kata sandi wajib diisi.'); return; }
    setError('');
    setIsSubmitting(true);
    try {
      const result = await api.adminUniversitasLogin(email.trim(), password);
      superAdminSession.save(result.token, result.nama, result.email);
      onLoggedIn(result.token, result.nama);
    } catch (err) {
      setError(err.message || 'Login gagal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-900 relative overflow-hidden">
      {/* Gradient header + logo + judul "SIDAMPAK" -- disamakan persis
          dengan LoginView Mahasiswa (App.jsx) supaya identitas brand
          konsisten lintas portal, cuma subjudul & isi form yang beda. */}
      <div className="absolute top-0 left-0 w-full h-[450px] bg-gradient-to-br from-indigo-600 via-blue-600 to-indigo-800 dark:from-slate-800 dark:via-indigo-950 dark:to-slate-900 rounded-b-[3rem] shadow-lg transform -skew-y-6 -translate-y-24"></div>

      <ThemeToggle
        mode={themeMode}
        onToggle={onToggleTheme}
        className="absolute top-6 right-6 z-20 bg-white/15 text-white hover:bg-white/25 backdrop-blur-md border border-white/20"
      />

      <div className="flex-1 flex flex-col items-center justify-center p-8 relative z-10 overflow-y-auto">
        <div className="w-24 h-24 bg-white/90 backdrop-blur-xl rounded-3xl flex items-center justify-center mb-6 shadow-2xl border border-white/30 ring-4 ring-white/10 p-2 overflow-hidden shrink-0">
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

        <div className="text-center mb-8 shrink-0">
          <h1 className="text-4xl font-black text-white tracking-tight mb-2 drop-shadow-md">SIDAMPAK</h1>
          <p className="text-indigo-100 font-medium text-sm leading-relaxed px-2">
            Portal Admin Universitas<br/>
            <span className="font-bold text-white">Universitas Tadulako</span>
          </p>
        </div>

        <div className="w-full max-w-sm bg-white dark:bg-slate-800 rounded-[2rem] shadow-2xl shadow-indigo-900/10 p-8 border border-slate-100 dark:border-slate-700">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-6 text-center">Masuk ke Akun Anda</h2>

          <form onSubmit={handleSubmit} className="w-full space-y-5">
            <div className="mb-4 relative">
              <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-1.5 ml-1">Email</label>
              <div className="relative">
                <Mail className="absolute left-4 top-3.5 w-5 h-5 text-slate-400 dark:text-slate-500" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="admin@untad.ac.id"
                  className="w-full p-3.5 pl-11 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-2xl text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 transition-all duration-200 outline-none shadow-sm hover:border-slate-300 dark:hover:border-slate-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </div>

            <div className="mb-4 relative">
              <label className="block text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase mb-1.5 ml-1">Kata Sandi</label>
              <div className="relative">
                <Lock className="absolute left-4 top-3.5 w-5 h-5 text-slate-400 dark:text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="••••••••"
                  className="w-full p-3.5 pl-11 pr-11 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-2xl text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 transition-all duration-200 outline-none shadow-sm hover:border-slate-300 dark:hover:border-slate-500 disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3.5 top-3.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:text-slate-300 transition-colors">
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-rose-500 text-xs font-medium flex items-center gap-1.5 -mt-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 text-white font-bold p-4 rounded-2xl mt-4 hover:shadow-lg hover:shadow-indigo-500/30 transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {isSubmitting ? <><ButtonSpinner /> Memeriksa...</> : 'Mulai Sesi'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-700 text-center">
            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider flex items-center justify-center gap-1.5">
              <Lock className="w-3 h-3" /> Akses Terbatas Admin Universitas
            </p>
          </div>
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

// =====================================================================
// KARTU RINGKASAN
// =====================================================================
const StatCard = ({ icon: Icon, value, label, tone }) => (
  <div className={`rounded-2xl p-4 border flex flex-col items-center justify-center ${tone}`}>
    <Icon className="w-4 h-4 mb-1 opacity-80" />
    <p className="text-xl font-black">{value}</p>
    <p className="text-[9px] font-bold uppercase tracking-wider mt-0.5 opacity-80 text-center">{label}</p>
  </div>
);

// =====================================================================
// TAB: RINGKASAN
// =====================================================================
const RingkasanTab = ({ ringkasanData, fakultasOptions, onRefresh, isLoading }) => {
  const summary = useMemo(() => {
    const s = ringkasanData?.summary || {};
    return {
      total: s.total ?? 0,
      laporanDisetujui: s.laporanDisetujui ?? 0,
      logbookPending: s.logbookPending ?? 0,
      perluPerhatian: s.perluPerhatian ?? 0,
      dplTerlibat: s.dplTerlibat ?? 0,
    };
  }, [ringkasanData]);

  const rekapFakultas = useMemo(() => ringkasanData?.rekapFakultas || [], [ringkasanData]);

  const rekapJenisProgram = useMemo(() => ringkasanData?.rekapJenisProgram || [], [ringkasanData]);

  // --- Rekap per DPL: satu-satunya tabel yang punya search/filter/
  // pagination -- daftar dosen se-universitas bisa sangat panjang,
  // beda dari Fakultas/Jenis Program yang jumlah barisnya kecil (~10-15).
  const [dplSearchTerm, setDplSearchTerm] = useState('');
  const [dplFilterFakultas, setDplFilterFakultas] = useState('semua');
  const [dplEntriesPerPage, setDplEntriesPerPage] = useState(10);
  const [dplCurrentPage, setDplCurrentPage] = useState(1);

  // Filter berdasarkan Fakultas dilakukan di level MAHASISWA dulu
  // (sudah dikelompokkan per fakultas + DPL di RPC PostgreSQL),
  // lalu digabungkan per DPL saat dplFilterFakultas === 'semua'.
  const rekapDpl = useMemo(() => {
    const rows = ringkasanData?.rekapDplByFakultas || [];
    const scoped = dplFilterFakultas === 'semua' ? rows : rows.filter(r => r.fakultas === dplFilterFakultas);
    const map = {};
    scoped.forEach(r => {
      const key = r.nuptk || 'Belum Ditentukan';
      const nama = r.nama || 'Belum Ditentukan';
      if (!map[key]) map[key] = { nuptk: key, nama, jumlah: 0, laporanDisetujui: 0, perluPerhatian: 0, totalProgress: 0 };
      map[key].jumlah += (r.jumlah || 0);
      map[key].laporanDisetujui += (r.laporanDisetujui || 0);
      map[key].perluPerhatian += (r.perluPerhatian || 0);
      map[key].totalProgress += (r.totalProgress || 0);
    });
    return Object.values(map)
      .map(r => ({ ...r, avgProgress: r.jumlah > 0 ? Math.round(r.totalProgress / r.jumlah) : 0 }))
      .sort((a, b) => b.jumlah - a.jumlah);
  }, [ringkasanData, dplFilterFakultas]);

  const rekapDplFiltered = useMemo(() => {
    const term = (dplSearchTerm || '').toLowerCase();
    if (!term) return rekapDpl;
    return rekapDpl.filter(r => r.nama.toLowerCase().includes(term));
  }, [rekapDpl, dplSearchTerm]);

  const dplTotalPages = dplEntriesPerPage === 'all' ? 1 : Math.max(1, Math.ceil(rekapDplFiltered.length / dplEntriesPerPage));
  const dplCurrentEntries = dplEntriesPerPage === 'all' ? rekapDplFiltered : rekapDplFiltered.slice((dplCurrentPage - 1) * dplEntriesPerPage, dplCurrentPage * dplEntriesPerPage);

  // --- Export Excel, satu fungsi generik dipakai ketiga tabel ---
  const exportRekap = (rows, labelHeader, labelField, filenamePart) => {
    const sheetData = rows.map(r => ({
      [labelHeader]: r[labelField],
      'Jumlah Mahasiswa': r.jumlah,
      'Laporan Disetujui': r.laporanDisetujui,
      'Perlu Perhatian': r.perluPerhatian,
      'Rata-rata Progres (%)': r.avgProgress,
    }));
    const ws = XLSX.utils.json_to_sheet(sheetData);
    ws['!cols'] = [{ wch: 32 }, { wch: 18 }, { wch: 18 }, { wch: 16 }, { wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, filenamePart.slice(0, 31));
    XLSX.writeFile(wb, `SIDAMPAK_${filenamePart}_${Date.now()}.xlsx`.replace(/\s+/g, '_'));
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <button onClick={onRefresh} disabled={isLoading}
          className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-3 py-1.5 rounded-lg disabled:opacity-50">
          {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Muat Ulang
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard icon={Users} value={summary.total} label="Total Mahasiswa" tone="bg-white dark:bg-slate-800 border-slate-100 dark:border-slate-700" />
        <StatCard icon={CheckCircle} value={summary.laporanDisetujui} label="Laporan Disetujui" tone="bg-emerald-50 dark:bg-emerald-900/30 border-emerald-100 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400" />
        <StatCard icon={FileText} value={summary.logbookPending} label="Logbook Pending" tone="bg-amber-50 dark:bg-amber-900/30 border-amber-100 dark:border-amber-800/50 text-amber-700 dark:text-amber-400" />
        <StatCard icon={AlertCircle} value={summary.perluPerhatian} label="Perlu Perhatian" tone="bg-rose-50 dark:bg-rose-900/30 border-rose-100 dark:border-rose-800/50 text-rose-700 dark:text-rose-400" />
        <StatCard icon={GraduationCap} value={summary.dplTerlibat} label="DPL Terlibat" tone="bg-indigo-50 dark:bg-indigo-900/30 border-indigo-100 dark:border-indigo-800/50 text-indigo-700 dark:text-indigo-400" />
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-500" /> Rekap per Fakultas
          </h3>
          <button onClick={() => exportRekap(rekapFakultas, 'Fakultas', 'fakultas', 'Rekap_Fakultas')} disabled={rekapFakultas.length === 0}
            className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1.5 rounded-lg disabled:opacity-40">
            <Download className="w-3 h-3" /> Export
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700">
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">Fakultas</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Mahasiswa</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Laporan OK</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Perlu Perhatian</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Rata Progres</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
              {rekapFakultas.map(r => (
                <tr key={r.fakultas} className="hover:bg-slate-50 dark:hover:bg-slate-800">
                  <td className="p-3 text-xs font-semibold text-slate-700 dark:text-slate-200">{r.fakultas}</td>
                  <td className="p-3 text-xs font-bold text-slate-800 dark:text-slate-100 text-center">{r.jumlah}</td>
                  <td className="p-3 text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">{r.laporanDisetujui}</td>
                  <td className="p-3 text-xs font-bold text-rose-600 dark:text-rose-400 text-center">{r.perluPerhatian || '-'}</td>
                  <td className="p-3 text-xs font-bold text-indigo-600 dark:text-indigo-400 text-center">{r.avgProgress}%</td>
                </tr>
              ))}
              {rekapFakultas.length === 0 && (
                <tr><td colSpan="5" className="p-6 text-center text-xs text-slate-400 dark:text-slate-500">Belum ada data.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-500" /> Rekap per Jenis Program
          </h3>
          <button onClick={() => exportRekap(rekapJenisProgram, 'Jenis Program', 'jenisProgram', 'Rekap_JenisProgram')} disabled={rekapJenisProgram.length === 0}
            className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1.5 rounded-lg disabled:opacity-40">
            <Download className="w-3 h-3" /> Export
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700">
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">Jenis Program</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Mahasiswa</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Laporan OK</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Perlu Perhatian</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Rata Progres</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
              {rekapJenisProgram.map(r => (
                <tr key={r.jenisProgram} className="hover:bg-slate-50 dark:hover:bg-slate-800">
                  <td className="p-3 text-xs font-semibold text-slate-700 dark:text-slate-200">{r.jenisProgram}</td>
                  <td className="p-3 text-xs font-bold text-slate-800 dark:text-slate-100 text-center">{r.jumlah}</td>
                  <td className="p-3 text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">{r.laporanDisetujui}</td>
                  <td className="p-3 text-xs font-bold text-rose-600 dark:text-rose-400 text-center">{r.perluPerhatian || '-'}</td>
                  <td className="p-3 text-xs font-bold text-indigo-600 dark:text-indigo-400 text-center">{r.avgProgress}%</td>
                </tr>
              ))}
              {rekapJenisProgram.length === 0 && (
                <tr><td colSpan="5" className="p-6 text-center text-xs text-slate-400 dark:text-slate-500">Belum ada data.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between flex-wrap gap-2">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-indigo-500" /> Rekap per DPL
          </h3>
          <button onClick={() => exportRekap(rekapDplFiltered, 'Nama DPL', 'nama', 'Rekap_DPL')} disabled={rekapDplFiltered.length === 0}
            className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1.5 rounded-lg disabled:opacity-40">
            <Download className="w-3 h-3" /> Export
          </button>
        </div>

        {/* Filter bar khusus DPL: search, filter fakultas, show per halaman */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              placeholder="Cari nama DPL..."
              value={dplSearchTerm}
              onChange={e => { setDplSearchTerm(e.target.value); setDplCurrentPage(1); }}
              className="w-full pl-8 pr-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="relative">
            <select value={dplFilterFakultas} onChange={e => { setDplFilterFakultas(e.target.value); setDplCurrentPage(1); }}
              className="appearance-none pl-3 pr-7 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs font-bold outline-none cursor-pointer max-w-[160px]">
              <option value="semua">Semua Fakultas</option>
              {fakultasOptions.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <Filter className="w-3 h-3 text-slate-400 dark:text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Tampil:</label>
            <select value={dplEntriesPerPage} onChange={e => { setDplEntriesPerPage(e.target.value === 'all' ? 'all' : Number(e.target.value)); setDplCurrentPage(1); }}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg px-2 py-2 text-xs font-bold outline-none cursor-pointer">
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value="all">Semua</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700">
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">Nama DPL</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Bimbingan</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Laporan OK</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Perlu Perhatian</th>
                <th className="p-3 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase text-center">Rata Progres</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
              {dplCurrentEntries.map(r => (
                <tr key={r.nuptk} className={`hover:bg-slate-50 dark:hover:bg-slate-800 ${r.nuptk === 'Belum Ditentukan' ? 'bg-rose-50/30 dark:bg-rose-900/20' : ''}`}>
                  <td className={`p-3 text-xs font-semibold ${r.nuptk === 'Belum Ditentukan' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>{r.nama}</td>
                  <td className="p-3 text-xs font-bold text-slate-800 dark:text-slate-100 text-center">{r.jumlah}</td>
                  <td className="p-3 text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">{r.laporanDisetujui}</td>
                  <td className="p-3 text-xs font-bold text-rose-600 dark:text-rose-400 text-center">{r.perluPerhatian || '-'}</td>
                  <td className="p-3 text-xs font-bold text-indigo-600 dark:text-indigo-400 text-center">{r.avgProgress}%</td>
                </tr>
              ))}
              {dplCurrentEntries.length === 0 && (
                <tr><td colSpan="5" className="p-6 text-center text-xs text-slate-400 dark:text-slate-500">Tidak ada data ditemukan.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {dplEntriesPerPage !== 'all' && dplTotalPages > 1 && (
          <div className="p-3 border-t border-slate-100 dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-900">
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 pl-1">Hal {dplCurrentPage}/{dplTotalPages} • {rekapDplFiltered.length} DPL</span>
            <div className="flex gap-1">
              <button onClick={() => setDplCurrentPage(p => Math.max(1, p - 1))} disabled={dplCurrentPage === 1} className="p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg disabled:opacity-40">
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setDplCurrentPage(p => Math.min(dplTotalPages, p + 1))} disabled={dplCurrentPage === dplTotalPages} className="p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg disabled:opacity-40">
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =====================================================================
// KARTU MAHASISWA (dipakai di tab Data Mahasiswa) -- pola sama dengan
// AdminFakultasView.jsx
// =====================================================================
const buildSenderLabel = () => 'Admin Universitas';
const buildGreetingMessage = (m) => `Halo ${m.nama} (${m.nim})\n\nSalam,\n${buildSenderLabel()}`;
const buildReminderMessage = (m) =>
  `Halo ${m.nama} (${m.nim}),\n\n` +
  `Kami memantau progres pengisian Logbook Kampus Berdampak Anda saat ini baru ${m.progressPercentage}% dari target jam, ` +
  `sementara waktu penugasan sudah berjalan ${m.timePercentage ?? '-'}%. Mohon segera melengkapi pengisian logbook agar tidak tertinggal dari jadwal penugasan.\n\n` +
  `Terima kasih atas perhatian dan kerja samanya.\n\nSalam,\n${buildSenderLabel()}`;
// Prioritas TERTINGGI -- kalau Mitra belum diisi, progres jam/waktu
// (isAtRisk) belum berarti apa-apa (biasanya tglAwal/tglAkhir juga
// belum terisi karena satu form yang sama). Ajak lengkapi profil dulu,
// bukan ditegur soal logbook yang memang belum bisa dipetakan tanpa
// penugasan yang jelas.
const buildCompleteProfileMessage = (m) =>
  `Halo ${m.nama} (${m.nim}),\n\n` +
  `Kami melihat data penugasan (Mitra & Lokasi) Anda pada program Kampus Berdampak belum diisi. ` +
  `Mohon segera melengkapi profil Anda di aplikasi SIDAMPAK agar proses rekognisi SKS dapat berjalan.\n\n` +
  `Terima kasih atas perhatian dan kerja samanya.\n\nSalam,\n${buildSenderLabel()}`;

const MahasiswaCard = ({ m, onOpenDetail }) => {
  const mitraKosong = !m.mitra;
  const waMessage = mitraKosong ? buildCompleteProfileMessage(m) : (m.isAtRisk ? buildReminderMessage(m) : buildGreetingMessage(m));
  const waHref = waLink(m.wa, waMessage);
  const waLabel = mitraKosong ? 'Ingatkan Lengkapi Profil' : (m.isAtRisk ? 'Ingatkan Isi Logbook' : 'Kirim Pesan WA');
  const waTone = mitraKosong ? 'bg-amber-500 text-white hover:bg-amber-600' : (m.isAtRisk ? 'bg-rose-600 text-white hover:bg-rose-700' : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100');
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpenDetail(m.nim)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDetail(m.nim); } }}
      className="text-left bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 hover:border-indigo-200 hover:shadow-md transition-all w-full cursor-pointer"
    >
      <div className="flex justify-between items-start gap-3 mb-3">
        <div className="min-w-0">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 truncate">{m.nama}</h3>
          <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate">{m.nim} • {m.prodi} • {m.fakultas}</p>
        </div>
        {mitraKosong ? (
          <span className="shrink-0 flex items-center gap-1 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-[9px] font-bold px-2 py-1 rounded-lg uppercase tracking-wide">
            <AlertCircle className="w-3 h-3" /> Profil Belum Lengkap
          </span>
        ) : m.isAtRisk && (
          <span className="shrink-0 flex items-center gap-1 bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 text-[9px] font-bold px-2 py-1 rounded-lg uppercase tracking-wide">
            <AlertCircle className="w-3 h-3" /> Perhatian
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-3">
        <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
        <span className={`truncate ${mitraKosong ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}`}>{m.mitra || 'Mitra belum diisi'}</span>
      </div>
      <div className="mb-3">
        <div className="flex justify-between items-baseline mb-1">
          <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Progres Rekognisi</span>
          <span className="text-xs font-black text-indigo-600 dark:text-indigo-400">{m.progressPercentage}%</span>
        </div>
        <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
          <div className={`h-full rounded-full ${m.progressPercentage >= 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${m.progressPercentage}%` }} />
        </div>
        <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 mt-1">{m.currentHours}/{m.targetHours} Jam</p>
      </div>
      <div className="flex flex-wrap gap-1.5 mb-3">
        <span className={`text-[9px] px-2 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(m.statusLaporan)}`}>
          Laporan: {m.statusLaporan}
        </span>
        {m.logbookCount.pending > 0 && (
          <span className="text-[9px] px-2 py-1 rounded-md font-bold uppercase tracking-wider bg-amber-100 text-amber-700 dark:text-amber-400">
            {m.logbookCount.pending} Logbook Pending
          </span>
        )}
        {m.dokumenLengkap < 5 && (
          <span className="text-[9px] px-2 py-1 rounded-md font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <FileWarning className="w-3 h-3" /> Dokumen {m.dokumenLengkap}/5
          </span>
        )}
      </div>
      {waHref ? (
        <a href={waHref} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
          className={`flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-xs font-bold transition-colors ${waTone}`}>
          <FaWhatsapp className="w-3.5 h-3.5" /> {waLabel}
        </a>
      ) : (
        <div className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-900 text-slate-400 dark:text-slate-500">
          <FaWhatsapp className="w-3.5 h-3.5" /> Nomor WA Belum Ada
        </div>
      )}
    </div>
  );
};

const DOKUMEN_LABELS = {
  suratTugas: 'Surat Tugas Mahasiswa', skDpl: 'SK Pengangkatan DPL', kerjasama: 'Kerjasama Mitra - Prodi',
  rps: 'Rencana Pembelajaran (RPS)', krs: 'KRS SIGA-8',
};

const EditField = ({ label, value, onChange, disabled }) => (
  <div>
    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block mb-1">{label}</label>
    <input value={value || ''} onChange={e => onChange(e.target.value)} disabled={disabled}
      className="w-full p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 dark:bg-slate-700 disabled:text-slate-400 dark:text-slate-500" />
  </div>
);

const MahasiswaDetailView = ({ nim, token, onClose, showToast }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [masterData, setMasterData] = useState({ fakultas: [], prodi: [] });

  const [editingIdentitas, setEditingIdentitas] = useState(false);
  const [identitasForm, setIdentitasForm] = useState(null);
  const [savingIdentitas, setSavingIdentitas] = useState(false);

  const [editingMentor, setEditingMentor] = useState(false);
  const [mentorForm, setMentorForm] = useState(null);
  const [savingMentor, setSavingMentor] = useState(false);

  const [editingDpl, setEditingDpl] = useState(false);
  const [dplForm, setDplForm] = useState(null);
  const [savingDpl, setSavingDpl] = useState(false);

  const [isResetting, setIsResetting] = useState(false);
  const [resetResult, setResetResult] = useState(null);
  const [resetCopied, setResetCopied] = useState(false);

  const loadDetail = useCallback(() => {
    setIsLoading(true);
    setError('');
    return api.getMahasiswaDetailForAdmin(nim, token)
      .then((d) => {
        setData(d);
        setIdentitasForm({ nama: d.profile.nama, wa: d.profile.wa, email: d.profile.email, prodi: d.profile.prodi, fakultas: d.profile.fakultas });
        setMentorForm({ nama: d.profile.mentorNama, jabatan: d.profile.mentorJabatan, wa: d.profile.mentorWa, namaMitra: d.profile.mitra });
        setDplForm({ nama: d.profile.dplNama, jabatan: d.profile.dplJabatan, wa: d.profile.dplWa, email: d.profile.dplEmail });
      })
      .catch((err) => setError(err.message || 'Gagal memuat detail mahasiswa.'))
      .finally(() => setIsLoading(false));
  }, [nim, token]);

  useEffect(() => {
    let cancelled = false;
    loadDetail();
    api.getMasterData().then((m) => { if (!cancelled) setMasterData({ fakultas: m.fakultas || [], prodi: m.prodi || [] }); }).catch(() => {});
    return () => { cancelled = true; };
  }, [loadDetail]);

  const handleSaveIdentitas = async () => {
    setSavingIdentitas(true);
    try {
      await api.superAdminUpdateMahasiswa(token, { nim, ...identitasForm });
      showToast('Data identitas berhasil disimpan.');
      setEditingIdentitas(false);
      await loadDetail();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan.', 'error');
    } finally {
      setSavingIdentitas(false);
    }
  };

  const handleSaveMentor = async () => {
    setSavingMentor(true);
    try {
      await api.superAdminUpdateMentor(token, { email: data.profile.mentorEmail, ...mentorForm });
      showToast('Data mentor berhasil disimpan.');
      setEditingMentor(false);
      await loadDetail();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan.', 'error');
    } finally {
      setSavingMentor(false);
    }
  };

  const handleSaveDpl = async () => {
    setSavingDpl(true);
    try {
      await api.superAdminUpdateDosen(token, { nuptk: data.profile.dplNuptk, ...dplForm });
      showToast('Data DPL berhasil disimpan.');
      setEditingDpl(false);
      await loadDetail();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan.', 'error');
    } finally {
      setSavingDpl(false);
    }
  };

  const handleResetPassword = async () => {
    if (!window.confirm(`Reset kata sandi ${data.profile.nama}? Kata sandi lama langsung tidak berlaku.`)) return;
    setIsResetting(true);
    setResetResult(null);
    try {
      const result = await api.superAdminResetMahasiswaPassword(token, nim);
      setResetResult(result.newPassword);
    } catch (err) {
      showToast(err.message || 'Gagal mereset kata sandi.', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  const copyResetPassword = () => {
    navigator.clipboard.writeText(resetResult);
    setResetCopied(true);
    setTimeout(() => setResetCopied(false), 2000);
  };

  const showDetailSkeleton = useDelayedLoading(isLoading, 1000);

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-slate-800 flex flex-col animate-in slide-in-from-bottom-full sm:slide-in-from-right-10 duration-300">
      <TopPreloaderBar active={isLoading} />
      <div className="bg-white dark:bg-slate-800 px-4 sm:px-6 pt-6 pb-4 shadow-sm border-b border-slate-100 dark:border-slate-700 sticky top-0 z-10 flex items-center gap-3">
        <button onClick={onClose} className="p-2 -ml-2 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-2xl transition-colors">
          <ChevronLeft className="w-6 h-6 text-slate-700 dark:text-slate-200" />
        </button>
        <h1 className="text-lg font-extrabold text-slate-800 dark:text-slate-100 tracking-tight truncate">{data?.profile?.nama || 'Detail Mahasiswa'}</h1>
      </div>

      {isLoading && (showDetailSkeleton ? <DetailModalSkeleton /> : <div className="flex-1" />)}
      {!isLoading && error && (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <AlertCircle className="w-10 h-10 text-rose-500 mb-3" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-1">Gagal memuat data</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{error}</p>
        </div>
      )}

      {!isLoading && !error && data && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 pb-10">
          <div className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Identitas & Penugasan</h2>
              {!editingIdentitas ? (
                <button onClick={() => setEditingIdentitas(true)} className="p-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg"><Pencil className="w-3.5 h-3.5" /></button>
              ) : (
                <button onClick={() => { setEditingIdentitas(false); setIdentitasForm({ nama: data.profile.nama, wa: data.profile.wa, email: data.profile.email, prodi: data.profile.prodi, fakultas: data.profile.fakultas }); }} className="p-1.5 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 rounded-lg"><X className="w-3.5 h-3.5" /></button>
              )}
            </div>

            {!editingIdentitas ? (
              <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">NIM</p><p className="font-semibold text-slate-800 dark:text-slate-100">{data.profile.nim}</p></div>
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Fakultas</p><p className="font-semibold text-slate-800 dark:text-slate-100">{data.profile.fakultas}</p></div>
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Prodi</p><p className="font-semibold text-slate-800 dark:text-slate-100">{data.profile.prodi}</p></div>
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Email</p><p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{data.profile.email || '-'}</p></div>
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">WhatsApp</p>
                  {data.profile.wa ? <a href={waLink(data.profile.wa)} target="_blank" rel="noreferrer" className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1"><FaWhatsapp /> {data.profile.wa}</a> : <p className="font-semibold text-slate-400 dark:text-slate-500">-</p>}
                </div>
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Jenis Program</p><p className="font-semibold text-slate-800 dark:text-slate-100">{data.profile.jenisProgram || '-'}</p></div>
                <div className="col-span-2"><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Mitra</p><p className="font-semibold text-slate-800 dark:text-slate-100">{data.profile.mitra || '-'}</p></div>
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Mulai Tugas</p><p className="font-semibold text-slate-800 dark:text-slate-100">{formatDateIndoShort(data.profile.tglAwal)}</p></div>
                <div><p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Selesai Tugas</p><p className="font-semibold text-slate-800 dark:text-slate-100">{formatDateIndoShort(data.profile.tglAkhir)}</p></div>
              </div>
            ) : (
              <div className="space-y-3 bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                <div className="grid grid-cols-1 gap-3">
                  <EditField label="NIM (tidak bisa diubah)" value={data.profile.nim} disabled />
                  <EditField label="Nama" value={identitasForm.nama} onChange={v => setIdentitasForm(f => ({ ...f, nama: v }))} />
                  <EditField label="WhatsApp" value={identitasForm.wa} onChange={v => setIdentitasForm(f => ({ ...f, wa: v }))} />
                  <EditField label="Email" value={identitasForm.email} onChange={v => setIdentitasForm(f => ({ ...f, email: v }))} />
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block mb-1">Fakultas</label>
                    <select value={identitasForm.fakultas || ''} onChange={e => setIdentitasForm(f => ({ ...f, fakultas: e.target.value }))}
                      className="w-full p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500">
                      <option value="">Pilih Fakultas...</option>
                      {masterData.fakultas.map((f, i) => {
                        const namaF = typeof f === 'string' ? f : f.NamaFakultas;
                        return <option key={i} value={namaF}>{namaF}</option>;
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block mb-1">Prodi</label>
                    <select value={identitasForm.prodi || ''} onChange={e => setIdentitasForm(f => ({ ...f, prodi: e.target.value }))}
                      className="w-full p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500">
                      <option value="">Pilih Prodi...</option>
                      {masterData.prodi.map((p, i) => {
                        const namaP = p.nama || p.NamaProdi;
                        return <option key={i} value={namaP}>{namaP}</option>;
                      })}
                    </select>
                  </div>
                </div>
                <button onClick={handleSaveIdentitas} disabled={savingIdentitas}
                  className="w-full py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-70">
                  {savingIdentitas ? <><ButtonSpinner /> Menyimpan...</> : 'Simpan Perubahan'}
                </button>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700">
              {!resetResult ? (
                <button onClick={handleResetPassword} disabled={isResetting}
                  className="w-full py-2.5 bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-70">
                  {isResetting ? <><ButtonSpinner /> Mereset...</> : <><KeyRound className="w-3.5 h-3.5" /> Reset Kata Sandi</>}
                </button>
              ) : (
                <div className="bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-100 dark:border-emerald-800/50 p-3 rounded-xl">
                  <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase mb-1.5">Kata sandi baru (hanya tampil sekali):</p>
                  <p className="text-sm font-mono font-bold text-slate-800 dark:text-slate-100 mb-2">{resetResult}</p>
                  <div className="flex gap-2">
                    <button onClick={copyResetPassword} className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-emerald-200">
                      {resetCopied ? <><Check className="w-3.5 h-3.5" /> Tersalin</> : <><Copy className="w-3.5 h-3.5" /> Salin</>}
                    </button>
                    {data.profile.wa && (
                      <a href={waLink(data.profile.wa, `Halo ${data.profile.nama}, kata sandi SIDAMPAK Anda telah direset. Kata sandi baru: ${resetResult}`)} target="_blank" rel="noreferrer"
                        className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-emerald-500 px-3 py-1.5 rounded-lg">
                        <FaWhatsapp className="w-3.5 h-3.5" /> Kirim WA
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Mentor & DPL</h2>
            </div>
            <div className="space-y-3">
              <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Mentor</p>
                  <div className="flex items-center gap-1.5">
                    {data.profile.mentorWa && !editingMentor && <a href={waLink(data.profile.mentorWa)} target="_blank" rel="noreferrer" className="p-1.5 bg-emerald-500 text-white rounded-lg"><FaWhatsapp className="w-3 h-3" /></a>}
                    {data.profile.mentorEmail && (
                      editingMentor
                        ? <button onClick={() => setEditingMentor(false)} className="p-1.5 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 rounded-lg"><X className="w-3 h-3" /></button>
                        : <button onClick={() => setEditingMentor(true)} className="p-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg"><Pencil className="w-3 h-3" /></button>
                    )}
                  </div>
                </div>
                {!editingMentor ? (
                  <p className="font-semibold text-slate-800 dark:text-slate-100 text-sm truncate">{data.profile.mentorNama || 'Belum diisi'}</p>
                ) : (
                  <div className="space-y-2 mt-2">
                    <EditField label="Nama" value={mentorForm.nama} onChange={v => setMentorForm(f => ({ ...f, nama: v }))} />
                    <EditField label="Jabatan" value={mentorForm.jabatan} onChange={v => setMentorForm(f => ({ ...f, jabatan: v }))} />
                    <EditField label="WhatsApp" value={mentorForm.wa} onChange={v => setMentorForm(f => ({ ...f, wa: v }))} />
                    <EditField label="Nama Mitra" value={mentorForm.namaMitra} onChange={v => setMentorForm(f => ({ ...f, namaMitra: v }))} />
                    <button onClick={handleSaveMentor} disabled={savingMentor} className="w-full py-2 bg-indigo-600 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-70">
                      {savingMentor ? <ButtonSpinner /> : 'Simpan'}
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">DPL</p>
                  <div className="flex items-center gap-1.5">
                    {data.profile.dplWa && !editingDpl && <a href={waLink(data.profile.dplWa)} target="_blank" rel="noreferrer" className="p-1.5 bg-emerald-500 text-white rounded-lg"><FaWhatsapp className="w-3 h-3" /></a>}
                    {data.profile.dplNuptk && (
                      editingDpl
                        ? <button onClick={() => setEditingDpl(false)} className="p-1.5 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 rounded-lg"><X className="w-3 h-3" /></button>
                        : <button onClick={() => setEditingDpl(true)} className="p-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg"><Pencil className="w-3 h-3" /></button>
                    )}
                  </div>
                </div>
                {!editingDpl ? (
                  <p className="font-semibold text-slate-800 dark:text-slate-100 text-sm truncate">{data.profile.dplNama || 'Belum diisi'}</p>
                ) : (
                  <div className="space-y-2 mt-2">
                    <EditField label="Nama & Gelar" value={dplForm.nama} onChange={v => setDplForm(f => ({ ...f, nama: v }))} />
                    <EditField label="Jabatan" value={dplForm.jabatan} onChange={v => setDplForm(f => ({ ...f, jabatan: v }))} />
                    <EditField label="WhatsApp" value={dplForm.wa} onChange={v => setDplForm(f => ({ ...f, wa: v }))} />
                    <EditField label="Email Kampus" value={dplForm.email} onChange={v => setDplForm(f => ({ ...f, email: v }))} />
                    <button onClick={handleSaveDpl} disabled={savingDpl} className="w-full py-2 bg-indigo-600 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-70">
                      {savingDpl ? <ButtonSpinner /> : 'Simpan'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
            <h2 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-3">Progres per Matakuliah</h2>
            {data.mkProgress.length === 0 ? <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">Belum ada matakuliah direkognisi.</p> : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {data.mkProgress.map(mk => (
                  <div key={mk.id} className="bg-slate-50 dark:bg-slate-900 p-3 rounded-2xl flex flex-col items-center text-center">
                    <div className="relative w-14 h-14 mb-2">
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                        <path strokeDasharray="100,100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#E2E8F0" strokeWidth="3.5" />
                        <path strokeDasharray={`${mk.percentage},100`} d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke={mk.percentage === 100 ? '#10B981' : '#6366F1'} strokeWidth="3.5" strokeLinecap="round" />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center text-xs font-black text-slate-700 dark:text-slate-200">{mk.percentage}%</div>
                    </div>
                    <p className="text-[10px] font-bold text-slate-700 dark:text-slate-200 line-clamp-2 leading-tight">{mk.nama}</p>
                    <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 mt-1">{mk.currentHours}/{mk.targetHours} Jam</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
            <h2 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-3">Dokumen Pendukung</h2>
            <div className="space-y-2">
              {Object.keys(DOKUMEN_LABELS).map(key => {
                const link = data.profile.dokumen ? data.profile.dokumen[key] : '';
                return (
                  <div key={key} className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{DOKUMEN_LABELS[key]}</span>
                    {link ? <a href={link} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-2.5 py-1 rounded-lg">Lihat</a> : <span className="text-[10px] font-bold text-rose-500 bg-rose-50 dark:bg-rose-900/30 px-2.5 py-1 rounded-lg">Belum ada</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
            <h2 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-3">Laporan Akhir</h2>
            {data.laporan ? (
              <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                <div className="min-w-0">
                  <span className={`text-[9px] px-2 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(data.laporan.status)}`}>{data.laporan.status}</span>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-1 truncate">{data.laporan.fileName}</p>
                </div>
                {data.laporan.fileLink && <a href={data.laporan.fileLink} target="_blank" rel="noreferrer" className="shrink-0 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-3 py-1.5 rounded-lg">Buka</a>}
              </div>
            ) : <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">Belum disubmit.</p>}
          </div>

          <div className="bg-white dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
            <h2 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-3">Riwayat Logbook ({data.logbooks.length})</h2>
            {data.logbooks.length === 0 ? <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">Belum ada aktivitas.</p> : (
              <div className="space-y-3">
                {data.logbooks.map(lb => (
                  <div key={lb.id} className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                    <div className="flex justify-between items-start mb-1.5">
                      <span className={`text-[9px] px-2 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(lb.status)}`}>{lb.status}</span>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500">{formatDateIndoShort(lb.tanggal)} • {lb.durasi} Jam</span>
                    </div>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{lb.kegiatan.join(', ')}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{lb.deskripsi}</p>
                    {lb.status.includes('Revisi') && lb.catatanRevisi && (
                      <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold mt-2 bg-rose-50 dark:bg-rose-900/30 p-2 rounded-lg">Catatan: {lb.catatanRevisi}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// =====================================================================
// TAB: DATA MAHASISWA (lintas universitas, filter Fakultas -> Prodi)
// =====================================================================
const MahasiswaTab = ({ token, showToast }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [mahasiswaList, setMahasiswaList] = useState([]);
  const [tahunAjaranList, setTahunAjaranList] = useState([]);
  const [selectedTahun, setSelectedTahun] = useState('');
  const [fakultasOptions, setFakultasOptions] = useState([]);
  const [prodiOptions, setProdiOptions] = useState([]); // [{ nama, fakultas }] -- SEKARANG dari tabel master Prodi (lihat SuperAdmin.gs), bukan diturunkan dari mahasiswa yang termuat
  const [selectedFakultas, setSelectedFakultas] = useState('semua');
  const [selectedProdi, setSelectedProdi] = useState('semua');
  const [searchTerm, setSearchTerm] = useState('');
  // Pencarian di-debounce 400ms sebelum ditembak ke server -- supaya
  // tidak mengirim request per keystroke. Pencarian ini SEKARANG
  // dieksekusi DI SERVER (nama/NIM, lihat orIlikeFilter_ di
  // Supabase.gs), jadi tetap menjangkau SELURUH universitas walau
  // datanya dipaginasi per halaman -- beda dari statusFilter/
  // onlyAtRisk/onlyMitraKosong di bawah yang TETAP client-side (lihat
  // catatan di dekat filteredPageData).
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [onlyAtRisk, setOnlyAtRisk] = useState(false);
  const [onlyMitraKosong, setOnlyMitraKosong] = useState(false);

  // --- Paginasi SERVER-SIDE -- lihat handleGetSuperAdminData_
  // (SuperAdmin.gs). Server hanya menarik & mengagregasi progres utk
  // maks `pageSize` mahasiswa sekaligus, TIDAK PERNAH seluruh
  // universitas dalam satu request (itu yang dulu berpotensi memicu
  // request Supabase yang sangat berat/lambat untuk fakultas besar).
  const [page, setPage] = useState(1);
  const pageSize = 50; // = ADMIN_LIST_MAX_PAGE_SIZE_ di server, batas atas yang aman
  const [totalMahasiswa, setTotalMahasiswa] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedNim, setSelectedNim] = useState(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState('');
  const showTableSkeleton = useDelayedLoading(isLoading, 1000);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 400);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError('');
    const applyData = (data) => {
      setMahasiswaList(data.mahasiswa || []);
      setTahunAjaranList(data.tahunAjaranList || []);
      setFakultasOptions(data.fakultasOptions || []);
      setProdiOptions(data.prodiOptions || []);
      setTotalMahasiswa(data.totalMahasiswa ?? 0);
      setTotalPages(data.totalPages ?? 1);
      if (!selectedTahun && data.tahunAjaranAktifId) setSelectedTahun(data.tahunAjaranAktifId);
    };
    try {
      const data = await api.getSuperAdminData(token, {
        tahunAjaranId: selectedTahun,
        fakultas: selectedFakultas === 'semua' ? '' : selectedFakultas,
        prodi: selectedProdi === 'semua' ? '' : selectedProdi,
        search: debouncedSearch,
        statusFilter: statusFilter === 'semua' ? '' : statusFilter,
        onlyAtRisk,
        onlyMitraKosong,
        page, // WAJIB diisi -- menandakan ke server ini mode paginasi (lihat catatan di api.js)
        pageSize,
      }, {
        // Filter/halaman yang sama pernah dibuka -> tampil instan dari
        // cache, sambil fetch fresh tetap jalan di belakang.
        onCacheHit: (cached) => { applyData(cached); setIsLoading(false); },
      });
      applyData(data);
    } catch (err) {
      setError(err.message || 'Gagal memuat data mahasiswa.');
    } finally {
      setIsLoading(false);
    }
  }, [token, selectedTahun, selectedFakultas, selectedProdi, debouncedSearch, statusFilter, onlyAtRisk, onlyMitraKosong, page]);

  useEffect(() => { loadData(); }, [loadData]);

  // Ganti filter apa pun (kecuali pindah halaman itu sendiri) -> selalu
  // kembali ke halaman 1, supaya tidak "terdampar" di halaman yang
  // ternyata sudah tidak ada untuk kombinasi filter yang baru.
  useEffect(() => { setPage(1); }, [selectedTahun, selectedFakultas, selectedProdi, debouncedSearch, statusFilter, onlyAtRisk, onlyMitraKosong]);

  // Reset prodi terpilih kalau fakultas berubah (prodi lama mungkin sudah tidak relevan)
  useEffect(() => { setSelectedProdi('semua'); }, [selectedFakultas]);

  const prodiOptionsForFakultas = useMemo(() => {
    if (selectedFakultas === 'semua') return prodiOptions.map(p => p.nama);
    return prodiOptions.filter(p => p.fakultas === selectedFakultas).map(p => p.nama);
  }, [prodiOptions, selectedFakultas]);

  // Semua filter (termasuk statusFilter, onlyAtRisk, onlyMitraKosong)
  // sekarang dieksekusi di server (sidampak-admin Edge Function)
  // sehingga langsung menjangkau seluruh universitas.
  const filteredPageData = mahasiswaList;

  const fetchAllMatchingForExport = async () => {
    const collected = [];
    let p = 1;
    let total = 1;
    do {
      setExportProgress(`Mengambil data mahasiswa (halaman ${p}${total > 1 ? ` dari ${total}` : ''})...`);
      const result = await api.getSuperAdminData(token, {
        tahunAjaranId: selectedTahun,
        fakultas: selectedFakultas === 'semua' ? '' : selectedFakultas,
        prodi: selectedProdi === 'semua' ? '' : selectedProdi,
        search: debouncedSearch,
        statusFilter: statusFilter === 'semua' ? '' : statusFilter,
        onlyAtRisk,
        onlyMitraKosong,
        page: p,
        pageSize: 50,
      });
      collected.push(...(result.mahasiswa || []));
      total = result.totalPages || 1;
      p++;
    } while (p <= total);

    collected.sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id'));
    return collected;
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    setExportProgress('Menyiapkan export...');
    try {
      const [exportData, XLSX] = await Promise.all([
        fetchAllMatchingForExport(),
        import('xlsx'),
      ]);
      setExportProgress('Menyusun berkas Excel...');

      const tahunLabel = tahunAjaranList.find(t => t.id === selectedTahun)?.label || 'Semua';
      const sheetMahasiswa = exportData.map(m => ({
        NIM: m.nim, Nama: m.nama, WhatsApp: m.wa, Email: m.email, Prodi: m.prodi, Fakultas: m.fakultas,
        'Jenis Program': m.jenisProgram, 'Nama Program': m.namaProgram, Mitra: m.mitra, Lokasi: m.lokasi,
        'Tgl Mulai': formatDateIndoShort(m.tglAwal), 'Tgl Selesai': formatDateIndoShort(m.tglAkhir),
        'Nama Mentor': m.mentorNama, 'WA Mentor': m.mentorWa, 'Email Mentor': m.mentorEmail,
        'Nama DPL': m.dplNama, 'NUPTK DPL': m.dplNuptk, 'WA DPL': m.dplWa, 'Email DPL': m.dplEmail,
        'Jam Tercapai': m.currentHours, 'Target Jam': m.targetHours, 'Progres (%)': m.progressPercentage,
        'Progres Waktu (%)': m.timePercentage ?? '-', 'Perlu Perhatian': m.isAtRisk ? 'Ya' : 'Tidak',
        'Logbook Total': m.logbookCount.total, 'Logbook Disetujui': m.logbookCount.disetujui,
        'Logbook Pending': m.logbookCount.pending, 'Logbook Revisi': m.logbookCount.revisi, 'Logbook Draf': m.logbookCount.draft,
        'Aktivitas Terakhir': formatDateIndoShort(m.lastLogbookDate), 'Status Laporan': m.statusLaporan, 'Link Laporan': m.laporanFileLink || '-',
        'Kelengkapan Dokumen': `${m.dokumenLengkap}/5`, 'Link Surat Tugas': m.dokumen.suratTugas || '-', 'Link SK DPL': m.dokumen.skDpl || '-',
        'Link Kerjasama': m.dokumen.kerjasama || '-', 'Link RPS': m.dokumen.rps || '-', 'Link KRS': m.dokumen.krs || '-',
      }));
      const wsMahasiswa = XLSX.utils.json_to_sheet(sheetMahasiswa);
      wsMahasiswa['!cols'] = Object.keys(sheetMahasiswa[0] || {}).map(() => ({ wch: 20 }));

      const sheetMk = [];
      exportData.forEach(m => (m.mataKuliah || []).forEach(mk => {
        sheetMk.push({ NIM: m.nim, Nama: m.nama, Fakultas: m.fakultas, Prodi: m.prodi, 'Kode MK': mk.kode, 'Nama Matakuliah': mk.nama, SKS: mk.sks, 'Target Jam': mk.targetHours, 'Jam Tercapai': mk.currentHours, 'Progres (%)': mk.percentage });
      }));
      const wsMk = XLSX.utils.json_to_sheet(sheetMk);

      const rekapByFakultas = {};
      exportData.forEach(m => {
        const key = m.fakultas || 'Tanpa Fakultas';
        if (!rekapByFakultas[key]) rekapByFakultas[key] = { fakultas: key, jumlah: 0, laporanDisetujui: 0, perluPerhatian: 0, totalProgress: 0 };
        rekapByFakultas[key].jumlah += 1;
        if (m.statusLaporan === 'Disetujui') rekapByFakultas[key].laporanDisetujui += 1;
        if (m.isAtRisk) rekapByFakultas[key].perluPerhatian += 1;
        rekapByFakultas[key].totalProgress += (m.progressPercentage || 0);
      });
      const rekapRows = Object.values(rekapByFakultas).map(r => ({
        Fakultas: r.fakultas, 'Jumlah Mahasiswa': r.jumlah, 'Laporan Disetujui': r.laporanDisetujui, 'Perlu Perhatian': r.perluPerhatian,
        'Rata-rata Progres (%)': r.jumlah > 0 ? Math.round(r.totalProgress / r.jumlah) : 0,
      }));
      const wsRekap = XLSX.utils.json_to_sheet(rekapRows);

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, wsMahasiswa, 'Data Mahasiswa');
      XLSX.utils.book_append_sheet(wb, wsMk, 'Detail Mata Kuliah');
      XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap Fakultas');
      XLSX.writeFile(wb, `SIDAMPAK_Universitas_${tahunLabel}_${Date.now()}.xlsx`.replace(/\s+/g, '_'));
      showToast(`Export selesai (${exportData.length} mahasiswa).`);
    } catch (err) {
      showToast(err.message || 'Gagal mengekspor data.', 'error');
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  if (isLoading && mahasiswaList.length === 0) return <div className="py-16"><Loader2 className="w-8 h-8 text-indigo-600 dark:text-indigo-400 animate-spin mx-auto" /></div>;
  if (error) return (
    <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl text-center border border-slate-100 dark:border-slate-700">
      <AlertCircle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
      <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-3">{error}</p>
      <button onClick={loadData} className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl">Coba Lagi</button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 flex flex-col gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input type="text" placeholder="Cari nama atau NIM (seluruh universitas)..." value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 outline-none" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2">
          <div className="relative w-full lg:w-auto">
            <select value={selectedTahun} onChange={e => setSelectedTahun(e.target.value)}
              className="w-full appearance-none pl-3 pr-8 py-2.5 lg:py-2 bg-slate-900 dark:bg-indigo-600 text-white rounded-xl text-xs font-bold outline-none cursor-pointer">
              <option value="">Semua Tahun Ajaran</option>
              {tahunAjaranList.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-white absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="relative w-full lg:w-auto">
            <select value={selectedFakultas} onChange={e => setSelectedFakultas(e.target.value)}
              className="w-full appearance-none pl-3 pr-8 py-2.5 lg:py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer lg:max-w-[180px]">
              <option value="semua">Semua Fakultas</option>
              {fakultasOptions.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <Building2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="relative w-full lg:w-auto">
            <select value={selectedProdi} onChange={e => setSelectedProdi(e.target.value)}
              className="w-full appearance-none pl-3 pr-8 py-2.5 lg:py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer lg:max-w-[180px]">
              <option value="semua">Semua Prodi</option>
              {prodiOptionsForFakultas.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <GraduationCap className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="relative w-full lg:w-auto">
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="w-full appearance-none pl-3 pr-8 py-2.5 lg:py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer">
              <option value="semua">Semua Status Laporan</option>
              <option value="Disetujui">Disetujui</option>
              <option value="Menunggu Persetujuan Mentor">Menunggu Mentor</option>
              <option value="Menunggu Persetujuan DPL">Menunggu DPL</option>
              <option value="Belum Disubmit">Belum Disubmit</option>
            </select>
            <Filter className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <button onClick={() => setOnlyAtRisk(v => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${onlyAtRisk ? 'bg-rose-600 text-white' : 'bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300'}`}>
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Perlu Perhatian</span> {onlyAtRisk && <X className="w-3 h-3 shrink-0" />}
            </button>
            <button onClick={() => setOnlyMitraKosong(v => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${onlyMitraKosong ? 'bg-amber-500 text-white' : 'bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300'}`}>
              <FileWarning className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Mitra Belum Diisi</span> {onlyMitraKosong && <X className="w-3 h-3 shrink-0" />}
            </button>
          </div>
          <div className="flex items-center gap-2 sm:ml-auto">
            <button onClick={() => { api.clearAdminCache('superAdminData_'); loadData(); }} disabled={isLoading} title="Muat ulang data terbaru"
              className="p-2.5 sm:p-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 rounded-xl disabled:opacity-50 shrink-0">
              {isLoading ? <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin" /> : <RefreshCw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
            </button>
            <button onClick={handleExportExcel} disabled={isExporting}
              title="Export mencakup SEMUA halaman yang cocok filter, bukan cuma yang sedang tampil"
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-60">
              {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Export{totalMahasiswa > 0 ? ` (${totalMahasiswa})` : ''}
            </button>
          </div>
        </div>
        {isExporting && exportProgress && (
          <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin" /> {exportProgress}
          </p>
        )}
      </div>

      <TopPreloaderBar active={isLoading} />
      {isLoading ? (
        showTableSkeleton ? <SuperAdminTableSkeleton rows={5} /> : null
      ) : filteredPageData.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 p-10 rounded-[2rem] text-center border border-slate-100 dark:border-slate-700 shadow-sm">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Tidak ada data ditemukan.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredPageData.map(m => <MahasiswaCard key={m.nim} m={m} onOpenDetail={setSelectedNim} />)}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex justify-between items-center bg-white dark:bg-slate-800 p-3 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pl-2">
            Mahasiswa {totalMahasiswa === 0 ? 0 : (page - 1) * pageSize + 1}-{Math.min(page * pageSize, totalMahasiswa)} dari {totalMahasiswa} • Hal {page}/{totalPages}
          </span>
          <div className="flex gap-1">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={isLoading || page === 1} className="p-2 bg-slate-50 dark:bg-slate-900 rounded-lg disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={isLoading || page === totalPages} className="p-2 bg-slate-50 dark:bg-slate-900 rounded-lg disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      {selectedNim && <MahasiswaDetailView nim={selectedNim} token={token} onClose={() => setSelectedNim(null)} showToast={showToast} />}
    </div>
  );
};

// =====================================================================
// TAB: MASTER DATA (Fakultas / Prodi / Tahun Ajaran)
// =====================================================================
const MasterDataTab = ({ token, showToast }) => {
  const [fakultasList, setFakultasList] = useState([]);
  const [prodiList, setProdiList] = useState([]);
  const [tahunAjaranList, setTahunAjaranList] = useState([]);
  const [timelineList, setTimelineList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [subTab, setSubTab] = useState('fakultas');

  const [newFakultas, setNewFakultas] = useState('');
  const [newProdiNama, setNewProdiNama] = useState('');
  const [newProdiFakultas, setNewProdiFakultas] = useState('');
  const [newTahunAjaran, setNewTahunAjaran] = useState('');
  const [tlForm, setTlForm] = useState({ id: '', judul: '', deskripsi: '', tanggalMulai: '', tanggalSelesai: '', kategori: 'agenda', aktif: true, tampilDiMentor: false, tampilDiDPL: false });
  const [isSavingTimeline, setIsSavingTimeline] = useState(false);
  const [panduanForm, setPanduanForm] = useState(() => mergePanduanContent(null));
  const [isSavingPanduan, setIsSavingPanduan] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [editingFakultas, setEditingFakultas] = useState(null);
  const [editingProdi, setEditingProdi] = useState(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const [master, meta, tlRows, panduanRes] = await Promise.all([
        api.getMasterData(),
        api.getSuperAdminMeta(token, {
          onCacheHit: (cached) => setTahunAjaranList(cached.tahunAjaranList || []),
        }),
        api.superAdminGetTimelineList(token, {
          onCacheHit: (cached) => setTimelineList(cached || []),
        }).catch(() => []),
        api.superAdminGetPanduan(token).catch(() => null),
      ]);
      setFakultasList(master.fakultas || []);
      setProdiList(master.prodi || []);
      setTahunAjaranList(meta.tahunAjaranList || []);
      setTimelineList(Array.isArray(tlRows) ? tlRows : []);
      setPanduanForm(mergePanduanContent(panduanRes?.konten));
    } catch (err) {
      showToast(err.message || 'Gagal memuat master data.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => { load(); }, [load]);

  const handleAddFakultas = async () => {
    if (!newFakultas.trim()) return;
    try {
      await api.superAdminAddFakultas(token, newFakultas.trim());
      setNewFakultas('');
      showToast('Fakultas ditambahkan.');
      load();
    } catch (err) { showToast(err.message || 'Gagal menambah fakultas.', 'error'); }
  };

  const handleDeleteFakultas = async (id) => {
    if (!window.confirm('Hapus fakultas ini? Tidak bisa dihapus kalau masih ada mahasiswa terdaftar.')) return;
    setBusyId(id);
    try {
      await api.superAdminDeleteFakultas(token, id);
      showToast('Fakultas dihapus.');
      load();
    } catch (err) { showToast(err.message || 'Gagal menghapus.', 'error'); } finally { setBusyId(null); }
  };

  const handleAddProdi = async () => {
    if (!newProdiNama.trim() || !newProdiFakultas) return;
    try {
      await api.superAdminAddProdi(token, newProdiNama.trim(), newProdiFakultas);
      setNewProdiNama(''); setNewProdiFakultas('');
      showToast('Program studi ditambahkan.');
      load();
    } catch (err) { showToast(err.message || 'Gagal menambah prodi.', 'error'); }
  };

  const handleDeleteProdi = async (id) => {
    if (!window.confirm('Hapus program studi ini?')) return;
    setBusyId(id);
    try {
      await api.superAdminDeleteProdi(token, id);
      showToast('Program studi dihapus.');
      load();
    } catch (err) { showToast(err.message || 'Gagal menghapus.', 'error'); } finally { setBusyId(null); }
  };

  const handleAddTahunAjaran = async () => {
    if (!newTahunAjaran.trim()) return;
    try {
      await api.superAdminAddTahunAjaran(token, newTahunAjaran.trim());
      setNewTahunAjaran('');
      showToast('Tahun ajaran ditambahkan.');
      load();
    } catch (err) { showToast(err.message || 'Gagal menambah tahun ajaran.', 'error'); }
  };

  const handleSetAktif = async (id) => {
    setBusyId(id);
    try {
      await api.superAdminSetTahunAjaranAktif(token, id);
      showToast('Tahun ajaran aktif diperbarui.');
      load();
    } catch (err) { showToast(err.message || 'Gagal mengubah status.', 'error'); } finally { setBusyId(null); }
  };

  const handleDeleteTahunAjaran = async (id) => {
    if (!window.confirm('Hapus tahun ajaran ini?')) return;
    setBusyId(id);
    try {
      await api.superAdminDeleteTahunAjaran(token, id);
      showToast('Tahun ajaran dihapus.');
      load();
    } catch (err) { showToast(err.message || 'Gagal menghapus.', 'error'); } finally { setBusyId(null); }
  };

  const resetTlForm = () => setTlForm({ id: '', judul: '', deskripsi: '', tanggalMulai: '', tanggalSelesai: '', kategori: 'agenda', aktif: true, tampilDiMentor: false, tampilDiDPL: false });

  const handleSaveTimeline = async () => {
    if (!tlForm.judul.trim()) {
      showToast('Judul timeline wajib diisi.', 'error');
      return;
    }
    if (tlForm.tanggalMulai && tlForm.tanggalSelesai && tlForm.tanggalSelesai < tlForm.tanggalMulai) {
      showToast('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.', 'error');
      return;
    }
    setIsSavingTimeline(true);
    try {
      await api.superAdminSaveTimeline(token, {
        id: tlForm.id || undefined,
        judul: tlForm.judul.trim(),
        deskripsi: tlForm.deskripsi.trim(),
        tanggalMulai: tlForm.tanggalMulai || null,
        tanggalSelesai: tlForm.tanggalSelesai || null,
        kategori: tlForm.kategori,
        aktif: tlForm.aktif,
        tampilDiMentor: tlForm.tampilDiMentor,
        tampilDiDPL: tlForm.tampilDiDPL,
      });
      showToast(tlForm.id ? 'Timeline diperbarui.' : 'Timeline ditambahkan.');
      resetTlForm();
      api.clearAdminCache('superAdminTimeline_');
      load();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan timeline.', 'error');
    } finally {
      setIsSavingTimeline(false);
    }
  };

  const handleToggleTimelineAktif = async (item) => {
    setBusyId(item.id);
    try {
      await api.superAdminSaveTimeline(token, {
        ...item,
        aktif: !item.aktif,
      });
      showToast(item.aktif ? 'Timeline disembunyikan dari mahasiswa.' : 'Timeline ditampilkan ke mahasiswa.');
      api.clearAdminCache('superAdminTimeline_');
      load();
    } catch (err) {
      showToast(err.message || 'Gagal mengubah status timeline.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTimeline = async (id) => {
    if (!window.confirm('Hapus item timeline ini?')) return;
    setBusyId(id);
    try {
      await api.superAdminDeleteTimeline(token, id);
      if (tlForm.id === id) resetTlForm();
      showToast('Timeline dihapus.');
      api.clearAdminCache('superAdminTimeline_');
      load();
    } catch (err) {
      showToast(err.message || 'Gagal menghapus timeline.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const sortedTimelineList = useMemo(() => {
    return [...timelineList].sort((a, b) => {
      const aMulai = a.tanggalMulai || '9999-12-31';
      const bMulai = b.tanggalMulai || '9999-12-31';
      if (aMulai !== bMulai) return aMulai.localeCompare(bMulai);
      const aSelesai = a.tanggalSelesai || aMulai;
      const bSelesai = b.tanggalSelesai || bMulai;
      return aSelesai.localeCompare(bSelesai);
    });
  }, [timelineList]);

  const handleSavePanduan = async () => {
    setIsSavingPanduan(true);
    try {
      await api.superAdminSavePanduan(token, panduanForm);
      showToast('Pusat Bantuan & Panduan berhasil disimpan.');
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan panduan. Pastikan SQL panduan_bantuan_sql.sql sudah dijalankan.', 'error');
    } finally {
      setIsSavingPanduan(false);
    }
  };

  const handleResetPanduanDefault = () => {
    if (!window.confirm('Kembalikan teks editor ke bawaan awal? (Klik Simpan Panduan setelahnya untuk menerapkan ke database)')) return;
    setPanduanForm(mergePanduanContent(DEFAULT_PANDUAN_CONTENT));
  };

  // Spinner PENUH cuma untuk load pertama kali (belum ada data sama
  // sekali) -- saat refresh manual (data lama masih ada), JANGAN
  // blank-kan seluruh tab, cukup ikon spinner kecil di tombol refresh
  // (lihat prop disabled/isLoading pada tombolnya di bawah).
  if (isLoading && fakultasList.length === 0 && prodiList.length === 0) {
    return <div className="py-16"><Loader2 className="w-8 h-8 text-indigo-600 dark:text-indigo-400 animate-spin mx-auto" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm p-1 grid grid-cols-2 sm:flex gap-1 border border-slate-100 dark:border-slate-700 flex-1 min-w-0">
          {[
            ['fakultas', 'Fakultas', Building2],
            ['prodi', 'Program Studi', GraduationCap],
            ['tahunajaran', 'Tahun Ajaran', BookOpen],
            ['timeline', 'Timeline', Calendar],
            ['panduan', 'Panduan', HelpCircle],
          ].map(([key, label, Icon]) => (
            <button key={key} onClick={() => setSubTab(key)}
              className={`sm:flex-1 py-2.5 px-2 text-[11px] sm:text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 min-w-0 ${subTab === key ? 'bg-slate-900 dark:bg-indigo-600 text-white' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/50'}`}>
              <Icon className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
        <button onClick={() => { api.clearAdminCache('superAdminTimeline_'); api.clearAdminCache('superAdminMeta_'); load(); }} disabled={isLoading} title="Muat ulang data terbaru"
          className="p-2.5 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 shadow-sm text-slate-600 dark:text-slate-300 rounded-2xl disabled:opacity-50 shrink-0 self-start sm:self-auto">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        </button>
      </div>

      {subTab === 'fakultas' && (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 p-4">
          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <input value={newFakultas} onChange={e => setNewFakultas(e.target.value)} placeholder="Nama fakultas baru..."
              className="flex-1 p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500" />
            <button onClick={handleAddFakultas} className="px-4 py-3 sm:py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-colors"><Plus className="w-4 h-4" /> Tambah</button>
          </div>
          <div className="space-y-2">
            {(Array.isArray(fakultasList) ? fakultasList : []).map((f, i) => {
              const nama = typeof f === 'string' ? f : f.NamaFakultas;
              const id = typeof f === 'string' ? null : f.ID;
              return (
                <div key={id || i} className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{nama}</span>
                  {id && (
                    <button onClick={() => handleDeleteFakultas(id)} disabled={busyId === id} className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg disabled:opacity-50">
                      {busyId === id ? <ButtonSpinner /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-3 leading-relaxed">Catatan: daftar ini gabungan data lama (hardcode) dan yang ditambahkan lewat sini. Fakultas hasil tambahan baru punya tombol hapus; yang lama perlu dirapikan manual di tabel "Fakultas" kalau ingin seragam.</p>
        </div>
      )}

      {subTab === 'prodi' && (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 p-4">
          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <input value={newProdiNama} onChange={e => setNewProdiNama(e.target.value)} placeholder="Nama prodi baru..."
              className="flex-1 p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500" />
            <select value={newProdiFakultas} onChange={e => setNewProdiFakultas(e.target.value)}
              className="p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500">
              <option value="">Pilih Fakultas Induk...</option>
              {(Array.isArray(fakultasList) ? fakultasList : []).map((f, i) => {
                const nama = typeof f === 'string' ? f : f.NamaFakultas;
                return <option key={i} value={nama}>{nama}</option>;
              })}
            </select>
            <button onClick={handleAddProdi} className="px-4 py-3 sm:py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-colors"><Plus className="w-4 h-4" /> Tambah</button>
          </div>
          <div className="space-y-2 max-h-[500px] overflow-y-auto">
            {(Array.isArray(prodiList) ? prodiList : []).map((p, i) => {
              const nama = p.nama || p.NamaProdi;
              const fakultas = p.fakultas || p.NamaFakultas;
              const id = p.ID;
              return (
                <div key={id || i} className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                  <div className="min-w-0"><p className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{nama}</p><p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">{fakultas}</p></div>
                  {id && (
                    <button onClick={() => handleDeleteProdi(id)} disabled={busyId === id} className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg disabled:opacity-50 shrink-0">
                      {busyId === id ? <ButtonSpinner /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'tahunajaran' && (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 p-4">
          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <input value={newTahunAjaran} onChange={e => setNewTahunAjaran(e.target.value)} placeholder="Cth: TA 2026/2027 Ganjil"
              className="flex-1 p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500" />
            <button onClick={handleAddTahunAjaran} className="px-4 py-3 sm:py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-colors"><Plus className="w-4 h-4" /> Tambah</button>
          </div>
          <div className="space-y-2">
            {tahunAjaranList.map(t => (
              <div key={t.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 p-3 rounded-xl">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{t.label}</span>
                  {t.aktif && <span className="text-[9px] font-bold uppercase bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 px-2 py-1 rounded-lg shrink-0">Aktif</span>}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  {!t.aktif && (
                    <button onClick={() => handleSetAktif(t.id)} disabled={busyId === t.id} className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 text-[10px] font-bold rounded-lg disabled:opacity-50">
                      {busyId === t.id ? <ButtonSpinner /> : 'Jadikan Aktif'}
                    </button>
                  )}
                  <button onClick={() => handleDeleteTahunAjaran(t.id)} disabled={busyId === t.id} className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg disabled:opacity-50">
                    {busyId === t.id ? <ButtonSpinner /> : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'timeline' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                {tlForm.id ? 'Edit Agenda Timeline' : 'Tambah Agenda Timeline'}
              </h3>
              {tlForm.id && (
                <button type="button" onClick={resetTlForm} className="text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Judul Agenda / Pengumuman</label>
                <input
                  value={tlForm.judul}
                  onChange={e => setTlForm(f => ({ ...f, judul: e.target.value }))}
                  placeholder="Cth: Periode Pengisian Logbook Harian"
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Tanggal Mulai</label>
                <input
                  type="date"
                  value={tlForm.tanggalMulai}
                  onChange={e => setTlForm(f => ({ ...f, tanggalMulai: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Tanggal Selesai (Opsional untuk rentang)</label>
                <input
                  type="date"
                  value={tlForm.tanggalSelesai}
                  min={tlForm.tanggalMulai || undefined}
                  onChange={e => setTlForm(f => ({ ...f, tanggalSelesai: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Kategori</label>
                <select
                  value={tlForm.kategori}
                  onChange={e => setTlForm(f => ({ ...f, kategori: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="agenda">Agenda Reguler</option>
                  <option value="pengingat">Pengingat</option>
                  <option value="penting">Penting / Deadline</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Tampilkan Di Portal</label>
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex items-center gap-2 cursor-pointer bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl px-2.5 py-2.5">
                    <input
                      type="checkbox"
                      checked={tlForm.aktif}
                      onChange={e => setTlForm(f => ({ ...f, aktif: e.target.checked }))}
                      className="w-4 h-4 accent-indigo-600 rounded shrink-0"
                    />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">Mahasiswa</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl px-2.5 py-2.5">
                    <input
                      type="checkbox"
                      checked={tlForm.tampilDiMentor}
                      onChange={e => setTlForm(f => ({ ...f, tampilDiMentor: e.target.checked }))}
                      className="w-4 h-4 accent-indigo-600 rounded shrink-0"
                    />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">Mentor</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl px-2.5 py-2.5">
                    <input
                      type="checkbox"
                      checked={tlForm.tampilDiDPL}
                      onChange={e => setTlForm(f => ({ ...f, tampilDiDPL: e.target.checked }))}
                      className="w-4 h-4 accent-indigo-600 rounded shrink-0"
                    />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">DPL</span>
                  </label>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Keterangan Singkat (Opsional)</label>
                <textarea
                  rows={2}
                  value={tlForm.deskripsi}
                  onChange={e => setTlForm(f => ({ ...f, deskripsi: e.target.value }))}
                  placeholder="Jelaskan singkat apa yang perlu dilakukan mahasiswa..."
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveTimeline}
              disabled={isSavingTimeline}
              className="w-full sm:w-auto px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
            >
              {isSavingTimeline ? <ButtonSpinner /> : <Plus className="w-4 h-4" />}
              {tlForm.id ? 'Simpan Perubahan' : 'Tambah ke Timeline'}
            </button>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                Urutan Timeline Otomatis ({sortedTimelineList.length})
              </h3>
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Urut kronologis</span>
            </div>

            {sortedTimelineList.length === 0 ? (
              <p className="text-center text-xs text-slate-400 dark:text-slate-500 py-8">
                Belum ada agenda timeline. Tambahkan di form atas (pastikan SQL <code className="font-mono">timeline_sql.sql</code> sudah dijalankan di Supabase).
              </p>
            ) : (
              <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                {sortedTimelineList.map((item) => {
                  const todayStr = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
                  const endRef = item.tanggalSelesai || item.tanggalMulai;
                  const isPast = Boolean(endRef && todayStr > endRef);
                  const isActive = Boolean(item.tanggalMulai && todayStr >= item.tanggalMulai && (!endRef || todayStr <= endRef));
                  const dateLabel = item.tanggalMulai && item.tanggalSelesai && item.tanggalSelesai !== item.tanggalMulai
                    ? `${formatDateIndoShort(item.tanggalMulai)} – ${formatDateIndoShort(item.tanggalSelesai)}`
                    : (item.tanggalMulai ? formatDateIndoShort(item.tanggalMulai) : 'Pengumuman Umum');

                  return (
                    <div key={item.id} className={`relative p-3.5 rounded-xl border transition-all ${!item.aktif || isPast ? 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200/70 dark:border-slate-700/60 opacity-65' : isActive ? 'bg-indigo-50/60 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/60' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`}>
                      <span className={`absolute -left-[21px] top-4 w-3 h-3 rounded-full border-2 ${isPast ? 'bg-emerald-500 border-emerald-500' : isActive ? 'bg-indigo-600 border-indigo-200 ring-4 ring-indigo-500/20' : 'bg-white dark:bg-slate-800 border-slate-400 dark:border-slate-500'}`} />
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">{dateLabel}</span>
                            {isActive && <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">Berlangsung</span>}
                            {isPast && <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">Selesai</span>}
                            {item.kategori === 'penting' && <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300">Penting</span>}
                            {item.aktif && <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">Mahasiswa</span>}
                            {item.tampilDiMentor && <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300">Mentor</span>}
                            {item.tampilDiDPL && <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">DPL</span>}
                            {!item.aktif && !item.tampilDiMentor && !item.tampilDiDPL && <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">Disembunyikan</span>}
                          </div>
                          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{item.judul}</p>
                          {item.deskripsi && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.deskripsi}</p>}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleTimelineAktif(item)}
                            disabled={busyId === item.id}
                            className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-[10px] font-bold text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                          >
                            {item.aktif ? 'Sembunyikan' : 'Tampilkan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setTlForm({ ...item })}
                            className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg"
                            title="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTimeline(item.id)}
                            disabled={busyId === item.id}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg disabled:opacity-50"
                            title="Hapus"
                          >
                            {busyId === item.id ? <ButtonSpinner /> : <Trash2 className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'panduan' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Editor Pusat Bantuan & Panduan</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Perubahan akan tampil dinamis di modal bantuan Mahasiswa dan Reviewer.</p>
              </div>
              <button
                type="button"
                onClick={handleResetPanduanDefault}
                className="px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200 rounded-lg text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-600 self-start sm:self-auto"
              >
                Reset ke Default
              </button>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-700">
              <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Tab 2: Panduan Pelaporan & Nilai</p>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Judul Utama Panduan</label>
                <input
                  value={panduanForm.panduanHeader}
                  onChange={e => setPanduanForm(f => ({ ...f, panduanHeader: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Bagian 1 — Judul</label>
                  <input
                    value={panduanForm.panduanBagian1Judul}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanBagian1Judul: e.target.value }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
                  />
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pengantar</label>
                  <textarea
                    rows={3}
                    value={panduanForm.panduanBagian1Intro}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanBagian1Intro: e.target.value }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                  />
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Poin Persyaratan (1 baris = 1 poin)</label>
                  <textarea
                    rows={5}
                    value={(panduanForm.panduanBagian1Poin || []).join('\n')}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanBagian1Poin: e.target.value.split('\n').filter(Boolean) }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                  />
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Bagian 2 — Penyerahan Hasil Penilaian</label>
                  <input
                    value={panduanForm.panduanPenilaianJudul}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanPenilaianJudul: e.target.value }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
                  />
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pengantar</label>
                  <textarea
                    rows={2}
                    value={panduanForm.panduanPenilaianIntro}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanPenilaianIntro: e.target.value }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                  />
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Mekanisme Penyerahan (1 baris = 1 poin)</label>
                  <textarea
                    rows={5}
                    value={(panduanForm.panduanPenilaianPoin || []).join('\n')}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanPenilaianPoin: e.target.value.split('\n').filter(Boolean) }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                  />
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Bagian 3 — Penginputan Nilai oleh DPJ MK</label>
                  <input
                    value={panduanForm.panduanBagian2Judul}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanBagian2Judul: e.target.value }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
                  />
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pengantar</label>
                  <textarea
                    rows={3}
                    value={panduanForm.panduanBagian2Intro}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanBagian2Intro: e.target.value }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                  />
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Langkah Penginputan Nilai (1 baris = 1 langkah)</label>
                  <textarea
                    rows={5}
                    value={(panduanForm.panduanBagian2Langkah || []).join('\n')}
                    onChange={e => setPanduanForm(f => ({ ...f, panduanBagian2Langkah: e.target.value.split('\n').filter(Boolean) }))}
                    className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50/60 dark:bg-amber-950/20 rounded-xl border border-amber-200/70 dark:border-amber-800/40 space-y-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">Judul Kotak Catatan & Ketentuan</label>
                <input
                  value={panduanForm.panduanCatatanJudul}
                  onChange={e => setPanduanForm(f => ({ ...f, panduanCatatanJudul: e.target.value }))}
                  className="w-full p-2 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
                />
                <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">Isi Catatan & Ketentuan (1 baris = 1 poin)</label>
                <textarea
                  rows={5}
                  value={(panduanForm.panduanCatatanPoin || []).join('\n')}
                  onChange={e => setPanduanForm(f => ({ ...f, panduanCatatanPoin: e.target.value.split('\n').filter(Boolean) }))}
                  className="w-full p-2 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-700">
              <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Tab 1: Status Logbook & Laporan</p>
              <div className="space-y-2">
                {(panduanForm.statusItems || []).map((st, idx) => (
                  <div key={st.no} className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {st.no}. {(st.badges || []).join(' / ')}
                    </p>
                    <input
                      value={st.desc}
                      onChange={e => setPanduanForm(f => ({
                        ...f,
                        statusItems: f.statusItems.map((it, i) => i === idx ? { ...it, desc: e.target.value } : it),
                      }))}
                      className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none"
                    />
                    <textarea
                      rows={2}
                      value={(st.points || []).join('\n')}
                      onChange={e => setPanduanForm(f => ({
                        ...f,
                        statusItems: f.statusItems.map((it, i) => i === idx ? { ...it, points: e.target.value.split('\n').filter(Boolean) } : it),
                      }))}
                      className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSavePanduan}
              disabled={isSavingPanduan}
              className="w-full sm:w-auto px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {isSavingPanduan ? <ButtonSpinner /> : <Check className="w-4 h-4" />}
              Simpan Pusat Bantuan & Panduan
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// =====================================================================
// TAB: AKSES PORTAL (Koprodi / Admin Fakultas -- generate & cabut)
// =====================================================================
// Pesan WA saat membagikan/membagikan-ulang akses Koprodi/Admin Fakultas
// -- disamakan persis dengan pesan yang dikirim server (buildReminderMessage_-
// style di generateAdminAccessLink_ pada AdminFakultas.gs) supaya konsisten
// terlepas dari jalur mana yang dipakai (gateway otomatis ATAU wa.me manual).
const buildAksesWaMessage = (nama, role, scope, link) =>
  `Halo ${nama},\n\n` +
  `Anda diberi akses ke Portal ${role === 'koprodi' ? 'Koordinator Program Studi' : 'Admin Fakultas'} SIDAMPAK untuk ${scope}.\n\n` +
  `Silakan buka tautan berikut untuk memantau data mahasiswa (tanpa perlu login):\n${link}\n\n` +
  `Simpan tautan ini baik-baik, jangan dibagikan ke pihak lain.`;

// Baris "Akses Aktif" -- komponen terpisah supaya tiap baris punya state
// loading/link sendiri saat tombol "Kirim WA" ditekan (fetch link ulang
// dulu, baru tombol wa.me muncul -- lihat catatan handleSuperAdminGetAdminAksesLink_
// di backend soal kenapa link harus diambil ulang, bukan disimpan).
const AksesRow = ({ a, token, busyId, onRevoke, onReload, showToast }) => {
  const [isFetchingLink, setIsFetchingLink] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [revealLink, setRevealLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [isEditingWa, setIsEditingWa] = useState(false);
  const [waInput, setWaInput] = useState('');
  const [isSavingWa, setIsSavingWa] = useState(false);
  // Nomor WA ditampilkan dari state LOKAL (bukan langsung mutasi `a.wa`
  // seperti sebelumnya -- itu anti-pattern React yang bisa bikin
  // tampilan tidak sinkron kalau parent re-render/reload di tengah
  // proses). Disinkronkan ulang tiap kali prop `a` berganti (mis.
  // setelah onReload() selesai), tapi update lokal langsung dipakai
  // duluan supaya UI tidak perlu menunggu reload selesai.
  const [currentWa, setCurrentWa] = useState(a.wa || '');
  useEffect(() => { setCurrentWa(a.wa || ''); }, [a.wa]);

  const handleFetchLink = async () => {
    setIsFetchingLink(true);
    try {
      const result = await api.superAdminGetAdminAksesLink(token, a.id);
      setRevealLink(result.link);
      return result.link;
    } catch (err) {
      showToast(err.message || 'Gagal mengambil link.', 'error');
      return null;
    } finally {
      setIsFetchingLink(false);
    }
  };

  const handleCopyLink = async () => {
    setIsCopying(true);
    try {
      const link = revealLink || await handleFetchLink();
      if (!link) return; // handleFetchLink sudah menampilkan toast error kalau gagal
      await navigator.clipboard.writeText(link);
      setCopied(true);
      showToast('Link disalin.');
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      showToast('Gagal menyalin link. Salin manual dari tombol Kirim WA.', 'error');
    } finally {
      setIsCopying(false);
    }
  };

  const handleSaveWaAndSend = async () => {
    if (!waInput.trim()) { showToast('Nomor WhatsApp wajib diisi.', 'error'); return; }
    setIsSavingWa(true);
    try {
      const result = await api.superAdminUpdateAdminAksesWa(token, a.id, waInput.trim());
      setCurrentWa(result.wa);
      setRevealLink(result.link);
      setIsEditingWa(false);
      showToast('Nomor WhatsApp tersimpan.');
      onReload();
    } catch (err) {
      // PENTING: kalau error muncul DI SINI, nomor WA kemungkinan BESAR
      // tetap tersimpan (updateObjectRow_ di backend jalan duluan SEBELUM
      // token/link dibangun) -- errornya kemungkinan terjadi di langkah
      // SESUDAHNYA (membangun ulang link). Muat ulang daftar supaya
      // tampilan tidak "lupa" nomor yang sebenarnya sudah tersimpan.
      showToast(err.message || 'Gagal menyimpan nomor. Coba muat ulang untuk cek apakah nomornya sudah tersimpan.', 'error');
      onReload();
    } finally {
      setIsSavingWa(false);
    }
  };

  const waHref = revealLink ? waLink(currentWa, buildAksesWaMessage(a.nama, a.role, a.scope, revealLink)) : null;

  return (
    <div className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{a.nama}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
            <span className={`font-bold uppercase ${a.role === 'koprodi' ? 'text-indigo-500' : 'text-emerald-500'}`}>{a.role === 'koprodi' ? 'Koprodi' : 'Admin Fakultas'}</span> • {a.scope}
          </p>
        </div>
        <div className="flex gap-1.5 shrink-0">
          <button onClick={handleCopyLink} disabled={isCopying || isFetchingLink} title="Salin link akses"
            className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[10px] font-bold rounded-lg disabled:opacity-40 flex items-center gap-1">
            {isCopying ? <ButtonSpinner /> : copied ? <><Check className="w-3 h-3" /> Tersalin</> : <><Copy className="w-3 h-3" /> Salin Link</>}
          </button>
          {!currentWa && !isEditingWa && (
            <button onClick={() => setIsEditingWa(true)} className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold rounded-lg flex items-center gap-1">
              <FaWhatsapp className="w-3 h-3" /> Kirim WA
            </button>
          )}
          {currentWa && !revealLink && (
            <button onClick={handleFetchLink} disabled={isFetchingLink}
              className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold rounded-lg disabled:opacity-40 flex items-center gap-1">
              {isFetchingLink ? <ButtonSpinner /> : <><FaWhatsapp className="w-3 h-3" /> Kirim WA</>}
            </button>
          )}
          {revealLink && (
            <a href={waHref} target="_blank" rel="noreferrer" onClick={() => setTimeout(() => setRevealLink(''), 500)}
              className="px-3 py-1.5 bg-emerald-500 text-white text-[10px] font-bold rounded-lg flex items-center gap-1">
              <FaWhatsapp className="w-3 h-3" /> Buka WhatsApp
            </a>
          )}
          <button onClick={() => onRevoke(a.id, a.nama)} disabled={busyId === a.id}
            className="px-3 py-1.5 bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 text-[10px] font-bold rounded-lg disabled:opacity-50 flex items-center gap-1">
            {busyId === a.id ? <ButtonSpinner /> : <><Trash2 className="w-3 h-3" /> Cabut</>}
          </button>
        </div>
      </div>

      {currentWa && (
        <p className="mt-2 text-[10px] text-slate-400 dark:text-slate-500">{currentWa}</p>
      )}

      {isEditingWa && (
        <div className="mt-3 flex gap-2">
          <input value={waInput} onChange={e => setWaInput(e.target.value)} placeholder="628... (nomor WhatsApp)" autoFocus
            className="flex-1 p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
          <button onClick={handleSaveWaAndSend} disabled={isSavingWa}
            className="px-4 py-2 bg-emerald-500 text-white text-xs font-bold rounded-xl disabled:opacity-70 flex items-center gap-1.5 shrink-0">
            {isSavingWa ? <ButtonSpinner /> : <><Check className="w-3.5 h-3.5" /> Simpan & Kirim</>}
          </button>
          <button onClick={() => { setIsEditingWa(false); setWaInput(''); }} className="p-2 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};

// =====================================================================
// TAB: MANAJEMEN DPL -- edit WA/Email + kirim ulang link reviewer.
//
// Lihat catatan penting di handleSuperAdminGetDplReviewerLink_ (backend):
// "Kirim WA" di sini mengirim ULANG link yang SUDAH ADA (deterministik
// terhadap NUPTK), BUKAN token baru -- link lama tetap tidak berubah.
// =====================================================================
const DplRow = ({ d, token, onSaved, showToast }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [waInput, setWaInput] = useState(d.wa || '');
  const [emailInput, setEmailInput] = useState(d.email || '');
  const [isSaving, setIsSaving] = useState(false);
  const [isFetchingLink, setIsFetchingLink] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [revealLink, setRevealLink] = useState('');

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await api.superAdminUpdateDosen(token, { nuptk: d.nuptk, wa: waInput.trim(), email: emailInput.trim() });
      showToast('Data DPL berhasil disimpan.');
      setIsEditing(false);
      onSaved();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleFetchLink = async () => {
    setIsFetchingLink(true);
    try {
      const result = await api.superAdminGetDplReviewerLink(token, d.nuptk);
      setRevealLink(result.link);
    } catch (err) {
      showToast(err.message || 'Gagal mengambil link.', 'error');
    } finally {
      setIsFetchingLink(false);
    }
  };

  // Destruktif -- mencabut SEMUA link lama DPL ini. Minta konfirmasi
  // eksplisit dulu supaya tidak tertekan tidak sengaja.
  const handleRotate = async () => {
    if (!window.confirm(`Ganti token ${d.nama}? Semua link reviewer LAMA milik DPL ini (yang mungkin sudah pernah dikirim sebelumnya) akan langsung berhenti berfungsi, digantikan link baru.`)) {
      return;
    }
    setIsRotating(true);
    try {
      const result = await api.superAdminRotateDplToken(token, d.nuptk);
      setRevealLink(result.link);
      showToast('Token berhasil diganti. Link lama sudah tidak berfungsi.');
    } catch (err) {
      showToast(err.message || 'Gagal mengganti token.', 'error');
    } finally {
      setIsRotating(false);
    }
  };

  const waMessage = `Halo Bapak/Ibu ${d.nama},\n\nBerikut tautan aman Portal Reviewer SIDAMPAK Anda untuk meninjau logbook & laporan mahasiswa bimbingan (tanpa perlu login):\n${revealLink}\n\nTerima kasih.`;
  const waHref = revealLink ? waLink(d.wa, waMessage) : null;

  return (
    <div className="p-4 border-b border-slate-50 dark:border-slate-800 last:border-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{d.nama || 'Tanpa Nama'}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">{d.jabatan || '-'} • NUPTK {d.nuptk}</p>
          <span className="inline-block mt-1 text-[9px] font-bold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-md">
            {d.jumlahBimbingan} Mahasiswa Bimbingan
          </span>
        </div>
        <button onClick={() => setIsEditing(v => !v)} className="p-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 rounded-lg shrink-0">
          {isEditing ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
        </button>
      </div>

      {!isEditing ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{d.wa || 'WA belum diisi'}</span>
          <span className="text-slate-300">•</span>
          <span className="truncate">{d.email || 'Email belum diisi'}</span>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <input value={waInput} onChange={e => setWaInput(e.target.value)} placeholder="No. WhatsApp (628...)"
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
          <input value={emailInput} onChange={e => setEmailInput(e.target.value)} placeholder="Email"
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
          <button onClick={handleSave} disabled={isSaving} className="w-full py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-70">
            {isSaving ? <ButtonSpinner /> : 'Simpan'}
          </button>
        </div>
      )}

      <div className="mt-3 flex gap-2">
        {!waHref ? (
          <>
            <button onClick={handleFetchLink} disabled={isFetchingLink || isRotating || !d.wa} title={!d.wa ? 'Isi nomor WA dulu' : ''}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-xs font-bold rounded-xl disabled:opacity-40">
              {isFetchingLink ? <ButtonSpinner className="w-3.5 h-3.5" /> : <><FaWhatsapp className="w-3.5 h-3.5" /> Kirim Ulang Link</>}
            </button>
            <button onClick={handleRotate} disabled={isFetchingLink || isRotating} title="Cabut link lama & buat token baru"
              className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-xs font-bold rounded-xl disabled:opacity-40">
              {isRotating ? <ButtonSpinner className="w-3.5 h-3.5" /> : <><RefreshCw className="w-3.5 h-3.5" /> Ganti Token</>}
            </button>
          </>
        ) : (
          <a href={waHref} target="_blank" rel="noreferrer" onClick={() => setTimeout(() => setRevealLink(''), 500)}
            className="w-full flex items-center justify-center gap-1.5 py-2 bg-emerald-500 text-white text-xs font-bold rounded-xl">
            <FaWhatsapp className="w-3.5 h-3.5" /> Buka WhatsApp
          </a>
        )}
      </div>
    </div>
  );
};

const DplManagementTab = ({ token, showToast }) => {
  const [list, setList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const rows = await api.superAdminGetDplList(token, {
        onCacheHit: (cached) => { setList(cached || []); setIsLoading(false); },
      });
      setList(rows || []);
    } catch (err) {
      showToast(err.message || 'Gagal memuat daftar DPL.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const term = (searchTerm || '').toLowerCase();
    if (!term) return list;
    return list.filter(d => (d.nama || '').toLowerCase().includes(term) || (d.nuptk || '').includes(term));
  }, [list, searchTerm]);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
          <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Cari nama atau NUPTK..."
            className="w-full pl-8 pr-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <button onClick={() => { api.clearAdminCache('superAdminDplList_'); load(); }} disabled={isLoading} title="Muat ulang data terbaru"
          className="p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 rounded-xl disabled:opacity-50 shrink-0">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        </button>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700"><h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Daftar DPL ({filtered.length})</h3></div>
        {isLoading && list.length === 0 ? (
          <div className="py-10"><Loader2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400 animate-spin mx-auto" /></div>
        ) : filtered.length === 0 ? (
          <p className="text-center text-sm text-slate-400 dark:text-slate-500 py-8">Tidak ada data ditemukan.</p>
        ) : (
          <div>
            {filtered.map(d => <DplRow key={d.nuptk} d={d} token={token} onSaved={load} showToast={showToast} />)}
          </div>
        )}
      </div>
    </div>
  );
};

const AksesTab = ({ token, showToast }) => {
  const [list, setList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formNama, setFormNama] = useState('');
  const [formRole, setFormRole] = useState('koprodi');
  const [formScope, setFormScope] = useState('');
  const [formWa, setFormWa] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const rows = await api.superAdminGetAdminAkses(token, {
        onCacheHit: (cached) => { setList(cached || []); setIsLoading(false); },
      });
      setList(rows || []);
    } catch (err) {
      showToast(err.message || 'Gagal memuat daftar akses.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => { load(); }, [load]);

  const filteredList = useMemo(() => {
    const term = (searchTerm || '').toLowerCase();
    if (!term) return list;
    return list.filter(a =>
      (a.nama || '').toLowerCase().includes(term) ||
      (a.scope || '').toLowerCase().includes(term) ||
      (a.role || '').toLowerCase().includes(term)
    );
  }, [list, searchTerm]);

  const handleGenerate = async () => {
    if (!formNama.trim() || !formScope.trim()) { showToast('Nama dan scope wajib diisi.', 'error'); return; }
    setIsGenerating(true);
    setGeneratedLink('');
    try {
      const result = await api.superAdminGenerateAdminAkses(token, { nama: formNama.trim(), role: formRole, scope: formScope.trim(), wa: formWa.trim() });
      setGeneratedLink(result.link);
      showToast('Akses berhasil dibuat.');
      load();
    } catch (err) {
      showToast(err.message || 'Gagal membuat akses.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(generatedLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRevoke = async (id, nama) => {
    if (!window.confirm(`Cabut akses "${nama}"? Link yang sudah dibagikan ke orang ini akan langsung berhenti berfungsi.`)) return;
    setBusyId(id);
    try {
      await api.superAdminRevokeAdminAkses(token, id);
      showToast('Akses dicabut.');
      load();
    } catch (err) {
      showToast(err.message || 'Gagal mencabut akses.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const resetForm = () => {
    setShowForm(false); setFormNama(''); setFormScope(''); setFormWa(''); setGeneratedLink(''); setFormRole('koprodi');
  };

  const generatedWaHref = generatedLink && formWa ? waLink(formWa, buildAksesWaMessage(formNama, formRole, formScope, generatedLink)) : null;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 p-4">
        {!showForm ? (
          <button onClick={() => setShowForm(true)} className="w-full py-3 bg-indigo-600 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Buat Akses Baru
          </button>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Buat Akses Baru</h3>
              <button onClick={resetForm} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg"><X className="w-4 h-4 text-slate-400 dark:text-slate-500" /></button>
            </div>

            <div className="flex gap-2">
              <button onClick={() => setFormRole('koprodi')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold ${formRole === 'koprodi' ? 'bg-indigo-600 text-white' : 'bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400'}`}>Koprodi</button>
              <button onClick={() => setFormRole('admin_fakultas')} className={`flex-1 py-2.5 rounded-xl text-xs font-bold ${formRole === 'admin_fakultas' ? 'bg-indigo-600 text-white' : 'bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400'}`}>Admin Fakultas</button>
            </div>

            <input value={formNama} onChange={e => setFormNama(e.target.value)} placeholder="Nama (mis. Bpk. Andi, S.Kom.)"
              className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
            <input value={formScope} onChange={e => setFormScope(e.target.value)}
              placeholder={formRole === 'koprodi' ? 'Nama Prodi (persis sama dengan master data)' : 'Nama Fakultas (persis sama dengan master data)'}
              className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
            <input value={formWa} onChange={e => setFormWa(e.target.value)} placeholder="No. WhatsApp (opsional, 628...)"
              className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />

            <button onClick={handleGenerate} disabled={isGenerating} className="w-full py-3 bg-emerald-500 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-70">
              {isGenerating ? <><ButtonSpinner /> Membuat...</> : 'Generate Link'}
            </button>

            {generatedLink && (
              <div className="bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-100 dark:border-emerald-800/50 p-3 rounded-xl">
                <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase mb-1.5">Link berhasil dibuat:</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 break-all mb-2">{generatedLink}</p>
                <div className="flex gap-2">
                  <button onClick={handleCopy} className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-emerald-200">
                    {copied ? <><Check className="w-3.5 h-3.5" /> Tersalin</> : <><Copy className="w-3.5 h-3.5" /> Salin Link</>}
                  </button>
                  {generatedWaHref && (
                    <a href={generatedWaHref} target="_blank" rel="noreferrer"
                      className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-emerald-500 px-3 py-1.5 rounded-lg">
                      <FaWhatsapp className="w-3.5 h-3.5" /> Kirim WA
                    </a>
                  )}
                </div>
                {!formWa && (
                  <p className="text-[10px] text-emerald-700/70 mt-2">Isi nomor WhatsApp di atas untuk bisa kirim langsung dari sini.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm shrink-0">Akses Aktif ({filteredList.length})</h3>
          <button onClick={() => { api.clearAdminCache('superAdminAkses_'); load(); }} disabled={isLoading} title="Muat ulang data terbaru"
            className="p-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 rounded-lg disabled:opacity-50 shrink-0">
            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        </div>
        <div className="p-3 border-b border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Cari nama, prodi/fakultas, atau role..."
              className="w-full pl-8 pr-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
        </div>
        {isLoading && list.length === 0 ? (
          <div className="py-10"><Loader2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400 animate-spin mx-auto" /></div>
        ) : filteredList.length === 0 ? (
          <p className="text-center text-sm text-slate-400 dark:text-slate-500 py-8">{list.length === 0 ? 'Belum ada akses dibuat.' : 'Tidak ada yang cocok dengan pencarian.'}</p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {filteredList.map(a => <AksesRow key={a.id} a={a} token={token} busyId={busyId} onRevoke={handleRevoke} onReload={load} showToast={showToast} />)}
          </div>
        )}
      </div>
    </div>
  );
};

// =====================================================================
// TAB: RESET KATA SANDI -- Admin Universitas mengetik sendiri NIM +
// kata sandi baru mahasiswa, LANGSUNG menimpa yang lama (beda dari
// tombol "Reset Kata Sandi" di MahasiswaDetailView yang generate
// password ACAK). Berdiri sendiri sebagai tab supaya admin tidak perlu
// cari/buka detail mahasiswa dulu -- cukup tahu NIM-nya.
// Backend: handleSuperAdminSetMahasiswaPassword_ (SuperAdmin.gs), lewat
// api.superAdminSetMahasiswaPassword(token, nim, newPassword).
// =====================================================================
const ResetPasswordTab = ({ token, showToast }) => {
  const [nim, setNim] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Ringkasan sukses terakhir -- ditampilkan sampai form dipakai lagi,
  // supaya admin punya jejak visual "barusan reset NIM berapa" tanpa
  // perlu mengandalkan toast yang otomatis hilang setelah 3 detik.
  const [lastSuccess, setLastSuccess] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedNim = nim.trim();

    if (!trimmedNim || !newPassword) {
      showToast('NIM dan kata sandi baru wajib diisi.', 'error');
      return;
    }
    if (newPassword.length < 6) {
      showToast('Kata sandi baru minimal 6 karakter.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Konfirmasi kata sandi tidak cocok.', 'error');
      return;
    }
    if (!window.confirm(`Ganti kata sandi mahasiswa NIM ${trimmedNim} ke kata sandi baru yang Anda masukkan? Kata sandi lama langsung tidak berlaku.`)) return;

    setIsSubmitting(true);
    setLastSuccess(null);
    try {
      await api.superAdminSetMahasiswaPassword(token, trimmedNim, newPassword);
      showToast(`Kata sandi NIM ${trimmedNim} berhasil diubah.`);
      setLastSuccess({ nim: trimmedNim });
      setNim('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    } catch (err) {
      showToast(err.message || 'Gagal mengubah kata sandi. Pastikan NIM benar.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="bg-white dark:bg-slate-800 p-6 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-10 h-10 bg-indigo-50 dark:bg-indigo-900/30 rounded-2xl flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h2 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Reset Kata Sandi Mahasiswa</h2>
            <p className="text-[10px] text-slate-400 dark:text-slate-500">Masukkan NIM & kata sandi baru -- berlaku langsung</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block mb-1.5">NIM Mahasiswa</label>
            <input
              value={nim}
              onChange={e => setNim(e.target.value)}
              disabled={isSubmitting}
              placeholder="Contoh: G20118043"
              className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block mb-1.5">Kata Sandi Baru</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                disabled={isSubmitting}
                placeholder="Minimal 6 karakter"
                className="w-full p-3 pr-11 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
              />
              <button type="button" onClick={() => setShowPassword(v => !v)} tabIndex={-1}
                className="absolute right-3.5 top-3 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block mb-1.5">Konfirmasi Kata Sandi Baru</label>
            <input
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              disabled={isSubmitting}
              placeholder="Ulangi kata sandi baru"
              className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
            />
          </div>

          <button type="submit" disabled={isSubmitting}
            className="w-full py-3 bg-indigo-600 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-70 hover:shadow-lg hover:shadow-indigo-500/20 transition-all active:scale-[0.98]">
            {isSubmitting ? <><ButtonSpinner /> Menyimpan...</> : <><KeyRound className="w-4 h-4" /> Reset Kata Sandi</>}
          </button>
        </form>

        {lastSuccess && (
          <div className="mt-4 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-100 dark:border-emerald-800/50 p-3 rounded-xl flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Kata sandi NIM {lastSuccess.nim} berhasil diganti.</p>
          </div>
        )}

        <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-4 leading-relaxed">
          Kata sandi baru langsung aktif menggantikan yang lama -- tidak ditampilkan lagi setelah form ini ditutup/direset, pastikan sudah dicatat/dibagikan ke mahasiswa sebelum meninggalkan halaman ini.
        </p>
      </div>
    </div>
  );
};

// =====================================================================
// TAB: LOGBOOK & LAPORAN -- ubah status massal, dipilih satu-satu ATAU
// seluruh hasil filter sekaligus. Admin Universitas SAJA.
// =====================================================================
const STATUS_OPTIONS_LOGBOOK = ['Draf', 'Menunggu Persetujuan Mentor', 'Menunggu Persetujuan DPL', 'Revisi Mentor', 'Revisi DPL', 'Disetujui'];
const STATUS_OPTIONS_LAPORAN = ['Menunggu Persetujuan Mentor', 'Menunggu Persetujuan DPL', 'Revisi Mentor', 'Revisi DPL', 'Disetujui'];

const LogbookLaporanTab = ({ token, showToast }) => {
  const [jenis, setJenis] = useState('logbook'); // 'logbook' | 'laporan'
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [items, setItems] = useState([]);

  // --- Info paginasi dari server -- lihat handleGetSuperAdminLogbookList_/
  // handleGetSuperAdminLaporanList_ (SuperAdmin.gs). Paginasi di sini
  // berjalan di level MAHASISWA (bukan baris logbook/laporan), supaya
  // request ke server SELALU kecil -- server hanya menarik logbook/
  // laporan untuk maks `pageSize` mahasiswa sekaligus, tidak pernah
  // untuk semua mahasiswa se-fakultas sekaligus (itu yang dulu memicu
  // error "Limit Exceeded: URL Fetch URL Length" di GAS).
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [totalMahasiswa, setTotalMahasiswa] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [tahunAjaranList, setTahunAjaranList] = useState([]);
  const [fakultasOptions, setFakultasOptions] = useState([]);
  const [selectedTahun, setSelectedTahun] = useState('');
  const [selectedFakultas, setSelectedFakultas] = useState('semua');
  const [statusFilter, setStatusFilter] = useState('semua');
  // Pencarian nama/NIM HANYA menyaring item yang SUDAH dimuat di
  // halaman saat ini -- bukan query ulang ke server. Untuk mencari NIM
  // spesifik lintas semua halaman, pakai filter NIM di server lewat
  // handleSearchNim (di bawah) yang mereset ke page 1 dengan filter NIM.
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkCatatan, setBulkCatatan] = useState('');
  const [isApplying, setIsApplying] = useState(false);

  const applyListResult = (result) => {
    setItems(result.items || []);
    setTotalMahasiswa(result.totalMahasiswa ?? 0);
    setTotalPages(result.totalPages ?? 1);
  };

  const load = useCallback(async () => {
    setIsLoading(true);
    setError('');
    setSelectedIds([]);
    try {
      const params = {
        tahunAjaranId: selectedTahun,
        fakultas: selectedFakultas === 'semua' ? '' : selectedFakultas,
        status: statusFilter === 'semua' ? '' : statusFilter,
        page,
        pageSize,
      };
      // getSuperAdminMeta (BUKAN getSuperAdminData) untuk isi dropdown --
      // permintaan list logbook/laporan-nya sendiri sudah cukup, tidak
      // perlu ditambah query universitas penuh cuma untuk 2 dropdown.
      // Keduanya di-cache -- filter/halaman yang sama pernah dibuka
      // tampil instan sambil diperbarui di belakang layar.
      const listOpts = { onCacheHit: (cached) => applyListResult(cached) };
      const [result, meta] = await Promise.all([
        jenis === 'logbook' ? api.getSuperAdminLogbookList(token, params, listOpts) : api.getSuperAdminLaporanList(token, params, listOpts),
        api.getSuperAdminMeta(token, {
          onCacheHit: (cached) => {
            setTahunAjaranList(cached.tahunAjaranList || []);
            setFakultasOptions(cached.fakultasOptions || []);
          },
        }),
      ]);
      applyListResult(result);
      setTahunAjaranList(meta.tahunAjaranList || []);
      setFakultasOptions(meta.fakultasOptions || []);
      if (!selectedTahun && meta.tahunAjaranAktifId) setSelectedTahun(meta.tahunAjaranAktifId);
    } catch (err) {
      setError(err.message || 'Gagal memuat data.');
    } finally {
      setIsLoading(false);
    }
  }, [token, jenis, selectedTahun, selectedFakultas, statusFilter, page]);

  useEffect(() => { load(); }, [load]);

  // Ganti jenis/tahun/fakultas/status -> selalu kembali ke halaman 1,
  // supaya tidak "terdampar" di halaman 5 saat filter baru mungkin
  // cuma punya 2 halaman.
  useEffect(() => { setPage(1); }, [jenis, selectedTahun, selectedFakultas, statusFilter]);

  const filteredItems = useMemo(() => {
    const term = (searchTerm || '').toLowerCase();
    if (!term) return items;
    return items.filter(it => (it.mahasiswaNama || '').toLowerCase().includes(term) || (it.nim || '').toLowerCase().includes(term));
  }, [items, searchTerm]);

  const allFilteredSelected = filteredItems.length > 0 && filteredItems.every(it => selectedIds.includes(it.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(prev => prev.filter(id => !filteredItems.some(it => it.id === id)));
    } else {
      setSelectedIds(prev => [...new Set([...prev, ...filteredItems.map(it => it.id)])]);
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const statusOptions = jenis === 'logbook' ? STATUS_OPTIONS_LOGBOOK : STATUS_OPTIONS_LAPORAN;
  const isRevisiTarget = bulkStatus.indexOf('Revisi') === 0;

  const handleApply = async () => {
    if (!bulkStatus) { showToast('Pilih status tujuan dulu.', 'error'); return; }
    if (isRevisiTarget && !bulkCatatan.trim()) { showToast('Catatan revisi wajib diisi.', 'error'); return; }
    if (!window.confirm(`Ubah status ${selectedIds.length} ${jenis === 'logbook' ? 'logbook' : 'laporan'} menjadi "${bulkStatus}"?`)) return;

    setIsApplying(true);
    try {
      const result = await api.superAdminBulkUpdateStatus(token, { type: jenis, ids: selectedIds, status: bulkStatus, catatan: bulkCatatan.trim() });
      showToast(`${result.successCount} dari ${result.total} berhasil diubah.`);
      setBulkStatus(''); setBulkCatatan('');
      load();
    } catch (err) {
      showToast(err.message || 'Gagal mengubah status.', 'error');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm p-1 flex gap-1 border border-slate-100 dark:border-slate-700">
        <button onClick={() => setJenis('logbook')} className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all ${jenis === 'logbook' ? 'bg-slate-900 dark:bg-indigo-600 text-white' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/50'}`}>Logbook</button>
        <button onClick={() => setJenis('laporan')} className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all ${jenis === 'laporan' ? 'bg-slate-900 dark:bg-indigo-600 text-white' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/50'}`}>Laporan Akhir</button>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 flex flex-col gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Cari nama atau NIM di halaman ini..."
            className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2 items-center">
          <div className="relative w-full lg:w-auto">
            <select value={selectedTahun} onChange={e => setSelectedTahun(e.target.value)} className="w-full appearance-none pl-3 pr-8 py-2.5 lg:py-2 bg-slate-900 dark:bg-indigo-600 text-white rounded-xl text-xs font-bold outline-none cursor-pointer">
              <option value="">Semua Tahun Ajaran</option>
              {tahunAjaranList.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-white absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="relative w-full lg:w-auto">
            <select value={selectedFakultas} onChange={e => setSelectedFakultas(e.target.value)} className="w-full appearance-none pl-3 pr-8 py-2.5 lg:py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer lg:max-w-[180px]">
              <option value="semua">Semua Fakultas</option>
              {fakultasOptions.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <Building2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="relative w-full lg:w-auto">
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-full appearance-none pl-3 pr-8 py-2.5 lg:py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer">
              <option value="semua">Semua Status</option>
              {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <Filter className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <button onClick={() => { api.clearAdminCache('superAdminLogbook_'); api.clearAdminCache('superAdminLaporan_'); load(); }} disabled={isLoading} title="Muat ulang data terbaru"
            className="w-full sm:w-auto p-2.5 lg:p-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5 text-xs font-bold lg:ml-auto">
            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span className="lg:hidden">Muat Ulang</span>
          </button>
        </div>
      </div>

      {isLoading && items.length === 0 ? (
        <div className="py-16"><Loader2 className="w-8 h-8 text-indigo-600 dark:text-indigo-400 animate-spin mx-auto" /></div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl text-center border border-slate-100 dark:border-slate-700">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{error}</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-hidden">
          <div className="p-3 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-900">
            <button onClick={toggleSelectAll} className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              <div className="w-5 h-5 border-2 rounded-md flex items-center justify-center transition-colors" style={{ borderColor: allFilteredSelected ? '#4F46E5' : '#CBD5E1', backgroundColor: allFilteredSelected ? '#4F46E5' : 'transparent' }}>
                {allFilteredSelected && <CheckCircle className="w-3.5 h-3.5 text-white" />}
              </div>
              Pilih Semua di Halaman Ini ({filteredItems.length})
            </button>
            {selectedIds.length > 0 && <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{selectedIds.length} dipilih</span>}
          </div>

          {filteredItems.length === 0 ? (
            <p className="text-center text-sm text-slate-400 dark:text-slate-500 py-10">Tidak ada data di halaman ini. Coba halaman lain atau ganti filter.</p>
          ) : (
            <div className="divide-y divide-slate-50 dark:divide-slate-800 max-h-[560px] overflow-y-auto">
              {filteredItems.map(it => {
                const isSelected = selectedIds.includes(it.id);
                return (
                  <div key={it.id} onClick={() => toggleSelectOne(it.id)} className={`p-3.5 flex items-start gap-3 cursor-pointer transition-colors ${isSelected ? 'bg-indigo-50/50 dark:bg-indigo-900/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                    <div className="w-5 h-5 border-2 rounded-md flex items-center justify-center shrink-0 mt-0.5" style={{ borderColor: isSelected ? '#4F46E5' : '#CBD5E1', backgroundColor: isSelected ? '#4F46E5' : 'transparent' }}>
                      {isSelected && <CheckCircle className="w-3.5 h-3.5 text-white" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between items-start gap-2">
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{it.mahasiswaNama} <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal">({it.nim})</span></p>
                        <span className="text-[9px] text-slate-400 dark:text-slate-500 shrink-0">{formatDateIndoShort(it.tanggal)}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{jenis === 'logbook' ? (it.kegiatan || []).join(', ') : it.fileName}</p>
                      <span className={`inline-block mt-1.5 text-[9px] px-2 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(it.status)}`}>{it.status}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Paginasi SERVER-SIDE -- per halaman MAHASISWA (maks 20),
              bukan per baris logbook/laporan. Ini yang menjamin request
              ke server selalu kecil, berapa pun total mahasiswa yang
              cocok filter. */}
          <div className="p-3 border-t border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900">
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 pl-1">
              Mahasiswa {totalMahasiswa === 0 ? 0 : (page - 1) * pageSize + 1}-{Math.min(page * pageSize, totalMahasiswa)} dari {totalMahasiswa} • Hal {page}/{totalPages}
            </span>
            <div className="flex gap-1">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={isLoading || page === 1}
                className="p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg disabled:opacity-40">
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={isLoading || page === totalPages}
                className="p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg disabled:opacity-40">
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedIds.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[95%] max-w-lg bg-slate-900 text-white p-4 rounded-2xl shadow-2xl z-40 border border-slate-700 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold flex items-center gap-2">
              <span className="w-5 h-5 bg-indigo-500 rounded-full flex items-center justify-center text-[10px]">{selectedIds.length}</span>
              Item Dipilih
            </span>
            <button onClick={() => setSelectedIds([])} className="text-[10px] text-slate-400 dark:text-slate-500 hover:text-white">Batalkan</button>
          </div>
          <div className="flex gap-2">
            <select value={bulkStatus} onChange={e => setBulkStatus(e.target.value)} className="flex-1 p-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs font-bold outline-none">
              <option value="">Ubah status menjadi...</option>
              {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {isRevisiTarget && (
            <textarea value={bulkCatatan} onChange={e => setBulkCatatan(e.target.value)} placeholder="Catatan revisi (wajib diisi)..."
              className="w-full p-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs outline-none resize-none h-20" />
          )}
          <button onClick={handleApply} disabled={isApplying || !bulkStatus} className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50">
            {isApplying ? <><ButtonSpinner /> Menerapkan...</> : 'Terapkan Perubahan'}
          </button>
        </div>
      )}
    </div>
  );
};

// =====================================================================
// KOMPONEN UTAMA
// =====================================================================
export default function AdminUniversitasView() {
  const [session, setSession] = useState(() => superAdminSession.get());
  const [activeTab, setActiveTab] = useState('ringkasan');
  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [ringkasanData, setRingkasanData] = useState(null);
  const [fakultasOptions, setFakultasOptions] = useState([]);
  const [isLoadingRingkasan, setIsLoadingRingkasan] = useState(true);
  // Tema: 'light' | 'dark' -- pola & penyimpanan SAMA PERSIS dengan
  // App.jsx (Mahasiswa), lewat helper theme di api.js, supaya pilihan
  // pengguna konsisten dipakai ulang lintas portal di perangkat yang sama.
  const [themeMode, setThemeMode] = useState(() => theme.getInitial());

  const showToast = (message, type = 'success') => setToast({ message, type });

  const handleLoggedIn = (token, nama) => setSession({ token, nama });
  const handleLogout = () => { superAdminSession.clear(); setSession(null); };

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    theme.save(themeMode);
  }, [themeMode]);

  const toggleTheme = () => setThemeMode(prev => (prev === 'dark' ? 'light' : 'dark'));

  // PENTING: dependency array HANYA session?.token -- BUKAN activeTab.
  // Sebelumnya effect ini ikut menembak ulang setiap kali tab
  // diganti, artinya query TERBERAT (seluruh mahasiswa se-universitas
  // + agregasi 6 tabel per mahasiswa) tertembak berkali-kali cuma
  // karena pindah-pindah tab, padahal Ringkasan cuma perlu dimuat
  // SEKALI saat login. loadRingkasan diekspos lewat tombol refresh
  // manual di RingkasanTab kalau datanya perlu di-refresh (mis.
  // setelah bulk update status di tab lain).
  const loadRingkasan = useCallback(() => {
    if (!session?.token) return;
    setIsLoadingRingkasan(true);
    return api.getSuperAdminRingkasan(session.token, {
      onCacheHit: (data) => {
        setRingkasanData(data || null);
        setFakultasOptions(data?.fakultasOptions || []);
        setIsLoadingRingkasan(false);
      },
    })
      .then((data) => {
        setRingkasanData(data || null);
        setFakultasOptions(data?.fakultasOptions || []);
        // Prefetch ringan khusus dropdown meta (24 jam cache) -- tidak prefetch Data Mahasiswa agar hemat Egress
        api.getSuperAdminMeta(session.token).catch(() => {});
      })
      .catch((err) => {
        if (String(err.message || '').toLowerCase().includes('sesi') || String(err.message || '').includes('INVALID_TOKEN')) {
          superAdminSession.clear();
          setSession(null);
        } else {
          showToast(err.message || 'Gagal memuat ringkasan.', 'error');
        }
      })
      .finally(() => setIsLoadingRingkasan(false));
  }, [session?.token]);

  useEffect(() => { loadRingkasan(); }, [session?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const showRingkasanSkeleton = useDelayedLoading(isLoadingRingkasan, 1000);

  if (!session) return <SuperAdminLoginView onLoggedIn={handleLoggedIn} themeMode={themeMode} onToggleTheme={toggleTheme} />;

  const tabs = [
    ['ringkasan', 'Ringkasan', LayoutDashboard],
    ['mahasiswa', 'Data Mahasiswa', Users],
    ['masterdata', 'Master Data', Building2],
    ['logboklaporan', 'Logbook & Laporan', FileText],
    ['dpl', 'Manajemen DPL', GraduationCap],
    ['akses', 'Akses Portal', KeyRound],
    ['resetpassword', 'Reset Sandi', Lock],
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'success' })} />

      {/* APP HEADER BANNER — konsisten dengan Dashboard Mahasiswa */}
      <div className="bg-gradient-to-b from-slate-900 via-indigo-950 to-indigo-900 text-white rounded-b-[2.5rem] px-6 pt-6 sm:pt-8 pb-6 sm:pb-7 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/20 rounded-full blur-3xl mix-blend-screen pointer-events-none"></div>
        <div className="max-w-5xl mx-auto w-full relative z-10">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-indigo-200 font-bold text-[11px] sm:text-xs tracking-wider uppercase flex items-center gap-1.5 whitespace-nowrap">
              <Lock className="w-3 h-3 shrink-0 text-emerald-400" /> Admin Universitas
            </p>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <ThemeToggle mode={themeMode} onToggle={toggleTheme} className="w-9 h-9 sm:w-11 sm:h-11 bg-white/10 hover:bg-white/20 text-white backdrop-blur-md border border-white/20 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all" />
              <button onClick={handleLogout} className="w-9 h-9 sm:w-11 sm:h-11 bg-rose-500/25 hover:bg-rose-500/80 text-rose-100 hover:text-white backdrop-blur-md border border-rose-400/30 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all" title="Keluar">
                <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">Halo, {session.nama}</h1>

          {/* Navigasi tab -- HANYA di layar desktop (lg ke atas). Di HP &
              tablet, navigasi dipindah ke bottom navbar fixed (lihat di
              bawah) supaya lebih mudah dijangkau ibu jari & tidak makan
              tempat vertikal yang berharga di layar sempit. */}
          <div className="hidden lg:flex gap-1.5 mt-6 overflow-x-auto pb-1">
            {tabs.map(([key, label, Icon]) => (
              <button key={key} onClick={() => setActiveTab(key)}
                className={`shrink-0 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${activeTab === key ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm' : 'bg-white/10 text-white hover:bg-white/20 border border-white/10'}`}>
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Konten -- padding bawah ekstra di layar <lg supaya tidak
          ketutupan bottom navbar fixed. */}
      <div className="max-w-5xl mx-auto p-3 sm:p-4 md:p-6 pb-24 lg:pb-6">
        <TopPreloaderBar active={activeTab === 'ringkasan' && isLoadingRingkasan} />
        {activeTab === 'ringkasan' && (
          isLoadingRingkasan
            ? (showRingkasanSkeleton ? <SuperAdminRingkasanSkeleton /> : null)
            : <RingkasanTab ringkasanData={ringkasanData} fakultasOptions={fakultasOptions} onRefresh={() => { api.clearAdminCache('superAdminRingkasan_'); loadRingkasan(); }} isLoading={isLoadingRingkasan} />
        )}
        {activeTab === 'mahasiswa' && <MahasiswaTab token={session.token} showToast={showToast} />}
        {activeTab === 'masterdata' && <MasterDataTab token={session.token} showToast={showToast} />}
        {activeTab === 'logboklaporan' && <LogbookLaporanTab token={session.token} showToast={showToast} />}
        {activeTab === 'dpl' && <DplManagementTab token={session.token} showToast={showToast} />}
        {activeTab === 'akses' && <AksesTab token={session.token} showToast={showToast} />}
        {activeTab === 'resetpassword' && <ResetPasswordTab token={session.token} showToast={showToast} />}
      </div>

      {/* BOTTOM NAVBAR -- khusus HP & tablet (di bawah breakpoint lg).
          6 tab discroll horizontal kalau tidak muat, label kecil selalu
          tampil (beda dari App.jsx Mahasiswa yang cuma 3 item jadi muat
          tanpa scroll) -- ikon jadi penanda utama, label pendukung. */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-100 dark:border-slate-700 shadow-[0_-10px_30px_-10px_rgba(0,0,0,0.1)] safe-area-bottom">
        <div className="flex overflow-x-auto">
          {tabs.map(([key, label, Icon]) => (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`flex-1 min-w-[74px] flex flex-col items-center justify-center gap-1 py-2.5 px-1 transition-colors ${activeTab === key ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500'}`}>
              <Icon className={`w-5 h-5 ${activeTab === key ? 'scale-110' : ''} transition-transform`} />
              <span className="text-[9px] font-bold leading-tight text-center px-0.5">{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

// =====================================================================
// KONTRAK api.js YANG DIBUTUHKAN KOMPONEN INI
// =====================================================================
// Semua fungsi (adminUniversitasLogin, getSuperAdminData, getSuperAdminMeta,
// superAdminAdd/Update/Delete Fakultas/Prodi/TahunAjaran, superAdminGetAdminAkses,
// superAdminGenerateAdminAkses, superAdminRevokeAdminAkses, superAdminGetAdminAksesLink,
// superAdminUpdateAdminAksesWa, superAdminUpdateMahasiswa, superAdminResetMahasiswaPassword,
// superAdminUpdateMentor, superAdminUpdateDosen, getSuperAdminLogbookList,
// getSuperAdminLaporanList, superAdminBulkUpdateStatus) SUDAH ADA di file
// api.js lengkap yang terpisah -- itu SUMBER KEBENARAN untuk kontraknya,
// termasuk strategi cache (mana yang di-cache berapa lama, dan aksi tulis
// mana yang membersihkan cache mana). Jangan duplikasi daftarnya di sini
// lagi -- kalau berubah, gampang jadi tidak sinkron. Cukup pastikan
// api.js yang dipakai project React Anda adalah versi terbaru.
//
// BARU untuk tab Manajemen DPL -- belum ada di api.js sebelumnya,
// WAJIB ditambahkan:
//   superAdminGetDplList: (token) => apiGet('superAdminGetDplList', { token }),
//   superAdminGetDplReviewerLink: (token, nuptk) =>
//     apiGet('superAdminGetDplReviewerLink', { token, nuptk }),
//   (superAdminUpdateDosen dipakai lagi di sini -- SUDAH ADA, tidak perlu ditambah)
//
// getMahasiswaDetailForAdmin SUDAH ADA (dipakai juga oleh AdminFakultasView.jsx) --
// tidak perlu ditambah lagi, backend-nya sudah menerima token admin_universitas juga.
//
// ===================================================================
// CATATAN PENTING soal getMasterData()
// ===================================================================
// MasterDataTab di atas memanggil api.getMasterData() yang SUDAH ADA
// (dipakai ProfileSetupView.jsx), tapi bentuknya HANYA nama string
// ({ fakultas: ['Fakultas A', ...], prodi: [{nama, fakultas}, ...] }),
// TANPA ID -- jadi entri LAMA (dari data hardcode/migrasi awal) tidak
// akan punya tombol hapus (component sudah menangani ini dengan aman,
// hanya render tombol hapus kalau ada field ID). Entri BARU yang
// ditambahkan lewat superAdminAddFakultas/superAdminAddProdi otomatis
// bisa dihapus karena tersimpan dengan ID. Ini keterbatasan yang
// disengaja untuk menghindari migrasi data besar-besaran secara diam-
// diam -- kalau Anda mau SEMUA entri (termasuk yang lama) bisa
// dihapus/diedit, backend getMasterData_() perlu diubah untuk selalu
// menyertakan ID, yang berarti mengecek dulu apakah tabel "Fakultas"/
// "Prodi" Anda memang sudah punya kolom ID terisi untuk baris lama.