"use client";

import { Power, Pause, Lock, Play } from "lucide-react";
import { formatDateTime, formatCurrency } from "@/lib/format";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Session ». */
export default function OngletSession({
  sessionActive, handleOuvrirSession, sessionFondsCaisse, setSessionFondsCaisse, sessionNotes,
  setSessionNotes, ouvrantSession, dashboard, versementsPacks, encaissementsAutres,
  decaissementsTotal, transfertsTotal, handleChangerStatut, changingStatut, setActiveTab,
}: Caissier) {
  return (
    <div className="space-y-6">
      {/* État de la session */}
      {!sessionActive && (
        <div className="bg-white rounded-2xl p-8 shadow-sm border border-slate-200/60">
          <div className="max-w-md mx-auto">
            <div className="flex flex-col items-center text-center mb-6">
              <div className="bg-slate-100 p-4 rounded-2xl mb-4">
                <Power className="w-10 h-10 text-slate-400" />
              </div>
              <h3 className="text-xl font-bold text-slate-800">Ouvrir la caisse</h3>
              <p className="text-slate-500 text-sm mt-1">Saisissez le fonds initial pour démarrer votre session</p>
            </div>
            <form onSubmit={handleOuvrirSession} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Fonds de caisse initial (FCFA)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={sessionFondsCaisse}
                  onChange={(e) => setSessionFondsCaisse(e.target.value)}
                  required
                  placeholder="Ex : 50000"
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Notes (optionnel)</label>
                <input
                  type="text"
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="Ex : Ouverture standard"
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={ouvrantSession}
                className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl font-semibold text-sm hover:from-emerald-700 hover:to-teal-700 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {ouvrantSession ? (
                  <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Ouverture...</>
                ) : (
                  <><Power size={18} />Ouvrir la caisse</>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {sessionActive?.statut === "OUVERTE" && (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="bg-emerald-100 p-3 rounded-xl">
                  <Power className="text-emerald-600 w-6 h-6" />
                </div>
                <div>
                  <p className="font-bold text-emerald-800 text-lg">Session ouverte</p>
                  <p className="text-emerald-700 text-sm">Caissier : {sessionActive.caissierNom}</p>
                  <p className="text-emerald-600 text-xs mt-0.5">Depuis le {formatDateTime(sessionActive.dateOuverture)}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-emerald-600">Fonds initiaux</p>
                <p className="text-2xl font-bold text-emerald-800">{formatCurrency(sessionActive.fondsCaisse)}</p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60 col-span-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Solde en temps réel</p>
              <p className="text-4xl font-bold text-slate-800">{formatCurrency(dashboard?.soldeTempsReel ?? 0)}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-slate-500">
                <div>
                  <p>+ Versements packs</p>
                  <p className="font-semibold text-emerald-600">{formatCurrency(versementsPacks)}</p>
                </div>
                <div>
                  <p>+ Encaissements</p>
                  <p className="font-semibold text-emerald-600">{formatCurrency(encaissementsAutres)}</p>
                </div>
                <div>
                  <p>− Sorties</p>
                  <p className="font-semibold text-red-500">{formatCurrency(decaissementsTotal + transfertsTotal)}</p>
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <button
                onClick={() => handleChangerStatut("SUSPENDRE")}
                disabled={changingStatut}
                className="flex-1 py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Pause size={16} />Suspendre
              </button>
              <button
                onClick={() => setActiveTab("cloture")}
                className="flex-1 py-3 bg-slate-700 hover:bg-slate-800 text-white rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <Lock size={16} />Procéder à la clôture
              </button>
            </div>
          </div>
        </div>
      )}

      {sessionActive?.statut === "SUSPENDUE" && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="bg-amber-100 p-3 rounded-xl">
                <Pause className="text-amber-600 w-6 h-6" />
              </div>
              <div>
                <p className="font-bold text-amber-800 text-lg">Session suspendue</p>
                <p className="text-amber-700 text-sm">Caissier : {sessionActive.caissierNom}</p>
                <p className="text-amber-600 text-xs mt-0.5">Ouverte le {formatDateTime(sessionActive.dateOuverture)}</p>
              </div>
            </div>
            <button
              onClick={() => handleChangerStatut("ROUVRIR")}
              disabled={changingStatut}
              className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-sm transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <Play size={16} />Reprendre la session
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
