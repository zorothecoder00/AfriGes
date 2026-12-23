"use client";

import {
  Power, Wallet, Layers, ShoppingBag, Banknote, TrendingUp, Users, AlertTriangle, AlertCircle,
  ArrowUpCircle, Lock, Clock,
} from "lucide-react";
import { formatDateTime, formatCurrency, formatDate } from "@/lib/format";
import { KpiCard, alertBg, alertIcon, versementTypeLabel } from "../affichage";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Synthèse ». */
export default function OngletSynthese({
  dashboard, sessionActive, setActiveTab,
}: Caissier) {
  return (
    <>
      {(dashboard?.alertes ?? []).length > 0 && (
        <div className="space-y-2">
          {dashboard!.alertes.map((a, i) => (
            <div key={i} className={`flex items-center gap-3 p-3 rounded-xl border text-sm font-medium ${alertBg(a.type)}`}>
              {alertIcon(a.type)}
              <span className="text-slate-700">{a.message}</span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-6">
        {/* KPIs */}
        {/* Bandeau session */}
        {sessionActive && (
          <div className={`rounded-2xl p-4 flex items-center justify-between border ${
            sessionActive.statut === "OUVERTE"
              ? "bg-emerald-50 border-emerald-200"
              : "bg-amber-50 border-amber-200"
          }`}>
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-xl ${sessionActive.statut === "OUVERTE" ? "bg-emerald-100" : "bg-amber-100"}`}>
                <Power className={`w-5 h-5 ${sessionActive.statut === "OUVERTE" ? "text-emerald-600" : "text-amber-600"}`} />
              </div>
              <div>
                <p className={`text-sm font-semibold ${sessionActive.statut === "OUVERTE" ? "text-emerald-800" : "text-amber-800"}`}>
                  Session {sessionActive.statut === "OUVERTE" ? "ouverte" : "suspendue"} — {sessionActive.caissierNom}
                </p>
                <p className="text-xs text-slate-500">
                  Depuis {formatDateTime(sessionActive.dateOuverture)} · Fonds : {formatCurrency(sessionActive.fondsCaisse)}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Solde temps réel</p>
              <p className="text-xl font-bold text-slate-800">{formatCurrency(dashboard?.soldeTempsReel ?? 0)}</p>
            </div>
          </div>
        )}
        {!sessionActive && (
          <div className="rounded-2xl p-4 bg-slate-50 border border-slate-200 flex items-center gap-3">
            <Power className="w-5 h-5 text-slate-400" />
            <p className="text-sm text-slate-500">Aucune session de caisse ouverte — <button onClick={() => setActiveTab("session")} className="text-emerald-600 font-semibold hover:underline">Ouvrir la caisse</button></p>
          </div>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          <KpiCard label="Solde temps réel"      value={formatCurrency(dashboard?.soldeTempsReel ?? 0)}                                                      icon={Wallet}       color="text-teal-500"    bg="bg-teal-50"    sub="en caisse" />
          <KpiCard label="Versements packs"      value={String(dashboard?.versements.total ?? 0)}                                                             icon={Layers}       color="text-sky-500"     bg="bg-sky-50"     sub="aujourd'hui" />
          <KpiCard label="Ventes directes"       value={String(dashboard?.ventesDirectes?.total ?? 0)}                                                        icon={ShoppingBag}  color="text-indigo-500"  bg="bg-indigo-50"  sub="aujourd'hui" />
          <KpiCard label="Total encaissé"        value={formatCurrency((dashboard?.versements.montant ?? 0) + (dashboard?.ventesDirectes?.montant ?? 0) + (dashboard?.remboursementsCredit?.montant ?? 0))}     icon={Banknote}     color="text-emerald-500" bg="bg-emerald-50" sub={`packs · ventes · crédits`} />
          <KpiCard label="Souscriptions actives" value={String(dashboard?.souscriptionsActives ?? 0)}                                                         icon={TrendingUp}   color="text-violet-500"  bg="bg-violet-50"  />
          <KpiCard label="Clients servis"        value={String(dashboard?.versements.nbClients ?? 0)}                                                         icon={Users}        color="text-pink-500"    bg="bg-pink-50"    sub="aujourd'hui" />
        </div>

        {/* Bandeaux */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl p-5 text-white shadow-lg shadow-emerald-200 hover:shadow-xl hover:shadow-emerald-300 hover:-translate-y-1 transition-all duration-300">
            <p className="text-emerald-100 text-xs mb-1">Total encaissé aujourd&apos;hui</p>
            <p className="text-3xl font-bold">{formatCurrency((dashboard?.versements.montant ?? 0) + (dashboard?.ventesDirectes?.montant ?? 0) + (dashboard?.remboursementsCredit?.montant ?? 0))}</p>
            <div className="text-emerald-200 text-xs mt-2 space-y-0.5">
              <p>{dashboard?.versements.total ?? 0} versement(s) pack · {formatCurrency(dashboard?.versements.montant ?? 0)}</p>
              {(dashboard?.ventesDirectes?.total ?? 0) > 0 && (
                <p>{dashboard!.ventesDirectes.total} vente(s) directe(s) · {formatCurrency(dashboard!.ventesDirectes.montant)}</p>
              )}
              {(dashboard?.remboursementsCredit?.total ?? 0) > 0 && (
                <p>{dashboard!.remboursementsCredit.total} remboursement(s) crédit · {formatCurrency(dashboard!.remboursementsCredit.montant)}</p>
              )}
              {(dashboard?.ventesDirectes?.parMode) && (dashboard!.ventesDirectes.total ?? 0) > 0 && (
                <p className="text-emerald-300 pt-1 border-t border-emerald-400/30">
                  Espèces {formatCurrency(dashboard!.ventesDirectes.parMode.especes)}
                  {dashboard!.ventesDirectes.parMode.virement > 0 && ` · Virement ${formatCurrency(dashboard!.ventesDirectes.parMode.virement)}`}
                  {dashboard!.ventesDirectes.parMode.credit > 0 && ` · Crédit ${formatCurrency(dashboard!.ventesDirectes.parMode.credit)}`}
                </p>
              )}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60 space-y-3 hover:shadow-md hover:-translate-y-1 transition-all duration-300">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">État du stock</p>
            <div className="flex justify-between items-center">
              <span className="text-sm text-slate-600">Produits disponibles</span>
              <span className="font-bold text-emerald-600">{(dashboard?.stock.total ?? 0) - (dashboard?.stock.rupture ?? 0)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-slate-600">Stock faible</span>
              <span className="font-bold text-amber-500">{dashboard?.stock.faible ?? 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-slate-600">En rupture</span>
              <span className="font-bold text-red-500">{dashboard?.stock.rupture ?? 0}</span>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60 space-y-3 hover:shadow-md hover:-translate-y-1 transition-all duration-300">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Souscriptions packs</p>
            <div className="flex justify-between items-center">
              <span className="text-sm text-slate-600">Actives</span>
              <span className="font-bold text-emerald-600">{dashboard?.souscriptionsActives ?? 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-slate-600">En attente</span>
              <span className="font-bold text-amber-500">{dashboard?.souscriptionsEnAttente ?? 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-slate-600">Échéances en retard</span>
              <span className={`font-bold ${(dashboard?.echeancesEnRetard?.length ?? 0) > 0 ? "text-red-500" : "text-slate-400"}`}>
                {dashboard?.echeancesEnRetard?.length ?? 0}
              </span>
            </div>
            {dashboard?.derniereCloture && (
              <div className="mt-2 pt-3 border-t border-slate-100">
                <p className="text-xs text-slate-500">Dernière clôture</p>
                <p className="text-sm font-semibold text-slate-700">{formatDate(dashboard.derniereCloture.date)}</p>
              </div>
            )}
          </div>
        </div>

        {/* Échéances en retard */}
        {(dashboard?.echeancesEnRetard?.length ?? 0) > 0 && (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-red-200">
            <h3 className="font-bold text-red-700 mb-4 flex items-center gap-2">
              <AlertTriangle size={20} className="text-red-500" />
              Échéances en retard ({dashboard!.echeancesEnRetard.length})
            </h3>
            <div className="space-y-2">
              
              {dashboard!.echeancesEnRetard.map((e) => {
                const _person = e.souscription?.client ?? e.souscription?.user; void _person;
                return (
                  <div key={e.id} className="flex items-center justify-between py-2.5 border-b border-red-50 last:border-0">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-red-50 rounded-lg flex items-center justify-center">
                        <AlertCircle size={14} className="text-red-500" />
                      </div>
                      <div>
                        
                        <p className="text-xs text-slate-500 mt-0.5">
                          {e.souscription?.pack?.nom ?? "—"} — Éch. #{e.numero}
                        </p>

                        <p className="text-[11px] text-slate-400 mt-1">
                          Souscription : {formatDate(e.souscription?.dateDebut)}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold text-red-600 text-sm shrink-0">{formatCurrency(e.montant)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Actions rapides */}
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Actions rapides</p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setActiveTab("packs")}
              className="flex items-center gap-2 px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-sm font-semibold transition-colors border border-emerald-200"
            >
              <Banknote size={16} /> Versement pack
            </button>
            <button
              onClick={() => setActiveTab("encaissement_caisse")}
              className="flex items-center gap-2 px-4 py-2.5 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-xl text-sm font-semibold transition-colors border border-sky-200"
            >
              <ArrowUpCircle size={16} /> Encaissement
            </button>
            <button
              onClick={() => setActiveTab("cloture")}
              className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-xl text-sm font-semibold transition-colors border border-amber-200"
            >
              <Lock size={16} /> Clôture caisse
            </button>
          </div>
        </div>

        {/* Derniers versements */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Clock size={20} className="text-emerald-600" />
              Derniers encaissements collectés
            </h3>
            <button
              onClick={() => setActiveTab("historique")}
              className="text-sm text-emerald-600 hover:text-emerald-700 font-medium"
            >
              Voir tout →
            </button>
          </div>
          <div className="space-y-2">
            {(dashboard?.derniersVersements ?? []).length === 0 && (
              <p className="text-center py-8 text-slate-400 text-sm">Aucun encaissement collecté aujourd&apos;hui</p>
            )}
            {(dashboard?.derniersVersements ?? []).map((v) => {
              const isVD = v.sourceType === "VENTE_DIRECTE";
              return (
              <div key={`${v.sourceType ?? "VP"}-${v.id}`} className="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-0">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isVD ? "bg-indigo-50" : "bg-emerald-50"}`}>
                    {isVD ? <ShoppingBag size={14} className="text-indigo-600" /> : <Banknote size={14} className="text-emerald-600" />}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{v.clientNom} — {v.packNom}</p>
                    <p className="text-xs text-slate-500">{versementTypeLabel(v.type)} · {v.heure}</p>
                  </div>
                </div>
                <span className={`font-bold text-sm ${isVD ? "text-indigo-600" : "text-emerald-600"}`}>{formatCurrency(v.montant)}</span>
              </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
