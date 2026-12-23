"use client";

import React from "react";
import { XCircle, AlertTriangle, Info } from "lucide-react";
import { getStatCardHue } from "@/components/ui/statCardTheme";

export const HISTO_TYPE_STYLE: Record<string, string> = {
  REMBOURSEMENT_CREDIT: "bg-emerald-100 text-emerald-700",
  VERSEMENT_PACK:       "bg-sky-100 text-sky-700",
  VENTE_DIRECTE:        "bg-indigo-100 text-indigo-700",
  OPERATION_CAISSE:     "bg-violet-100 text-violet-700",
};

export function alertIcon(type: "danger" | "warning" | "info") {
  if (type === "danger")  return <XCircle      className="w-4 h-4 text-red-500 shrink-0"    />;
  if (type === "warning") return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />;
  return                         <Info          className="w-4 h-4 text-blue-500 shrink-0"  />;
}

export function alertBg(type: "danger" | "warning" | "info") {
  if (type === "danger")  return "bg-red-50 border-red-200";
  if (type === "warning") return "bg-amber-50 border-amber-200";
  return "bg-blue-50 border-blue-200";
}

export const PACK_TYPE_INFO: Record<string, { label: string; cls: string }> = {
  ALIMENTAIRE:     { label: "Alimentaire",     cls: "bg-emerald-100 text-emerald-700" },
  REVENDEUR:       { label: "Revendeur",        cls: "bg-sky-100 text-sky-700"         },
  FAMILIAL:        { label: "Familial",         cls: "bg-violet-100 text-violet-700"   },
  URGENCE:         { label: "Urgence",          cls: "bg-red-100 text-red-700"         },
  EPARGNE_PRODUIT: { label: "Épargne-Produit",  cls: "bg-amber-100 text-amber-700"     },
  FIDELITE:        { label: "Fidélité",         cls: "bg-pink-100 text-pink-700"       },
};

export function packTypeBadge(type: string) {
  const d = PACK_TYPE_INFO[type] ?? { label: type, cls: "bg-slate-100 text-slate-700" };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${d.cls}`}>{d.label}</span>;
}

export function versementTypeLabel(type: string) {
  const m: Record<string, string> = {
    COTISATION_INITIALE:  "Acompte",
    VERSEMENT_PERIODIQUE: "Versement",
    REMBOURSEMENT:        "Remboursement",
    BONUS:                "Bonus",
    AJUSTEMENT:           "Ajustement",
    VENTE_DIRECTE:        "Vente directe",
  };
  return m[type] ?? type;
}

export function modePaiementLabel(mode: string | null) {
  const m: Record<string, string> = { ESPECES: "Espèces", VIREMENT: "Virement", CHEQUE: "Chèque" };
  return mode ? (m[mode] ?? mode) : "—";
}

export function categorieLabel(cat: string | null) {
  const m: Record<string, string> = { SALAIRE: "Salaire", AVANCE: "Avance", FOURNISSEUR: "Fournisseur", CARBURANT: "Carburant", AUTRE: "Autre" };
  return cat ? (m[cat] ?? cat) : "—";
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

export function KpiCard({ label, value, sub, icon: Icon, color, bg }: {
  label: string; value: string; sub?: string;
  icon: React.ElementType; color: string; bg: string;
}) {
  const h = getStatCardHue(color, bg);
  return (
    <div className={`group relative overflow-hidden ${h.solid} rounded-2xl p-5 shadow-sm border transition-all duration-300 hover:shadow-[0_14px_32px_-10px_rgba(15,23,42,0.18)] hover:-translate-y-1 animate-[fadeInUp_0.5s_ease-out_both]`}>
      <div className="flex items-start justify-between mb-3">
        <div className={`bg-white/20 text-white [&_svg]:text-white p-2.5 rounded-xl group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300`}>
          <Icon className="text-white w-5 h-5" />
        </div>
      </div>
      <p className={`text-xs font-semibold mb-1 text-white/85`}>{label}</p>
      <p className={`text-2xl font-bold leading-tight tabular-nums transition-transform duration-300 group-hover:scale-105 origin-left text-white`}>{value}</p>
      {sub && <p className="text-xs text-white/70 mt-1">{sub}</p>}
    </div>
  );
}
