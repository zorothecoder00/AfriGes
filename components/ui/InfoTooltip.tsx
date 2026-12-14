"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";

const MARGE = 8;    // écart minimal avec les bords de l'écran
const ECART = 8;    // écart entre l'icône et la bulle
const LARGEUR = 208; // w-52

/**
 * Petite icône ⓘ avec bulle explicative au survol / focus / toucher — pour clarifier un indicateur.
 *
 * La bulle est rendue dans un portail en position fixe : elle n'est plus rognée par une carte
 * en `overflow-hidden`, est recalée horizontalement pour rester dans l'écran, et passe sous
 * l'icône quand la place manque au-dessus.
 */
export default function InfoTooltip({ text }: { text: string }) {
  const iconRef = useRef<HTMLSpanElement>(null);
  const bulleRef = useRef<HTMLSpanElement>(null);
  const [ouvert, setOuvert] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; flecheX: number; dessous: boolean } | null>(null);

  const placer = useCallback(() => {
    const icon = iconRef.current;
    const bulle = bulleRef.current;
    if (!icon || !bulle) return;
    const r = icon.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const largeur = Math.min(LARGEUR, vw - 2 * MARGE);
    const hauteur = bulle.offsetHeight;
    const centre = r.left + r.width / 2;
    const left = Math.max(MARGE, Math.min(centre - largeur / 2, vw - largeur - MARGE));
    const dessous = r.top - ECART - hauteur < MARGE;
    const top = dessous ? r.bottom + ECART : r.top - ECART - hauteur;
    // La flèche reste pointée sur l'icône même quand la bulle est décalée.
    const flecheX = Math.max(10, Math.min(centre - left, largeur - 10));
    setPos({ left, top, flecheX, dessous });
  }, []);

  // Position calculée au montage de la bulle (sa hauteur réelle est alors connue).
  const refBulle = useCallback((el: HTMLSpanElement | null) => {
    bulleRef.current = el;
    if (el) placer();
  }, [placer]);

  const ouvrir = () => setOuvert(true);
  const fermer = useCallback(() => { setOuvert(false); setPos(null); }, []);

  useEffect(() => {
    if (!ouvert) return;
    const horsIcone = (e: PointerEvent) => {
      if (!iconRef.current?.contains(e.target as Node)) fermer();
    };
    window.addEventListener("scroll", fermer, true);
    window.addEventListener("resize", fermer);
    document.addEventListener("pointerdown", horsIcone);
    return () => {
      window.removeEventListener("scroll", fermer, true);
      window.removeEventListener("resize", fermer);
      document.removeEventListener("pointerdown", horsIcone);
    };
  }, [ouvert, fermer]);

  return (
    <span
      ref={iconRef}
      className="relative inline-flex align-middle ml-1"
      onMouseEnter={ouvrir}
      onMouseLeave={fermer}
      onFocus={ouvrir}
      onBlur={fermer}
      // Toucher (mobile) : ouvre ; fermeture en touchant ailleurs ou en défilant
      onClick={(e) => { e.stopPropagation(); ouvrir(); }}
    >
      <Info size={12} className="text-slate-300 hover:text-slate-500 cursor-help transition-colors" tabIndex={0} aria-label={text} />
      {ouvert && typeof document !== "undefined" && createPortal(
        <span
          ref={refBulle}
          role="tooltip"
          style={{
            position: "fixed",
            left: pos?.left ?? 0,
            top: pos?.top ?? 0,
            width: `min(${LARGEUR}px, calc(100vw - ${2 * MARGE}px))`,
            visibility: pos ? "visible" : "hidden",
          }}
          className="pointer-events-none z-[300] rounded-lg bg-slate-800 text-white text-[11px] leading-snug px-2.5 py-1.5 text-left font-normal normal-case tracking-normal shadow-lg"
        >
          {text}
          <span
            style={{ left: pos?.flecheX ?? 0 }}
            className={`absolute -translate-x-1/2 border-4 border-transparent ${
              pos?.dessous ? "bottom-full -mb-px border-b-slate-800" : "top-full -mt-px border-t-slate-800"
            }`}
          />
        </span>,
        document.body,
      )}
    </span>
  );
}
