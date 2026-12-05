import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  /** Set to false for questions that need a real answer, so a stray tap outside doesn't dismiss them. */
  closeOnBackdrop?: boolean;
}

export default function Modal({ isOpen, onClose, children, title, closeOnBackdrop = true }: ModalProps) {
  // Escape closes it, like every other dialog people know
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="modal-backdrop" onClick={closeOnBackdrop ? onClose : undefined} />

      {/* Modal content */}
      <div
        className="modal-content animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? 'modal-title' : undefined}
      >
        {title && (
          <div className="flex items-center justify-between mb-4 gap-3">
            <h2 id="modal-title" className="text-xl font-semibold text-gray-900">{title}</h2>
            <button
              onClick={onClose}
              className="w-12 h-12 flex items-center justify-center rounded-lg text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors shrink-0"
              aria-label="Close"
            >
              <X size={24} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
        {children}
      </div>
    </>
  );
}
