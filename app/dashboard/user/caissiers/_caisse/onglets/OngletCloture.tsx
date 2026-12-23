"use client";

import {
  FileText, CheckCircle, Package, Lock, AlertTriangle, Printer, Clock, ArrowUpCircle,
  ArrowDownCircle, Calendar, ChevronLeft, ChevronRight,
} from "lucide-react";
import { formatDate, formatCurrency } from "@/lib/format";
import { getStatCardHue } from "@/components/ui/statCardTheme";
import { categorieLabel, modePaiementLabel } from "../affichage";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Clôture ». */
export default function OngletCloture({
  jourEnCours, fondsCaisseInitial, versementsPacks, encaissementsAutres, decaissementsTotal,
  transfertsTotal, soldeTheorique, soldeReel, setSoldeReel, ecartCaisse, notesClotureInput,
  setNotesCloture, handlePrintRapport, handleCloturerCaisse, cloturant, clotureHisto,
  setCloturePage, cloturePage,
}: Caissier) {
  return (
    <div className="space-y-6">
      {/* Bilan du jour */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-bold text-slate-800 flex items-center gap-2 text-lg">
            <FileText size={22} className="text-amber-500" />
            Bilan de la journée — {formatDate(new Date().toISOString())}
          </h3>
          {jourEnCours?.dejaClothuree && (
            <span className="inline-flex items-center gap-2 bg-emerald-100 text-emerald-700 px-4 py-2 rounded-full text-sm font-semibold">
              <CheckCircle size={16} />
              Clôturée
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
          {[
            { label: "Versements packs",  value: String(jourEnCours?.totalVentes ?? 0),           color: "text-sky-600"     },
            { label: "Total versements",   value: formatCurrency(jourEnCours?.montantTotal ?? 0),  color: "text-emerald-600" },
            { label: "Clients",            value: String(jourEnCours?.nbClients ?? 0),             color: "text-pink-600"    },
          ].map((s) => (
            <div key={s.label} className={`${getStatCardHue(s.color).solid} rounded-xl p-4 text-center border shadow-sm`}>
              <p className="text-xs text-white/80 mb-1">{s.label}</p>
              <p className="text-2xl font-bold text-white">{s.value}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-emerald-700 border-emerald-800 shadow-sm rounded-xl p-4 text-center border">
            <p className="text-xs text-white/80 mb-1">Encaissements financiers</p>
            <p className="text-2xl font-bold text-white">{formatCurrency(jourEnCours?.totalEncaissementsAutres ?? 0)}</p>
          </div>
          <div className="bg-red-700 border-red-800 shadow-sm rounded-xl p-4 text-center border">
            <p className="text-xs text-white/80 mb-1">Décaissements</p>
            <p className="text-2xl font-bold text-white">{formatCurrency(jourEnCours?.totalDecaissements ?? 0)}</p>
          </div>
        </div>

        {/* Bilan par pack */}
        {(jourEnCours?.bilanParProduit ?? []).length > 0 && (
          <div className="mb-6">
            <h4 className="text-sm font-semibold text-slate-600 mb-3 flex items-center gap-2">
              <Package size={15} />
              Répartition par pack
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase">Pack</th>
                    <th className="text-right py-2 text-xs font-semibold text-slate-500 uppercase">Versements</th>
                    <th className="text-right py-2 text-xs font-semibold text-slate-500 uppercase">Montant</th>
                    <th className="text-right py-2 text-xs font-semibold text-slate-500 uppercase">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(jourEnCours?.bilanParProduit ?? []).map((b) => {
                    const pct = (jourEnCours?.montantTotal ?? 0) > 0
                      ? Math.round((b.montant / jourEnCours!.montantTotal) * 100) : 0;
                    return (
                      <tr key={b.nom} className="hover:bg-slate-50">
                        <td className="py-2.5 font-medium text-slate-800">{b.nom}</td>
                        <td className="py-2.5 text-right">
                          <span className="bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full text-xs font-bold">{b.quantite}</span>
                        </td>
                        <td className="py-2.5 text-right font-bold text-emerald-600">{formatCurrency(b.montant)}</td>
                        <td className="py-2.5 text-right text-slate-500 text-xs">{pct}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Formulaire de clôture inline (si pas encore clôturée) */}
        {!jourEnCours?.dejaClothuree && (
          <div className="border-t border-slate-200 pt-6 space-y-5">
            <h4 className="font-bold text-slate-800 flex items-center gap-2">
              <Lock size={18} className="text-amber-500" />
              Calcul de la clôture
            </h4>

            {/* Récapitulatif solde */}
            <div className="bg-slate-50 rounded-xl p-5 border border-slate-200 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">Fonds de caisse initial</span>
                <span className="font-semibold">{formatCurrency(fondsCaisseInitial)}</span>
              </div>
              <div className="flex justify-between text-sm text-emerald-700">
                <span>+ Versements packs collectés</span>
                <span className="font-semibold">{formatCurrency(versementsPacks)}</span>
              </div>
              <div className="flex justify-between text-sm text-emerald-700">
                <span>+ Encaissements financiers</span>
                <span className="font-semibold">{formatCurrency(encaissementsAutres)}</span>
              </div>
              <div className="flex justify-between text-sm text-red-600">
                <span>− Décaissements</span>
                <span className="font-semibold">{formatCurrency(decaissementsTotal)}</span>
              </div>
              <div className="flex justify-between text-sm text-orange-600">
                <span>− Transferts</span>
                <span className="font-semibold">{formatCurrency(transfertsTotal)}</span>
              </div>
              <div className="flex justify-between font-bold text-lg border-t border-slate-300 pt-3 mt-1">
                <span className="text-slate-800">= Solde théorique</span>
                <span className="text-emerald-700">{formatCurrency(soldeTheorique)}</span>
              </div>
            </div>

            {/* Solde réel + écart */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Solde réel compté (FCFA)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={soldeReel}
                  onChange={(e) => setSoldeReel(e.target.value)}
                  placeholder="Montant compté physiquement en caisse"
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm"
                />
              </div>
              {ecartCaisse !== null && (
                <div className={`rounded-xl p-4 border flex flex-col justify-center ${
                  ecartCaisse === 0
                    ? "bg-emerald-50 border-emerald-200"
                    : "bg-red-50 border-red-200"
                }`}>
                  <p className="text-xs text-slate-500 mb-1">Écart de caisse</p>
                  <p className={`text-2xl font-bold ${ecartCaisse === 0 ? "text-emerald-700" : "text-red-600"}`}>
                    {ecartCaisse >= 0 ? "+" : ""}{formatCurrency(ecartCaisse)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {ecartCaisse === 0 ? "Aucun écart ✓" : ecartCaisse > 0 ? "Excédent de caisse" : "Déficit de caisse"}
                  </p>
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Notes / observations</label>
              <textarea
                rows={3}
                value={notesClotureInput}
                onChange={(e) => setNotesCloture(e.target.value)}
                placeholder="Ex : Aucun incident. Fond de caisse vérifié."
                className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm resize-none"
              />
            </div>

            <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start gap-2">
              <AlertTriangle className="text-red-500 w-4 h-4 shrink-0 mt-0.5" />
              <p className="text-red-700 text-xs font-medium">
                La clôture est irréversible. Elle fermera la session de caisse en cours.
              </p>
            </div>

            {/* Boutons */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={handlePrintRapport}
                className="flex-1 py-3 border border-slate-300 rounded-xl text-slate-700 font-semibold text-sm hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
              >
                <Printer size={16} />
                Imprimer le rapport
              </button>
              <button
                onClick={handleCloturerCaisse}
                disabled={cloturant}
                className="flex-1 py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {cloturant ? (
                  <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Clôture en cours...</>
                ) : (
                  <><Lock size={16} />Valider la clôture</>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Note de clôture si déjà clôturée */}
        {jourEnCours?.clotureDuJour && (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
              {jourEnCours.clotureDuJour.soldeTheorique !== undefined && (
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                  <p className="text-xs text-slate-500">Solde théorique</p>
                  <p className="font-bold text-slate-800">{formatCurrency(jourEnCours.clotureDuJour.soldeTheorique ?? 0)}</p>
                </div>
              )}
              {jourEnCours.clotureDuJour.soldeReel !== null && jourEnCours.clotureDuJour.soldeReel !== undefined && (
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                  <p className="text-xs text-slate-500">Solde réel</p>
                  <p className="font-bold text-slate-800">{formatCurrency(jourEnCours.clotureDuJour.soldeReel)}</p>
                </div>
              )}
              {jourEnCours.clotureDuJour.ecart !== null && jourEnCours.clotureDuJour.ecart !== undefined && (
                <div className={`rounded-xl p-3 border ${(jourEnCours.clotureDuJour.ecart ?? 0) === 0 ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"}`}>
                  <p className="text-xs text-slate-500">Écart</p>
                  <p className={`font-bold ${(jourEnCours.clotureDuJour.ecart ?? 0) === 0 ? "text-emerald-700" : "text-red-600"}`}>
                    {(jourEnCours.clotureDuJour.ecart ?? 0) >= 0 ? "+" : ""}{formatCurrency(jourEnCours.clotureDuJour.ecart ?? 0)}
                  </p>
                </div>
              )}
            </div>
            {jourEnCours.clotureDuJour.notes && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <p className="text-xs font-semibold text-slate-500 mb-1">Notes du caissier</p>
                <p className="text-sm text-slate-700">{jourEnCours.clotureDuJour.notes}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Détail des versements du jour */}
      {(jourEnCours?.ventesDetail ?? []).length > 0 && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
          <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
            <Clock size={20} className="text-slate-600" />
            Détail des {jourEnCours?.totalVentes ?? 0} versement(s) du jour
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  {["Heure", "Pack", "Client", "Montant"].map((h) => (
                    <th key={h} className="text-left py-2.5 pr-4 text-xs font-semibold text-slate-500 uppercase">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(jourEnCours?.ventesDetail ?? []).map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 text-slate-400 font-mono text-xs">{v.heure}</td>
                    <td className="py-2.5 pr-4 font-medium text-slate-800">{v.produit}</td>
                    <td className="py-2.5 pr-4 text-slate-600">{v.clientNom}</td>
                    <td className="py-2.5 font-bold text-emerald-600">{formatCurrency(v.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Détail des encaissements financiers du jour */}
      {(jourEnCours?.encaissementsDetail ?? []).length > 0 && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
          <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
            <ArrowUpCircle size={20} className="text-emerald-600" />
            Encaissements financiers du jour
            <span className="ml-auto text-emerald-600 font-bold">{formatCurrency(jourEnCours?.totalEncaissementsAutres ?? 0)}</span>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  {["Heure", "Référence", "Motif", "Mode", "Montant"].map((h) => (
                    <th key={h} className="text-left py-2.5 pr-4 text-xs font-semibold text-slate-500 uppercase">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(jourEnCours?.encaissementsDetail ?? []).map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 text-slate-400 font-mono text-xs">{e.heure}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">{e.reference}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{e.motif}</td>
                    <td className="py-2.5 pr-4">{modePaiementLabel(e.mode)}</td>
                    <td className="py-2.5 font-bold text-emerald-600">{formatCurrency(e.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Détail des décaissements du jour */}
      {(jourEnCours?.decaissementsDetail ?? []).length > 0 && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
          <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
            <ArrowDownCircle size={20} className="text-red-500" />
            Décaissements du jour
            <span className="ml-auto text-red-600 font-bold">{formatCurrency(jourEnCours?.totalDecaissements ?? 0)}</span>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  {["Heure", "Référence", "Catégorie", "Motif", "Montant"].map((h) => (
                    <th key={h} className="text-left py-2.5 pr-4 text-xs font-semibold text-slate-500 uppercase">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(jourEnCours?.decaissementsDetail ?? []).map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 text-slate-400 font-mono text-xs">{d.heure}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">{d.reference}</td>
                    <td className="py-2.5 pr-4">{categorieLabel(d.categorie)}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{d.motif}</td>
                    <td className="py-2.5 font-bold text-red-600">{formatCurrency(d.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historique des clôtures */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
        <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Calendar size={20} className="text-slate-600" />
          Historique des clôtures
        </h3>
        {(clotureHisto?.data ?? []).length === 0 ? (
          <p className="text-center py-8 text-slate-400 text-sm">Aucune clôture enregistrée</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {["Date", "Caissier", "Versements", "Total", "S. Théorique", "S. Réel", "Écart", "Notes"].map((h) => (
                      <th key={h} className="text-left py-2.5 pr-4 text-xs font-semibold text-slate-500 uppercase">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(clotureHisto?.data ?? []).map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-semibold text-slate-800">{formatDate(c.date)}</td>
                      <td className="py-3 pr-4 text-slate-600">{c.caissierNom}</td>
                      <td className="py-3 pr-4">
                        <span className="bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full text-xs font-bold">{c.totalVentes}</span>
                      </td>
                      <td className="py-3 pr-4 font-bold text-emerald-600">{formatCurrency(c.montantTotal)}</td>
                      <td className="py-3 pr-4 text-slate-600">{c.soldeTheorique !== undefined ? formatCurrency(c.soldeTheorique) : "—"}</td>
                      <td className="py-3 pr-4 text-slate-600">{c.soldeReel != null ? formatCurrency(c.soldeReel) : "—"}</td>
                      <td className="py-3 pr-4">
                        {c.ecart != null ? (
                          <span className={`font-bold text-xs ${c.ecart === 0 ? "text-emerald-600" : "text-red-600"}`}>
                            {c.ecart >= 0 ? "+" : ""}{formatCurrency(c.ecart)}
                          </span>
                        ) : "—"}
                      </td>
                      <td className="py-3 text-slate-500 text-xs max-w-[120px] truncate">{c.notes ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {clotureHisto && clotureHisto.meta.totalPages > 1 && (
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between mt-4">
                <p className="text-sm text-slate-400">Page {clotureHisto.meta.page} / {clotureHisto.meta.totalPages}</p>
                <div className="flex items-center gap-2">
                  <button onClick={() => setCloturePage((p) => Math.max(1, p - 1))} disabled={cloturePage <= 1} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                    <ChevronLeft size={14} />
                  </button>
                  <span className="px-3 py-1 bg-slate-800 text-white rounded-lg text-sm">{cloturePage}</span>
                  <button onClick={() => setCloturePage((p) => Math.min(clotureHisto.meta.totalPages, p + 1))} disabled={cloturePage >= clotureHisto.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
