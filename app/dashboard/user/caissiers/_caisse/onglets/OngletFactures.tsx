"use client";

import { FileText, RefreshCw, Eye, ChevronLeft, ChevronRight } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Factures ». */
export default function OngletFactures({
  facturesRes, refetchFactures, setFactureCreditId, setFactureVenteId, setFacturesPage,
  facturesPage,
}: Caissier) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <FileText size={20} className="text-sky-600" />
            Factures
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-500">{facturesRes?.meta.total ?? 0} facture(s)</span>
            <button
              onClick={refetchFactures}
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
        {(facturesRes?.data ?? []).length === 0 ? (
          <div className="text-center py-12 text-slate-400">
            <FileText className="w-12 h-12 mx-auto mb-3 text-slate-200" />
            <p className="text-sm">Aucune facture enregistrée</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {["Numéro", "Client", "Type", "Montant TTC", "Payé", "Statut", "Date", ""].map((h) => (
                    <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {facturesRes!.data.map((f) => {
                  const typeColors: Record<string, string> = {
                    COMPTANT: "bg-emerald-100 text-emerald-700",
                    CREDIT:   "bg-sky-100 text-sky-700",
                    PRO_FORMA:"bg-violet-100 text-violet-700",
                  };
                  const statutColors: Record<string, string> = {
                    EMISE:    "bg-blue-100 text-blue-700",
                    PAYEE:    "bg-emerald-100 text-emerald-700",
                    ANNULEE:  "bg-red-100 text-red-700",
                    EN_ATTENTE: "bg-amber-100 text-amber-700",
                  };
                  return (
                    <tr key={f.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-600 font-semibold">{f.numero}</td>
                      <td className="px-5 py-3.5 text-slate-800 font-medium max-w-[140px] truncate">{f.clientNom}</td>
                      <td className="px-5 py-3.5">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${typeColors[f.type] ?? "bg-slate-100 text-slate-600"}`}>
                          {f.type === "PRO_FORMA" ? "Pro-forma" : f.type === "COMPTANT" ? "Comptant" : "Crédit"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-bold text-slate-800">{formatCurrency(f.montantTTC)}</td>
                      <td className="px-5 py-3.5 text-slate-600">{formatCurrency(f.montantPaye)}</td>
                      <td className="px-5 py-3.5">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statutColors[f.statut] ?? "bg-slate-100 text-slate-600"}`}>
                          {f.statut}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">{formatDate(f.dateEmission)}</td>
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => {
                            if (f.creditClientId) setFactureCreditId(f.creditClientId);
                            else if (f.venteDirecteId) setFactureVenteId(f.venteDirecteId);
                          }}
                          disabled={!f.creditClientId && !f.venteDirecteId}
                          className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors disabled:opacity-30"
                          title="Voir la facture"
                        >
                          <Eye size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {facturesRes && facturesRes.meta.totalPages > 1 && (
          <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
            <p className="text-sm text-slate-400">Page {facturesRes.meta.page} / {facturesRes.meta.totalPages}</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setFacturesPage((p) => Math.max(1, p - 1))} disabled={facturesPage <= 1} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                <ChevronLeft size={14} />
              </button>
              <span className="px-3 py-1 bg-slate-800 text-white rounded-lg text-sm">{facturesPage}</span>
              <button onClick={() => setFacturesPage((p) => Math.min(facturesRes.meta.totalPages, p + 1))} disabled={facturesPage >= facturesRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
