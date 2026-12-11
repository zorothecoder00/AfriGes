"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import Portal from "./Portal";

type Size = "sm" | "md" | "lg";

const SIZE_CLASSES: Record<Size, string> = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
};

export default function Modal({
  open,
  onClose,
  title,
  size = "md",
  /** Personnalisable pour empiler une modale (ex: confirmation) au-dessus d'une autre déjà ouverte. */
  zIndex = 100,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  size?: Size;
  zIndex?: number;
  children: ReactNode;
}) {
  // Échap ferme la modale
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <Portal>
    <div
      className="modal-overlay bg-slate-900/40 backdrop-blur-sm"
      style={{ zIndex }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${SIZE_CLASSES[size]} modal-panel flex flex-col rounded-2xl bg-white shadow-xl border border-slate-200
          dark:bg-slate-800 dark:border-slate-700
          animate-[popIn_0.18s_ease-out]`}
      >
        {title && (
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700 shrink-0">
            <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              aria-label="Fermer"
            >
              <X size={20} />
            </button>
          </div>
        )}
        <div className="px-6 py-5 overflow-y-auto min-h-0">{children}</div>
      </div>
    </div>
    </Portal>
  );
}
