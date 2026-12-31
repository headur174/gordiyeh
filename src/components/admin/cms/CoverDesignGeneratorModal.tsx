import React from 'react';
import { X, Layers } from 'lucide-react';
import type { UnifiedDocument } from '../../../types/cms';
import type { CanonicalProduct } from '../../../types';
import { CoverDesignStudio } from './CoverDesignStudio';
import { useModalAccessibility } from '../../../hooks/useModalAccessibility';

interface CoverDesignGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: UnifiedDocument[];
  products?: CanonicalProduct[];
  initialDocumentId?: string;
  onDocumentUpdated?: (updated: UnifiedDocument) => void;
  onProductUpdated?: (updated: CanonicalProduct) => void;
  onBatchComplete?: () => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const CoverDesignGeneratorModal: React.FC<CoverDesignGeneratorModalProps> = ({
  isOpen,
  onClose,
  documents,
  products = [],
  initialDocumentId,
  onDocumentUpdated,
  onProductUpdated,
  onBatchComplete,
  onNotify,
}) => {
  const coverDesignDialogRef = useModalAccessibility<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 font-sans"
    >
      <div ref={coverDesignDialogRef} role="dialog" aria-modal="true" aria-labelledby="cover-design-modal-title" className="w-full max-w-6xl max-h-[92vh] bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-right">
        <div className="px-5 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 id="cover-design-modal-title" className="text-sm sm:text-base font-bold text-[var(--text-main)]">
                استودیوی طراحی کاور گُردیه و پردازش گروهی
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                اعمال حاشیه امضای گُردیه، واترمارک و تایپوگرافی استاندارد روی کاور مقالات، تصاویر داخل متن و محصولات
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col">
          <CoverDesignStudio
            documents={documents}
            products={products}
            initialDocumentId={initialDocumentId}
            onDocumentUpdated={onDocumentUpdated}
            onProductUpdated={onProductUpdated}
            onBatchComplete={onBatchComplete}
            onNotify={onNotify}
          />
        </div>
      </div>
    </div>
  );
};
