import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X, ExternalLink } from 'lucide-react';

/**
 * Modal Lightbox untuk melihat foto bukti logbook langsung di aplikasi
 * dengan navigasi Prev/Next dan shortcut keyboard (Esc, ArrowLeft, ArrowRight).
 */
export function PhotoLightbox({ images, index, onClose, onChangeIndex }) {
  const isOpen = Array.isArray(images) && images.length > 0 && index >= 0 && index < images.length;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && index > 0) onChangeIndex(index - 1);
      else if (e.key === 'ArrowRight' && index < images.length - 1) onChangeIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, index, images, onClose, onChangeIndex]);

  if (!isOpen) return null;
  const currentUrl = images[index];

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div className="w-full max-w-4xl flex items-center justify-between mb-3 text-white" onClick={(e) => e.stopPropagation()}>
        <span className="text-xs font-bold bg-white/10 px-3 py-1.5 rounded-full">
          Foto {index + 1} / {images.length}
        </span>
        <div className="flex items-center gap-2">
          <a
            href={currentUrl}
            target="_blank"
            rel="noreferrer"
            className="p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-colors text-white"
            title="Buka di tab baru"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-colors text-white"
            aria-label="Tutup preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="relative flex items-center justify-center w-full max-w-4xl max-h-[80vh]" onClick={(e) => e.stopPropagation()}>
        {images.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((index - 1 + images.length) % images.length)}
            className="absolute left-2 z-10 p-2.5 bg-slate-900/70 hover:bg-slate-900 text-white rounded-full transition-colors"
            aria-label="Foto sebelumnya"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={currentUrl}
          alt={`Preview ${index + 1}`}
          className="max-h-[80vh] max-w-full object-contain rounded-2xl shadow-2xl bg-slate-900"
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((index + 1) % images.length)}
            className="absolute right-2 z-10 p-2.5 bg-slate-900/70 hover:bg-slate-900 text-white rounded-full transition-colors"
            aria-label="Foto berikutnya"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}
