"use client";

import {
  Receipt, Filter, Search, Banknote, Printer, ShoppingBag, CreditCard, ArrowUpCircle,
  ArrowDownCircle,
} from "lucide-react";
import { formatDateTime, formatCurrency } from "@/lib/format";
import { categorieLabel, modePaiementLabel, versementTypeLabel } from "../affichage";
import type { Caissier } from "../useCaissier";

/** Caisse — onglet « Reçus de transactions ». */
export default function OngletRecus({
  versements, operations, ventesDir, dashboard, searchQuery, setSearchQuery, debouncedSearch,
  handleVoirRecu, handleVoirRecuVente, setFactureVenteId, handleVoirRecuOp, setFactureCreditId,
}: Caissier) {
  return (
    <div className="space-y-6">
      {/* Barre de recherche + compteur total */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <Receipt size={20} className="text-sky-600" />
            Reçus de la session
          </h3>
          <div className="flex items-center gap-2">
            <Filter size={15} className="text-slate-400" />
            <span className="text-sm text-slate-500">{versements.length + operations.length + ventesDir.length + (dashboard?.remboursementsCredit?.items?.length ?? 0)} reçu(s)</span>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            placeholder="Rechercher par client, pack, référence ou motif..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50 text-sm"
          />
        </div>
      </div>

      {/* Versements de packs */}
      {versements.filter((v) => {
        if (!debouncedSearch) return true;
        const q = debouncedSearch.toLowerCase();
        const person = v.souscription?.client ?? v.souscription?.user;
        const name = person ? `${person.prenom} ${person.nom}`.toLowerCase() : "";
        return name.includes(q) || v.souscription?.pack?.nom.toLowerCase().includes(q) || String(v.id).includes(q);
      }).length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <Banknote size={15} />
            Versements de packs
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {versements
              .filter((v) => {
                if (!debouncedSearch) return true;
                const q = debouncedSearch.toLowerCase();
                const person = v.souscription?.client ?? v.souscription?.user;
                const name = person ? `${person.prenom} ${person.nom}`.toLowerCase() : "";
                return name.includes(q) || v.souscription?.pack?.nom.toLowerCase().includes(q) || String(v.id).includes(q);
              })
              .map((v) => {
                const person = v.souscription?.client ?? v.souscription?.user;
                return (
                  <div key={v.id} className="bg-white rounded-xl shadow-sm border border-slate-200 hover:shadow-md transition-all">
                    <div className="p-5">
                      <div className="flex items-center justify-between mb-3">
                        <span className="inline-flex items-center gap-1.5 bg-sky-100 text-sky-700 px-3 py-1 rounded-full text-xs font-bold">
                          <Receipt size={11} />
                          VER-{String(v.id).padStart(6, "0")}
                        </span>
                        <span className="text-xs text-slate-400">{formatDateTime(v.datePaiement)}</span>
                      </div>
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Client</span>
                          <span className="font-semibold text-slate-800 text-right max-w-[130px] truncate">
                            {person ? `${person.prenom} ${person.nom}` : "—"}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Pack</span>
                          <span className="font-semibold text-slate-800 text-right max-w-[130px] truncate">{v.souscription?.pack?.nom}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Type</span>
                          <span className="text-slate-600">{versementTypeLabel(v.type)}</span>
                        </div>
                        <div className="border-t border-dashed border-slate-200 pt-2 flex justify-between">
                          <span className="text-slate-600 font-medium text-sm">Versé</span>
                          <span className="text-lg font-bold text-emerald-600">{formatCurrency(Number(v.montant))}</span>
                        </div>
                      </div>
                    </div>
                    <div className="px-5 pb-5">
                      <button
                        onClick={() => handleVoirRecu(v.id)}
                        className="w-full py-2.5 bg-slate-50 hover:bg-sky-50 hover:text-sky-700 text-slate-600 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 border border-slate-200 hover:border-sky-200"
                      >
                        <Printer size={15} />
                        Voir &amp; imprimer
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Ventes directes */}
      {ventesDir.filter((v) => {
        if (!debouncedSearch) return true;
        const q = debouncedSearch.toLowerCase();
        const client = v.client ? `${v.client.prenom} ${v.client.nom}`.toLowerCase() : (v.clientNom ?? "").toLowerCase();
        return client.includes(q) || v.reference.toLowerCase().includes(q);
      }).length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <ShoppingBag size={15} />
            Ventes directes
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {ventesDir
              .filter((v) => {
                if (!debouncedSearch) return true;
                const q = debouncedSearch.toLowerCase();
                const client = v.client ? `${v.client.prenom} ${v.client.nom}`.toLowerCase() : (v.clientNom ?? "").toLowerCase();
                return client.includes(q) || v.reference.toLowerCase().includes(q);
              })
              .map((v) => {
                const clientNomDisplay = v.client ? `${v.client.prenom} ${v.client.nom}` : v.clientNom ?? "—";
                return (
                  <div key={v.id} className="bg-white rounded-xl shadow-sm border border-slate-200 hover:shadow-md transition-all">
                    <div className="p-5">
                      <div className="flex items-center justify-between mb-3">
                        <span className="inline-flex items-center gap-1.5 bg-indigo-100 text-indigo-700 px-3 py-1 rounded-full text-xs font-bold">
                          <ShoppingBag size={11} />
                          VD
                        </span>
                        <span className="text-xs text-slate-400">{formatDateTime(v.createdAt)}</span>
                      </div>
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Client</span>
                          <span className="font-semibold text-slate-800 text-right max-w-[130px] truncate">{clientNomDisplay}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Articles</span>
                          <span className="text-slate-600">{v.lignes.length} article(s)</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Mode</span>
                          <span className="text-slate-600">{modePaiementLabel(v.modePaiement)}</span>
                        </div>
                        <div className="border-t border-dashed border-slate-200 pt-2 flex justify-between">
                          <span className="text-slate-600 font-medium text-sm">Payé</span>
                          <span className="text-lg font-bold text-indigo-600">{formatCurrency(Number(v.montantPaye))}</span>
                        </div>
                      </div>
                    </div>
                    <div className="px-5 pb-5 flex gap-2">
                      <button
                        onClick={() => handleVoirRecuVente(v.id)}
                        className="flex-1 py-2.5 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 border border-slate-200 hover:border-indigo-200"
                      >
                        <Printer size={15} />
                        Reçu
                      </button>
                      <button
                        onClick={() => setFactureVenteId(v.id)}
                        className="flex-1 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 border border-emerald-200"
                      >
                        <Receipt size={15} />
                        Facture
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Opérations financières (encaissements + décaissements) */}
      {operations.filter((op) => {
        if (!debouncedSearch) return true;
        const q = debouncedSearch.toLowerCase();
        return op.reference.toLowerCase().includes(q) || op.motif.toLowerCase().includes(q);
      }).length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <CreditCard size={15} />
            Opérations financières
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {operations
              .filter((op) => {
                if (!debouncedSearch) return true;
                const q = debouncedSearch.toLowerCase();
                return op.reference.toLowerCase().includes(q) || op.motif.toLowerCase().includes(q);
              })
              .map((op) => {
                const isEnc = op.type === "ENCAISSEMENT";
                return (
                  <div key={op.id} className="bg-white rounded-xl shadow-sm border border-slate-200 hover:shadow-md transition-all">
                    <div className="p-5">
                      <div className="flex items-center justify-between mb-3">
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${isEnc ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                          {isEnc ? <ArrowUpCircle size={11} /> : <ArrowDownCircle size={11} />}
                          {op.reference}
                        </span>
                        <span className="text-xs text-slate-400">{formatDateTime(op.createdAt)}</span>
                      </div>
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Type</span>
                          <span className={`font-semibold text-xs px-2 py-0.5 rounded-full ${isEnc ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                            {isEnc ? "Encaissement" : "Décaissement"}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">{isEnc ? "Mode" : "Catégorie"}</span>
                          <span className="text-slate-600">{isEnc ? modePaiementLabel(op.mode) : categorieLabel(op.categorie)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Motif</span>
                          <span className="text-slate-700 text-right max-w-[130px] truncate text-xs">{op.motif}</span>
                        </div>
                        <div className="border-t border-dashed border-slate-200 pt-2 flex justify-between">
                          <span className="text-slate-600 font-medium text-sm">Montant</span>
                          <span className={`text-lg font-bold ${isEnc ? "text-emerald-600" : "text-red-600"}`}>{formatCurrency(op.montant)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="px-5 pb-5">
                      <button
                        onClick={() => handleVoirRecuOp(op.id)}
                        className={`w-full py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 border ${
                          isEnc
                            ? "bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border-slate-200 hover:border-emerald-200"
                            : "bg-slate-50 hover:bg-red-50 hover:text-red-700 text-slate-600 border-slate-200 hover:border-red-200"
                        }`}
                      >
                        <Printer size={15} />
                        Voir &amp; imprimer
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Remboursements de crédit */}
      {(dashboard?.remboursementsCredit?.items ?? []).length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <CreditCard size={15} />
            Remboursements de crédit
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {dashboard!.remboursementsCredit.items
              .filter((r) => {
                if (!debouncedSearch) return true;
                const q = debouncedSearch.toLowerCase();
                return r.clientNom.toLowerCase().includes(q) || r.creditReference.toLowerCase().includes(q);
              })
              .map((r) => (
                <div key={r.id} className="bg-white rounded-xl shadow-sm border border-slate-200 hover:shadow-md transition-all">
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-3">
                      <span className="inline-flex items-center gap-1.5 bg-sky-100 text-sky-700 px-3 py-1 rounded-full text-xs font-bold">
                        <CreditCard size={11} />
                        {r.creditReference}
                      </span>
                      <span className="text-xs text-slate-400">{r.heure}</span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500">Client</span>
                        <span className="font-semibold text-slate-800 text-right max-w-[130px] truncate">{r.clientNom}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500">Type</span>
                        <span className="text-slate-600">Remboursement crédit</span>
                      </div>
                      <div className="border-t border-dashed border-slate-200 pt-2 flex justify-between">
                        <span className="text-slate-600 font-medium text-sm">Encaissé</span>
                        <span className="text-lg font-bold text-sky-600">{formatCurrency(r.montant)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="px-5 pb-5">
                    <button
                      onClick={() => setFactureCreditId(r.creditId)}
                      className="w-full py-2.5 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 border border-sky-200"
                    >
                      <Receipt size={15} />
                      Facture crédit
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* État vide global */}
      {versements.length === 0 && operations.length === 0 && ventesDir.length === 0 && (dashboard?.remboursementsCredit?.items ?? []).length === 0 && (
        <div className="bg-white rounded-xl p-12 text-center shadow-sm border border-slate-200">
          <Receipt className="w-12 h-12 text-slate-200 mx-auto mb-4" />
          <p className="text-slate-400">Aucun reçu pour cette session</p>
        </div>
      )}
    </div>
  );
}
