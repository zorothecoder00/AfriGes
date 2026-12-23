"use client";

import React from "react";
import {
  CreditCard, Banknote, FolderTree, Search, RefreshCw, Clock, Pencil, Loader2, FileText,
  Receipt, Ban, ChevronLeft, ChevronRight,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/format";
import { groupByMonth } from "@/lib/groupByMonth";
import { MonthGroupHeaderRow } from "@/components/MonthGroupHeaderRow";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Crédits clients ». */
export default function OngletCredits({
  vcSearch, setVcSearch, setVcPage, creditsRes, refetchCredits, credMonths, setRembCreditId,
  setRembCredit, setRembMontant, setRembNotes, setRembDate, setRembJour, setRembAgent,
  openPaiements, openCreditEdit, creditEditLoadingId, openBordereau, bordereauLoadingId,
  setFactureCreditId, canAnnulerCredit, handleAnnulerCreditCaissier, annulationCreditId, vcPage,
}: Caissier) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <CreditCard size={20} className="text-indigo-600" />
            Crédits clients — recouvrement
          </h3>
          <div className="flex items-center gap-2">
            <a href="/dashboard/user/caissiers/saisie-rapide"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700">
              <Banknote size={14} /> Saisie rapide
            </a>
            <a href="/dashboard/user/caissiers/archivage"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50">
              <FolderTree size={14} /> Archivage
            </a>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={vcSearch}
                onChange={(e) => { setVcSearch(e.target.value); setVcPage(1); }}
                placeholder="Référence, client…"
                className="pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 w-44"
              />
            </div>
            <span className="text-sm text-slate-500">{creditsRes?.meta.total ?? 0} crédit(s)</span>
            <button onClick={refetchCredits} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {(creditsRes?.data ?? []).length === 0 ? (
          <div className="text-center py-10 text-slate-400">
            <CreditCard className="w-10 h-10 mx-auto mb-2 text-slate-200" />
            <p className="text-sm">Aucun crédit actif pour ce PDV</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {["Référence", "Client", "Total", "Solde restant", "Prochaine échéance", "Statut", ""].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupByMonth(creditsRes!.data, (c) => c.dateDebut, (c) => c.montantTotal).map((grp) => (
                  <React.Fragment key={grp.key}>
                    <MonthGroupHeaderRow
                      label={grp.label}
                      total={creditsRes!.meta.parMois?.[grp.key]?.total ?? grp.total}
                      count={creditsRes!.meta.parMois?.[grp.key]?.count ?? grp.count}
                      shown={grp.count}
                      colSpan={7}
                      open={credMonths.isOpen(grp.key)} onToggle={() => credMonths.toggle(grp.key)}
                    />
                    {credMonths.isOpen(grp.key) && grp.items.map((c) => {
                  const enRetard = c.statut === "EN_RETARD";
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 font-semibold">{c.reference}</td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800 font-medium">{c.client.prenom} {c.client.nom}</p>
                        <p className="text-xs text-slate-400">{c.client.telephone}</p>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">{formatCurrency(c.montantTotal)}</td>
                      <td className="px-4 py-3">
                        <span className={`font-bold ${enRetard ? "text-red-600" : "text-amber-600"}`}>
                          {formatCurrency(c.soldeRestant)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {c.prochaineEcheance ? (
                          <>
                            <span className={enRetard ? "text-red-500 font-medium" : ""}>{formatDate(c.prochaineEcheance.dateEcheance)}</span>
                            <span className="ml-1 text-slate-400">· {formatCurrency(c.prochaineEcheance.restant)}</span>
                          </>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${enRetard ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
                          {enRetard ? "En retard" : "Actif"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => { setRembCreditId(c.id); setRembCredit({ reference: c.reference, clientNom: `${c.client.prenom} ${c.client.nom}`, montantTotal: c.montantTotal, montantRembourse: c.montantRembourse, soldeRestant: c.soldeRestant, montantJournalier: c.montantJournalier, dateDebut: c.dateDebut }); setRembMontant(""); setRembNotes(""); setRembDate(new Date().toISOString().slice(0, 10)); setRembJour(""); setRembAgent(""); }}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold hover:bg-emerald-100 transition-colors"
                          >
                            <Banknote size={12} /> Rembourser
                          </button>
                          <button
                            onClick={() => openPaiements(c)}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-100 transition-colors"
                            title="Voir / corriger les paiements"
                          >
                            <Clock size={12} /> Paiements
                          </button>
                          <button
                            onClick={() => openCreditEdit(c.id)}
                            disabled={creditEditLoadingId === c.id}
                            className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-50"
                            title="Modifier le crédit (client, montant, dates…)"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => openBordereau(c.id)}
                            disabled={bordereauLoadingId === c.id}
                            className="p-1.5 text-slate-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors disabled:opacity-50"
                            title="Bordereau de remboursement"
                          >
                            {bordereauLoadingId === c.id ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                          </button>
                          <button
                            onClick={() => setFactureCreditId(c.id)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                            title="Facture crédit"
                          >
                            <Receipt size={13} />
                          </button>
                          {canAnnulerCredit && (
                            <button
                              onClick={() => handleAnnulerCreditCaissier(c.id)}
                              disabled={annulationCreditId === c.id}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                              title="Annuler le crédit"
                            >
                              {annulationCreditId === c.id ? <Loader2 size={13} className="animate-spin" /> : <Ban size={13} />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {creditsRes && creditsRes.meta.totalPages > 1 && (
          <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
            <p className="text-sm text-slate-400">Page {creditsRes.meta.page} / {creditsRes.meta.totalPages}</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setVcPage((p) => Math.max(1, p - 1))} disabled={vcPage <= 1} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                <ChevronLeft size={14} />
              </button>
              <span className="px-3 py-1 bg-slate-800 text-white rounded-lg text-sm">{vcPage}</span>
              <button onClick={() => setVcPage((p) => Math.min(creditsRes.meta.totalPages, p + 1))} disabled={vcPage >= creditsRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
