"use client";

import { ArrowLeftRight, Send, AlertTriangle, Printer } from "lucide-react";
import { formatCurrency, formatDateTime } from "@/lib/format";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Transferts ». */
export default function OngletTransferts({
  transfertsRes, handleTransferer, trfOrigine, setTrfOrigine, trfDestination, setTrfDestination,
  trfMontant, setTrfMontant, trfMotif, setTrfMotif, creantTrf, sessionActive, transferts,
  handlePrintBonTransfert,
}: Caissier) {
  return (
    <div className="space-y-6">
      {/* Bandeau */}
      <div className="bg-sky-600 text-white rounded-2xl p-5 shadow-lg">
        <p className="text-sky-100 text-xs mb-1">Total transféré aujourd&apos;hui</p>
        <p className="text-3xl font-bold">{formatCurrency(transfertsRes?.totalJour ?? 0)}</p>
      </div>

      {/* Formulaire */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
        <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-5">
          <ArrowLeftRight size={20} className="text-sky-600" />
          Nouveau transfert
        </h3>
        <form onSubmit={handleTransferer} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Origine</label>
            <input
              type="text"
              value={trfOrigine}
              onChange={(e) => setTrfOrigine(e.target.value)}
              required
              placeholder="Ex : Caisse principale"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Destination</label>
            <input
              type="text"
              value={trfDestination}
              onChange={(e) => setTrfDestination(e.target.value)}
              required
              placeholder="Ex : Compte bancaire BNI"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Montant (FCFA)</label>
            <input
              type="number"
              min="1"
              step="1"
              value={trfMontant}
              onChange={(e) => setTrfMontant(e.target.value)}
              required
              placeholder="Ex : 20000"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Motif (optionnel)</label>
            <div className="flex gap-3">
              <input
                type="text"
                value={trfMotif}
                onChange={(e) => setTrfMotif(e.target.value)}
                placeholder="Ex : Versement banque"
                className="flex-1 px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50 text-sm"
              />
              <button
                type="submit"
                disabled={creantTrf || !sessionActive}
                className="px-5 py-3 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-semibold text-sm transition-colors flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
              >
                {creantTrf ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Send size={16} />}
                Envoyer
              </button>
            </div>
          </div>
        </form>
        {!sessionActive && (
          <p className="mt-3 text-xs text-amber-600 flex items-center gap-1">
            <AlertTriangle size={13} />Ouvrez d&apos;abord une session de caisse
          </p>
        )}
      </div>

      {/* Tableau */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="font-bold text-slate-800">Transferts du jour</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {["Référence", "Origine → Destination", "Montant", "Motif", "Heure", ""].map((h) => (
                  <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transferts.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono text-xs text-slate-500">{t.reference}</td>
                  <td className="px-5 py-3">
                    <p className="text-sm font-semibold text-slate-800">{t.origine}</p>
                    <p className="text-xs text-slate-400">→ {t.destination}</p>
                  </td>
                  <td className="px-5 py-3 font-bold text-sky-600">{formatCurrency(t.montant)}</td>
                  <td className="px-5 py-3 text-slate-500 text-xs">{t.motif ?? "—"}</td>
                  <td className="px-5 py-3 text-slate-400 text-xs">{formatDateTime(t.createdAt)}</td>
                  <td className="px-5 py-3">
                    <button
                      onClick={() => handlePrintBonTransfert(t)}
                      className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
                      title="Imprimer le bon"
                    >
                      <Printer size={15} />
                    </button>
                  </td>
                </tr>
              ))}
              {transferts.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400 text-sm">
                    Aucun transfert effectué aujourd&apos;hui
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
