"use client";

import { AlertTriangle, ArrowDownCircle, Plus, Printer, FileText, Receipt } from "lucide-react";
import BeneficiairePicker from "@/components/BeneficiairePicker";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { categorieLabel } from "../affichage";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Décaissements ». */
export default function OngletDecaissements({
  operationsRes, setDecCategorie, decCategorie, handleDecaisser, decBeneficiaire,
  setDecBeneficiaire, decMontant, setDecMontant, decMotif, setDecMotif, creantOp, sessionActive,
  operations, setFicheOp, handleVoirRecuOp,
}: Caissier) {
  return (
    <div className="space-y-6">
      {/* Bandeau */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-red-600 text-white rounded-2xl p-5 shadow-lg">
          <p className="text-red-100 text-xs mb-1">Total décaissé aujourd&apos;hui</p>
          <p className="text-3xl font-bold">{formatCurrency(operationsRes?.totalsJour?.decaissements ?? 0)}</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-center gap-3">
          <AlertTriangle className="text-amber-500 w-5 h-5 shrink-0" />
          <p className="text-amber-800 text-sm font-medium">
            Tout décaissement notifie automatiquement l&apos;administrateur.
          </p>
        </div>
      </div>

      {/* Formulaire */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
        <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-5">
          <ArrowDownCircle size={20} className="text-red-500" />
          Nouveau décaissement
        </h3>
        {/* Toggle catégorie */}
        <div className="flex flex-wrap gap-2 mb-5">
          {(["SALAIRE", "AVANCE", "FOURNISSEUR", "CARBURANT", "AUTRE"] as const).map((c) => (
            <button
              key={c}
              onClick={() => setDecCategorie(c)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
                decCategorie === c
                  ? "bg-red-600 text-white border-red-600"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {categorieLabel(c)}
            </button>
          ))}
        </div>
        <form onSubmit={handleDecaisser} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {["SALAIRE", "AVANCE", "CARBURANT"].includes(decCategorie) && (
            <div className="sm:col-span-3">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Membre bénéficiaire <span className="text-slate-400 font-normal">(facultatif — repris automatiquement sur la fiche de décaissement)</span>
              </label>
              <BeneficiairePicker value={decBeneficiaire} onChange={setDecBeneficiaire} />
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Montant (FCFA)</label>
            <input
              type="number"
              min="1"
              step="1"
              value={decMontant}
              onChange={(e) => setDecMontant(e.target.value)}
              required
              placeholder="Ex : 5000"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500 bg-slate-50 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Motif</label>
            <div className="flex gap-3">
              <input
                type="text"
                value={decMotif}
                onChange={(e) => setDecMotif(e.target.value)}
                required
                placeholder="Ex : Salaire gardien"
                className="flex-1 px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500 bg-slate-50 text-sm"
              />
              <button
                type="submit"
                disabled={creantOp || !sessionActive}
                className="px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-semibold text-sm transition-colors flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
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

      {/* Tableau par catégorie */}
      {(["SALAIRE", "AVANCE", "FOURNISSEUR", "CARBURANT", "AUTRE"] as const).map((cat) => {
        const catOps = operations.filter(o => o.type === "DECAISSEMENT" && o.categorie === cat);
        if (catOps.length === 0) return null;
        const total = catOps.reduce((s, o) => s + o.montant, 0);
        return (
          <div key={cat} className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">{categorieLabel(cat)}</h3>
              <span className="font-bold text-red-600">{formatCurrency(total)}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {["Référence", "Montant", "Motif", "Heure", "Fiche de décaissement", ""].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {catOps.map((op) => (
                    <tr key={op.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">{op.reference}</td>
                      <td className="px-5 py-3 font-bold text-red-600">{formatCurrency(op.montant)}</td>
                      <td className="px-5 py-3 text-slate-600">
                        {op.motif}
                        {op.beneficiaire && <span className="block text-xs text-emerald-700">→ {op.beneficiaire.prenom} {op.beneficiaire.nom}</span>}
                      </td>
                      <td className="px-5 py-3 text-slate-400 text-xs">{formatDateTime(op.createdAt)}</td>
                      <td className="px-5 py-3">
                        {op.ficheDecaissement ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs text-emerald-700">{op.ficheDecaissement.reference}</span>
                            <a href={`/api/decaissements/${op.ficheDecaissement.id}/pdf`} target="_blank" rel="noreferrer"
                              className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg" title="Ouvrir la fiche en PDF / Imprimer"><Printer size={13} /></a>
                          </div>
                        ) : (
                          <button onClick={() => setFicheOp(op)}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg text-xs font-medium transition-colors">
                            <FileText size={12} /> Créer la fiche
                          </button>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <button
                          onClick={() => handleVoirRecuOp(op.id)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-600 rounded-lg text-xs font-medium transition-colors"
                        >
                          <Receipt size={12} />
                          Reçu
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {operations.filter(o => o.type === "DECAISSEMENT").length === 0 && (
        <div className="bg-white rounded-2xl p-12 text-center shadow-sm border border-slate-200/60">
          <ArrowDownCircle className="w-12 h-12 text-slate-200 mx-auto mb-3" />
          <p className="text-slate-400">Aucun décaissement enregistré aujourd&apos;hui</p>
        </div>
      )}
    </div>
  );
}
