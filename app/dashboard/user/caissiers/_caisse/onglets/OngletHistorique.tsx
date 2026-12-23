"use client";

import React from "react";
import {
  Clock, Calendar, Search, X, Eye, Pencil, Trash2, Receipt, Loader2, CreditCard, ChevronLeft,
  ChevronRight, ArrowDownCircle,
} from "lucide-react";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { groupByMonth } from "@/lib/groupByMonth";
import { MonthGroupHeaderRow } from "@/components/MonthGroupHeaderRow";
import { HISTO_TYPE_STYLE, categorieLabel, modePaiementLabel } from "../affichage";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Historique ». */
export default function OngletHistorique({
  histoPeriodeLabel, searchQuery, setSearchQuery, setVersementsPage, setFiltreAujourdHui,
  filtreAujourdHui, dateDebut, setDateDebut, dateFin, setDateFin, histoEncStats, histoEncLoading,
  histoEncRes, histoMonths, handleVoirRecu, openEditPack, handleSupprimerVersement,
  suppressionVersId, handleVoirRecuVente, handleVoirRecuOp, setFactureCreditId, openCreditEdit,
  creditEditLoadingId, openEditRemb, handleSupprimerRemboursement, suppressionRembId,
  versementsPage, operations,
}: Caissier) {
  return (
    <div className="space-y-4">
      {/* En-tête : titre + période affichée */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <Clock size={20} className="text-emerald-600" /> Historique des encaissements
        </h2>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-sm font-semibold border border-emerald-100">
          <Calendar size={15} /> {histoPeriodeLabel}
        </span>
      </div>

      {/* Filtres */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Client, libellé, référence…"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setVersementsPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
              />
            </div>
          </div>
          <button
            onClick={() => { setFiltreAujourdHui(!filtreAujourdHui); setVersementsPage(1); }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ${
              filtreAujourdHui
                ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Calendar size={15} />
            Aujourd&apos;hui
          </button>
          {!filtreAujourdHui && (
            <>
              <input
                type="date"
                value={dateDebut}
                onChange={(e) => { setDateDebut(e.target.value); setVersementsPage(1); }}
                className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50"
              />
              <input
                type="date"
                value={dateFin}
                onChange={(e) => { setDateFin(e.target.value); setVersementsPage(1); }}
                className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50"
              />
              {(dateDebut || dateFin) && (
                <button
                  onClick={() => { setDateDebut(""); setDateFin(""); setVersementsPage(1); }}
                  className="p-2.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  <X size={16} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Vue unifiée : tous les encaissements ── */}
      {histoEncStats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {([
            ["Total encaissé", histoEncStats.montantTotal, "text-slate-800"],
            ["Remb. crédit", histoEncStats.parType.REMBOURSEMENT_CREDIT, "text-emerald-600"],
            ["Versements pack", histoEncStats.parType.VERSEMENT_PACK, "text-sky-600"],
            ["Ventes directes", histoEncStats.parType.VENTE_DIRECTE, "text-indigo-600"],
            ["Encaiss. caisse", histoEncStats.parType.OPERATION_CAISSE, "text-violet-600"],
          ] as [string, number, string][]).map(([label, val, color]) => (
            <div key={label} className="bg-white rounded-xl p-4 shadow-sm border border-slate-200/60">
              <p className="text-xs text-slate-500">{label}</p>
              <p className={`text-lg font-bold ${color} mt-1`}>{formatCurrency(val)}</p>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
        {histoEncLoading && !histoEncRes ? (
          <div className="flex items-center justify-center py-16"><div className="w-8 h-8 border-2 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>{["Type", "Client / Émetteur", "Libellé", "Mode", "Montant", "Date/Heure", ""].map((h) => (
                  <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupByMonth(histoEncRes?.data ?? [], (it) => it.date, (it) => it.montant).map((grp) => (
                  <React.Fragment key={grp.key}>
                    <MonthGroupHeaderRow
                      label={grp.label} total={grp.total} count={grp.count} colSpan={7}
                      open={histoMonths.isOpen(grp.key)} onToggle={() => histoMonths.toggle(grp.key)}
                    />
                    {histoMonths.isOpen(grp.key) && grp.items.map((it) => (
                  <tr key={it.key} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3.5"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${HISTO_TYPE_STYLE[it.type] ?? "bg-slate-100 text-slate-600"}`}>{it.typeLabel}</span></td>
                    <td className="px-5 py-3.5 text-sm text-slate-700">{it.client}</td>
                    <td className="px-5 py-3.5 text-sm text-slate-600">{it.libelle}{it.reference && <span className="block text-xs text-slate-400 font-mono">{it.reference}</span>}</td>
                    <td className="px-5 py-3.5">{it.mode ? <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full text-xs font-medium">{modePaiementLabel(it.mode)}</span> : <span className="text-slate-300">—</span>}</td>
                    <td className="px-5 py-3.5 font-bold text-emerald-600">{formatCurrency(it.montant)}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{formatDateTime(it.date)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1">
                        {it.type === "VERSEMENT_PACK" && <button onClick={() => handleVoirRecu(it.sourceId)} className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg" title="Voir le reçu"><Eye size={15} /></button>}
                        {it.type === "VERSEMENT_PACK" && <button onClick={() => openEditPack(it)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg" title="Corriger le versement"><Pencil size={14} /></button>}
                        {it.type === "VERSEMENT_PACK" && (
                          <button
                            onClick={() => handleSupprimerVersement(it)}
                            disabled={suppressionVersId === it.sourceId}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                            title="Supprimer ce versement"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        {it.type === "VENTE_DIRECTE" && <button onClick={() => handleVoirRecuVente(it.sourceId)} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg" title="Voir le reçu"><Eye size={15} /></button>}
                        {it.type === "OPERATION_CAISSE" && <button onClick={() => handleVoirRecuOp(it.sourceId)} className="p-1.5 text-slate-400 hover:text-violet-600 hover:bg-violet-50 rounded-lg" title="Voir le reçu"><Eye size={15} /></button>}
                        {it.type === "REMBOURSEMENT_CREDIT" && it.creditId != null && (
                          <button onClick={() => setFactureCreditId(it.creditId!)} className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg" title="Facture crédit"><Receipt size={14} /></button>
                        )}
                        {it.type === "REMBOURSEMENT_CREDIT" && it.creditId != null && (
                          <button
                            onClick={() => openCreditEdit(it.creditId!)}
                            disabled={creditEditLoadingId === it.creditId}
                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg disabled:opacity-40"
                            title="Modifier le crédit (client, montant, dates…)"
                          >
                            {creditEditLoadingId === it.creditId ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />}
                          </button>
                        )}
                        {it.editable && <button onClick={() => openEditRemb(it)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg" title="Corriger le remboursement"><Pencil size={14} /></button>}
                        {it.editable && (
                          <button
                            onClick={() => handleSupprimerRemboursement(it)}
                            disabled={suppressionRembId === it.sourceId}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                            title="Supprimer ce remboursement"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                    ))}
                  </React.Fragment>
                ))}
                {(histoEncRes?.data?.length ?? 0) === 0 && (
                  <tr><td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-sm">Aucun encaissement pour cette période</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {histoEncRes?.meta && histoEncRes.meta.totalPages > 1 && (
          <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
            <p className="text-sm text-slate-500">Page <span className="font-semibold">{histoEncRes.meta.page}</span> / <span className="font-semibold">{histoEncRes.meta.totalPages}</span> <span className="text-slate-400">({histoEncRes.meta.total} encaissements)</span></p>
            <div className="flex items-center gap-2">
              <button onClick={() => setVersementsPage((p) => Math.max(1, p - 1))} disabled={versementsPage <= 1} className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40"><ChevronLeft size={16} /></button>
              <span className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-sm font-medium">{versementsPage}</span>
              <button onClick={() => setVersementsPage((p) => Math.min(histoEncRes.meta.totalPages, p + 1))} disabled={versementsPage >= histoEncRes.meta.totalPages} className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>

      {/* Décaissements de la session */}
      {operations.filter(o => o.type === "DECAISSEMENT").length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <ArrowDownCircle size={18} className="text-red-500" />
              Décaissements
            </h3>
            <span className="text-sm font-bold text-red-600">
              {formatCurrency(operations.filter(o => o.type === "DECAISSEMENT").reduce((s, o) => s + o.montant, 0))}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {["Référence", "Catégorie", "Motif", "Montant", "Date/Heure", ""].map((h) => (
                    <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {operations.filter(o => o.type === "DECAISSEMENT").map((op) => (
                  <tr key={op.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-400">{op.reference}</td>
                    <td className="px-5 py-3.5">
                      <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-xs font-medium">{categorieLabel(op.categorie)}</span>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-slate-700">{op.motif}</td>
                    <td className="px-5 py-3.5 font-bold text-red-600">{formatCurrency(op.montant)}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{formatDateTime(op.createdAt)}</td>
                    <td className="px-5 py-3.5">
                      <button
                        onClick={() => handleVoirRecuOp(op.id)}
                        className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        title="Voir le reçu"
                      >
                        <Eye size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
