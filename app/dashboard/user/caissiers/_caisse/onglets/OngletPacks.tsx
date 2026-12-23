"use client";

import { Banknote, Plus, Search, AlertTriangle, ShoppingCart, Ban, XCircle, Package, Receipt } from "lucide-react";
import { formatDate, formatCurrency } from "@/lib/format";
import { packTypeBadge } from "../affichage";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Packs & Factures de livraison ». */
export default function OngletPacks({
  souscriptions, setShowNouvelleSouscription, encaissementSearch, setEncaissementSearch,
  encaissementTousStatuts, setEncaissementTousStatuts, dashboard, openVersementModal,
  handleAnnulerSouscription, annulationSouscId, suppressionSouscId, handleSupprimerSouscription,
  livPacksRes, setFactureReceptionId,
}: Caissier) {
  return (
    <div className="space-y-6">
      {/* Barre de recherche */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <Banknote size={20} className="text-emerald-600" />
            Souscriptions en cours — Collecte de versements packs
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">{souscriptions?.length} souscription(s)</span>
            <button
              onClick={() => setShowNouvelleSouscription(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors"
            >
              <Plus size={14} /> Nouvelle souscription
            </button>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Rechercher par client, pack..."
            value={encaissementSearch}
            onChange={(e) => setEncaissementSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
          />
        </div>
        <label className="flex items-center gap-2 mt-3 text-xs text-slate-500 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={encaissementTousStatuts}
            onChange={(e) => setEncaissementTousStatuts(e.target.checked)}
            className="w-3.5 h-3.5 accent-emerald-600"
          />
          Inclure les souscriptions soldées / annulées (pour corriger une vieille erreur de saisie)
        </label>
      </div>

      {/* Échéances en retard — rappel */}
      {(dashboard?.echeancesEnRetard?.length ?? 0) > 0 && (
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-red-200">
          <h3 className="font-bold text-red-700 mb-3 flex items-center gap-2">
            <AlertTriangle size={18} className="text-red-500" />
            {dashboard!.echeancesEnRetard.length} échéance(s) en retard
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(() => {
              const now = new Date();
              return dashboard!.echeancesEnRetard.slice(0, 6).map((e) => {
              const joursRetard = Math.floor(
                (now.getTime() - new Date(e.datePrevue).getTime()) / (1000 * 60 * 60 * 24)
              );
              // Trouver la souscription correspondante pour ouvrir le modal
              const souscription = souscriptions.find(
                (s) => s.echeances.some((ec) => ec.id === e.id)
              );
              return (
                <div
                  key={e.id}
                  className="bg-red-50 rounded-xl p-4 border border-red-200"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-800 text-sm">
                        {e.souscription?.client
                          ? `${e.souscription?.client?.prenom} ${e.souscription?.client?.nom}`
                          : e.souscription?.user
                          ? `${e.souscription?.user?.prenom} ${e.souscription?.user?.nom}`
                          : `Échéance #${e.id}`}
                      </p>

                      <p className="text-xs text-slate-500 mt-0.5">
                        {e.souscription?.pack?.nom} — Éch. #{e.numero}
                      </p>

                      <p className="text-[11px] text-slate-400 mt-1">
                        Souscription : {formatDate(e.souscription?.dateDebut)}
                      </p>

                      <p className="text-[11px] text-slate-400">
                        Prévue le : {formatDate(e.datePrevue)}
                      </p>
                    </div>

                    <span className="text-red-600 font-bold text-sm">
                      {formatCurrency(e.montant)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between mt-3">
                    <span className="text-xs text-red-500 font-semibold">
                      ⚠ {joursRetard} jour(s) de retard
                    </span>
                  </div>

                  {souscription && (
                    <button
                      onClick={() => openVersementModal(souscription)}
                      className="mt-3 w-full py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold transition-colors"
                    >
                      Encaisser →
                    </button>
                  )}
                </div>
              );
            }); })()}
          </div>
        </div>
      )}

      {/* Liste des souscriptions en cours */}
      {souscriptions?.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center shadow-sm border border-slate-200/60">
          <ShoppingCart className="w-12 h-12 text-slate-200 mx-auto mb-3" />
          <p className="text-slate-400 font-medium">{encaissementTousStatuts ? "Aucune souscription trouvée" : "Aucune souscription en cours"}</p>
          <p className="text-slate-400 text-sm mt-1">
            {encaissementTousStatuts
              ? "Affinez la recherche par nom de client ou de pack"
              : "Utilisez le bouton « Nouvelle souscription » ci-dessus pour en créer une"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {souscriptions.map((s) => {
            const person = s.client ?? s.user;
            const pct = Number(s.montantTotal) > 0
              ? Math.round((Number(s.montantVerse) / Number(s.montantTotal)) * 100)
              : 0;
            const prochaine = s.echeances[0];
            const estEnRetard = prochaine?.statut === "EN_RETARD";

            return (
              <div
                key={s.id}
                className={`bg-white rounded-xl shadow-sm border hover:shadow-md transition-all ${
                  estEnRetard ? "border-red-200" : "border-slate-200"
                }`}
              >
                <div className="p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="font-bold text-slate-800 text-sm">
                        {person ? `${person.prenom} ${person.nom}` : "—"}
                      </p>
                      {person?.telephone && (
                        <p className="text-xs text-slate-400">{person.telephone}</p>
                      )}
                      <p className="text-[11px] text-slate-400 mt-1">
                        Souscrit le {formatDate(s.dateDebut)}
                      </p>
                    </div>
                    {packTypeBadge(s.pack.type)}
                  </div>
                  <div className="flex items-center gap-2 mb-3">
                    <p className="text-sm font-semibold text-slate-700">{s.pack.nom}</p>
                    {s.statut === "EN_ATTENTE" && (
                      <span className="text-xs px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded font-medium">En attente</span>
                    )}
                    {s.statut === "SUSPENDU" && (
                      <span className="text-xs px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded font-medium">Suspendu</span>
                    )}
                    {s.statut === "COMPLETE" && (
                      <span className="text-xs px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded font-medium">Soldé</span>
                    )}
                    {s.statut === "ANNULE" && (
                      <span className="text-xs px-1.5 py-0.5 bg-slate-200 text-slate-600 rounded font-medium">Annulé</span>
                    )}
                  </div>

                  {/* Barre de progression */}
                  <div className="mb-3">
                    <div className="flex justify-between text-xs text-slate-500 mb-1">
                      <span>{formatCurrency(Number(s.montantVerse))}</span>
                      <span>{formatCurrency(Number(s.montantTotal))}</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full transition-all ${pct >= 100 ? "bg-emerald-500" : pct >= 50 ? "bg-sky-500" : "bg-amber-400"}`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 mt-1 text-right">{pct}% versé</p>
                  </div>

                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Restant</span>
                    <span className="font-bold text-amber-600">{formatCurrency(Number(s.montantRestant))}</span>
                  </div>

                  {prochaine && (
                    <div className={`mt-2 p-2 rounded-lg text-xs ${
                      estEnRetard ? "bg-red-50 text-red-600" : "bg-slate-50 text-slate-500"
                    }`}>
                      {estEnRetard ? "⚠ " : ""}
                      Éch. #{prochaine.numero} · {formatCurrency(Number(prochaine.montant))}
                      {!estEnRetard && ` · ${formatDate(prochaine.datePrevue)}`}
                      {estEnRetard && " · EN RETARD"}
                    </div>
                  )}
                </div>
                <div className="px-5 pb-5 space-y-2">
                  <button
                    onClick={() => openVersementModal(s)}
                    disabled={Number(s.montantRestant) <= 0 || s.statut === "ANNULE" || s.statut === "COMPLETE"}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus size={15} />
                    {s.statut === "ANNULE" ? "Souscription annulée" : Number(s.montantRestant) <= 0 ? "Pack soldé" : "Encaisser versement"}
                  </button>
                  <div className="flex items-center gap-2">
                    {s.statut !== "ANNULE" && (
                      <button
                        onClick={() => handleAnnulerSouscription(s.id)}
                        disabled={annulationSouscId === s.id || suppressionSouscId === s.id}
                        title="Erreur de saisie : annuler cette souscription (versements conservés)"
                        className="flex-1 py-2 border border-amber-200 text-amber-700 hover:bg-amber-50 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40"
                      >
                        <Ban size={13} />
                        {annulationSouscId === s.id ? "Annulation..." : "Annuler"}
                      </button>
                    )}
                    {s._count.receptions === 0 && (
                      <button
                        onClick={() => handleSupprimerSouscription(s.id)}
                        disabled={annulationSouscId === s.id || suppressionSouscId === s.id}
                        title="Erreur de saisie : supprimer définitivement cette souscription"
                        className="flex-1 py-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40"
                      >
                        <XCircle size={13} />
                        {suppressionSouscId === s.id ? "Suppression..." : "Supprimer"}
                      </button>
                    )}
                  </div>
                  {s._count.receptions > 0 && s.statut !== "ANNULE" && (
                    <p className="text-[11px] text-slate-400 text-center">
                      Produit déjà livré — utilisez « Annuler » pour corriger, la suppression est désactivée
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Livraisons de packs livrées ── */}
      {(livPacksRes?.data?.length ?? 0) > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Package size={18} className="text-indigo-600" />
              Produits livrés — Packs (60 derniers jours)
            </h3>
            <span className="text-xs bg-indigo-100 text-indigo-700 font-bold px-2.5 py-1 rounded-full">
              {livPacksRes!.data.length} livraison{livPacksRes!.data.length > 1 ? "s" : ""}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {livPacksRes!.data.map((r) => {
              const person = r.souscription.client ?? r.souscription.user;
              const clientNom = person ? `${person.prenom} ${person.nom}` : "—";
              const montant = r.lignes.reduce(
                (s, l) => s + Number(l.prixUnitaire) * l.quantite, 0
              );
              return (
                <div key={r.id} className="px-5 py-4 flex items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold text-slate-800 text-sm">{clientNom}</span>
                      <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-medium">
                        {r.souscription.pack.nom}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {r.lignes.map((l, i) => (
                        <span key={i} className="text-xs text-slate-500">
                          {l.produit.nom} ×{l.quantite}{l.produit.unite ? ` ${l.produit.unite}` : ""}
                        </span>
                      ))}
                    </div>
                    {r.dateLivraison && (
                      <p className="text-xs text-slate-400 mt-0.5">
                        Livré le {new Date(r.dateLivraison).toLocaleDateString("fr-FR")}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-slate-800 text-sm">{formatCurrency(montant)}</p>
                    <button
                      onClick={() => setFactureReceptionId(r.id)}
                      className="mt-1 flex items-center gap-1 px-3 py-1.5 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-lg text-xs font-semibold hover:bg-indigo-100 transition-colors"
                    >
                      <Receipt size={12} /> Facture
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
