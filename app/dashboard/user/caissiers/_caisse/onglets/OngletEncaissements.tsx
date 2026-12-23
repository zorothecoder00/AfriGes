"use client";

import { ArrowUpCircle, Banknote, Building2, CreditCard, Plus, AlertTriangle } from "lucide-react";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { modePaiementLabel } from "../affichage";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Encaissements ». */
export default function OngletEncaissements({
  operationsRes, operations, sessionActive, setOpMode, opMode, handleEncaisser, opMontant,
  setOpMontant, opMotif, setOpMotif, creantOp,
}: Caissier) {
  return (
    <div className="space-y-6">
      {/* Bandeau total jour */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-emerald-600 text-white rounded-2xl p-5 shadow-lg">
          <p className="text-emerald-100 text-xs mb-1">Total encaissé aujourd&apos;hui</p>
          <p className="text-3xl font-bold">{formatCurrency(operationsRes?.totalsJour?.encaissements ?? 0)}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
          <p className="text-xs text-slate-500 mb-1">Nombre d&apos;opérations</p>
          <p className="text-2xl font-bold text-slate-800">{operations.filter(o => o.type === "ENCAISSEMENT").length}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
          <p className="text-xs text-slate-500 mb-1">Session</p>
          <p className={`text-sm font-semibold ${sessionActive ? "text-emerald-600" : "text-red-500"}`}>
            {sessionActive ? `${sessionActive.statut}` : "Aucune session"}
          </p>
        </div>
      </div>

      {/* Formulaire */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
        <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-5">
          <ArrowUpCircle size={20} className="text-emerald-600" />
          Nouvel encaissement
        </h3>
        {/* Toggle mode */}
        <div className="flex gap-2 mb-5">
          {(["ESPECES", "VIREMENT", "CHEQUE"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setOpMode(m)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
                opMode === m
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {m === "ESPECES" && <Banknote size={15} />}
              {m === "VIREMENT" && <Building2 size={15} />}
              {m === "CHEQUE" && <CreditCard size={15} />}
              {modePaiementLabel(m)}
            </button>
          ))}
        </div>
        <form onSubmit={handleEncaisser} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Montant (FCFA)</label>
            <input
              type="number"
              min="1"
              step="1"
              value={opMontant}
              onChange={(e) => setOpMontant(e.target.value)}
              required
              placeholder="Ex : 10000"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Motif</label>
            <div className="flex gap-3">
              <input
                type="text"
                value={opMotif}
                onChange={(e) => setOpMotif(e.target.value)}
                required
                placeholder="Ex : Paiement client Dupont"
                className="flex-1 px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
              />
              <button
                type="submit"
                disabled={creantOp || !sessionActive}
                className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-sm transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {creantOp ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Plus size={16} />}
                Enregistrer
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
          <h3 className="font-bold text-slate-800">Encaissements du jour</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {["Référence", "Mode", "Montant", "Motif", "Opérateur", "Heure"].map((h) => (
                  <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {operations.filter(o => o.type === "ENCAISSEMENT").map((op) => (
                <tr key={op.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono text-xs text-slate-500">{op.reference}</td>
                  <td className="px-5 py-3">
                    <span className="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full text-xs font-semibold">{modePaiementLabel(op.mode)}</span>
                  </td>
                  <td className="px-5 py-3 font-bold text-emerald-600">{formatCurrency(op.montant)}</td>
                  <td className="px-5 py-3 text-slate-600">{op.motif}</td>
                  <td className="px-5 py-3 text-slate-500 text-xs">{op.operateurNom}</td>
                  <td className="px-5 py-3 text-slate-400 text-xs">{formatDateTime(op.createdAt)}</td>
                </tr>
              ))}
              {operations.filter(o => o.type === "ENCAISSEMENT").length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400 text-sm">
                    Aucun encaissement enregistré aujourd&apos;hui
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
