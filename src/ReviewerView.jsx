import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
import {
  Lock, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Calendar, CheckCircle, AlertCircle, FileText, BookOpen,
  Download, Send, Loader2, Search, MapPin, FileWarning, X, HelpCircle, Sun, Moon, RefreshCw, ArrowUpDown,
  Smartphone, Copy, Bell, BellOff, Pencil
} from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import * as XLSX from 'xlsx';

import { api, theme, VAPID_PUBLIC_KEY } from './api';
import { mergePanduanContent, downloadPanduanPdf } from './panduanDefault';
import { useDelayedLoading, TopPreloaderBar, ReviewerQueueSkeleton, DetailModalSkeleton } from './LoadingSkeletons';
import { PhotoLightbox } from './PhotoLightbox';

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

// =====================================================================
// UTIL LOKAL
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
  if (justDate.includes('/')) {
    const parts = justDate.split('/');
    if (parts.length === 3) return new Date(parts[2], parts[1] - 1, parts[0]);
  }
  const fb = new Date(strDate);
  return isNaN(fb.getTime()) ? new Date() : fb;
};

const formatDateIndoShort = (rawDate) => {
  if (!rawDate) return '-';
  const d = parseSafeDate(rawDate);
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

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

const getStatusBadgeClass = (status) => {
  if (status === 'Disetujui') return 'bg-emerald-100 text-emerald-700';
  if (status === 'Draf') return 'bg-slate-200 text-slate-700';
  if (status === 'Revisi Mentor') return 'bg-rose-100 text-rose-700';
  if (status === 'Revisi DPL') return 'bg-orange-100 text-orange-700';
  if (status === 'Menunggu Persetujuan Mentor') return 'bg-amber-100 text-amber-700';
  if (status === 'Menunggu Persetujuan DPL') return 'bg-indigo-100 text-indigo-700';
  return 'bg-slate-100 text-slate-500';
};

const waLink = (wa, text) => {
  if (!wa) return null;
  const number = String(wa).replace(/[^0-9]/g, '');
  return text ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : `https://wa.me/${number}`;
};

const buildSenderLabel = (reviewerInfo) => {
  if (!reviewerInfo?.nama) return '';
  return reviewerInfo.role === 'dpl' ? `DPL ${reviewerInfo.nama}` : `Mentor ${reviewerInfo.nama}`;
};

const buildReminderMessage = (m, reviewerInfo) => {
  const adaProgres = typeof m.progressPercentage === 'number';
  const adaWaktu = typeof m.timePercentage === 'number';
  const progresLine = adaProgres
    ? `progres pengisian Logbook Kampus Berdampak Anda saat ini baru ${m.progressPercentage}% dari target jam` +
      (adaWaktu ? `, sementara waktu penugasan sudah berjalan ${m.timePercentage}%` : '')
    : `progres pengisian Logbook Kampus Berdampak Anda tampak masih tertinggal dari target`;

  return `Halo ${m.nama} (${m.nim}),\n\n` +
    `Kami memantau ${progresLine}. Mohon segera dilengkapi agar tidak tertinggal dari jadwal penugasan.\n\n` +
    `Terima kasih atas perhatian dan kerja samanya.\n\n` +
    `Salam,\n${buildSenderLabel(reviewerInfo)}`;
};

const computeIsAtRisk = (m) => {
  if (typeof m.isAtRisk === 'boolean') return m.isAtRisk;
  if (typeof m.progressPercentage === 'number' && typeof m.timePercentage === 'number') {
    return m.progressPercentage < m.timePercentage;
  }
  return false;
};

const REVISI_TEMPLATES = [
  'Deskripsi kegiatan masih terlalu singkat / belum lengkap.',
  'Foto bukti dokumentasi kurang jelas atau belum sesuai.',
  'Pemetaan jam mata kuliah belum sesuai dengan kegiatan.',
];

// =====================================================================
// MODAL BANTUAN
// =====================================================================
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

const PageLoader = ({ label = 'Memuat data...' }) => (
  <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 h-full w-full">
    <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
    <p className="mt-4 text-slate-500 font-bold text-sm tracking-widest uppercase text-center px-8">{label}</p>
  </div>
);
const ButtonSpinner = ({ className = '' }) => (
  <Loader2 className={`w-5 h-5 animate-spin ${className}`} />
);

// =====================================================================
// REVIEWER VIEW (Mentor/DPL)
// =====================================================================
const ReviewerView = ({ reviewerToken, showToast }) => {
  const [activeTab, setActiveTab] = useState('antrean');
  const [selectedMhsId, setSelectedMhsId] = useState(null);
  const [isLoadingQueue, setIsLoadingQueue] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [mhsList, setMhsList] = useState([]);
  const [pendingLogs, setPendingLogs] = useState([]);
  const [pendingLaporan, setPendingLaporan] = useState([]);
  const [reviewerInfo, setReviewerInfo] = useState(null);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);

  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [mkEditByLogId, setMkEditByLogId] = useState({});
  const [approveConfirm, setApproveConfirm] = useState(null);
  const [detailLogFilter, setDetailLogFilter] = useState('all');
  const [revisiModal, setRevisiModal] = useState({ isOpen: false, itemId: null, type: '', text: '' });
  const [isSubmittingRevisi, setIsSubmittingRevisi] = useState(false);

  const [selectedLogs, setSelectedLogs] = useState([]);
  const [selectedLaporans, setSelectedLaporans] = useState([]);
  const [isBulkApproving, setIsBulkApproving] = useState(false);

  const [mhsSearchTerm, setMhsSearchTerm] = useState('');
  const [queueSearchTerm, setQueueSearchTerm] = useState('');
  const [queueSort, setQueueSort] = useState('newest'); // 'newest' | 'oldest'
  const [onlyAtRisk, setOnlyAtRisk] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [panduanContent, setPanduanContent] = useState(null);
  const [timelineList, setTimelineList] = useState([]);
  const [isTimelineExpanded, setIsTimelineExpanded] = useState(true);
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [isStandaloneApp, setIsStandaloneApp] = useState(() =>
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true)
  );
  const [showShortcutModal, setShowShortcutModal] = useState(false);
  const [hideShortcutBanner, setHideShortcutBanner] = useState(() => {
    try { return localStorage.getItem('sidampak_hide_rev_shortcut_card') === '1'; } catch { return false; }
  });
  const [pushStatus, setPushStatus] = useState('checking'); // checking | unsupported | ios-needs-pwa | in-app-browser | default | denied | unsubscribed | subscribed
  const [isTogglingPush, setIsTogglingPush] = useState(false);
  const [isTestingPush, setIsTestingPush] = useState(false);
  const [lightbox, setLightbox] = useState({ images: [], index: -1 });
  const [themeMode, setThemeMode] = useState(() => theme.getInitial());
  const reviewerRootRef = useRef(null);
  const hasAnimatedHeaderRef = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    theme.save(themeMode);
  }, [themeMode]);

  useEffect(() => {
    api.getPanduan({ onCacheHit: setPanduanContent })
      .then((row) => { if (row) setPanduanContent(row); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const role = reviewerInfo?.role;
    if (role !== 'mentor' && role !== 'dpl') return;
    api.getTimeline({ role, onCacheHit: setTimelineList })
      .then((rows) => setTimelineList(Array.isArray(rows) ? rows : []))
      .catch(() => {});
  }, [reviewerInfo?.role]);

  const timelineItems = useMemo(() => {
    const todayStr = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    return [...(timelineList || [])]
      .sort((a, b) => {
        const ka = a.tanggalMulai || a.tanggalSelesai || '9999-12-31';
        const kb = b.tanggalMulai || b.tanggalSelesai || '9999-12-31';
        return ka.localeCompare(kb);
      })
      .map((item) => {
        const startStr = item.tanggalMulai || '';
        const endStr = item.tanggalSelesai || startStr;
        const isPast = Boolean(endStr && todayStr > endStr);
        const isActive = Boolean(startStr && todayStr >= startStr && (!endStr || todayStr <= endStr));
        const daysLeft = isActive && endStr
          ? Math.max(0, Math.round((new Date(`${endStr}T00:00:00Z`).getTime() - todayMs) / 86400000))
          : null;
        return { ...item, isPast, isActive, daysLeft };
      });
  }, [timelineList]);

  const visibleTimeline = showAllTimeline ? timelineItems : timelineItems.slice(0, 3);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsStandaloneApp(true);
      setShowShortcutModal(false);
      showToast('Pintasan aplikasi berhasil dipasang!', 'success');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [showToast]);

  const handleTriggerInstall = async () => {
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
    setShowShortcutModal(true);
  };

  const handleCopyReviewerLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?token=${encodeURIComponent(reviewerToken || '')}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Tautan berhasil disalin! Simpan untuk dipakai selama 1 semester.', 'success');
    } catch {
      window.prompt('Salin tautan berikut untuk disimpan:', shareUrl);
    }
  };

  useEffect(() => {
    if (typeof navigator !== 'undefined' && typeof navigator.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {});
    }
    const checkPushState = async () => {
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
        const reg = await navigator.serviceWorker.register('/sw-reviewer.js');
        await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === 'granted') {
          setPushStatus('subscribed');
          if (reviewerToken) {
            api.reviewerSubscribePush(reviewerToken, sub.toJSON()).catch(() => {});
          }
        } else {
          setPushStatus(Notification.permission === 'granted' ? 'unsubscribed' : 'default');
        }
      } catch {
        setPushStatus('unsupported');
      }
    };
    checkPushState();
  }, [isStandaloneApp, reviewerToken]);

  const handleEnablePush = async () => {
    if (pushStatus === 'ios-needs-pwa') {
      setShowShortcutModal(true);
      showToast('Di iPhone/iPad, tambahkan ke Layar Utama dulu lalu buka dari ikon tersebut.', 'warning');
      return;
    }
    if (pushStatus === 'in-app-browser') {
      showToast('Buka tautan ini di Chrome atau Safari terlebih dahulu untuk mengaktifkan notifikasi.', 'warning');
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
      const reg = await navigator.serviceWorker.register('/sw-reviewer.js');
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }
      await api.reviewerSubscribePush(reviewerToken, sub.toJSON());
      setPushStatus('subscribed');
      showToast('Notifikasi aktif! Anda akan diberi tahu setiap ada logbook/laporan baru.', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal mengaktifkan notifikasi.', 'error');
    } finally {
      setIsTogglingPush(false);
    }
  };

  const handleDisablePush = async () => {
    setIsTogglingPush(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw-reviewer.js') || await navigator.serviceWorker.ready;
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await api.reviewerUnsubscribePush(reviewerToken, sub.endpoint).catch(() => {});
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

  const handleTestPush = async () => {
    setIsTestingPush(true);
    try {
      const res = await api.reviewerTestPush(reviewerToken);
      if (res?.sent > 0) {
        showToast('Notifikasi percobaan dikirim! Cek layar/panel notifikasi Anda.', 'success');
      } else {
        showToast('Langganan perangkat belum terdaftar. Coba aktifkan ulang notifikasi.', 'warning');
      }
    } catch (err) {
      showToast(err.message || 'Gagal mengirim notifikasi percobaan.', 'error');
    } finally {
      setIsTestingPush(false);
    }
  };

  const toggleTheme = () => setThemeMode(prev => (prev === 'dark' ? 'light' : 'dark'));

  const hasToken = !!reviewerToken;
  const showQueueSkeleton = useDelayedLoading(isLoadingQueue, 1000);
  const showDetailSkeleton = useDelayedLoading(!!selectedMhsId && (detailLoading || !detailData), 1000);

  const loadQueue = useCallback(async () => {
    if (!hasToken) { setIsLoadingQueue(false); return; }
    let gotCacheHit = false;
    setLoadError('');

    const fetchPromise = api.getReviewerQueue(reviewerToken, {
      onCacheHit: (cached) => {
        if (!cached) return;
        gotCacheHit = true;
        setMhsList(cached.mahasiswa || []);
        setPendingLogs(cached.pendingLogs || []);
        setPendingLaporan(cached.pendingLaporan || []);
        setReviewerInfo(cached.reviewer || null);
        setIsLoadingQueue(false);
      },
    });

    await Promise.resolve();
    if (!gotCacheHit) setIsLoadingQueue(true);

    try {
      const data = await fetchPromise;
      setMhsList(data.mahasiswa || []);
      setPendingLogs(data.pendingLogs || []);
      setPendingLaporan(data.pendingLaporan || []);
      setReviewerInfo(data.reviewer || null);
    } catch (err) {
      if (!gotCacheHit) setLoadError(err.message || 'Gagal memuat antrean.');
    } finally {
      setIsLoadingQueue(false);
    }
  }, [hasToken, reviewerToken]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const loadMahasiswaDetail = useCallback(async (nim) => {
    let gotCacheHit = false;

    const fetchPromise = api.getMahasiswaDetailForReviewer(nim, reviewerToken, {
      onCacheHit: (cached) => {
        if (!cached) return;
        gotCacheHit = true;
        setDetailData(cached);
        setDetailLoading(false);
      },
    });

    await Promise.resolve();
    if (!gotCacheHit) {
      setDetailData(null);
      setDetailLoading(true);
    }

    try {
      const data = await fetchPromise;
      setDetailData(data);
    } catch (err) {
      if (!gotCacheHit) {
        showToast(err.message || 'Gagal memuat data mahasiswa.', 'error');
        setSelectedMhsId(null);
      }
    } finally {
      setDetailLoading(false);
    }
  }, [showToast, reviewerToken]);

  useEffect(() => {
    if (selectedMhsId) loadMahasiswaDetail(selectedMhsId);
  }, [selectedMhsId, loadMahasiswaDetail]);

  const nextApprovedStatus = reviewerInfo?.role === 'mentor' ? 'Menunggu Persetujuan DPL' : 'Disetujui';
  const nextRevisiStatus = reviewerInfo?.role === 'mentor' ? 'Revisi Mentor' : 'Revisi DPL';

  const applyLocalStatusUpdate = (type, ids, nextStatus, catatanRevisi = null, updatedPemetaan = null) => {
    const idSet = new Set(ids.map(String));
    if (type === 'laporan') {
      setPendingLaporan(prev => prev.filter(item => !idSet.has(String(item.id))));
      setSelectedLaporans(prev => prev.filter(id => !idSet.has(String(id))));
      setDetailData(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          laporan: (prev.laporan || []).map(l => idSet.has(String(l.id)) ? { ...l, status: nextStatus } : l),
        };
      });
    } else {
      setPendingLogs(prev => prev.filter(item => !idSet.has(String(item.id))));
      setSelectedLogs(prev => prev.filter(id => !idSet.has(String(id))));
      setDetailData(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          logbooks: (prev.logbooks || []).map(l =>
            idSet.has(String(l.id))
              ? {
                  ...l,
                  status: nextStatus,
                  ...(catatanRevisi !== null ? { catatanRevisi } : {}),
                  ...(updatedPemetaan ? { pemetaanMk: updatedPemetaan } : {}),
                }
              : l
          ),
        };
      });
    }
  };

  const startMkEdit = (log) => {
    const initial = (log.pemetaanMk || [])
      .map((p) => ({ kodeMk: p.kodeMk, jam: Number(p.jam) || 0 }))
      .filter((p) => p.kodeMk && p.jam > 0);
    setMkEditByLogId((prev) => ({ ...prev, [log.id]: initial }));
  };

  const cancelMkEdit = (logId) => {
    setMkEditByLogId((prev) => {
      const next = { ...prev };
      delete next[logId];
      return next;
    });
  };

  const updateMkEditJam = (logId, kodeMk, valStr) => {
    const jam = Math.max(0, parseInt(valStr, 10) || 0);
    setMkEditByLogId((prev) => {
      const current = prev[logId] || [];
      const filtered = current.filter((m) => m.kodeMk !== kodeMk);
      if (jam > 0) filtered.push({ kodeMk, jam });
      return { ...prev, [logId]: filtered };
    });
  };

  const renderDplMkEditor = (log, mkList, opts = {}) => {
    const draft = mkEditByLogId[log.id];
    if (!draft) return null;
    const { allowSaveOnly = false, hasApprovedLaporan = false } = opts;
    const totalJam = draft.reduce((sum, m) => sum + (Number(m.jam) || 0), 0);
    const durasi = Number(log.durasi) || 0;
    const isValid = totalJam === durasi;
    const isSaving = actionLoadingId === log.id;
    return (
      <div className="mt-3 bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-indigo-900 dark:text-indigo-200">
            Atur Ulang MK Rekognisi
          </span>
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-lg ${isValid ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'}`}>
              {totalJam} / {durasi} Jam
            </span>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => cancelMkEdit(log.id)}
              className="text-[10px] font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Batal
            </button>
          </div>
        </div>
        {allowSaveOnly && hasApprovedLaporan && (
          <p className="text-[10px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 rounded-xl px-2.5 py-1.5">
            Catatan: Laporan Akhir sudah Disetujui, pastikan perubahan MK ini sudah sesuai.
          </p>
        )}
        <div className="space-y-2">
          {(mkList || []).map((mk) => {
            const val = draft.find((m) => m.kodeMk === mk.kode)?.jam || '';
            return (
              <div key={mk.kode} className="flex items-center gap-2 bg-white dark:bg-slate-800 px-3 py-2 rounded-xl border border-indigo-100 dark:border-slate-700">
                <span className="flex-1 text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{mk.nama}</span>
                <input
                  type="number"
                  min="0"
                  max={durasi}
                  disabled={isSaving}
                  placeholder="0"
                  value={val}
                  onChange={(e) => updateMkEditJam(log.id, mk.kode, e.target.value)}
                  className="w-16 p-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg text-center text-xs font-bold text-indigo-600 dark:text-indigo-400 outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                />
                <span className="text-[10px] font-bold text-slate-400">Jam</span>
              </div>
            );
          })}
          {(!mkList || mkList.length === 0) && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Mahasiswa belum memiliki daftar MK Rekognisi.</p>
          )}
        </div>
        {!isValid && (
          <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
            Samakan total jam pemetaan menjadi {durasi} jam untuk dapat menyimpan.
          </p>
        )}
        {allowSaveOnly && (
          <button
            type="button"
            disabled={!isValid || isSaving}
            onClick={() => handleSaveApprovedLogbookMk(log.id, durasi)}
            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
          >
            {isSaving ? <ButtonSpinner className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
            Simpan Pemetaan MK
          </button>
        )}
      </div>
    );
  };

  const handleSaveApprovedLogbookMk = async (id, logDurasi) => {
    const editedMk = mkEditByLogId[id];
    if (!editedMk) return;
    const total = editedMk.reduce((s, m) => s + (Number(m.jam) || 0), 0);
    if (total !== Number(logDurasi)) {
      showToast(`Total jam pemetaan (${total} jam) harus sama dengan durasi (${logDurasi} jam).`, 'error');
      return;
    }
    setActionLoadingId(id);
    try {
      const res = await api.reviewUpdateLogbookMk(id, reviewerToken, editedMk);
      setDetailData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          logbooks: (prev.logbooks || []).map((l) =>
            String(l.id) === String(id) ? { ...l, pemetaanMk: res?.pemetaanMk || editedMk } : l
          ),
        };
      });
      cancelMkEdit(id);
      showToast('Pemetaan MK Rekognisi berhasil diperbarui!', 'success');
    } catch (err) {
      showToast(err.message || 'Gagal memperbarui pemetaan MK.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleApprove = async (id, type, logDurasi = null) => {
    const editedMk = type === 'logbook' ? mkEditByLogId[id] : undefined;
    if (editedMk && logDurasi !== null) {
      const total = editedMk.reduce((s, m) => s + (Number(m.jam) || 0), 0);
      if (total !== Number(logDurasi)) {
        showToast(`Total jam pemetaan (${total} jam) harus sama dengan durasi (${logDurasi} jam).`, 'error');
        return;
      }
    }
    setActionLoadingId(id);
    try {
      const res = await api.reviewApprove(type, id, reviewerToken, editedMk);
      applyLocalStatusUpdate(type, [id], res?.status || nextApprovedStatus, null, res?.pemetaanMk || null);
      if (editedMk) cancelMkEdit(id);
      showToast(
        editedMk ? 'Logbook disetujui & pemetaan MK diperbarui!' : `${type === 'laporan' ? 'Laporan' : 'Logbook'} disetujui!`,
        'success',
      );
    } catch (err) {
      showToast(err.message || 'Gagal menyetujui.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const requestApproveLaporan = (id, fileName) => {
    const isDpl = reviewerInfo?.role === 'dpl';
    setApproveConfirm({
      mode: 'single',
      id,
      type: 'laporan',
      title: 'Setujui Laporan Akhir?',
      description: isDpl
        ? `Laporan "${fileName || 'Laporan Akhir'}" akan disahkan dengan status Disetujui.`
        : `Laporan "${fileName || 'Laporan Akhir'}" akan disetujui dan diteruskan ke DPL untuk verifikasi akhir.`,
    });
  };

  const handleSubmitRevisi = async () => {
    if (!revisiModal.text.trim()) {
      showToast('Catatan revisi tidak boleh kosong', 'error');
      return;
    }
    setIsSubmittingRevisi(true);
    try {
      const res = await api.reviewRevisi(revisiModal.type, revisiModal.itemId, revisiModal.text, reviewerToken);
      applyLocalStatusUpdate(revisiModal.type, [revisiModal.itemId], res?.status || nextRevisiStatus, revisiModal.text);
      showToast(`${revisiModal.type === 'laporan' ? 'Laporan' : 'Logbook'} dikembalikan untuk revisi.`, 'success');
      setRevisiModal({ isOpen: false, itemId: null, type: '', text: '' });
    } catch (err) {
      showToast(err.message || 'Gagal mengirim revisi.', 'error');
    } finally {
      setIsSubmittingRevisi(false);
    }
  };

  const toggleLogSelection = (id) => setSelectedLogs(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  const toggleLaporanSelection = (id) => setSelectedLaporans(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);

  const filteredPendingLogs = useMemo(() => {
    const term = (queueSearchTerm || '').trim().toLowerCase();
    const list = !term ? [...pendingLogs] : pendingLogs.filter(l =>
      (l.mahasiswa?.nama || '').toLowerCase().includes(term) ||
      (l.nim || '').toLowerCase().includes(term) ||
      (l.kegiatan || []).join(', ').toLowerCase().includes(term) ||
      (l.deskripsi || '').toLowerCase().includes(term)
    );
    list.sort((a, b) => {
      const diff = new Date(b.tanggal) - new Date(a.tanggal);
      return queueSort === 'oldest' ? -diff : diff;
    });
    return list;
  }, [pendingLogs, queueSearchTerm, queueSort]);

  const filteredPendingLaporan = useMemo(() => {
    const term = (queueSearchTerm || '').trim().toLowerCase();
    const list = !term ? [...pendingLaporan] : pendingLaporan.filter(l =>
      (l.mahasiswa?.nama || '').toLowerCase().includes(term) ||
      (l.nim || '').toLowerCase().includes(term) ||
      (l.fileName || '').toLowerCase().includes(term)
    );
    list.sort((a, b) => {
      const diff = new Date(b.tanggal) - new Date(a.tanggal);
      return queueSort === 'oldest' ? -diff : diff;
    });
    return list;
  }, [pendingLaporan, queueSearchTerm, queueSort]);

  const handleSelectAll = () => {
    const isAllSelected =
      selectedLogs.length === filteredPendingLogs.length &&
      selectedLaporans.length === filteredPendingLaporan.length &&
      (filteredPendingLogs.length > 0 || filteredPendingLaporan.length > 0);
    if (isAllSelected) {
      setSelectedLogs([]);
      setSelectedLaporans([]);
    } else {
      setSelectedLogs(filteredPendingLogs.map(log => log.id));
      setSelectedLaporans(filteredPendingLaporan.map(lap => lap.id));
    }
  };

  const executeBulkApprove = async () => {
    const total = selectedLogs.length + selectedLaporans.length;
    if (total === 0) return;
    setIsBulkApproving(true);
    try {
      const res = await api.reviewBulkApprove(selectedLogs, selectedLaporans, reviewerToken);
      const approvedLogs = res?.approvedLogbookIds || [];
      const approvedLaps = res?.approvedLaporanIds || [];
      const nextStatus = res?.nextStatus || nextApprovedStatus;
      if (approvedLogs.length > 0) applyLocalStatusUpdate('logbook', approvedLogs, nextStatus);
      if (approvedLaps.length > 0) applyLocalStatusUpdate('laporan', approvedLaps, nextStatus);
      const count = res?.successCount ?? (approvedLogs.length + approvedLaps.length);
      showToast(`${count} dokumen berhasil disetujui sekaligus!`, 'success');
    } catch (err) {
      showToast(err.message || 'Gagal menyetujui dokumen terpilih.', 'error');
    } finally {
      setIsBulkApproving(false);
    }
  };

  const handleBulkApprove = () => {
    const total = selectedLogs.length + selectedLaporans.length;
    if (total === 0) return;
    if (total === 1) {
      executeBulkApprove();
      return;
    }
    const isDpl = reviewerInfo?.role === 'dpl';
    setApproveConfirm({
      mode: 'bulk',
      title: `Setujui ${total} Dokumen Terpilih?`,
      description: isDpl
        ? `${total} dokumen terpilih akan langsung disahkan menjadi Disetujui.`
        : `${total} dokumen terpilih akan disetujui dan diteruskan ke DPL.`,
    });
  };

  const renderApproveConfirmModal = () => {
    if (!approveConfirm) return null;
    const isBusy = isBulkApproving || (approveConfirm.mode === 'single' && actionLoadingId === approveConfirm.id);
    return (
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[120] flex items-end sm:items-center justify-center sm:p-6">
        <div className="bg-white dark:bg-slate-800 rounded-t-[2rem] sm:rounded-[2rem] p-6 w-full sm:max-w-md shadow-2xl border border-slate-100 dark:border-slate-700 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center shrink-0">
              <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-slate-100">{approveConfirm.title}</h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{approveConfirm.description}</p>
            </div>
          </div>
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setApproveConfirm(null)}
              className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs sm:text-sm hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={async () => {
                const payload = approveConfirm;
                setApproveConfirm(null);
                if (payload.mode === 'bulk') {
                  await executeBulkApprove();
                } else {
                  await handleApprove(payload.id, payload.type);
                }
              }}
              className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-xl text-xs sm:text-sm shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {isBusy ? <ButtonSpinner className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />} Ya, Setujui
            </button>
          </div>
        </div>
      </div>
    );
  };

  const getLogMkNames = (log, mataKuliahList) => {
    if (!log.pemetaanMk || !mataKuliahList) return '';
    return log.pemetaanMk.map(pem => {
      const mk = mataKuliahList.find(m => m.kode === pem.kodeMk);
      return mk ? mk.nama : 'Unknown MK';
    }).join(', ');
  };

  const selectedMhsMkProgress = useMemo(() => {
    if (!detailData) return [];
    const { mataKuliah, logbooks } = detailData;
    return (mataKuliah || []).map(mk => {
      const targetHours = parseInt(mk.sks) * 45;
      const currentHours = (logbooks || []).reduce((total, lb) => {
        const mapped = lb.pemetaanMk?.find(m => m.kodeMk === mk.kode);
        return total + (mapped && lb.status !== 'Draf' ? Number(mapped.jam) : 0);
      }, 0);
      const percentage = Math.min(100, Math.round((currentHours / targetHours) * 100)) || 0;
      return { ...mk, targetHours, currentHours, percentage };
    });
  }, [detailData]);

  const mhsListEnriched = useMemo(() => {
    return mhsList.map(m => ({
      ...m,
      _isAtRisk: computeIsAtRisk(m),
      _pendingLogCount: pendingLogs.filter(l => l.nim === m.nim).length,
      _pendingLaporanCount: pendingLaporan.filter(l => l.nim === m.nim).length,
    }));
  }, [mhsList, pendingLogs, pendingLaporan]);

  const atRiskCount = useMemo(() => mhsListEnriched.filter(m => m._isAtRisk).length, [mhsListEnriched]);

  const filteredMhsList = useMemo(() => {
    const term = (mhsSearchTerm || '').toLowerCase();
    let rows = mhsListEnriched.filter(m =>
      (m.nama || '').toLowerCase().includes(term) ||
      (m.nim || '').toLowerCase().includes(term) ||
      (m.prodi || '').toLowerCase().includes(term) ||
      (m.mitra || '').toLowerCase().includes(term)
    );
    if (onlyAtRisk) rows = rows.filter(m => m._isAtRisk);
    rows.sort((a, b) => {
      if (a._isAtRisk !== b._isAtRisk) return a._isAtRisk ? -1 : 1;
      return (a.nama || '').localeCompare(b.nama || '', 'id');
    });
    return rows;
  }, [mhsListEnriched, mhsSearchTerm, onlyAtRisk]);

  useEffect(() => {
    if (isLoadingQueue || selectedMhsId) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const root = reviewerRootRef.current;
    if (!root) return;
    const ctx = gsap.context(() => {
      if (!hasAnimatedHeaderRef.current) {
        hasAnimatedHeaderRef.current = true;
        gsap.from('.gsap-rev-header', {
          y: 14,
          opacity: 0,
          duration: 0.4,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
        gsap.from('.gsap-rev-stat', {
          y: 14,
          opacity: 0,
          duration: 0.4,
          stagger: 0.06,
          delay: 0.05,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
      }
      ScrollTrigger.batch('.gsap-rev-card', {
        start: 'top 95%',
        once: true,
        onEnter: (batch) =>
          gsap.fromTo(
            batch,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.36, stagger: 0.05, ease: 'power2.out', clearProps: 'transform,opacity' },
          ),
      });
      ScrollTrigger.batch('.gsap-rev-mhs-card', {
        start: 'top 95%',
        once: true,
        onEnter: (batch) =>
          gsap.fromTo(
            batch,
            { y: 16, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.36, stagger: 0.05, ease: 'power2.out', clearProps: 'transform,opacity' },
          ),
      });
      ScrollTrigger.refresh();
    }, root);
    return () => ctx.revert();
  }, [isLoadingQueue, selectedMhsId, activeTab, filteredPendingLogs.length, filteredPendingLaporan.length, filteredMhsList.length]);

  const handleExportExcel = () => {
    setIsExporting(true);
    try {
      const rows = filteredMhsList.map(m => ({
        NIM: m.nim,
        Nama: m.nama,
        Prodi: m.prodi || '-',
        WhatsApp: m.wa || '-',
        'Tanggal Awal Penugasan': formatDateIndoShort(m.tglAwal),
        'Tanggal Akhir Penugasan': formatDateIndoShort(m.tglAkhir),
        'Jumlah SKS Rekognisi': (m.mataKuliah || []).reduce((acc, mk) => acc + (Number(mk.sks) || 0), 0),
        'Jenis Program': m.jenisProgram || '-',
        Mitra: m.mitra || '-',
        'Jam Tercapai': m.currentHours ?? '-',
        'Target Jam': m.targetHours ?? '-',
        'Progres Jam (%)': m.progressPercentage ?? '-',
        'Progres Waktu (%)': m.timePercentage ?? '-',
        'Perlu Perhatian': m._isAtRisk ? 'Ya' : 'Tidak',
        'Logbook Pending': m._pendingLogCount,
        'Laporan Pending': m._pendingLaporanCount,
        'Link Laporan': m.laporanFileLink || '-',
        'Link SK DPL': m.dokumen?.skDpl || '-',
      }));

      if (rows.length === 0) {
        showToast('Tidak ada data untuk diexport.', 'error');
        return;
      }

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = Object.keys(rows[0]).map(() => ({ wch: 18 }));

      const sheetMk = [];
      filteredMhsList.forEach(m => {
        (m.mataKuliah || []).forEach(mk => {
          sheetMk.push({ NIM: m.nim, 'Nama Lengkap': m.nama, 'MK Rekognisi': mk.nama, 'Progress MK': mk.percentage });
        });
      });
      const wsMk = XLSX.utils.json_to_sheet(sheetMk);
      wsMk['!cols'] = [{ wch: 16 }, { wch: 24 }, { wch: 28 }, { wch: 12 }];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Mahasiswa Bimbingan');
      XLSX.utils.book_append_sheet(wb, wsMk, 'MK Rekognisi');

      const today = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `Mahasiswa_Bimbingan_${today}.xlsx`);
      showToast('Export Excel berhasil.', 'success');
    } catch (err) {
      showToast('Gagal export Excel.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  // --- RENDERING VIEWS ---

  if (!hasToken) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 h-screen p-8 text-center">
        <Lock className="w-12 h-12 text-rose-500 mb-4" />
        <p className="text-base font-bold text-slate-700 dark:text-slate-200 mb-2">Akses Ditolak</p>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm">
          Halaman ini hanya bisa diakses lewat tautan aman (magic link) yang dikirim ke WhatsApp Mentor/DPL.
        </p>
      </div>
    );
  }

  if (isLoadingQueue) {
    return (
      <>
        <TopPreloaderBar active />
        {showQueueSkeleton ? <ReviewerQueueSkeleton /> : <div className="min-h-screen bg-slate-50 dark:bg-slate-950" />}
      </>
    );
  }

  if (loadError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 h-screen p-8 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <p className="text-base font-bold text-slate-700 dark:text-slate-200 mb-2">Gagal memuat data</p>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-sm">{loadError}</p>
        <button onClick={loadQueue} className="px-6 py-3 bg-slate-900 dark:bg-indigo-600 text-white text-sm font-bold rounded-xl active:scale-95 transition-all">Coba Lagi</button>
      </div>
    );
  }

  // ==========================================
  // VIEW 1: DETAIL MAHASISWA
  // ==========================================
  if (selectedMhsId) {
    const mhs = mhsList.find(m => m.id === selectedMhsId);
    
    if (detailLoading || !detailData) {
      return (
        <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-950 overflow-hidden w-full">
          <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 pt-6 pb-4 shadow-sm border-b border-slate-100 dark:border-slate-800 z-20 shrink-0">
            <div className="max-w-7xl mx-auto flex items-center gap-4">
              <button onClick={() => setSelectedMhsId(null)} className="p-2 -ml-2 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors shrink-0">
                <ChevronLeft className="w-6 h-6 text-slate-700 dark:text-slate-200" />
              </button>
              <h1 className="text-lg font-extrabold text-slate-800 dark:text-slate-100 tracking-tight truncate">{mhs?.nama || 'Memuat...'}</h1>
            </div>
          </div>
          <TopPreloaderBar active />
          {showDetailSkeleton ? <DetailModalSkeleton /> : <div className="flex-1 bg-slate-50 dark:bg-slate-950" />}
        </div>
      );
    }
    
    const mhsLogs = [...(detailData.logbooks || [])].sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
    const mhsLaporans = [...(detailData.laporan || [])].sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
    const isDplReviewer = reviewerInfo?.role === 'dpl';
    const myPendingStatus = isDplReviewer ? 'Menunggu Persetujuan DPL' : 'Menunggu Persetujuan Mentor';
    const otherPendingStatus = isDplReviewer ? 'Menunggu Persetujuan Mentor' : 'Menunggu Persetujuan DPL';
    const otherStageNote = isDplReviewer
      ? 'Masih menunggu persetujuan Mentor terlebih dahulu.'
      : 'Sudah diteruskan ke DPL — saat ini menunggu persetujuan DPL.';
    const detailPendingLogCount = mhsLogs.filter(l => l.status === myPendingStatus).length;
    const detailApprovedLogCount = mhsLogs.filter(l => l.status === 'Disetujui').length;
    const detailRevisiLogCount = mhsLogs.filter(l => (l.status || '').includes('Revisi')).length;
    const visibleMhsLogs = detailLogFilter === 'pending' ? mhsLogs.filter(l => l.status === myPendingStatus) : mhsLogs;

    return (
      <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-950 overflow-hidden w-full relative">
        <PhotoLightbox
          images={lightbox.images}
          index={lightbox.index}
          onClose={() => setLightbox({ images: [], index: -1 })}
          onChangeIndex={(idx) => setLightbox(prev => ({ ...prev, index: idx }))}
        />
        {/* Sticky Header Detail */}
        <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 pt-6 sm:pt-8 pb-4 shadow-sm border-b border-slate-100 dark:border-slate-800 z-20 shrink-0 w-full">
          <div className="max-w-7xl mx-auto flex items-center gap-3 sm:gap-4">
            <button onClick={() => { setSelectedMhsId(null); setDetailLogFilter('all'); }} className="px-2.5 py-2 -ml-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors shrink-0 flex items-center gap-1 text-slate-700 dark:text-slate-200">
              <ChevronLeft className="w-5 h-5" />
              <span className="text-xs font-bold">Kembali</span>
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-slate-100 tracking-tight truncate">{detailData.mahasiswa?.nama}</h1>
              <p className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">{detailData.mahasiswa?.nim} • {detailData.mahasiswa?.prodi}</p>
            </div>
          </div>
          <div className="max-w-7xl mx-auto flex gap-2 overflow-x-auto pt-3 no-scrollbar">
            <button type="button" onClick={() => document.getElementById('detail-sks')?.scrollIntoView({ behavior: 'smooth' })} className="shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/30">
              Capaian SKS ({selectedMhsMkProgress.length})
            </button>
            <button type="button" onClick={() => document.getElementById('detail-laporan')?.scrollIntoView({ behavior: 'smooth' })} className="shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/30">
              Laporan Akhir ({mhsLaporans.length})
            </button>
            <button type="button" onClick={() => document.getElementById('detail-logbook')?.scrollIntoView({ behavior: 'smooth' })} className="shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/30">
              Riwayat Logbook ({mhsLogs.length})
            </button>
          </div>
        </div>

        {/* Scrollable Detail Content */}
        <div className="flex-1 overflow-y-auto w-full">
          <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 pb-16">
            
            {/* Section SKS */}
            <section id="detail-sks">
              <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 mb-3 uppercase tracking-wider">Capaian SKS</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {selectedMhsMkProgress.map(mk => (
                  <div key={mk.id} className="bg-white dark:bg-slate-800 p-3.5 sm:p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 flex items-center gap-3 hover:border-indigo-100 transition-colors">
                    <div className="relative w-14 h-14 sm:w-16 sm:h-16 shrink-0">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                        <path strokeDasharray="100, 100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#F1F5F9" strokeWidth="4" />
                        <path strokeDasharray={`${mk.percentage}, 100`} d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke={mk.percentage === 100 ? '#10B981' : '#6366F1'} strokeWidth="4" strokeLinecap="round" className="transition-all duration-1000" />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="text-[11px] sm:text-xs font-black text-slate-700 dark:text-slate-200">{mk.percentage}%</span>
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 truncate leading-tight">{mk.nama}</p>
                      <p className="text-[10px] font-bold text-slate-400 mt-1">{mk.currentHours} / {mk.targetHours} Jam</p>
                    </div>
                  </div>
                ))}
                {selectedMhsMkProgress.length === 0 && (
                  <div className="col-span-full text-center p-6 bg-slate-100 dark:bg-slate-800 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Belum ada matakuliah direkognisi.</p>
                  </div>
                )}
              </div>
            </section>

            {/* Section Laporan Akhir */}
            <section id="detail-laporan">
              <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 mb-3 uppercase tracking-wider flex items-center gap-2">
                <Download className="w-4 h-4 text-emerald-500" /> Laporan Akhir
              </h2>
              <div className="space-y-3">
                {mhsLaporans.map(lap => (
                  <div key={lap.id} className="bg-emerald-50/50 dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-emerald-100 dark:border-slate-700">
                    <div className="flex justify-between items-start mb-3">
                      <span className={`text-[10px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider
                        ${lap.status === 'Disetujui' ? 'bg-emerald-100 text-emerald-700' :
                          lap.status.includes('Revisi') ? 'bg-rose-100 text-rose-700' :
                          'bg-amber-100 text-amber-700'}`}>
                        {lap.status}
                      </span>
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{formatDateIndoShort(lap.tanggal)}</span>
                    </div>
                    <div className="flex items-center gap-3 bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-xl border border-emerald-50 dark:border-slate-700 mb-3">
                      <FileText className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-500 shrink-0" />
                      {lap.fileLink ? (
                        <a href={lap.fileLink} target="_blank" rel="noreferrer" className="text-sm font-bold text-indigo-700 dark:text-indigo-400 truncate hover:underline">{lap.fileName}</a>
                      ) : (
                        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate">{lap.fileName}</p>
                      )}
                    </div>

                    {lap.status === myPendingStatus ? (
                      <div className="flex gap-2 sm:gap-3 mt-4">
                        <button
                          onClick={() => requestApproveLaporan(lap.id, lap.fileName)}
                          disabled={actionLoadingId === lap.id}
                          className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-70 shadow-sm shadow-emerald-500/20"
                        >
                          {actionLoadingId === lap.id ? <ButtonSpinner className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />} Setujui Laporan
                        </button>
                        <button onClick={() => setRevisiModal({ isOpen: true, itemId: lap.id, type: 'laporan', text: '' })} className="flex-1 bg-white dark:bg-slate-700 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold active:scale-95 transition-transform flex items-center justify-center gap-1.5">
                          <AlertCircle className="w-4 h-4" /> Minta Revisi
                        </button>
                      </div>
                    ) : lap.status === otherPendingStatus ? (
                      <p className="mt-3 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/40 px-3 py-2 rounded-xl">
                        {otherStageNote}
                      </p>
                    ) : null}
                  </div>
                ))}
                {mhsLaporans.length === 0 && <p className="text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 p-6 rounded-2xl border border-slate-100 dark:border-slate-700 text-center">Mahasiswa belum mengunggah Laporan Akhir.</p>}
              </div>
            </section>

            {/* Section Riwayat Logbook */}
            <section id="detail-logbook">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-indigo-500" /> Riwayat Logbook
                  </h2>
                  {mhsLogs.length > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {detailPendingLogCount} perlu review Anda · {detailApprovedLogCount} disetujui{detailRevisiLogCount > 0 ? ` · ${detailRevisiLogCount} revisi` : ''}
                    </p>
                  )}
                </div>
                {mhsLogs.length > 0 && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailLogFilter('all')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${detailLogFilter === 'all' ? 'bg-slate-900 dark:bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}`}
                    >
                      Semua ({mhsLogs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailLogFilter('pending')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${detailLogFilter === 'pending' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}`}
                    >
                      Perlu Review Anda ({detailPendingLogCount})
                    </button>
                  </div>
                )}
              </div>
              <div className="space-y-4">
                {visibleMhsLogs.map(log => (
                  <div key={log.id} className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 hover:border-indigo-100 transition-colors">
                    <div className="flex justify-between items-start mb-3">
                      <span className={`text-[10px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider ${getStatusBadgeClass(log.status)}`}>
                        {log.status}
                      </span>
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{formatDateIndoShort(log.tanggal)} • <span className="text-slate-700 dark:text-slate-200">{log.durasi} Jam</span></span>
                    </div>
                    
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-1.5 break-words">{log.kegiatan.join(', ')}</p>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 mb-3 leading-relaxed break-words whitespace-pre-wrap bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-50 dark:border-slate-700">{log.deskripsi}</p>

                    {log.foto && log.foto.length > 0 && (
                      <div className="flex gap-2 mb-4 overflow-x-auto pb-2 custom-scrollbar">
                        {log.foto.map((img, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setLightbox({ images: log.foto.map(getSafeImageUrl), index: i })}
                            className="shrink-0 focus:outline-none"
                          >
                            <img loading="lazy" src={getSafeImageUrl(img)} alt={`Doc ${i}`} className="h-16 w-16 sm:h-20 sm:w-20 object-cover rounded-xl border border-slate-200 dark:border-slate-700 hover:opacity-90 transition-opacity" />
                          </button>
                        ))}
                      </div>
                    )}
                    
                    {mkEditByLogId[log.id] ? (
                      renderDplMkEditor(log, detailData.mataKuliah, {
                        allowSaveOnly: log.status === 'Disetujui',
                        hasApprovedLaporan: mhsLaporans.some((l) => l.status === 'Disetujui'),
                      })
                    ) : (
                      <div className="bg-indigo-50/50 dark:bg-indigo-900/20 px-3 py-2.5 rounded-xl text-[11px] font-medium text-indigo-800 dark:text-indigo-200 border border-indigo-50 dark:border-indigo-800/40 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
                          <span className="truncate">{getLogMkNames(log, detailData.mataKuliah) || 'Belum dipetakan'}</span>
                        </div>
                        {isDplReviewer && (log.status === myPendingStatus || log.status === 'Disetujui') && (detailData.mataKuliah || []).length > 0 && (
                          <button
                            type="button"
                            onClick={() => startMkEdit(log)}
                            className="shrink-0 text-[10px] font-bold text-indigo-600 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 px-2 py-1 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-900/40 flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" /> Ubah MK
                          </button>
                        )}
                      </div>
                    )}

                    {log.status === myPendingStatus ? (() => {
                      const editDraft = mkEditByLogId[log.id];
                      const editMismatch = editDraft && editDraft.reduce((s, m) => s + (Number(m.jam) || 0), 0) !== Number(log.durasi);
                      return (
                      <div className="flex gap-2 sm:gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-700">
                        <button
                          onClick={() => handleApprove(log.id, 'logbook', log.durasi)}
                          disabled={actionLoadingId === log.id || editMismatch}
                          className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 active:scale-95 shadow-sm shadow-emerald-500/20"
                        >
                          {actionLoadingId === log.id ? <ButtonSpinner className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                          {editDraft ? 'Setujui & Simpan MK' : 'Setujui'}
                        </button>
                        <button onClick={() => setRevisiModal({ isOpen: true, itemId: log.id, type: 'logbook', text: '' })} className="flex-1 bg-white dark:bg-slate-700 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-600 dark:text-rose-300 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold transition-colors active:scale-95 flex items-center justify-center gap-1.5">
                          <AlertCircle className="w-4 h-4" /> Minta Revisi
                        </button>
                      </div>
                      );
                    })() : log.status === otherPendingStatus ? (
                      <p className="mt-3 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/40 px-3 py-2 rounded-xl">
                        {otherStageNote}
                      </p>
                    ) : log.status === 'Draf' && (
                      <p className="mt-3 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900/60 px-3 py-2 rounded-xl">
                        Masih berupa draf — belum dikirim mahasiswa untuk direview.
                      </p>
                    )}
                  </div>
                ))}
                {visibleMhsLogs.length === 0 && (
                  <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">
                    {detailLogFilter === 'pending' ? 'Tidak ada logbook yang menunggu persetujuan Anda.' : 'Belum ada riwayat aktivitas.'}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* Modal Revisi dalam View Detail */}
        {revisiModal.isOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex flex-col justify-end sm:justify-center sm:items-center sm:p-6 transition-all duration-300">
            <div className="bg-white dark:bg-slate-800 rounded-t-[2rem] sm:rounded-[2rem] p-6 w-full sm:max-w-md flex flex-col shadow-2xl animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-8 duration-300 relative border border-slate-100 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-2 flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-rose-500" /> Catatan Revisi {revisiModal.type === 'logbook' ? 'Logbook' : 'Laporan'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-3">Beritahu mahasiswa apa yang perlu diperbaiki.</p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {REVISI_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    disabled={isSubmittingRevisi}
                    onClick={() => setRevisiModal(prev => ({
                      ...prev,
                      text: prev.text.trim()
                        ? (prev.text.includes(tpl) ? prev.text : `${prev.text.trim()}\n${tpl}`)
                        : tpl,
                    }))}
                    className="text-left text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    + {tpl}
                  </button>
                ))}
              </div>
              <textarea
                autoFocus
                disabled={isSubmittingRevisi}
                className="w-full p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl h-32 resize-none text-sm focus:ring-2 focus:ring-indigo-500 outline-none mb-5 font-medium text-slate-700 dark:text-slate-200 disabled:opacity-60"
                placeholder="Contoh: Tolong lengkapi dengan format yang benar..."
                value={revisiModal.text}
                onChange={(e) => setRevisiModal({ ...revisiModal, text: e.target.value })}
              />
              <div className="flex gap-3">
                <button onClick={() => setRevisiModal({ isOpen: false, itemId: null, type: '', text: '' })} disabled={isSubmittingRevisi} className="px-6 py-3.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 font-bold rounded-xl text-sm transition-colors disabled:opacity-50 active:scale-95">Batal</button>
                <button onClick={handleSubmitRevisi} disabled={isSubmittingRevisi} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm flex justify-center items-center gap-2 shadow-lg shadow-indigo-600/30 transition-all active:scale-95 disabled:opacity-70">
                  {isSubmittingRevisi ? <ButtonSpinner className="w-4 h-4" /> : <Send className="w-4 h-4" />} Kirim
                </button>
              </div>
            </div>
          </div>
        )}
        {renderApproveConfirmModal()}
      </div>
    );
  }

  // ==========================================
  // VIEW 2: MAIN DASHBOARD (Antrean & Mahasiswa)
  // ==========================================
  const isAllSelected = (pendingLogs.length > 0 || pendingLaporan.length > 0) && (selectedLogs.length === pendingLogs.length && selectedLaporans.length === pendingLaporan.length);
  const totalSelectedCount = selectedLogs.length + selectedLaporans.length;

  return (
    <div ref={reviewerRootRef} className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans pb-28">
      <PhotoLightbox
        images={lightbox.images}
        index={lightbox.index}
        onClose={() => setLightbox({ images: [], index: -1 })}
        onChangeIndex={(idx) => setLightbox(prev => ({ ...prev, index: idx }))}
      />
      
      {/* Header Banner - Konsisten dengan Mahasiswa & Admin, tetap kompak di laptop */}
      <div className="bg-gradient-to-b from-slate-900 via-indigo-950 to-indigo-900 text-white rounded-b-[2.5rem] pt-5 sm:pt-6 pb-6 sm:pb-7 shadow-xl relative overflow-hidden w-full">
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
        
        <div className="gsap-rev-header w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <img src="/untad.png" alt="Logo UNTAD" className="h-9 sm:h-11 w-auto object-contain shrink-0" />
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="text-lg sm:text-2xl font-black tracking-widest text-white">SIDAMPAK</span>
                <span className="text-[10px] sm:text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 sm:px-2.5 py-0.5 rounded-full whitespace-nowrap">Portal Reviewer</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!isStandaloneApp && (
                <button
                  type="button"
                  onClick={handleTriggerInstall}
                  title="Instal / Buat Pintasan di HP atau Laptop"
                  className="h-9 sm:h-10 px-2.5 sm:px-3.5 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-100 rounded-full flex items-center justify-center gap-1.5 transition-colors active:scale-95 text-[11px] sm:text-xs font-bold"
                >
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{deferredInstallPrompt ? 'Instal Aplikasi' : 'Buat Pintasan'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  api.clearReviewerCache(reviewerToken);
                  loadQueue();
                }}
                disabled={isLoadingQueue}
                title="Muat ulang antrean terbaru"
                className="w-9 h-9 sm:w-10 sm:h-10 bg-white/10 hover:bg-white/20 text-white rounded-full flex items-center justify-center transition-colors active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 sm:w-5 sm:h-5 ${isLoadingQueue ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                title={themeMode === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
                className="w-9 h-9 sm:w-10 sm:h-10 bg-white/10 hover:bg-white/20 text-white rounded-full flex items-center justify-center transition-colors active:scale-95"
              >
                {themeMode === 'dark' ? <Sun className="w-4 h-4 sm:w-5 sm:h-5" /> : <Moon className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>
              <button
                onClick={() => setShowHelpModal(true)}
                title="Status Logbook & Laporan"
                className="w-9 h-9 sm:w-10 sm:h-10 bg-white/10 hover:bg-white/20 text-white rounded-full flex items-center justify-center transition-colors active:scale-95"
              >
                <HelpCircle className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>

          {reviewerInfo?.nama && (
            <div className="mt-3 pt-3 border-t border-white/10">
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Halo, {reviewerInfo.role === 'dpl' ? 'Bapak/Ibu Dosen' : 'Bapak/Ibu'}{' '}
                <span className="font-bold text-white break-words">{reviewerInfo.nama}</span>
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Layout 2 Kolom di Laptop (Sidebar Kiri + Konten Kanan Scroll Normal) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-6">
        <div className="lg:grid lg:grid-cols-12 lg:gap-6 items-start">
          {/* KOLOM KIRI: Ringkasan + Tabs (Sticky di laptop, tanpa double scrollbar) */}
          <aside className="lg:col-span-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto space-y-3 mb-4 lg:mb-0">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="gsap-rev-stat bg-white dark:bg-slate-800 rounded-2xl p-3 sm:p-4 border border-slate-100 dark:border-slate-700 shadow-sm flex flex-col items-center justify-center text-center">
                <p className="text-xl sm:text-2xl font-black text-slate-800 dark:text-white">{mhsList.length}</p>
                <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mt-0.5">Mahasiswa</p>
                <p className="text-[9px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">Bimbingan</p>
              </div>
              <div className="gsap-rev-stat bg-indigo-50 dark:bg-indigo-950/60 rounded-2xl p-3 sm:p-4 border border-indigo-100 dark:border-indigo-800/60 shadow-sm flex flex-col items-center justify-center text-center relative">
                {pendingLogs.length > 0 && <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-rose-500 rounded-full animate-ping"></span>}
                {pendingLogs.length > 0 && <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-rose-500 rounded-full border-2 border-white dark:border-slate-900"></span>}
                <p className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-300">{pendingLogs.length}</p>
                <p className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300 uppercase tracking-wider mt-0.5">Logbook</p>
                <p className="text-[9px] font-medium text-indigo-500/80 dark:text-indigo-300/70 mt-0.5">Perlu Review</p>
              </div>
              <div className="gsap-rev-stat bg-emerald-50 dark:bg-emerald-950/50 rounded-2xl p-3 sm:p-4 border border-emerald-100 dark:border-emerald-800/60 shadow-sm flex flex-col items-center justify-center text-center relative">
                {pendingLaporan.length > 0 && <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-amber-500 rounded-full animate-ping"></span>}
                {pendingLaporan.length > 0 && <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-amber-500 rounded-full border-2 border-white dark:border-slate-900"></span>}
                <p className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-300">{pendingLaporan.length}</p>
                <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-300 uppercase tracking-wider mt-0.5">Laporan</p>
                <p className="text-[9px] font-medium text-emerald-600/80 dark:text-emerald-300/70 mt-0.5">Perlu Review</p>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm p-1 flex lg:flex-col gap-1 border border-slate-100 dark:border-slate-700">
              <button
                onClick={() => setActiveTab('antrean')}
                className={`flex-1 py-3 px-4 text-xs sm:text-sm font-bold rounded-xl transition-all flex items-center justify-center lg:justify-between ${activeTab === 'antrean' ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-md' : 'text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
              >
                <span>Antrean Review</span>
                {(pendingLogs.length + pendingLaporan.length) > 0 && (
                  <span className={`hidden lg:inline-flex text-[10px] font-black px-2 py-0.5 rounded-full ${activeTab === 'antrean' ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'}`}>
                    {pendingLogs.length + pendingLaporan.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab('mahasiswa')}
                className={`flex-1 py-3 px-4 text-xs sm:text-sm font-bold rounded-xl transition-all relative flex items-center justify-center lg:justify-between gap-2 ${activeTab === 'mahasiswa' ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-md' : 'text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
              >
                <span>Mahasiswa</span>
                {atRiskCount > 0 && (
                  <span className={`text-[9px] sm:text-[10px] font-black w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-full flex items-center justify-center px-1.5 ${activeTab === 'mahasiswa' ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-600'}`}>
                    {atRiskCount}
                  </span>
                )}
              </button>
            </div>

            {!hideShortcutBanner && (
              <div className="bg-indigo-50/90 dark:bg-slate-800/90 border border-indigo-100 dark:border-slate-700 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 leading-tight">
                      Tautan Berlaku 1 Semester
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup info pintasan"
                    onClick={() => {
                      setHideShortcutBanner(true);
                      try { localStorage.setItem('sidampak_hide_rev_shortcut_card', '1'); } catch {}
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Tautan ini dipakai terus selama <b>1 semester</b> untuk meninjau semua mahasiswa bimbingan Anda tanpa perlu minta link baru lagi.
                </p>
                <div className="flex gap-2">
                  {!isStandaloneApp && (
                    <button
                      type="button"
                      onClick={handleTriggerInstall}
                      className="flex-1 py-2 px-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                      {deferredInstallPrompt ? 'Instal Aplikasi' : 'Buat Pintasan'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyReviewerLink}
                    className="flex-1 py-2 px-2.5 bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-600 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    Salin Tautan
                  </button>
                </div>

                {/* Panel Status & Aktivasi Web Push Notification */}
                <div className="pt-2 border-t border-indigo-100 dark:border-slate-700 space-y-2">
                  {pushStatus === 'subscribed' ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                        <Bell className="w-3.5 h-3.5 shrink-0" /> Notifikasi Aktif
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleTestPush}
                          disabled={isTestingPush}
                          className="px-2.5 py-1 bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 text-emerald-800 dark:text-emerald-200 rounded-lg text-[10px] font-bold transition-colors disabled:opacity-60"
                        >
                          {isTestingPush ? 'Mengirim...' : 'Tes'}
                        </button>
                        <button
                          type="button"
                          onClick={handleDisablePush}
                          disabled={isTogglingPush}
                          title="Matikan notifikasi di perangkat ini"
                          className="p-1 text-slate-400 hover:text-rose-500 rounded-lg transition-colors"
                        >
                          <BellOff className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : pushStatus === 'ios-needs-pwa' ? (
                    <button
                      type="button"
                      onClick={() => setShowShortcutModal(true)}
                      className="w-full py-2 px-3 bg-amber-100/80 dark:bg-amber-900/30 text-amber-900 dark:text-amber-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 text-left"
                    >
                      <Bell className="w-3.5 h-3.5 shrink-0" />
                      <span>iPhone: Buat Pintasan dulu untuk Notifikasi</span>
                    </button>
                  ) : pushStatus !== 'unsupported' && pushStatus !== 'checking' && (
                    <button
                      type="button"
                      onClick={handleEnablePush}
                      disabled={isTogglingPush}
                      className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                    >
                      {isTogglingPush ? <ButtonSpinner className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5 shrink-0" />}
                      {pushStatus === 'denied'
                        ? 'Notifikasi Diblokir (Cek Pengaturan)'
                        : pushStatus === 'in-app-browser'
                          ? 'Buka di Chrome/Safari untuk Notifikasi'
                          : 'Aktifkan Notifikasi HP / Laptop'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {timelineItems.length > 0 && (
              <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-3.5 shadow-sm">
                <button
                  type="button"
                  onClick={() => setIsTimelineExpanded(v => !v)}
                  className="w-full flex items-center justify-between gap-2 text-left"
                >
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-indigo-500 shrink-0" />
                    Timeline Kegiatan ({timelineItems.length})
                  </span>
                  {isTimelineExpanded
                    ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                    : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                </button>

                {isTimelineExpanded && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700">
                    <div className="relative pl-5 space-y-2.5 before:content-[''] before:absolute before:left-[6px] before:top-1.5 before:bottom-1.5 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                      {visibleTimeline.map((item) => {
                        const dateLabel = item.tanggalMulai && item.tanggalSelesai && item.tanggalSelesai !== item.tanggalMulai
                          ? `${formatDateIndoShort(item.tanggalMulai)} – ${formatDateIndoShort(item.tanggalSelesai)}`
                          : (item.tanggalMulai ? formatDateIndoShort(item.tanggalMulai) : 'Pengumuman Umum');
                        return (
                          <div key={item.id} className={`relative rounded-xl p-2.5 border ${item.isPast ? 'bg-slate-50/70 dark:bg-slate-900/50 border-slate-100 dark:border-slate-700/60 opacity-60' : item.isActive ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/50' : 'bg-slate-50 dark:bg-slate-900 border-slate-100 dark:border-slate-700'}`}>
                            <span className={`absolute -left-[19px] top-3.5 w-2.5 h-2.5 rounded-full border-2 ${item.isPast ? 'bg-emerald-500 border-emerald-500' : item.isActive ? 'bg-indigo-600 border-indigo-200' : 'bg-white dark:bg-slate-800 border-slate-400'}`} />
                            <div className="flex flex-wrap items-center gap-1 mb-0.5">
                              <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">{dateLabel}</span>
                              {item.isActive && (
                                <span className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                                  Berlangsung
                                </span>
                              )}
                              {item.kategori === 'penting' && !item.isPast && (
                                <span className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300">
                                  Penting
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug">{item.judul}</p>
                            {item.deskripsi && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{item.deskripsi}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {timelineItems.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllTimeline(v => !v)}
                        className="mt-2.5 w-full py-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 rounded-xl transition-colors"
                      >
                        {showAllTimeline ? 'Ringkas' : `Lihat Semua (${timelineItems.length})`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>

          {/* KOLOM KANAN: Daftar Antrean / Mahasiswa dengan Normal Scroll */}
          <main className="lg:col-span-8 min-w-0">
          
          {/* TAB: ANTREAN */}
          {activeTab === 'antrean' && (
            (pendingLogs.length === 0 && pendingLaporan.length === 0) ? (
              <div className="bg-white dark:bg-slate-800 p-8 sm:p-10 rounded-[2rem] text-center border border-slate-100 dark:border-slate-700 shadow-sm mt-2 lg:mt-0 w-full">
                <div className="w-20 h-20 sm:w-24 sm:h-24 bg-emerald-50 dark:bg-emerald-900/20 rounded-full flex items-center justify-center mx-auto mb-5">
                  <CheckCircle className="w-10 h-10 sm:w-12 sm:h-12 text-emerald-500" />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">Tidak Ada Antrean Perlu Review</h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  Belum ada logbook atau laporan berstatus{' '}
                  <b className="text-slate-700 dark:text-slate-200">
                    {reviewerInfo?.role === 'dpl' ? 'Menunggu Persetujuan DPL' : 'Menunggu Persetujuan Mentor'}
                  </b>{' '}
                  saat ini. Data yang masih Draf, sudah Disetujui, Revisi, atau menunggu tahap{' '}
                  {reviewerInfo?.role === 'dpl' ? 'Mentor' : 'DPL'} dapat dilihat di tab <b className="text-slate-700 dark:text-slate-200">Mahasiswa</b>.
                </p>
                {mhsList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('mahasiswa')}
                    className="mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-sm transition-colors"
                  >
                    Lihat Daftar Mahasiswa ({mhsList.length}) <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-800/40 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] sm:text-xs font-medium text-indigo-800 dark:text-indigo-200">
                    {reviewerInfo?.role === 'dpl'
                      ? 'Menyetujui akan mengesahkan logbook/laporan sebagai Disetujui.'
                      : 'Menyetujui akan meneruskan logbook/laporan ke DPL. Meminta revisi akan mengembalikannya ke mahasiswa.'}
                  </p>
                  {filteredPendingLaporan.length > 0 && filteredPendingLogs.length > 0 && (
                    <div className="flex gap-1.5 shrink-0">
                      <button type="button" onClick={() => document.getElementById('queue-laporan')?.scrollIntoView({ behavior: 'smooth' })} className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {filteredPendingLaporan.length} Laporan
                      </button>
                      <button type="button" onClick={() => document.getElementById('queue-logbook')?.scrollIntoView({ behavior: 'smooth' })} className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                        {filteredPendingLogs.length} Logbook
                      </button>
                    </div>
                  )}
                </div>

                <div className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm sticky top-2 z-20">
                  <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Cari nama, NIM, kegiatan..."
                        value={queueSearchTerm}
                        onChange={(e) => setQueueSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                      {queueSearchTerm && (
                        <button onClick={() => setQueueSearchTerm('')} aria-label="Hapus pencarian" className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQueueSort(prev => prev === 'newest' ? 'oldest' : 'newest')}
                        className="text-xs font-bold text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 px-3 py-2.5 sm:py-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" />
                        {queueSort === 'newest' ? 'Terbaru' : 'Terlama'}
                      </button>
                      <button
                        type="button"
                        onClick={handleSelectAll}
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 px-3.5 py-2.5 sm:py-2 rounded-xl hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors active:scale-95 flex items-center justify-center"
                      >
                        {(selectedLogs.length === filteredPendingLogs.length && selectedLaporans.length === filteredPendingLaporan.length && (filteredPendingLogs.length > 0 || filteredPendingLaporan.length > 0)) ? 'Batal Pilih' : 'Pilih Semua'}
                      </button>
                    </div>
                  </div>
                </div>

                {filteredPendingLaporan.length > 0 && (
                  <div id="queue-laporan" className="mb-8">
                    <h3 className="text-[10px] sm:text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mb-4 flex items-center gap-2"><Download className="w-4 h-4" /> Antrean Laporan Akhir</h3>
                    <div className="space-y-4">
                      {filteredPendingLaporan.map(lap => {
                        const mhs = lap.mahasiswa || mhsList.find(m => m.id === lap.nim) || {};
                        const isSelected = selectedLaporans.includes(lap.id);
                        return (
                          <div key={lap.id} className={`gsap-rev-card bg-emerald-50/40 dark:bg-slate-800 p-4 sm:p-6 rounded-3xl shadow-sm border transition-colors ${isSelected ? 'border-emerald-400 bg-emerald-100/40 dark:bg-emerald-900/20' : 'border-emerald-100/60 dark:border-slate-700'}`}>
                            <div className="flex justify-between items-start mb-4 border-b border-emerald-100/50 dark:border-slate-700 pb-4">
                              <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0 pr-3">
                                <button
                                  type="button"
                                  aria-label={`Pilih laporan ${mhs.nama || ''}`}
                                  className="w-7 h-7 sm:w-8 sm:h-8 border-2 rounded-lg flex items-center justify-center cursor-pointer transition-colors shrink-0 bg-white dark:bg-slate-900"
                                  onClick={(e) => { e.stopPropagation(); toggleLaporanSelection(lap.id); }}
                                  style={{ borderColor: isSelected ? '#10B981' : '#CBD5E1', backgroundColor: isSelected ? '#10B981' : undefined }}
                                >
                                  {isSelected && <CheckCircle className="w-4 h-4 text-white" />}
                                </button>
                                <div className="w-10 h-10 sm:w-12 sm:h-12 bg-emerald-100 dark:bg-emerald-900/40 rounded-full flex items-center justify-center font-bold text-emerald-700 dark:text-emerald-300 text-lg shrink-0">
                                  {mhs.nama?.charAt(0) || '?'}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base truncate">{mhs.nama}</h3>
                                  <p className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">{mhs.nim}</p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100">{formatDateIndoShort(lap.tanggal)}</p>
                                <span className="text-[9px] sm:text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-md mt-1.5 inline-block uppercase tracking-wide">Menunggu Review</span>
                              </div>
                            </div>

                            <div className="mb-5 bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-emerald-50 dark:border-slate-700 flex items-center gap-3 sm:gap-4 shadow-sm">
                              <FileText className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-500 shrink-0" />
                              {lap.fileLink ? (
                                <a href={lap.fileLink} target="_blank" rel="noreferrer" className="text-sm sm:text-base font-bold text-indigo-700 dark:text-indigo-400 truncate hover:underline">{lap.fileName}</a>
                              ) : (
                                <p className="text-sm sm:text-base font-bold text-slate-700 dark:text-slate-200 truncate">{lap.fileName}</p>
                              )}
                            </div>

                            <div className="flex gap-2 sm:gap-4 mt-2">
                              <button
                                onClick={() => requestApproveLaporan(lap.id, lap.fileName)}
                                disabled={actionLoadingId === lap.id || isBulkApproving}
                                className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-3 sm:py-3.5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold shadow-lg shadow-emerald-500/20 transition-all active:scale-95 flex justify-center items-center gap-2 disabled:opacity-70"
                              >
                                {actionLoadingId === lap.id ? <ButtonSpinner className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />} Setujui Laporan
                              </button>
                              <button onClick={() => setRevisiModal({ isOpen: true, itemId: lap.id, type: 'laporan', text: '' })} className="flex-1 bg-white dark:bg-slate-700 hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 py-3 sm:py-3.5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-all active:scale-95 flex justify-center items-center gap-2">
                                <AlertCircle className="w-4 h-4" /> Minta Revisi
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {filteredPendingLogs.length > 0 && (
                  <div id="queue-logbook">
                    <h3 className="text-[10px] sm:text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-widest mb-4 flex items-center gap-2"><BookOpen className="w-4 h-4" /> Antrean Logbook Harian</h3>
                    <div className="space-y-4 sm:space-y-6">
                      {filteredPendingLogs.map(log => {
                        const mhs = log.mahasiswa || {};
                        const isSelected = selectedLogs.includes(log.id);
                        return (
                          <div key={log.id} className={`gsap-rev-card bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-3xl shadow-sm border transition-colors ${isSelected ? 'border-emerald-400 bg-emerald-50/40 dark:bg-emerald-900/20' : 'border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600'}`}>
                            <div className="flex justify-between items-start mb-4 border-b border-slate-100 dark:border-slate-700 pb-4">
                              <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0 pr-3">
                                <button
                                  type="button"
                                  aria-label={`Pilih logbook ${mhs.nama || ''}`}
                                  className="w-7 h-7 sm:w-8 sm:h-8 border-2 rounded-lg flex items-center justify-center cursor-pointer transition-colors shrink-0 bg-white dark:bg-slate-900"
                                  onClick={(e) => { e.stopPropagation(); toggleLogSelection(log.id); }}
                                  style={{ borderColor: isSelected ? '#10B981' : '#CBD5E1', backgroundColor: isSelected ? '#10B981' : undefined }}
                                >
                                  {isSelected && <CheckCircle className="w-4 h-4 text-white" />}
                                </button>
                                <div className="w-10 h-10 sm:w-12 sm:h-12 bg-indigo-50 dark:bg-indigo-900/40 rounded-full flex items-center justify-center font-bold text-indigo-600 dark:text-indigo-300 text-lg shrink-0">
                                  {mhs.nama?.charAt(0) || '?'}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base truncate">{mhs.nama}</h3>
                                  <p className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">{mhs.nim}</p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100">{formatDateIndoShort(log.tanggal)}</p>
                                <p className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">{log.durasi} Jam</p>
                              </div>
                            </div>

                            <div className="mb-5 pl-0 sm:pl-11">
                              <p className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 mb-2 break-words">{log.kegiatan.join(', ')}</p>
                              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-100/80 dark:border-slate-700 leading-relaxed mb-4 break-words whitespace-pre-wrap">
                                {log.deskripsi}
                              </p>

                              {log.foto && log.foto.length > 0 && (
                                <div className="flex gap-2 sm:gap-3 overflow-x-auto pb-2 custom-scrollbar">
                                  {log.foto.map((img, i) => (
                                    <button
                                      key={i}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setLightbox({ images: log.foto.map(getSafeImageUrl), index: i });
                                      }}
                                      className="shrink-0 focus:outline-none"
                                    >
                                      <img loading="lazy" src={getSafeImageUrl(img)} alt={`Doc ${i}`} className="h-16 w-16 sm:h-24 sm:w-24 object-cover rounded-xl border border-slate-200 dark:border-slate-700 hover:opacity-90 transition-opacity" />
                                    </button>
                                  ))}
                                </div>
                              )}

                              {mkEditByLogId[log.id] ? (
                                renderDplMkEditor(log, log.mataKuliah)
                              ) : ((log.pemetaanMk && log.pemetaanMk.length > 0) || (reviewerInfo?.role === 'dpl' && (log.mataKuliah || []).length > 0)) && (
                                <div className="mt-4 bg-indigo-50/50 dark:bg-indigo-900/20 px-3.5 py-3 rounded-2xl border border-indigo-50 dark:border-indigo-800/40">
                                  <div className="flex items-center justify-between gap-2 mb-2">
                                    <p className="text-[9px] sm:text-[10px] font-bold text-indigo-600 dark:text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                                      <BookOpen className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" /> Mata Kuliah Rekognisi
                                    </p>
                                    {reviewerInfo?.role === 'dpl' && (log.mataKuliah || []).length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => startMkEdit(log)}
                                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 px-2.5 py-1 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-900/40 flex items-center gap-1"
                                      >
                                        <Pencil className="w-3 h-3" /> Ubah MK
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {(log.pemetaanMk || []).map((pem, i) => (
                                      <span key={i} className="text-[10px] sm:text-[11px] font-semibold text-indigo-800 dark:text-indigo-200 bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-800/40 px-2.5 py-1.5 rounded-lg break-words shadow-sm">
                                        {pem.nama} <span className="text-indigo-400 font-bold ml-1">· {pem.jam} jam</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>

                            {(() => {
                              const editDraft = mkEditByLogId[log.id];
                              const editMismatch = editDraft && editDraft.reduce((s, m) => s + (Number(m.jam) || 0), 0) !== Number(log.durasi);
                              return (
                            <div className="flex gap-2 sm:gap-4 pt-4 border-t border-slate-50 dark:border-slate-700 pl-0 sm:pl-11">
                              <button
                                onClick={() => handleApprove(log.id, 'logbook', log.durasi)}
                                disabled={actionLoadingId === log.id || isBulkApproving || editMismatch}
                                className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-3 sm:py-3.5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold shadow-lg shadow-emerald-500/20 transition-all active:scale-95 flex justify-center items-center gap-2 disabled:opacity-60"
                              >
                                {actionLoadingId === log.id ? <ButtonSpinner className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                                {editDraft ? 'Setujui & Simpan MK' : 'Setujui'}
                              </button>
                              <button onClick={() => setRevisiModal({ isOpen: true, itemId: log.id, type: 'logbook', text: '' })} className="flex-1 bg-rose-50 dark:bg-rose-900/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300 py-3 sm:py-3.5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-all active:scale-95 flex justify-center items-center gap-2">
                                <AlertCircle className="w-4 h-4" /> Minta Revisi
                              </button>
                            </div>
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          )}

          {/* TAB: MAHASISWA */}
          {activeTab === 'mahasiswa' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 space-y-3 sm:space-y-4">
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Cari nama, NIM, prodi..."
                    value={mhsSearchTerm}
                    onChange={(e) => setMhsSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-9 py-3 sm:py-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
                  />
                  {mhsSearchTerm && (
                    <button onClick={() => setMhsSearchTerm('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 bg-slate-200 rounded-full">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex gap-2 sm:gap-3 flex-col sm:flex-row">
                  <button
                    onClick={() => setOnlyAtRisk(prev => !prev)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs sm:text-sm font-bold transition-all border
                      ${onlyAtRisk ? 'bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-500/20' : 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-900/30'}`}
                  >
                    <AlertCircle className="w-4 h-4" /> Perlu Perhatian {atRiskCount > 0 ? `(${atRiskCount})` : ''}
                  </button>
                  <button
                    onClick={handleExportExcel}
                    disabled={isExporting}
                    className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs sm:text-sm font-bold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors disabled:opacity-60 border border-emerald-100 dark:border-emerald-800/50"
                  >
                    {isExporting ? <ButtonSpinner className="w-4 h-4" /> : <Download className="w-4 h-4" />} Export Excel
                  </button>
                </div>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {filteredMhsList.map(mhs => {
                  const totalPending = mhs._pendingLogCount + mhs._pendingLaporanCount;
                  const adaProgres = typeof mhs.progressPercentage === 'number';
                  const waHref = waLink(mhs.wa, buildReminderMessage(mhs, reviewerInfo));

                  return (
                    <div key={mhs.id} className={`gsap-rev-mhs-card bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl sm:rounded-3xl shadow-sm border transition-all group ${mhs._isAtRisk ? 'border-rose-200 dark:border-rose-800/60 shadow-rose-100/40' : 'border-slate-100 dark:border-slate-700 hover:border-indigo-200'}`}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedMhsId(mhs.id)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedMhsId(mhs.id); } }}
                        className="flex items-center gap-4 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-xl"
                      >
                        <div className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center font-bold text-lg shrink-0 transition-colors ${mhs._isAtRisk ? 'bg-rose-50 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300' : 'bg-slate-100 dark:bg-slate-700 group-hover:bg-indigo-100 text-slate-500 dark:text-slate-300 group-hover:text-indigo-600'}`}>
                          {mhs.nama.charAt(0)}
                        </div>
                        <div className="flex-1 min-w-0 pr-2">
                          <div className="flex items-center gap-2 flex-wrap mb-0.5">
                            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base truncate max-w-full">{mhs.nama}</h3>
                            {mhs._isAtRisk && (
                              <span className="shrink-0 flex items-center gap-1 bg-rose-100 text-rose-700 text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wide">
                                <AlertCircle className="w-2.5 h-2.5" /> Perhatian
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider truncate">{mhs.nim} • {mhs.prodi}</p>
                          {mhs.mitra && (
                            <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0" /> {mhs.mitra}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:text-indigo-500 transition-colors" />
                          {totalPending > 0 && <span className="bg-amber-100 text-amber-700 text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md">{totalPending} Antrean</span>}
                        </div>
                      </div>

                      {adaProgres && (
                        <div className="mt-4 pt-4 border-t border-slate-50 dark:border-slate-700">
                          <div className="flex justify-between items-baseline mb-1.5">
                            <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wide">Progres Jam Logbook</span>
                            <span className={`text-[10px] sm:text-[11px] font-black ${mhs._isAtRisk ? 'text-rose-600' : 'text-indigo-600 dark:text-indigo-400'}`}>{mhs.progressPercentage}%</span>
                          </div>
                          <div className="w-full h-1.5 sm:h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-1000 ${mhs._isAtRisk ? 'bg-rose-500' : mhs.progressPercentage >= 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                              style={{ width: `${Math.min(100, mhs.progressPercentage)}%` }}
                            />
                          </div>
                          {(typeof mhs.currentHours === 'number' && typeof mhs.targetHours === 'number') && (
                            <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 mt-1.5">{mhs.currentHours} / {mhs.targetHours} Jam</p>
                          )}
                        </div>
                      )}

                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className={`mt-4 flex items-center justify-center gap-2 w-full py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold transition-all active:scale-95
                            ${mhs._isAtRisk ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-md shadow-rose-500/20' : 'bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'}`}
                        >
                          <FaWhatsapp className="w-4 h-4" />
                          {mhs._isAtRisk ? 'Ingatkan via WhatsApp' : 'Hubungi Mahasiswa'}
                        </a>
                      )}
                    </div>
                  );
                })}

                {filteredMhsList.length === 0 && (
                  <div className="text-center p-8 sm:p-12 bg-white dark:bg-slate-800 rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-700">
                    <FileWarning className="w-8 h-8 sm:w-10 sm:h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Tidak ada mahasiswa yang cocok dengan pencarian atau filter.</p>
                  </div>
                )}
              </div>
            </div>
          )}
          </main>
        </div>
      </div>

      {/* Floating Action Button (Bulk Approve) */}
      {totalSelectedCount > 0 && activeTab === 'antrean' && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 w-11/12 max-w-lg bg-slate-900 text-white p-4 rounded-2xl shadow-2xl z-[90] flex justify-between items-center animate-in slide-in-from-bottom-10 border border-slate-700">
          <div className="flex flex-col">
            <span className="text-sm font-bold flex items-center gap-2">
              <span className="w-5 h-5 bg-indigo-500 text-white rounded-full flex items-center justify-center text-[10px]">{totalSelectedCount}</span>
              Item Terpilih
            </span>
            <button onClick={() => { setSelectedLogs([]); setSelectedLaporans([]); }} className="text-[10px] text-slate-400 text-left hover:text-white transition-colors mt-1">
              Batalkan Pilihan
            </button>
          </div>
          <button
            onClick={handleBulkApprove}
            disabled={isBulkApproving}
            className="bg-emerald-500 hover:bg-emerald-600 text-white px-5 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-transform active:scale-95 disabled:opacity-70 shadow-lg shadow-emerald-500/20"
          >
            {isBulkApproving ? <ButtonSpinner className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />} Setujui Terpilih
          </button>
        </div>
      )}

      {/* Modal Revisi (Dashboard View) */}
      {revisiModal.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex flex-col justify-end sm:justify-center sm:items-center sm:p-6 transition-all duration-300">
          <div className="bg-white dark:bg-slate-800 rounded-t-[2rem] sm:rounded-[2rem] p-6 w-full sm:max-w-md flex flex-col shadow-2xl animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-8 duration-300 relative border border-slate-100 dark:border-slate-700">
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-2 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-500" /> Catatan Revisi {revisiModal.type === 'logbook' ? 'Logbook' : 'Laporan'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-3">Beritahu mahasiswa apa yang perlu diperbaiki.</p>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {REVISI_TEMPLATES.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  disabled={isSubmittingRevisi}
                  onClick={() => setRevisiModal(prev => ({
                    ...prev,
                    text: prev.text.trim()
                      ? (prev.text.includes(tpl) ? prev.text : `${prev.text.trim()}\n${tpl}`)
                      : tpl,
                  }))}
                  className="text-left text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-slate-700 dark:text-slate-200 transition-colors"
                >
                  + {tpl}
                </button>
              ))}
            </div>
            <textarea
              autoFocus
              disabled={isSubmittingRevisi}
              className="w-full p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl h-32 resize-none text-sm focus:ring-2 focus:ring-indigo-500 outline-none mb-5 font-medium text-slate-700 dark:text-slate-200 disabled:opacity-60"
              placeholder="Contoh: Tolong lengkapi deskripsi dengan hasil dari rapat..."
              value={revisiModal.text}
              onChange={(e) => setRevisiModal({ ...revisiModal, text: e.target.value })}
            />
            <div className="flex gap-3">
              <button onClick={() => setRevisiModal({ isOpen: false, itemId: null, type: '', text: '' })} disabled={isSubmittingRevisi} className="px-6 py-3.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 font-bold rounded-xl text-sm transition-colors disabled:opacity-50 active:scale-95">Batal</button>
              <button onClick={handleSubmitRevisi} disabled={isSubmittingRevisi} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm flex justify-center items-center gap-2 shadow-lg shadow-indigo-600/30 transition-all active:scale-95 disabled:opacity-70">
                {isSubmittingRevisi ? <ButtonSpinner className="w-4 h-4" /> : <Send className="w-4 h-4" />} Kirim Revisi
              </button>
            </div>
          </div>
        </div>
      )}

      {showHelpModal && <StatusHelpModal onClose={() => setShowHelpModal(false)} panduanContent={panduanContent} />}
      {showShortcutModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[120] flex items-end sm:items-center justify-center sm:p-6">
          <div className="bg-white dark:bg-slate-800 rounded-t-[2rem] sm:rounded-[2rem] p-6 w-full sm:max-w-md shadow-2xl border border-slate-100 dark:border-slate-700 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-indigo-600 dark:text-indigo-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-slate-100">Simpan & Instal Pintasan</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Agar mudah dibuka kapan saja selama 1 semester</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutModal(false)}
                className="p-1.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-xl text-slate-500 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 rounded-2xl p-3.5 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
              <b>Penting:</b> Tautan ini berlaku selama <b>1 semester penuh</b> dan otomatis menampilkan semua mahasiswa bimbingan Anda. Anda tidak perlu menunggu kiriman tautan baru lagi.
            </div>

            {deferredInstallPrompt && (
              <button
                type="button"
                onClick={handleTriggerInstall}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
              >
                <Smartphone className="w-4 h-4" /> Instal Aplikasi Sekarang
              </button>
            )}

            <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700">
                <p className="font-bold text-slate-800 dark:text-slate-100 mb-1">1. Jika Pakai HP Android (Chrome)</p>
                <p>Ketuk ikon <b>titik tiga (⋮)</b> di kanan atas browser, lalu pilih <b>Tambahkan ke layar utama</b> atau <b>Instal aplikasi</b>.</p>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700">
                <p className="font-bold text-slate-800 dark:text-slate-100 mb-1">2. Jika Pakai iPhone / iPad (Safari)</p>
                <p>Ketuk ikon <b>Bagikan (kotak dengan panah ke atas)</b> di bawah layar, lalu pilih <b>Tambah ke Layar Utama (Add to Home Screen)</b>.</p>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700">
                <p className="font-bold text-slate-800 dark:text-slate-100 mb-1">3. Jika Pakai Laptop / Komputer</p>
                <p>Tekan tombol <b>Ctrl + D</b> (atau <b>Cmd + D</b> di Mac) untuk menyimpan ke Bookmark, atau klik ikon <b>Instal</b> di ujung kanan kolom alamat browser.</p>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyReviewerLink}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5"
              >
                <Copy className="w-4 h-4" /> Salin Tautan
              </button>
              <button
                type="button"
                onClick={() => setShowShortcutModal(false)}
                className="flex-1 py-3 bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold rounded-xl text-xs sm:text-sm"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
      {renderApproveConfirmModal()}
    </div>
  );
};

export default ReviewerView;