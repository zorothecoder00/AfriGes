"use client";   

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { toast } from "sonner";
import {        
  ShoppingCart, Receipt, TrendingUp, Search, RefreshCw,
  Plus, X, CheckCircle, Clock, Banknote, Printer, BarChart3,
  Users, AlertTriangle, AlertCircle, Info, ChevronLeft, ChevronRight,
  Lock, Calendar, FileText, Filter, Layers, Eye, XCircle, Package,
  Wallet, Power, Pause, Play, ArrowDownCircle, ArrowUpCircle,
  ArrowLeftRight, CreditCard, Building2, Send, ShoppingBag, Pencil, Loader2, FolderTree, Ban, Menu, Trash2,
} from "lucide-react";
import Link from "next/link";
import NotificationBell from "@/components/NotificationBell";
import AccountMenuButton from "@/components/AccountMenuButton";
import CongesNavButton from "@/components/CongesNavButton";
import FactureModal from "@/components/FactureModal";
import FicheDecaissementModal from "@/components/FicheDecaissementModal";
import BeneficiairePicker, { type MembreBeneficiaire } from "@/components/BeneficiairePicker";
import MessagesLink from "@/components/MessagesLink";
import UserPdvBadge from "@/components/UserPdvBadge";
import DashboardBackButton from "@/components/DashboardBackButton";
import SidebarLogo from "@/components/SidebarLogo";
import { useApi, useMutation } from "@/hooks/useApi";
import { usePermissions } from "@/hooks/usePermissions";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { getStatCardHue } from "@/components/ui/statCardTheme";
import { useT } from "@/contexts/AppSettingsContext";
import { usePageAccess } from "@/hooks/usePageAccess";
import { groupByMonth } from "@/lib/groupByMonth";
import { MonthGroupHeaderRow, useCollapsedMonths } from "@/components/MonthGroupHeaderRow";
import { CreditRappelInfo } from "@/components/CreditRappelInfo";
import { ClientSearchSelect } from "@/components/ClientSearchSelect";
import BordereauRemboursement, { type BordereauCredit, type BordereauClient } from "@/components/BordereauRemboursement";
import Portal from "@/components/ui/Portal";

// ============================================================================
// TYPES
// ============================================================================

interface EcheanceRetard {
  id: number;
  numero: number;
  montant: number;
  datePrevue: string;
  statut: string;

  souscription: {
    id: number;

    createdAt: string;
    dateDebut: string;

    statut: string;

    montantTotal: string;
    montantVerse: string;
    montantRestant: string;

    pack: {
      id: number;
      nom: string;
      type: string;
      frequenceVersement?: string | null;
    };

    client: {
      id: number;
      nom: string;
      prenom: string;
      telephone: string;
    } | null;

    user: {
      id: number;
      nom: string;
      prenom: string;
      telephone: string | null;
    } | null;
  };
}

interface SessionCaisse {
  id: number; caissierNom: string; caissierId: number;
  fondsCaisse: number; statut: "OUVERTE" | "SUSPENDUE" | "FERMEE";
  dateOuverture: string; dateFermeture: string | null;
  notes: string | null; createdAt: string; updatedAt: string;
}

interface OperationCaisse {
  id: number; sessionId: number;
  type: "ENCAISSEMENT" | "DECAISSEMENT";
  mode: "ESPECES" | "VIREMENT" | "CHEQUE" | null;
  categorie: "SALAIRE" | "AVANCE" | "FOURNISSEUR" | "CARBURANT" | "AUTRE" | null;
  montant: number; motif: string; reference: string;
  operateurNom: string; createdAt: string;
  ficheDecaissement?: { id: number; reference: string; statut: string } | null;
  beneficiaire?: { id: number; nom: string; prenom: string; telephone?: string | null } | null;
}

interface HistoEncItem {
  key: string;
  type: "REMBOURSEMENT_CREDIT" | "VERSEMENT_PACK" | "VENTE_DIRECTE" | "OPERATION_CAISSE";
  typeLabel: string; sourceId: number; client: string; libelle: string;
  reference: string; mode: string | null; montant: number; date: string;
  editable?: boolean; numeroJour?: number | null; observation?: string | null; agentCollecteurId?: number | null; montantMax?: number;
  creditId?: number | null;
}
interface HistoEncResponse {
  data: HistoEncItem[];
  stats: { total: number; montantTotal: number; parType: { REMBOURSEMENT_CREDIT: number; VERSEMENT_PACK: number; VENTE_DIRECTE: number; OPERATION_CAISSE: number } };
  meta: { total: number; page: number; limit: number; totalPages: number };
}
const HISTO_TYPE_STYLE: Record<string, string> = {
  REMBOURSEMENT_CREDIT: "bg-emerald-100 text-emerald-700",
  VERSEMENT_PACK:       "bg-sky-100 text-sky-700",
  VENTE_DIRECTE:        "bg-indigo-100 text-indigo-700",
  OPERATION_CAISSE:     "bg-violet-100 text-violet-700",
};

interface TransfertCaisse {
  id: number; sessionId: number;
  origine: string; destination: string;
  montant: number; motif: string | null;
  reference: string; operateurNom: string; createdAt: string;
}

interface RemboursementCreditDashboardItem {
  id: number;
  creditId: number;
  creditReference: string;
  clientNom: string;
  montant: number;
  heure: string;
}

interface DashboardData {
  today: { date: string; startOfDay: string };
  sessionActive: {
    id: number; statut: "OUVERTE" | "SUSPENDUE" | "FERMEE";
    fondsCaisse: number; dateOuverture: string; caissierNom: string;
  } | null;
  soldeTempsReel: number;
  operationsJour: { encaissements: number; decaissements: number; transferts: number; transfertsRecus: number };
  versements: { total: number; montant: number; nbClients: number };
  ventesDirectes: { total: number; montant: number; parMode?: { especes: number; virement: number; credit: number } };
  remboursementsCredit: { total: number; montant: number; items: RemboursementCreditDashboardItem[] };
  stock: {
    total: number; faible: number; rupture: number; valeur: number;
    produitsAlerte: { id: number; nom: string; stock: number; alerteStock: number }[];
  };
  aConfirmer: { versements: number; remboursements: number; ventes: number; total: number };
  souscriptionsActives: number;
  souscriptionsEnAttente: number;
  echeancesEnRetard: EcheanceRetard[];
  derniereCloture: ClotureCaisse | null;
  alertes: { type: "danger" | "warning" | "info"; message: string }[];
  derniersVersements: {
    id: number; packNom: string; packType: string;
    montant: number; clientNom: string; type: string; heure: string;
    sourceType?: "VERSEMENT_PACK" | "VENTE_DIRECTE";
  }[];
}

interface VenteDirecteItem {
  id: number;
  reference: string;
  statut: string;
  modePaiement: string;
  montantTotal: string;
  montantPaye: string;
  monnaieRendue: string;
  clientNom: string | null;
  notes: string | null;
  createdAt: string;
  client: { id: number; nom: string; prenom: string; telephone: string } | null;
  vendeur: { id: number; nom: string; prenom: string } | null;
  lignes: {
    id: number; produitId: number; quantite: number;
    prixUnitaire: string; montant: string;
    produit: { id: number; nom: string; unite: string | null };
  }[];
}
interface VentesDirectesResponse {
  data: VenteDirecteItem[];
  stats: { total: number; montantTotal: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

interface RecuVenteDirecteData {
  success: boolean;
  type: "vente_directe";
  data: {
    recu: { numero: string; date: string; caissier: string };
    vente: {
      id: number; reference: string; montantTotal: number;
      montantPaye: number; monnaieRendue: number;
      modePaiement: string; notes: string | null;
    };
    client: { nom: string; telephone?: string };
    lignes: { produitNom: string; unite: string; quantite: number; prixUnitaire: number; montant: number }[];
    entreprise: { nom: string; adresse: string; telephone: string };
  };
}
interface DashboardResponse { success: boolean; data: DashboardData }

interface Versement {
  id: number;
  montant: string;
  type: string;
  datePaiement: string;
  notes: string | null;
  encaisseParNom: string | null;
  souscription: {
    id: number;
    statut: string;
    montantTotal: string;
    montantVerse: string;
    montantRestant: string;
    pack:   { id: number; nom: string; type: string };
    client: { id: number; nom: string; prenom: string; telephone: string } | null;
    user:   { id: number; nom: string; prenom: string; telephone: string } | null;
  };
}
interface VersementsResponse {
  success: boolean;
  data: Versement[];
  stats: { totalVentes: number; montantTotal: number; panierMoyen: number; quantiteTotale: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

interface ClotureCaisse {
  id: number; date: string; caissierNom: string;
  totalVentes: number; montantTotal: number; panierMoyen: number;
  nbClients: number; notes: string | null; createdAt: string;
  fondsCaisse?: number;
  totalEncaissementsAutres?: number;
  totalDecaissements?: number;
  totalTransferts?: number;
  soldeTheorique?: number;
  soldeReel?: number | null;
  ecart?: number | null;
}
interface FactureListItem {
  id: number;
  numero: string;
  type: string;
  statut: string;
  clientNom: string;
  montantTTC: number;
  montantPaye: number;
  dateEmission: string;
  emiseParNom: string;
  modePaiement: string | null;
  venteDirecteId: number | null;
  creditClientId: number | null;
}

interface FacturesResponse {
  data: FactureListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface ClotureData {
  success: boolean;
  jourEnCours: {
    date: string; totalVentes: number; montantTotal: number; panierMoyen: number; nbClients: number;
    dejaClothuree: boolean; clotureDuJour: ClotureCaisse | null;
    bilanParProduit: { nom: string; quantite: number; montant: number }[];
    ventesDetail: { id: number; produit: string; quantite: number; montant: number; clientNom: string; heure: string }[];
    totalEncaissementsAutres: number;
    totalRemboursementsCredit?: number;
    totalDecaissements: number;
    encaissementsDetail: { id: number; reference: string; montant: number; motif: string; mode: string | null; operateur: string; heure: string }[];
    decaissementsDetail: { id: number; reference: string; montant: number; motif: string; categorie: string | null; operateur: string; heure: string }[];
  };
  historique: {
    data: ClotureCaisse[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  };
}

interface EcheanceItem {
  id: number; numero: number; montant: string; datePrevue: string; statut: string;
}

interface VersementEnAttente {
  id: number; typeOperation: "VERSEMENT_PACK"; montant: number; date: string;
  collectePar: string; notes: string | null; pack: string; client: string; souscriptionId: number;
}
interface RemboursementEnAttente {
  id: number; typeOperation: "REMBOURSEMENT_CREDIT"; montant: number; date: string;
  collectePar: string; agentCollecteur: string | null; numeroJour: number | null; montantAttendu: number | null;
  notes: string | null; creditReference: string; soldeRestant: number; client: string; creditId: number;
  /** Numéro du compte courant si ce remboursement est un paiement CC demandé par un agent — null sinon (espèces). */
  viaCC: string | null;
}
interface VenteEnAttente {
  id: number; typeOperation: "VENTE_DIRECTE"; reference: string; montant: number; date: string;
  vendeurNom: string; vendeurId: number | null; client: string; notes: string | null;
  lignes: { produit: string; quantite: number; montant: number }[];
}
interface AConfirmerResponse {
  data: { versements: VersementEnAttente[]; remboursements: RemboursementEnAttente[]; ventes: VenteEnAttente[] };
  meta: { totalVersements: number; totalRemboursements: number; totalVentes: number; total: number; page: number; limit: number };
}

interface SouscriptionItem {
  id: number;

  statut: string;

  montantTotal: string;
  montantVerse: string;
  montantRestant: string;

  numeroCycle: number;

  createdAt: string;
  updatedAt: string;

  dateDebut: string;
  dateFin: string | null;
  dateCloture: string | null;

  pack: {
    id?: number;
    nom: string;
    type: string;
    frequenceVersement: string;
  };

  user: {
    id?: number;
    nom: string;
    prenom: string;
    telephone: string | null;
  } | null;

  client: {
    id?: number;
    nom: string;
    prenom: string;
    telephone: string;
  } | null;

  _count: {
    versements: number;
    receptions: number; // réceptions LIVREE uniquement (voir GET /api/caissier/packs)
  };

  echeances: EcheanceItem[];
}

interface PackItem {
  id: number;
  nom: string;
  type: string;
  description?: string | null;
  actif?: boolean;
  dureeJours?: number | null;
  frequenceVersement?: string;
  montantVersement?: string | null;
  formuleRevendeur?: string | null;
  montantCredit?: string | null;
  acomptePercent?: string | null;
}
interface PacksResponse { souscriptions: SouscriptionItem[]; packs: PackItem[] }

interface ClientOptionCaissier { id: number; nom: string; prenom: string; telephone: string | null }

interface ReceptionPackLivree {
  id: number;
  statut: string;
  dateLivraison: string | null;
  notes: string | null;
  souscription: {
    pack: { nom: string; type: string };
    client: { id: number; nom: string; prenom: string; telephone: string } | null;
    user:   { nom: string; prenom: string } | null;
  };
  lignes: { id?: number; quantite: number; prixUnitaire: string; produit: { nom: string; unite: string | null } }[];
  pointDeVente: { nom: string } | null;
}

interface RecuData {
  success: boolean;
  data: {
    recu: { numero: string; date: string; caissier: string };
    versement: { id: number; montant: number; type: string; typeLabel: string; notes: string | null };
    souscription: { packNom: string; packType: string; montantTotal: number; montantVerse: number; montantRestant: number; statut: string };
    client: { nom: string; telephone?: string };
    entreprise: { nom: string; adresse: string; telephone: string };
  };
}

interface RecuOperationData {
  success: boolean;
  type: "operation";
  data: {
    recu: { numero: string; date: string; caissier: string };
    operation: { montant: number; motif: string; categorieLabel: string; reference: string; type: string };
    entreprise: { nom: string; adresse: string; telephone: string };
  };
}

// ============================================================================
// HELPERS
// ============================================================================

type TabKey = "synthese" | "session" | "encaissement_caisse" | "credits_clients" | "decaissement" | "transferts" | "packs" | "historique" | "recus" | "cloture" | "a_confirmer" | "factures";

function alertIcon(type: "danger" | "warning" | "info") {
  if (type === "danger")  return <XCircle      className="w-4 h-4 text-red-500 shrink-0"    />;
  if (type === "warning") return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />;
  return                         <Info          className="w-4 h-4 text-blue-500 shrink-0"  />;
}
function alertBg(type: "danger" | "warning" | "info") {
  if (type === "danger")  return "bg-red-50 border-red-200";
  if (type === "warning") return "bg-amber-50 border-amber-200";
  return "bg-blue-50 border-blue-200";
}

const PACK_TYPE_INFO: Record<string, { label: string; cls: string }> = {
  ALIMENTAIRE:     { label: "Alimentaire",     cls: "bg-emerald-100 text-emerald-700" },
  REVENDEUR:       { label: "Revendeur",        cls: "bg-sky-100 text-sky-700"         },
  FAMILIAL:        { label: "Familial",         cls: "bg-violet-100 text-violet-700"   },
  URGENCE:         { label: "Urgence",          cls: "bg-red-100 text-red-700"         },
  EPARGNE_PRODUIT: { label: "Épargne-Produit",  cls: "bg-amber-100 text-amber-700"     },
  FIDELITE:        { label: "Fidélité",         cls: "bg-pink-100 text-pink-700"       },
};

function packTypeBadge(type: string) {
  const d = PACK_TYPE_INFO[type] ?? { label: type, cls: "bg-slate-100 text-slate-700" };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${d.cls}`}>{d.label}</span>;
}

function versementTypeLabel(type: string) {
  const m: Record<string, string> = {
    COTISATION_INITIALE:  "Acompte",
    VERSEMENT_PERIODIQUE: "Versement",
    REMBOURSEMENT:        "Remboursement",
    BONUS:                "Bonus",
    AJUSTEMENT:           "Ajustement",
    VENTE_DIRECTE:        "Vente directe",
  };
  return m[type] ?? type;
}

function modePaiementLabel(mode: string | null) {
  const m: Record<string, string> = { ESPECES: "Espèces", VIREMENT: "Virement", CHEQUE: "Chèque" };
  return mode ? (m[mode] ?? mode) : "—";
}

function categorieLabel(cat: string | null) {
  const m: Record<string, string> = { SALAIRE: "Salaire", AVANCE: "Avance", FOURNISSEUR: "Fournisseur", CARBURANT: "Carburant", AUTRE: "Autre" };
  return cat ? (m[cat] ?? cat) : "—";
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

function KpiCard({ label, value, sub, icon: Icon, color, bg }: {
  label: string; value: string; sub?: string;
  icon: React.ElementType; color: string; bg: string;
}) {
  const h = getStatCardHue(color, bg);
  return (
    <div className={`group relative overflow-hidden ${h.solid} rounded-2xl p-5 shadow-sm border transition-all duration-300 hover:shadow-[0_14px_32px_-10px_rgba(15,23,42,0.18)] hover:-translate-y-1 animate-[fadeInUp_0.5s_ease-out_both]`}>
      <div className="flex items-start justify-between mb-3">
        <div className={`bg-white/20 text-white [&_svg]:text-white p-2.5 rounded-xl group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300`}>
          <Icon className="text-white w-5 h-5" />
        </div>
      </div>
      <p className={`text-xs font-semibold mb-1 text-white/85`}>{label}</p>
      <p className={`text-2xl font-bold leading-tight tabular-nums transition-transform duration-300 group-hover:scale-105 origin-left text-white`}>{value}</p>
      {sub && <p className="text-xs text-white/70 mt-1">{sub}</p>}
    </div>
  );
}

function TicketRecu({ data, onClose }: { data: RecuData["data"]; onClose: () => void }) {
  const handlePrint = useCallback(() => {
    const win = window.open("", "_blank", "width=400,height=650");
    if (!win) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Reçu ${data.recu.numero}</title>
    <style>
      body{font-family:monospace;font-size:12px;max-width:300px;margin:0 auto;padding:16px}
      .center{text-align:center} .bold{font-weight:bold} .big{font-size:18px}
      .line{border-top:1px dashed #333;margin:8px 0}
      .row{display:flex;justify-content:space-between;margin:3px 0}
      .total{font-size:16px;font-weight:bold}
    </style></head><body>
    <div class="center bold big">${data.entreprise.nom}</div>
    ${data.entreprise.adresse ? `<div class="center">${data.entreprise.adresse}</div>` : ""}
    ${data.entreprise.telephone ? `<div class="center">Tél: ${data.entreprise.telephone}</div>` : ""}
    <div class="line"></div>
    <div class="center bold">REÇU DE VERSEMENT</div>
    <div class="center">${data.recu.numero}</div>
    <div class="center">${new Date(data.recu.date).toLocaleString("fr-FR")}</div>
    <div class="center">Caissier: ${data.recu.caissier}</div>
    <div class="line"></div>
    <div class="row"><span>Client :</span><span class="bold">${data.client.nom}</span></div>
    ${data.client.telephone ? `<div class="row"><span>Tél :</span><span>${data.client.telephone}</span></div>` : ""}
    <div class="line"></div>
    <div class="row"><span>Pack :</span><span class="bold">${data.souscription?.packNom}</span></div>
    <div class="row"><span>Type versement :</span><span>${data.versement.typeLabel}</span></div>
    <div class="line"></div>
    <div class="row total"><span>MONTANT VERSÉ</span><span>${data.versement.montant.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="line"></div>
    <div class="row"><span>Total du pack :</span><span>${data.souscription?.montantTotal.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="row"><span>Total versé :</span><span>${data.souscription?.montantVerse.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="row bold"><span>Reste à verser :</span><span>${data.souscription?.montantRestant.toLocaleString("fr-FR")} FCFA</span></div>
    ${data.versement.notes ? `<div class="line"></div><div class="row"><span>Note :</span><span>${data.versement.notes}</span></div>` : ""}
    <div class="line"></div>
    <div class="center">Merci de votre confiance !</div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }, [data]);

  return (
    <Portal>
    <div className="modal-overlay bg-black/60 z-[300]">
      <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain shadow-xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="bg-emerald-50 p-2.5 rounded-xl"><Receipt className="text-emerald-600 w-5 h-5" /></div>
            <div>
              <p className="font-bold text-slate-800">Reçu de versement</p>
              <p className="text-xs text-slate-500">{data.recu.numero}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 font-mono text-sm space-y-1">
          <p className="text-center font-bold text-base">{data.entreprise.nom}</p>
          {data.entreprise.adresse && <p className="text-center text-xs text-slate-500">{data.entreprise.adresse}</p>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="text-center">
            <p className="font-bold">REÇU DE VERSEMENT</p>
            <p className="text-xs text-slate-500">{new Date(data.recu.date).toLocaleString("fr-FR")}</p>
            <p className="text-xs text-slate-500">Caissier : {data.recu.caissier}</p>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Client</span><span className="font-semibold">{data.client.nom}</span></div>
          {data.client.telephone && <div className="flex justify-between text-xs"><span className="text-slate-500">Tél</span><span>{data.client.telephone}</span></div>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Pack</span><span className="font-semibold">{data.souscription?.packNom}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Type</span><span>{data.versement.typeLabel}</span></div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between font-bold text-base">
            <span>MONTANT VERSÉ</span>
            <span className="text-emerald-600">{formatCurrency(data.versement.montant)}</span>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Total pack</span><span>{formatCurrency(data.souscription?.montantTotal)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Total versé</span><span>{formatCurrency(data.souscription?.montantVerse)}</span></div>
          <div className="flex justify-between text-xs font-bold"><span className="text-slate-500">Reste à payer</span><span className={data.souscription?.montantRestant > 0 ? "text-amber-600" : "text-emerald-600"}>{formatCurrency(data.souscription?.montantRestant)}</span></div>
          {data.versement.notes && (
            <>
              <div className="border-t border-dashed border-slate-300 my-3" />
              <p className="text-xs text-slate-500">Note : {data.versement.notes}</p>
            </>
          )}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <p className="text-center text-xs text-slate-400">Merci de votre confiance !</p>
        </div>
        <div className="sticky bottom-0 bg-white p-5 pt-3 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
            Fermer
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 text-white rounded-xl text-sm font-semibold hover:from-sky-700 hover:to-indigo-700 transition-all flex items-center justify-center gap-2"
          >
            <Printer size={16} />
            Imprimer
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

function TicketDecaissement({ data, onClose }: { data: RecuOperationData["data"]; onClose: () => void }) {
  const isDecaissement = data.operation.type === "DECAISSEMENT";
  const titre = isDecaissement ? "REÇU DE DÉCAISSEMENT" : "REÇU D'ENCAISSEMENT";

  const handlePrint = useCallback(() => {
    const win = window.open("", "_blank", "width=400,height=600");
    if (!win) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Reçu ${data.recu.numero}</title>
    <style>
      body{font-family:monospace;font-size:12px;max-width:300px;margin:0 auto;padding:16px}
      .center{text-align:center} .bold{font-weight:bold} .big{font-size:18px}
      .line{border-top:1px dashed #333;margin:8px 0}
      .row{display:flex;justify-content:space-between;margin:3px 0}
      .total{font-size:16px;font-weight:bold}
    </style></head><body>
    <div class="center bold big">${data.entreprise.nom}</div>
    ${data.entreprise.adresse ? `<div class="center">${data.entreprise.adresse}</div>` : ""}
    ${data.entreprise.telephone ? `<div class="center">Tél: ${data.entreprise.telephone}</div>` : ""}
    <div class="line"></div>
    <div class="center bold">${titre}</div>
    <div class="center">${data.recu.numero}</div>
    <div class="center">${new Date(data.recu.date).toLocaleString("fr-FR")}</div>
    <div class="center">Caissier: ${data.recu.caissier}</div>
    <div class="line"></div>
    <div class="row"><span>Catégorie :</span><span class="bold">${data.operation.categorieLabel}</span></div>
    <div class="row"><span>Motif :</span><span>${data.operation.motif}</span></div>
    <div class="line"></div>
    <div class="row total"><span>MONTANT</span><span>${data.operation.montant.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="line"></div>
    <div class="center">Document officiel de caisse</div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }, [data, titre]);

  return (
    <Portal>
    <div className="modal-overlay bg-black/60 z-[300]">
      <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain shadow-xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="bg-red-50 p-2.5 rounded-xl"><Receipt className="text-red-600 w-5 h-5" /></div>
            <div>
              <p className="font-bold text-slate-800">{isDecaissement ? "Reçu de décaissement" : "Reçu d'encaissement"}</p>
              <p className="text-xs text-slate-500">{data.recu.numero}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 font-mono text-sm space-y-1">
          <p className="text-center font-bold text-base">{data.entreprise.nom}</p>
          {data.entreprise.adresse && <p className="text-center text-xs text-slate-500">{data.entreprise.adresse}</p>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="text-center">
            <p className="font-bold">{titre}</p>
            <p className="text-xs text-slate-500">{new Date(data.recu.date).toLocaleString("fr-FR")}</p>
            <p className="text-xs text-slate-500">Caissier : {data.recu.caissier}</p>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Catégorie</span><span className="font-semibold">{data.operation.categorieLabel}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Motif</span><span className="text-right max-w-[160px] truncate">{data.operation.motif}</span></div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between font-bold text-base">
            <span>MONTANT</span>
            <span className="text-red-600">{formatCurrency(data.operation.montant)}</span>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <p className="text-center text-xs text-slate-400">Document officiel de caisse</p>
        </div>
        <div className="sticky bottom-0 bg-white p-5 pt-3 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
            Fermer
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 py-2.5 bg-gradient-to-r from-red-600 to-rose-600 text-white rounded-xl text-sm font-semibold hover:from-red-700 hover:to-rose-700 transition-all flex items-center justify-center gap-2"
          >
            <Printer size={16} />
            Imprimer
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

function TicketVenteDirecte({ data, onClose }: { data: RecuVenteDirecteData["data"]; onClose: () => void }) {
  const handlePrint = useCallback(() => {
    const win = window.open("", "_blank", "width=400,height=700");
    if (!win) return;
    const lignesHtml = data.lignes.map((l) =>
      `<tr>
        <td>${l.produitNom}</td>
        <td style="text-align:center">${l.quantite} ${l.unite}</td>
        <td style="text-align:right">${l.prixUnitaire.toLocaleString("fr-FR")}</td>
        <td style="text-align:right">${l.montant.toLocaleString("fr-FR")}</td>
      </tr>`
    ).join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Reçu ${data.recu.numero}</title>
    <style>
      body{font-family:monospace;font-size:12px;max-width:300px;margin:0 auto;padding:16px}
      .center{text-align:center} .bold{font-weight:bold} .big{font-size:18px}
      .line{border-top:1px dashed #333;margin:8px 0}
      .row{display:flex;justify-content:space-between;margin:3px 0}
      .total{font-size:16px;font-weight:bold}
      table{width:100%;border-collapse:collapse;font-size:11px}
      th{border-bottom:1px solid #333;text-align:left;padding:2px}
      td{padding:2px}
    </style></head><body>
    <div class="center bold big">${data.entreprise.nom}</div>
    ${data.entreprise.adresse ? `<div class="center">${data.entreprise.adresse}</div>` : ""}
    ${data.entreprise.telephone ? `<div class="center">Tél: ${data.entreprise.telephone}</div>` : ""}
    <div class="line"></div>
    <div class="center bold">REÇU DE VENTE DIRECTE</div>
    <div class="center">${data.recu.numero}</div>
    <div class="center">${new Date(data.recu.date).toLocaleString("fr-FR")}</div>
    <div class="center">Caissier: ${data.recu.caissier}</div>
    <div class="line"></div>
    <div class="row"><span>Client :</span><span class="bold">${data.client.nom}</span></div>
    ${data.client.telephone ? `<div class="row"><span>Tél :</span><span>${data.client.telephone}</span></div>` : ""}
    <div class="line"></div>
    <table>
      <thead><tr><th>Article</th><th>Qté</th><th style="text-align:right">P.U</th><th style="text-align:right">Total</th></tr></thead>
      <tbody>${lignesHtml}</tbody>
    </table>
    <div class="line"></div>
    <div class="row"><span>Sous-total :</span><span>${data.vente.montantTotal.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="row total"><span>MONTANT PAYÉ</span><span>${data.vente.montantPaye.toLocaleString("fr-FR")} FCFA</span></div>
    ${data.vente.monnaieRendue > 0 ? `<div class="row"><span>Monnaie rendue :</span><span>${data.vente.monnaieRendue.toLocaleString("fr-FR")} FCFA</span></div>` : ""}
    <div class="line"></div>
    <div class="center">Merci de votre confiance !</div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }, [data]);

  return (
    <Portal>
    <div className="modal-overlay bg-black/60 z-[300]">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm modal-panel overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-50 p-2.5 rounded-xl"><ShoppingBag className="text-indigo-600 w-5 h-5" /></div>
            <div>
              <p className="font-bold text-slate-800">Reçu de vente directe</p>
              <p className="text-xs text-slate-500">{data.recu.numero}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 font-mono text-sm space-y-1">
          <p className="text-center font-bold text-base">{data.entreprise.nom}</p>
          {data.entreprise.adresse && <p className="text-center text-xs text-slate-500">{data.entreprise.adresse}</p>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="text-center">
            <p className="font-bold">REÇU DE VENTE DIRECTE</p>
            <p className="text-xs text-slate-500">{new Date(data.recu.date).toLocaleString("fr-FR")}</p>
            <p className="text-xs text-slate-500">Caissier : {data.recu.caissier}</p>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Client</span><span className="font-semibold">{data.client.nom}</span></div>
          {data.client.telephone && <div className="flex justify-between text-xs"><span className="text-slate-500">Tél</span><span>{data.client.telephone}</span></div>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="text-left pb-1">Article</th>
                <th className="text-center pb-1">Qté</th>
                <th className="text-right pb-1">P.U</th>
                <th className="text-right pb-1">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.lignes.map((l, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-1">{l.produitNom}</td>
                  <td className="py-1 text-center">{l.quantite} {l.unite}</td>
                  <td className="py-1 text-right">{l.prixUnitaire.toLocaleString("fr-FR")}</td>
                  <td className="py-1 text-right font-semibold">{l.montant.toLocaleString("fr-FR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Sous-total</span><span>{formatCurrency(data.vente.montantTotal)}</span></div>
          <div className="flex justify-between font-bold text-base">
            <span>MONTANT PAYÉ</span>
            <span className="text-indigo-600">{formatCurrency(data.vente.montantPaye)}</span>
          </div>
          {data.vente.monnaieRendue > 0 && (
            <div className="flex justify-between text-xs"><span className="text-slate-500">Monnaie rendue</span><span>{formatCurrency(data.vente.monnaieRendue)}</span></div>
          )}
          {data.vente.notes && (
            <>
              <div className="border-t border-dashed border-slate-300 my-3" />
              <p className="text-xs text-slate-500">Note : {data.vente.notes}</p>
            </>
          )}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <p className="text-center text-xs text-slate-400">Merci de votre confiance !</p>
        </div>
        <div className="sticky bottom-0 bg-white p-5 pt-3 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
            Fermer
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-xl text-sm font-semibold hover:from-indigo-700 hover:to-violet-700 transition-all flex items-center justify-center gap-2"
          >
            <Printer size={16} />
            Imprimer
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function CaissierPage() {
  const t = useT();
  const { isAllowed, allowedPages } = usePageAccess();

  const [activeTab, setActiveTab] = useState<TabKey>("synthese");
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  // ── Recherche / filtres historique ───────────────────────────────────────
  const [searchQuery,      setSearchQuery]      = useState("");
  const [debouncedSearch,  setDebouncedSearch]  = useState("");
  const [dateDebut,        setDateDebut]        = useState("");
  const [dateFin,          setDateFin]          = useState("");
  const [filtreAujourdHui, setFiltreAujourdHui] = useState(true);

  // ── Recherche encaissement ───────────────────────────────────────────────
  const [encaissementSearch, setEncaissementSearch] = useState("");
  const [debouncedEncSearch, setDebouncedEncSearch] = useState("");
  const [showNouvelleSouscription, setShowNouvelleSouscription] = useState(false);
  const [encaissementTousStatuts, setEncaissementTousStatuts] = useState(false);

  // ── Pagination ───────────────────────────────────────────────────────────
  const [versementsPage, setVersementsPage] = useState(1);
  const [cloturePage,    setCloturePage]    = useState(1);

  // ── Modal états ──────────────────────────────────────────────────────────
  const [versementModal,       setVersementModal]       = useState(false);
  const [versementSouscriptionId, setVersementSouscriptionId] = useState(0);
  const [selectedSouscription, setSelectedSouscription] = useState<SouscriptionItem | null>(null);
  const [versementMontant,     setVersementMontant]     = useState("");
  const [versementDate,        setVersementDate]        = useState<string>("");
  const [versementNotes,       setVersementNotes]       = useState("");

  const [editDateModal,        setEditDateModal]        = useState(false);
  const [editDateVersementId,  setEditDateVersementId]  = useState(0);
  const [editDateValue,        setEditDateValue]        = useState("");
  const [editMontantValue,     setEditMontantValue]     = useState("");
  const [editMontantMax,       setEditMontantMax]       = useState(0);
  const [editNotesValue,       setEditNotesValue]       = useState("");

  const [recuModal,            setRecuModal]            = useState(false);
  const [recuData,             setRecuData]             = useState<RecuData["data"] | null>(null);
  const [recuOpModal,          setRecuOpModal]          = useState(false);
  const [recuOpData,           setRecuOpData]           = useState<RecuOperationData["data"] | null>(null);
  const [venteRecuModal,       setVenteRecuModal]       = useState(false);
  const [venteRecuData,        setVenteRecuData]        = useState<RecuVenteDirecteData["data"] | null>(null);
  const [factureVenteId,       setFactureVenteId]       = useState<number | null>(null);
  const [factureReceptionId,   setFactureReceptionId]   = useState<number | null>(null);
  const [factureCreditId,      setFactureCreditId]      = useState<number | null>(null);
  const [showProForma,         setShowProForma]         = useState(false);

  // ── Modification durée / date d'un crédit ─────────────────────────────────
  const [dureeCredit,  setDureeCredit]  = useState<{ id: number; reference: string; clientId: number; clientNom: string; statut: string; formule: string | null; montantTotal: number; montantRembourse: number; soldeRestant: number; dureeJours: number; dateDebut: string; garantie: string; observations: string } | null>(null);
  const [dureeForm,    setDureeForm]    = useState({ clientId: 0, clientNom: "", montantTotal: "", dureeJours: "", dateDebut: "", dateEcheanceFin: "", garantie: "", observations: "" });
  const [creditEditLoadingId, setCreditEditLoadingId] = useState<number | null>(null);
  const [dureeLoading, setDureeLoading] = useState(false);
  const [dureeError,   setDureeError]   = useState("");
  const [facturesPage,         setFacturesPage]         = useState(1);
  const [vcPage,               setVcPage]               = useState(1);
  const [vcSearch,             setVcSearch]             = useState("");
  const [vcSearchDebounced,    setVcSearchDebounced]    = useState("");
  const { can } = usePermissions();
  const canAnnulerCredit = can("credits", "SUPPRESSION_LOGIQUE");
  const [annulationCreditId, setAnnulationCreditId] = useState<number | null>(null);
  const [rembCreditId,         setRembCreditId]         = useState<number | null>(null);
  const [rembCredit,           setRembCredit]           = useState<{ reference: string; clientNom: string; montantTotal: number; montantRembourse: number; soldeRestant: number; montantJournalier: number | null; dateDebut: string } | null>(null);
  const [rembMontant,          setRembMontant]          = useState("");
  const [rembNotes,            setRembNotes]            = useState("");
  const [rembDate,             setRembDate]             = useState("");  // date de collecte
  const [rembJour,             setRembJour]             = useState("");  // N° de jour
  const [rembAgent,            setRembAgent]            = useState("");  // agent collecteur (User.id)
  const [notesClotureInput,    setNotesCloture]         = useState("");
  const [soldeReel,         setSoldeReel]    = useState("");

  // ── Session caisse
  const [sessionFondsCaisse, setSessionFondsCaisse] = useState("");
  const [sessionNotes,       setSessionNotes]       = useState("");
  // ── Encaissement financier
  const [opMode,    setOpMode]    = useState<"ESPECES" | "VIREMENT" | "CHEQUE">("ESPECES");
  const [opMontant, setOpMontant] = useState("");
  const [opMotif,   setOpMotif]   = useState("");

  // ── Décaissement
  const [decCategorie, setDecCategorie] = useState<"SALAIRE" | "AVANCE" | "FOURNISSEUR" | "CARBURANT" | "AUTRE">("AUTRE");
  // Sortie de caisse pour laquelle on crée la fiche de décaissement (modal partagé)
  const [ficheOp, setFicheOp] = useState<OperationCaisse | null>(null);
  // Membre bénéficiaire d'un salaire / avance / carburant (repris automatiquement sur la fiche)
  const [decBeneficiaire, setDecBeneficiaire] = useState<MembreBeneficiaire | null>(null);
  const [decMontant,   setDecMontant]   = useState("");
  const [decMotif,     setDecMotif]     = useState("");

  // ── Transfert
  const [trfOrigine,     setTrfOrigine]     = useState("Caisse principale");
  const [trfDestination, setTrfDestination] = useState("");
  const [trfMontant,     setTrfMontant]     = useState("");
  const [trfMotif,       setTrfMotif]       = useState("");

  // ── Debounce recherche historique ────────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // ── Debounce recherche encaissement ─────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => setDebouncedEncSearch(encaissementSearch), 350);
    return () => clearTimeout(t);
  }, [encaissementSearch]);

  // ── Build API URLs ───────────────────────────────────────────────────────
  const versementsParams = useMemo(() => {
    const p = new URLSearchParams({ page: String(versementsPage), limit: "15" });
    if (filtreAujourdHui) {
      p.set("aujourdHui", "true");
    } else {
      if (dateDebut) p.set("dateDebut", dateDebut);
      if (dateFin)   p.set("dateFin",   dateFin);
    }
    if (debouncedSearch) p.set("search", debouncedSearch);
    return p.toString();
  }, [versementsPage, filtreAujourdHui, dateDebut, dateFin, debouncedSearch]);

  const clotureParams = useMemo(
    () => new URLSearchParams({ page: String(cloturePage), limit: "8" }).toString(),
    [cloturePage]
  );

  const ventesDirParams = useMemo(() => {
    const p = new URLSearchParams({ page: "1", limit: "50" });
    if (filtreAujourdHui) {
      p.set("aujourdHui", "true");
    } else {
      if (dateDebut) p.set("dateDebut", dateDebut);
      if (dateFin)   p.set("dateFin",   dateFin);
    }
    if (debouncedSearch) p.set("search", debouncedSearch);
    return p.toString();
  }, [filtreAujourdHui, dateDebut, dateFin, debouncedSearch]);

  const encaissementParams = useMemo(() => {
    const p = new URLSearchParams();
    if (debouncedEncSearch) p.set("search", debouncedEncSearch);
    if (encaissementTousStatuts) p.set("statut", "TOUS");
    return p.toString();
  }, [debouncedEncSearch, encaissementTousStatuts]);

  // ── Fetches ──────────────────────────────────────────────────────────────
  const { data: dashboardRes,  refetch: refetchDashboard  } = useApi<DashboardResponse>("/api/caissier/dashboard");
  const { data: versementsRes, refetch: refetchVersements } = useApi<VersementsResponse>(`/api/caissier/versements?${versementsParams}`);
  const { data: clotureRes,    refetch: refetchCloture     } = useApi<ClotureData>(`/api/caissier/cloture?${clotureParams}`);
  const { data: packsRes,      refetch: refetchPacks       } = useApi<PacksResponse>(`/api/caissier/packs?${encaissementParams}`);
  const { data: livPacksRes                                } = useApi<{ data: ReceptionPackLivree[] }>("/api/caissier/livraisons-packs");

  const sessionActiveId = dashboardRes?.data?.sessionActive?.id;
  const operationsUrl = useMemo(
    () => sessionActiveId
      ? `/api/caissier/operations?limit=500&sessionId=${sessionActiveId}`
      : `/api/caissier/operations?limit=500&aujourdHui=true`,
    [sessionActiveId]
  );
  const { data: operationsRes, refetch: refetchOperations  } = useApi<{
    success: boolean;
    data: OperationCaisse[];
    totalsJour: { encaissements: number; decaissements: number };
    meta: { total: number; page: number; limit: number; totalPages: number };
  }>(operationsUrl);

  // Historique unifié de TOUS les encaissements (remb. crédit, versements packs,
  // ventes directes, opérations de caisse manuelles), filtrable par période.
  const histoEncUrl = useMemo(() => {
    const p = new URLSearchParams({ page: String(versementsPage), limit: "30" });
    if (searchQuery) p.set("search", searchQuery);
    if (filtreAujourdHui) p.set("aujourdHui", "true");
    else { if (dateDebut) p.set("from", dateDebut); if (dateFin) p.set("to", dateFin); }
    return `/api/caissier/historique-encaissements?${p.toString()}`;
  }, [versementsPage, searchQuery, filtreAujourdHui, dateDebut, dateFin]);
  const { data: histoEncRes, loading: histoEncLoading, refetch: refetchHistoEnc } = useApi<HistoEncResponse>(histoEncUrl);
  const histoEncStats = histoEncRes?.stats;

  // Libellé clair de la période affichée dans l'historique.
  const histoPeriodeLabel = useMemo(() => {
    const jour = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const court = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
    if (!filtreAujourdHui) {
      if (dateDebut && dateFin) return `Du ${court(dateDebut)} au ${court(dateFin)}`;
      if (dateDebut) return `Depuis le ${court(dateDebut)}`;
      if (dateFin) return `Jusqu'au ${court(dateFin)}`;
      return "Historique complet";
    }
    return `Aujourd'hui · ${jour(new Date())}`;
  }, [filtreAujourdHui, dateDebut, dateFin]);

  // Paiements d'un crédit (depuis l'onglet Crédits clients) — corrigeables/supprimables
  type PaiementCredit = {
    id: number; montant: number | string; dateRemboursement: string; statut: string;
    modePaiement: string | null; numeroJour: number | null; notes: string | null; agentCollecteurId: number | null;
    enregistrePar: { nom: string; prenom: string } | null;
  };
  const [paiementsCredit, setPaiementsCredit] = useState<{ id: number; reference: string; clientNom: string } | null>(null);
  const [paiementsList, setPaiementsList] = useState<PaiementCredit[]>([]);
  const [paiementsLoading, setPaiementsLoading] = useState(false);
  const loadPaiements = async (creditId: number) => {
    setPaiementsLoading(true);
    try {
      const r = await fetch(`/api/caissier/credits/${creditId}`);
      const j = await r.json();
      if (r.ok) setPaiementsList((j.data.remboursements ?? []) as PaiementCredit[]);
      else toast.error(j.error ?? "Erreur");
    } catch { toast.error("Erreur réseau"); }
    finally { setPaiementsLoading(false); }
  };
  const openPaiements = (c: { id: number; reference: string; client: { nom: string; prenom: string } }) => {
    setPaiementsCredit({ id: c.id, reference: c.reference, clientNom: `${c.client.prenom} ${c.client.nom}` });
    setPaiementsList([]);
    loadPaiements(c.id);
  };
  // Adapte un paiement au format de l'historique pour réutiliser la modale de correction / la suppression
  const paiementToHistoItem = (p: PaiementCredit): HistoEncItem => ({
    key: `REMB-${p.id}`, type: "REMBOURSEMENT_CREDIT", typeLabel: "Remboursement crédit", sourceId: p.id,
    client: paiementsCredit?.clientNom ?? "", libelle: `Crédit ${paiementsCredit?.reference ?? ""}`,
    reference: paiementsCredit?.reference ?? "", mode: p.modePaiement, montant: Number(p.montant), date: p.dateRemboursement,
    editable: true, numeroJour: p.numeroJour, observation: p.notes, agentCollecteurId: p.agentCollecteurId,
    creditId: paiementsCredit?.id ?? null,
  });

  // Édition d'un remboursement crédit (historique ou paiements d'un crédit) — montant inclus
  const [editRemb, setEditRemb] = useState<HistoEncItem | null>(null);
  const [editRembForm, setEditRembForm] = useState({ montant: "", dateCollecte: "", numeroJour: "", agentCollecteurId: "", observation: "" });
  const [editRembSaving, setEditRembSaving] = useState(false);
  const openEditRemb = (it: HistoEncItem) => {
    setEditRemb(it);
    setEditRembForm({
      montant: String(it.montant ?? ""),
      dateCollecte: it.date ? it.date.slice(0, 10) : "",
      numeroJour: it.numeroJour != null ? String(it.numeroJour) : "",
      agentCollecteurId: it.agentCollecteurId != null ? String(it.agentCollecteurId) : "",
      observation: it.observation ?? "",
    });
  };
  const saveEditRemb = async () => {
    if (!editRemb) return;
    const montantNum = Number(editRembForm.montant);
    if (!montantNum || montantNum <= 0) { toast.error("Montant invalide"); return; }
    setEditRembSaving(true);
    try {
      const montantChange = montantNum !== editRemb.montant;
      const r = await fetch(`/api/caissier/remboursements/${editRemb.sourceId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          montant: montantChange ? montantNum : undefined,
          dateCollecte: editRembForm.dateCollecte || undefined,
          numeroJour: editRembForm.numeroJour || undefined,
          agentCollecteurId: editRembForm.agentCollecteurId || undefined,
          observation: editRembForm.observation,
        }),
      });
      const j = await r.json();
      if (r.ok) {
        const eff = j.data?.montantEffectif;
        if (montantChange && eff != null && Number(eff) !== montantNum) {
          toast.warning(`Montant plafonné à ${formatCurrency(Number(eff))} (total du crédit atteint)`);
        } else toast.success("Remboursement corrigé");
        setEditRemb(null); refetchHistoEnc(); refetchCredits(); refetchDashboard();
        if (paiementsCredit) loadPaiements(paiementsCredit.id);
      }
      else toast.error(j.error ?? "Erreur");
    } catch { toast.error("Erreur réseau"); }
    finally { setEditRembSaving(false); }
  };

  const { data: transfertsRes, refetch: refetchTransferts  } = useApi<{
    success: boolean;
    data: TransfertCaisse[];
    totalJour: number;
    meta: { total: number; page: number; limit: number; totalPages: number };
  }>("/api/caissier/transferts?limit=50");

  const { data: ventesDirRes, refetch: refetchVentesDir } = useApi<VentesDirectesResponse>(`/api/caissier/ventes?${ventesDirParams}`);
  const { data: aConfirmerRes, refetch: refetchAConfirmer } = useApi<AConfirmerResponse>("/api/caissier/a-confirmer?limit=50");
  // Bordereaux de remise de fonds (agents terrain) en attente de billetage — juste le compteur ici,
  // le traitement se fait sur sa propre page dédiée (formulaire de comptage contradictoire).
  const { data: bordereauxRes } = useApi<{ stats: Record<string, number> }>("/api/tresorerie/bordereaux-remise");
  const nbBordereauxAConfirmer = (bordereauxRes?.stats?.SOUMIS ?? 0) + (bordereauxRes?.stats?.ECART_SIGNALE ?? 0);

  const facturesParams = useMemo(
    () => new URLSearchParams({ page: String(facturesPage), limit: "20" }).toString(),
    [facturesPage]
  );
  const { data: facturesRes, refetch: refetchFactures } = useApi<FacturesResponse>(`/api/factures?${facturesParams}`);

  // Debounce recherche ventes-crédit
  useEffect(() => {
    const t = setTimeout(() => setVcSearchDebounced(vcSearch), 350);
    return () => clearTimeout(t);
  }, [vcSearch]);

  const vcParams = useMemo(
    () => new URLSearchParams({ page: String(vcPage), limit: "20", ...(vcSearchDebounced ? { search: vcSearchDebounced } : {}) }).toString(),
    [vcPage, vcSearchDebounced]
  );
  const { data: creditsRes, refetch: refetchCredits } = useApi<{
    data: {
      id: number; reference: string; statut: string;
      montantTotal: number; montantRembourse: number; soldeRestant: number;
      montantJournalier: number | null; dureeJours: number; dateDebut: string; dateEcheanceFin: string | null;
      client: { id: number; nom: string; prenom: string; telephone: string; codeClient: string | null };
      prochaineEcheance: {
        id: number; montantDu: number; montantPaye: number;
        restant: number; dateEcheance: string; statut: string;
      } | null;
    }[];
    meta: {
      total: number; page: number; limit: number; totalPages: number;
      parMois?: Record<string, { total: number; count: number }>;
    };
  }>(`/api/caissier/credits?${vcParams}`);

  // ── Pliage des regroupements mensuels ────────────────────────────────────
  const credMonths  = useCollapsedMonths();
  const histoMonths = useCollapsedMonths();

  // ── Mutations ────────────────────────────────────────────────────────────
  const { mutate: collecterVersement, loading: collectant, error: erreurVersement } =
    useMutation<{ versement: { id: number } }, { montant: number; type: string; notes?: string ; datePaiement?: string; }>(
      `/api/caissier/packs/${versementSouscriptionId}/versement`,
      "POST",
      { successMessage: "Versement enregistré ✓" }
    );

  const { mutate: cloturerCaisse, loading: cloturant } =
    useMutation<ClotureCaisse, { notes?: string; soldeReel?: number }>(
      "/api/caissier/cloture",
      "POST",
      { successMessage: "Caisse clôturée avec succès ✓" }
    );

  const { mutate: ouvrirSession, loading: ouvrantSession } =
    useMutation<{ success: boolean; data: SessionCaisse }, { fondsCaisse: number; notes?: string }>(
      "/api/caissier/session",
      "POST",
      { successMessage: "Caisse ouverte ✓" }
    );

  const sessionPatchUrl = `/api/caissier/session/${dashboardRes?.data?.sessionActive?.id ?? 0}`;
  const { mutate: changerStatutSession, loading: changingStatut } =
    useMutation<{ success: boolean }, { action: "SUSPENDRE" | "ROUVRIR" }>(
      sessionPatchUrl,
      "PATCH",
      { successMessage: "Statut de session modifié ✓" }
    );

  const { mutate: creerOperation, loading: creantOp } =
    useMutation<{ success: boolean }, { type: string; mode?: string; categorie?: string; montant: number; motif: string; beneficiaireId?: number }>(
      "/api/caissier/operations",
      "POST",
      { successMessage: "Opération enregistrée ✓" }
    );

  const { mutate: creerTransfert, loading: creantTrf } =
    useMutation<{ success: boolean }, { origine: string; destination: string; montant: number; motif?: string }>(
      "/api/caissier/transferts",
      "POST",
      { successMessage: "Transfert enregistré ✓" }
    );

  const { data: collecteursRes } = useApi<{ data: { id: number; nom: string; prenom: string }[] }>("/api/caissier/collecteurs");
  const collecteurs = collecteursRes?.data ?? [];

  const { mutate: rembourserCredit, loading: rembLoading } =
    useMutation<unknown, { montant: number; observation?: string; numeroJour?: string; dateCollecte?: string; agentCollecteurId?: string }>(
      () => `/api/caissier/credits/${rembCreditId ?? 0}/rembourser`,
      "POST",
      { successMessage: "Remboursement enregistré ✓" }
    );

  const handleRembourserCredit = async () => {
    if (!rembCreditId || !rembMontant || Number(rembMontant) <= 0) return;
    const result = await rembourserCredit({
      montant: Number(rembMontant),
      observation: rembNotes || undefined,
      numeroJour: rembJour || undefined,
      dateCollecte: rembDate || undefined,
      agentCollecteurId: rembAgent || undefined,
    });
    if (result !== null) {
      setRembCreditId(null);
      refetchCredits();
    }
  };

  const handleAnnulerCreditCaissier = async (creditId: number) => {
    if (!confirm("Annuler ce crédit ? Les échéances non payées seront supprimées et le stock/solde réversés.")) return;
    setAnnulationCreditId(creditId);
    try {
      const r = await fetch(`/api/admin/credits/${creditId}/annuler`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ANNULE" }),
      });
      const j = await r.json();
      if (r.ok) { toast.success("Crédit annulé"); refetchCredits(); }
      else toast.error(j.message ?? "Erreur lors de l'annulation");
    } catch { toast.error("Erreur réseau"); }
    finally { setAnnulationCreditId(null); }
  };

  // ── Annulation / suppression d'une souscription pack (erreur de saisie) ────
  const [annulationSouscId, setAnnulationSouscId] = useState<number | null>(null);
  const [suppressionSouscId, setSuppressionSouscId] = useState<number | null>(null);

  const doAnnulerSouscription = async (id: number) => {
    setAnnulationSouscId(id);
    try {
      const r = await fetch(`/api/caissier/packs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ANNULER" }),
      });
      const j = await r.json();
      if (r.ok) { toast.success("Souscription annulée"); refetchPacks(); refetchDashboard(); refetchHistoEnc(); }
      else toast.error(j.error ?? "Erreur lors de l'annulation");
    } catch { toast.error("Erreur réseau"); }
    finally { setAnnulationSouscId(null); }
  };

  const handleAnnulerSouscription = (id: number) => {
    toast.warning("Annuler cette souscription ?", {
      description: "Elle disparaîtra de la liste active. Les versements déjà encaissés restent conservés (audit, clôture de caisse).",
      duration: 10000,
      action: { label: "Oui, annuler", onClick: () => doAnnulerSouscription(id) },
      cancel: { label: "Non", onClick: () => {} },
    });
  };

  const doSupprimerSouscription = async (id: number) => {
    setSuppressionSouscId(id);
    try {
      const r = await fetch(`/api/caissier/packs/${id}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) { toast.success("Souscription supprimée"); refetchPacks(); refetchDashboard(); refetchHistoEnc(); }
      else toast.error(j.error ?? "Erreur lors de la suppression");
    } catch { toast.error("Erreur réseau"); }
    finally { setSuppressionSouscId(null); }
  };

  const handleSupprimerSouscription = (id: number) => {
    toast.warning("Supprimer définitivement cette souscription ?", {
      description: "Cette action est irréversible : la souscription et tous ses versements seront effacés.",
      duration: 10000,
      action: { label: "Oui, supprimer", onClick: () => doSupprimerSouscription(id) },
      cancel: { label: "Non", onClick: () => {} },
    });
  };

  // ── Suppression d'un versement pack isolé depuis l'Historique (doublon après
  // suppression + recréation d'une souscription) ─────────────────────────────
  const [suppressionVersId, setSuppressionVersId] = useState<number | null>(null);

  const doSupprimerVersement = async (id: number) => {
    setSuppressionVersId(id);
    try {
      const r = await fetch(`/api/caissier/versements/${id}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) {
        toast.success("Versement supprimé");
        refetchHistoEnc();
        refetchPacks();
        refetchDashboard();
        refetchVersements();
      } else toast.error(j.error ?? "Erreur lors de la suppression");
    } catch { toast.error("Erreur réseau"); }
    finally { setSuppressionVersId(null); }
  };

  const handleSupprimerVersement = (it: HistoEncItem) => {
    toast.warning("Supprimer ce versement ?", {
      description: "Le montant est retiré de la souscription et les échéances sont recalculées. Irréversible.",
      duration: 10000,
      action: { label: "Oui, supprimer", onClick: () => doSupprimerVersement(it.sourceId) },
      cancel: { label: "Non", onClick: () => {} },
    });
  };

  // ── Suppression d'un remboursement crédit enregistré par erreur depuis l'Historique ──
  const [suppressionRembId, setSuppressionRembId] = useState<number | null>(null);

  const doSupprimerRemboursement = async (id: number) => {
    setSuppressionRembId(id);
    try {
      const r = await fetch(`/api/caissier/remboursements/${id}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) {
        toast.success("Remboursement supprimé");
        refetchHistoEnc();
        refetchCredits();
        refetchDashboard();
        if (paiementsCredit) loadPaiements(paiementsCredit.id);
      } else toast.error(j.error ?? "Erreur lors de la suppression");
    } catch { toast.error("Erreur réseau"); }
    finally { setSuppressionRembId(null); }
  };

  const handleSupprimerRemboursement = (it: HistoEncItem) => {
    toast.warning("Supprimer ce remboursement ?", {
      description: "Le montant est retiré de l'échéancier et du solde du crédit et du client, et le recouvrement RIA lié est annulé. Un crédit soldé peut se rouvrir. Irréversible.",
      duration: 10000,
      action: { label: "Oui, supprimer", onClick: () => doSupprimerRemboursement(it.sourceId) },
      cancel: { label: "Non", onClick: () => {} },
    });
  };

  // ── Bordereau de remboursement (accès direct depuis la liste) ───────────────
  const [bordereauData, setBordereauData] = useState<{ credit: BordereauCredit; client: BordereauClient } | null>(null);
  const [bordereauLoadingId, setBordereauLoadingId] = useState<number | null>(null);
  const openBordereau = async (id: number) => {
    setBordereauLoadingId(id);
    try {
      const r = await fetch(`/api/caissier/credits/${id}`);
      const j = await r.json();
      if (r.ok) setBordereauData({ credit: j.data as BordereauCredit, client: j.data.client as BordereauClient });
      else toast.error(j.error ?? "Erreur");
    } catch { toast.error("Erreur réseau"); }
    finally { setBordereauLoadingId(null); }
  };

  // ── Modification d'un crédit (client, montant, dates, échéance…) ─────────────
  // Ouvrable depuis la liste des crédits ET depuis l'historique des encaissements.
  const isoJour = (d: string | null | undefined) => (d ? d.slice(0, 10) : "");
  const ajouterJours = (iso: string, n: number) => {
    if (!iso || !n) return "";
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const ecartJours = (debut: string, fin: string) =>
    debut && fin ? Math.round((new Date(`${fin}T00:00:00Z`).getTime() - new Date(`${debut}T00:00:00Z`).getTime()) / 86_400_000) : 0;

  const openCreditEdit = async (creditId: number) => {
    setCreditEditLoadingId(creditId);
    try {
      const r = await fetch(`/api/caissier/credits/${creditId}`);
      const j = await r.json();
      if (!r.ok) { toast.error(j.error || "Impossible de charger le crédit"); return; }
      const c = j.data;
      if (c.statut === "REJETE" || c.statut === "ANNULE") { toast.error("Un crédit rejeté ou annulé ne peut plus être modifié"); return; }
      const clientNom = `${c.client.prenom} ${c.client.nom}`;
      const debut = isoJour(c.dateDebut);
      setDureeCredit({
        id: c.id, reference: c.reference, clientId: c.client.id, clientNom, statut: c.statut, formule: c.formule ?? null,
        montantTotal: Number(c.montantTotal), montantRembourse: Number(c.montantRembourse), soldeRestant: Number(c.soldeRestant),
        dureeJours: c.dureeJours, dateDebut: c.dateDebut, garantie: c.garantie ?? "", observations: c.observations ?? "",
      });
      setDureeForm({
        clientId: c.client.id, clientNom, montantTotal: String(Number(c.montantTotal)),
        dureeJours: String(c.dureeJours), dateDebut: debut, dateEcheanceFin: ajouterJours(debut, c.dureeJours),
        garantie: c.garantie ?? "", observations: c.observations ?? "",
      });
      setDureeError("");
    } catch { toast.error("Erreur réseau"); }
    finally { setCreditEditLoadingId(null); }
  };

  const saveDuree = async () => {
    if (!dureeCredit) return;
    const payload: Record<string, unknown> = {};
    if (dureeForm.clientId && dureeForm.clientId !== dureeCredit.clientId) payload.clientId = dureeForm.clientId;
    const montant = Number(dureeForm.montantTotal);
    if (!dureeForm.montantTotal || !(montant > 0)) { setDureeError("Le montant total doit être positif"); return; }
    if (Math.abs(montant - dureeCredit.montantTotal) >= 0.01) {
      if (montant + 0.01 < dureeCredit.montantRembourse) { setDureeError("Le montant total ne peut pas être inférieur au déjà remboursé"); return; }
      payload.montantTotal = montant;
    }
    if (!dureeForm.dateDebut) { setDureeError("Date de début requise"); return; }
    if (dureeForm.dateDebut !== isoJour(dureeCredit.dateDebut)) payload.dateDebut = dureeForm.dateDebut;
    if (!dureeCredit.formule && dureeForm.dureeJours !== String(dureeCredit.dureeJours)) {
      if (!dureeForm.dureeJours || Number(dureeForm.dureeJours) < 1) { setDureeError("La durée doit être d'au moins 1 jour (échéance après la date de début)"); return; }
      payload.dureeJours = Number(dureeForm.dureeJours);
    }
    if (dureeForm.garantie !== dureeCredit.garantie) payload.garantie = dureeForm.garantie || null;
    if (dureeForm.observations !== dureeCredit.observations) payload.observations = dureeForm.observations || null;
    if (Object.keys(payload).length === 0) { setDureeError("Aucune modification"); return; }
    setDureeLoading(true);
    setDureeError("");
    try {
      const r = await fetch(`/api/caissier/credits/${dureeCredit.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (r.ok) {
        toast.success("Crédit mis à jour");
        setDureeCredit(null); refetchCredits(); refetchHistoEnc(); refetchDashboard();
      }
      else setDureeError(j.error || "Erreur");
    } catch { setDureeError("Erreur réseau"); }
    finally { setDureeLoading(false); }
  };

  // Nombre de jours dérivé + montant attendu indicatif (montant journalier du crédit)
  const rembNbJours = rembCredit && rembCredit.montantJournalier && rembCredit.montantJournalier > 0
    ? Math.round(rembCredit.montantTotal / rembCredit.montantJournalier) : 0;

  // ── Confirmation terrain ─────────────────────────────────────────────────
  const [confirmTarget, setConfirmTarget] = useState<{ type: "versement" | "remboursement" | "vente"; id: number; label: string; montant: number } | null>(null);
  const [confirmAction, setConfirmAction] = useState<"CONFIRMER" | "REJETER">("CONFIRMER");
  const [confirmNotes,  setConfirmNotes]  = useState("");
  const [confirmLoading, setConfirmLoading] = useState(false);

  const { mutate: modifierDateVersement, loading: modifiantDate } =
    useMutation<{ success: boolean }, { datePaiement: string; montant?: number; notes?: string | null }>(
      `/api/caissier/versements/${editDateVersementId}`,
      "PATCH",
      { successMessage: "Versement corrigé ✓" }
    );

  // ── Derived data ─────────────────────────────────────────────────────────
  const dashboard    = dashboardRes?.data;
  const sessionActive = dashboard?.sessionActive ?? null;
  const versements   = versementsRes?.data ?? [];
  const jourEnCours  = clotureRes?.jourEnCours;
  const clotureHisto = clotureRes?.historique;
  const souscriptions = packsRes?.souscriptions ?? [];
  const operations  = operationsRes?.data ?? [];
  const transferts  = transfertsRes?.data ?? [];
  const ventesDir   = ventesDirRes?.data ?? [];

  // Calcul solde théorique pour la clôture
  const fondsCaisseInitial  = dashboard?.sessionActive?.fondsCaisse ?? 0;
  const versementsPacks     = jourEnCours?.montantTotal ?? 0;
  const encaissementsAutres = dashboard?.operationsJour?.encaissements ?? 0;
  const decaissementsTotal  = dashboard?.operationsJour?.decaissements ?? 0;
  const transfertsTotal     = dashboard?.operationsJour?.transferts ?? 0;
  const transfertsRecusTotal = dashboard?.operationsJour?.transfertsRecus ?? 0;
  const soldeTheorique      = fondsCaisseInitial + versementsPacks + encaissementsAutres + transfertsRecusTotal - decaissementsTotal - transfertsTotal;
  const ecartCaisse         = soldeReel !== "" ? Number(soldeReel) - soldeTheorique : null;

  // ── Handlers ─────────────────────────────────────────────────────────────
  const openVersementModal = (souscription: SouscriptionItem) => {
    setVersementSouscriptionId(souscription.id);
    setSelectedSouscription(souscription);
    const echeancesEnRetard = souscription?.echeances.filter((e) => e.statut === "EN_RETARD");
    const prochaineEcheance = souscription?.echeances.find(
      (e) => e.statut === "EN_ATTENTE" || e.statut === "EN_RETARD"
    );
    if (echeancesEnRetard.length > 1) {
      // Plusieurs retards → pré-remplir avec la somme totale des arrières
      const totalRetard = echeancesEnRetard.reduce((s, e) => s + Number(e.montant), 0);
      setVersementMontant(String(totalRetard));
    } else {
      setVersementMontant(
        prochaineEcheance
          ? String(Number(prochaineEcheance.montant))
          : String(Number(souscription?.montantRestant))
      );
    }
    setVersementNotes("");
    // Pré-remplir avec aujourd'hui
    setVersementDate(new Date().toISOString().slice(0, 10));
    setVersementModal(false);
    setVersementModal(true);
  };

  const handleCollecterVersement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSouscription || !versementMontant) return;
    const montantNum = parseFloat(versementMontant);
    if (isNaN(montantNum) || montantNum <= 0) return;
    const result = await collecterVersement({
      montant: montantNum,
      type: "VERSEMENT_PERIODIQUE",
      notes: versementNotes || undefined,
      datePaiement: versementDate || undefined, // 👈 nouveau champ
    });
    if (result) {
      setVersementModal(false);
      setSelectedSouscription(null);
      setVersementMontant("");
      setVersementNotes("");
      setVersementDate("");  // 👈 reset
      refetchDashboard();
      refetchVersements();
      refetchPacks();
      refetchHistoEnc();
      if (result.versement?.id) handleVoirRecu(result.versement.id);
    }
  };

  const handleSaveEditDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDateValue || !editMontantValue) return;
    const result = await modifierDateVersement({
      datePaiement: editDateValue,
      montant: parseFloat(editMontantValue),
      notes: editNotesValue.trim() || null,
    });
    if (result) {
      setEditDateModal(false);
      refetchVersements();
      refetchDashboard();
      refetchPacks();
      refetchHistoEnc();
    }
  };

  // Ouvre le modal de correction d'un versement pack depuis la vue unifiée.
  const openEditPack = (it: HistoEncItem) => {
    setEditDateVersementId(it.sourceId);
    setEditDateValue(it.date.slice(0, 10));
    setEditMontantValue(String(it.montant));
    setEditNotesValue(it.observation ?? "");
    setEditMontantMax(it.montantMax ?? 0);
    setEditDateModal(true);
  };

  const handleVoirRecu = useCallback(async (versementId: number) => {
    try {
      const res = await fetch(`/api/caissier/recus?versementId=${versementId}`);
      const json: RecuData = await res.json();
      if (json.success) {
        setRecuData(json.data);
        setRecuModal(true);
      }
    } catch { /* ignore */ }
  }, []);

  const handleVoirRecuOp = useCallback(async (operationId: number) => {
    try {
      const res = await fetch(`/api/caissier/recus?operationId=${operationId}`);
      const json: RecuOperationData = await res.json();
      if (json.success) {
        setRecuOpData(json.data);
        setRecuOpModal(true);
      }
    } catch { /* ignore */ }
  }, []);

  const handleVoirRecuVente = useCallback(async (venteId: number) => {
    try {
      const res = await fetch(`/api/caissier/recus?venteId=${venteId}`);
      const json: RecuVenteDirecteData = await res.json();
      if (json.success) {
        setVenteRecuData(json.data);
        setVenteRecuModal(true);
      }
    } catch { /* ignore */ }
  }, []);

  const handleCloturerCaisse = async () => {
    const result = await cloturerCaisse({
      notes: notesClotureInput || undefined,
      soldeReel: soldeReel !== "" ? Number(soldeReel) : undefined,
    });
    if (result) {
      setNotesCloture("");
      setSoldeReel("");
      refetchCloture();
      refetchDashboard();
      refetchOperations();
      refetchTransferts();
    }
  };

  const handleOuvrirSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const montant = parseFloat(sessionFondsCaisse);
    if (isNaN(montant) || montant < 0) return;
    const result = await ouvrirSession({
      fondsCaisse: montant,
      notes: sessionNotes || undefined,
    });
    if (result) {
      setSessionFondsCaisse("");
      setSessionNotes("");
      // Rafraîchir tous les onglets pour qu'ils voient la session nouvellement ouverte
      refetchDashboard();
      refetchCloture();
      refetchPacks();
      refetchVersements();
      refetchOperations();
      refetchTransferts();
    }
  };

  const handleChangerStatut = async (action: "SUSPENDRE" | "ROUVRIR") => {
    if (!sessionActive) return;
    const result = await changerStatutSession({ action });
    if (result) {
      refetchDashboard();
      refetchCloture();
      refetchOperations();
      refetchTransferts();
    }
  };

  const handleEncaisser = async (e: React.FormEvent) => {
    e.preventDefault();
    const montant = parseFloat(opMontant);
    if (isNaN(montant) || montant <= 0 || !opMotif.trim()) return;
    const result = await creerOperation({ type: "ENCAISSEMENT", mode: opMode, montant, motif: opMotif.trim() });
    if (result) {
      setOpMontant("");
      setOpMotif("");
      refetchOperations();
      refetchDashboard();
    }
  };

  const handleDecaisser = async (e: React.FormEvent) => {
    e.preventDefault();
    const montant = parseFloat(decMontant);
    if (isNaN(montant) || montant <= 0 || !decMotif.trim()) return;
    const avecMembre = ["SALAIRE", "AVANCE", "CARBURANT"].includes(decCategorie) && decBeneficiaire;
    const result = await creerOperation({
      type: "DECAISSEMENT", categorie: decCategorie, montant, motif: decMotif.trim(),
      ...(avecMembre ? { beneficiaireId: avecMembre.id } : {}),
    });
    if (result) {
      setDecMontant("");
      setDecMotif("");
      setDecBeneficiaire(null);
      refetchOperations();
      refetchDashboard();
    }
  };

  const handleTransferer = async (e: React.FormEvent) => {
    e.preventDefault();
    const montant = parseFloat(trfMontant);
    if (isNaN(montant) || montant <= 0 || !trfOrigine.trim() || !trfDestination.trim()) return;
    const result = await creerTransfert({
      origine: trfOrigine.trim(),
      destination: trfDestination.trim(),
      montant,
      motif: trfMotif.trim() || undefined,
    });
    if (result) {
      setTrfMontant("");
      setTrfMotif("");
      setTrfDestination("");
      refetchTransferts();
      refetchDashboard();
    }
  };

  const handlePrintRapport = () => {
    const win = window.open("", "_blank", "width=700,height=900");
    if (!win) return;
    const now = new Date().toLocaleString("fr-FR");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Rapport de clôture</title>
    <style>
      body{font-family:Arial,sans-serif;font-size:13px;max-width:600px;margin:0 auto;padding:24px;color:#1e293b}
      h1{font-size:20px;text-align:center;margin-bottom:4px}
      .sub{text-align:center;color:#64748b;font-size:12px;margin-bottom:24px}
      table{width:100%;border-collapse:collapse;margin-bottom:16px}
      td,th{padding:8px 12px;border-bottom:1px solid #e2e8f0}
      th{background:#f8fafc;font-size:11px;text-transform:uppercase;color:#64748b}
      .total-row td{font-weight:bold;font-size:15px;border-top:2px solid #1e293b;background:#f0fdf4}
      .right{text-align:right}
      .sign{margin-top:32px;border-top:1px solid #e2e8f0;padding-top:12px;display:flex;justify-content:space-between}
    </style></head><body>
    <h1>RAPPORT DE CLÔTURE DE CAISSE</h1>
    <div class="sub">Édité le ${now}</div>
    <table>
      <tr><th>Poste</th><th class="right">Montant (FCFA)</th></tr>
      <tr><td>Fonds de caisse initial</td><td class="right">${fondsCaisseInitial.toLocaleString("fr-FR")}</td></tr>
      <tr><td>+ Versements packs collectés</td><td class="right">${versementsPacks.toLocaleString("fr-FR")}</td></tr>
      <tr><td>+ Encaissements financiers</td><td class="right">${encaissementsAutres.toLocaleString("fr-FR")}</td></tr>
      <tr><td>− Décaissements</td><td class="right">${decaissementsTotal.toLocaleString("fr-FR")}</td></tr>
      <tr><td>− Transferts</td><td class="right">${transfertsTotal.toLocaleString("fr-FR")}</td></tr>
      <tr class="total-row"><td>= Solde théorique</td><td class="right">${soldeTheorique.toLocaleString("fr-FR")}</td></tr>
      ${soldeReel !== "" ? `<tr><td>Solde réel compté</td><td class="right">${Number(soldeReel).toLocaleString("fr-FR")}</td></tr>` : ""}
      ${ecartCaisse !== null ? `<tr><td>Écart de caisse</td><td class="right" style="color:${ecartCaisse >= 0 ? "#16a34a" : "#dc2626"}">${ecartCaisse >= 0 ? "+" : ""}${ecartCaisse.toLocaleString("fr-FR")}</td></tr>` : ""}
    </table>
    ${notesClotureInput ? `<p><strong>Notes :</strong> ${notesClotureInput}</p>` : ""}
    <div class="sign">
      <div>Caissier : ____________________</div>
      <div>Signature : ____________________</div>
    </div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 300);
  };

  const handlePrintBonTransfert = (t: TransfertCaisse) => {
    const win = window.open("", "_blank", "width=500,height=600");
    if (!win) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Bon de transfert ${t.reference}</title>
    <style>
      body{font-family:Arial,sans-serif;font-size:13px;max-width:400px;margin:0 auto;padding:20px}
      h1{font-size:16px;text-align:center;border-bottom:2px solid #1e293b;padding-bottom:8px;margin-bottom:16px}
      .row{display:flex;justify-content:space-between;margin:6px 0}
      .label{color:#64748b} .bold{font-weight:bold}
      .big{font-size:18px;font-weight:bold;color:#059669}
      .line{border-top:1px dashed #cbd5e1;margin:12px 0}
      .sign{display:flex;justify-content:space-between;margin-top:24px;font-size:12px;color:#64748b}
    </style></head><body>
    <h1>BON DE TRANSFERT</h1>
    <div class="row"><span class="label">Référence</span><span class="bold">${t.reference}</span></div>
    <div class="row"><span class="label">Date</span><span>${new Date(t.createdAt).toLocaleString("fr-FR")}</span></div>
    <div class="row"><span class="label">Opérateur</span><span>${t.operateurNom}</span></div>
    <div class="line"></div>
    <div class="row"><span class="label">Origine</span><span class="bold">${t.origine}</span></div>
    <div class="row"><span class="label">Destination</span><span class="bold">${t.destination}</span></div>
    <div class="line"></div>
    <div class="row"><span>MONTANT TRANSFÉRÉ</span><span class="big">${t.montant.toLocaleString("fr-FR")} FCFA</span></div>
    ${t.motif ? `<div class="line"></div><div class="row"><span class="label">Motif</span><span>${t.motif}</span></div>` : ""}
    <div class="sign"><div>Remis par : _______________</div><div>Reçu par : _______________</div></div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 300);
  };

  const refetchAll = () => {
    refetchDashboard();
    refetchVersements();
    refetchCloture();
    refetchPacks();
    refetchOperations();
    refetchTransferts();
    refetchVentesDir();
    refetchAConfirmer();
    refetchFactures();
  };

  // ============================================================================
  // RENDER
  // ============================================================================

  const nbAConfirmer = dashboard?.aConfirmer?.total ?? 0;

  const allTabs: { key: TabKey; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: "synthese",            label: "Synthèse",        icon: BarChart3                      },
    { key: "a_confirmer",         label: "À confirmer",     icon: CheckCircle, badge: nbAConfirmer },
    { key: "session",             label: "Session",         icon: Power                          },
    { key: "encaissement_caisse", label: "Encaissements",   icon: ArrowUpCircle                  },
    { key: "credits_clients",     label: "Crédits clients", icon: CreditCard                     },
    { key: "decaissement",        label: "Décaissements",   icon: ArrowDownCircle                },
    { key: "transferts",          label: "Transferts",      icon: ArrowLeftRight                 },
    { key: "packs",               label: "Packs & Factures de livraison", icon: Banknote          },
    { key: "historique",          label: "Historique",      icon: Clock                          },
    { key: "recus",               label: "Reçus de transactions", icon: Receipt               },
    { key: "factures",            label: "Factures",        icon: FileText                       },
    { key: "cloture",             label: "Clôture",         icon: Lock                           },
  ];
  const tabs = allTabs.filter((t) => isAllowed(t.key));

  useEffect(() => {
    if (allowedPages && !allowedPages.includes(activeTab)) {
      const first = allTabs.find((t) => allowedPages.includes(t.key));
      if (first) setActiveTab(first.key);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedPages]);

  return (
    <div className="min-h-screen bg-[#dbe7f5] font-['DM_Sans',sans-serif] lg:flex">

      {/* ── Modals ── */}
      {recuModal      && recuData      && <TicketRecu          data={recuData}      onClose={() => setRecuModal(false)} />}
      {recuOpModal    && recuOpData    && <TicketDecaissement  data={recuOpData}    onClose={() => setRecuOpModal(false)} />}
      {venteRecuModal && venteRecuData && <TicketVenteDirecte  data={venteRecuData} onClose={() => setVenteRecuModal(false)} />}
      {factureVenteId     && <FactureModal venteDirecteId={factureVenteId}       onClose={() => setFactureVenteId(null)} />}
      {factureReceptionId && <FactureModal receptionPackId={factureReceptionId} onClose={() => setFactureReceptionId(null)} />}
      {factureCreditId    && <FactureModal creditClientId={factureCreditId}      onClose={() => setFactureCreditId(null)} />}
      {ficheOp && (
        <FicheDecaissementModal
          operationInitiale={{
            source: "CAISSE", id: ficheOp.id, reference: ficheOp.reference, montant: ficheOp.montant, motif: ficheOp.motif,
            categorie: ficheOp.categorie, mode: ficheOp.mode, date: ficheOp.createdAt, operateurNom: ficheOp.operateurNom, pointDeVente: null,
            beneficiaire: ficheOp.beneficiaire ? { id: ficheOp.beneficiaire.id, nom: ficheOp.beneficiaire.nom, prenom: ficheOp.beneficiaire.prenom, telephone: ficheOp.beneficiaire.telephone ?? null } : null,
          }}
          onClose={() => setFicheOp(null)}
          onDone={() => { setFicheOp(null); refetchOperations(); }}
        />
      )}
      {showNouvelleSouscription && (
        <ModalNouvelleSouscriptionPack
          packs={packsRes?.packs ?? []}
          onClose={() => setShowNouvelleSouscription(false)}
          onSuccess={() => { refetchPacks(); refetchDashboard(); refetchHistoEnc(); }}
        />
      )}

      {bordereauData && (
        <BordereauRemboursement
          credit={bordereauData.credit}
          client={bordereauData.client}
          onClose={() => setBordereauData(null)}
        />
      )}

      {/* ── Modal : modifier la durée / date du crédit ─────────────────────────── */}
      {dureeCredit && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[200]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-lg shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-amber-600" /> Modifier le crédit
              </h3>
              <button onClick={() => setDureeCredit(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {dureeError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />{dureeError}
                </div>
              )}
              <CreditRappelInfo
                reference={dureeCredit.reference}
                clientNom={dureeCredit.clientNom}
                dateDebut={dureeCredit.dateDebut}
                montantTotal={dureeCredit.montantTotal}
                montantRembourse={dureeCredit.montantRembourse}
                soldeRestant={dureeCredit.soldeRestant}
              />
              {dureeCredit.montantRembourse > 0 && (
                <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 text-xs text-orange-700 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  Ce crédit a déjà des remboursements ({formatCurrency(dureeCredit.montantRembourse)}) : l&apos;échéancier sera régénéré et le déjà-payé réimputé. Le montant total ne peut pas descendre sous ce déjà-payé.
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Client <span className="text-red-500">*</span></label>
                <ClientSearchSelect
                  apiBase="/api/caissier/clients"
                  clientId={dureeForm.clientId}
                  nom={dureeForm.clientNom}
                  onSelect={(c) => setDureeForm(f => ({ ...f, clientId: c.id, clientNom: c.nom }))}
                />
                {dureeForm.clientId !== dureeCredit.clientId && (
                  <p className="text-[11px] text-amber-700 mt-1">Le crédit, son solde dû et ses remboursements passeront sur ce client.</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant total (FCFA) <span className="text-red-500">*</span></label>
                <input type="number" min={0} step="1" value={dureeForm.montantTotal}
                  onChange={(e) => setDureeForm(f => ({ ...f, montantTotal: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                {Number(dureeForm.montantTotal) > 0 && Number(dureeForm.dureeJours) > 0 && (
                  <p className="text-[11px] text-gray-500 mt-1">
                    ≈ {formatCurrency(Math.ceil(Number(dureeForm.montantTotal) / Number(dureeForm.dureeJours)))} / jour · reste à payer {formatCurrency(Math.max(0, Number(dureeForm.montantTotal) - dureeCredit.montantRembourse))}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de début <span className="text-red-500">*</span></label>
                  <input type="date" value={dureeForm.dateDebut}
                    onChange={(e) => setDureeForm(f => ({ ...f, dateDebut: e.target.value, dateEcheanceFin: ajouterJours(e.target.value, Number(f.dureeJours)) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Durée (jours)</label>
                  <input type="number" min={1} value={dureeForm.dureeJours} disabled={!!dureeCredit.formule}
                    onChange={(e) => setDureeForm(f => ({ ...f, dureeJours: e.target.value, dateEcheanceFin: ajouterJours(f.dateDebut, Number(e.target.value)) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Échéance finale</label>
                  <input type="date" value={dureeForm.dateEcheanceFin} min={ajouterJours(dureeForm.dateDebut, 1)} disabled={!!dureeCredit.formule}
                    onChange={(e) => setDureeForm(f => ({ ...f, dateEcheanceFin: e.target.value, dureeJours: String(ecartJours(f.dateDebut, e.target.value)) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60" />
                </div>
              </div>
              {dureeCredit.formule && (
                <p className="text-[11px] text-gray-500">Formule {dureeCredit.formule === "QUINZAINE" ? "Quinzaine" : "Trentaine"} : la durée est fixée par la formule ; seule la date de début déplace l&apos;échéance.</p>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Garantie</label>
                <input type="text" value={dureeForm.garantie}
                  onChange={(e) => setDureeForm(f => ({ ...f, garantie: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observations</label>
                <textarea rows={2} value={dureeForm.observations}
                  onChange={(e) => setDureeForm(f => ({ ...f, observations: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-5 py-4 sticky bottom-0 bg-white flex-wrap border-t border-gray-100">
              <button onClick={() => setDureeCredit(null)} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Annuler</button>
              <button onClick={saveDuree} disabled={dureeLoading}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-amber-600 hover:bg-amber-700 rounded-lg font-medium disabled:opacity-50">
                {dureeLoading ? <><Loader2 className="w-4 h-4 animate-spin" />Traitement…</> : "Enregistrer"}
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}

      {/* ── Modal paiements d'un crédit (corriger / supprimer un remboursement) ── */}
      {paiementsCredit && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[150]" onClick={() => setPaiementsCredit(null)}>
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-xl modal-panel flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div>
                <h3 className="font-bold text-gray-900">Paiements — {paiementsCredit.reference}</h3>
                <p className="text-xs text-gray-500">{paiementsCredit.clientNom}</p>
              </div>
              <button onClick={() => setPaiementsCredit(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="overflow-y-auto">
              {paiementsLoading ? (
                <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
              ) : paiementsList.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">Aucun remboursement enregistré</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>{["Date", "Montant", "Jour", "Mode", "Statut", ""].map((h) => (
                        <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                      ))}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paiementsList.map((p) => {
                        const modifiable = p.statut !== "REJETE";
                        return (
                          <tr key={p.id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 text-xs text-slate-600">{formatDate(p.dateRemboursement)}</td>
                            <td className="px-4 py-2.5 font-bold text-emerald-600">{formatCurrency(Number(p.montant))}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-500">{p.numeroJour ?? "—"}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-500">{p.modePaiement ? modePaiementLabel(p.modePaiement) : "—"}</td>
                            <td className="px-4 py-2.5 text-xs">
                              <span className={`px-2 py-0.5 rounded-full font-medium ${p.statut === "CONFIRME" ? "bg-emerald-100 text-emerald-700" : p.statut === "REJETE" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                                {p.statut === "CONFIRME" ? "Confirmé" : p.statut === "REJETE" ? "Rejeté" : "En attente"}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              {modifiable && (
                                <div className="flex items-center gap-1">
                                  <button onClick={() => openEditRemb(paiementToHistoItem(p))} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg" title="Corriger le remboursement"><Pencil size={14} /></button>
                                  <button
                                    onClick={() => handleSupprimerRemboursement(paiementToHistoItem(p))}
                                    disabled={suppressionRembId === p.id}
                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                                    title="Supprimer ce remboursement"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
        </Portal>
      )}

      {/* ── Modal correction d'un remboursement crédit (historique ou paiements d'un crédit) ── */}
      {editRemb && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[200]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2"><Pencil size={18} className="text-amber-600" /> Corriger le remboursement</h3>
              <button onClick={() => setEditRemb(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
                {editRemb.client} · {editRemb.libelle} · <span className="font-semibold text-gray-700">{formatCurrency(editRemb.montant)}</span>
                <span className="block text-[11px] text-amber-600 mt-0.5">Corriger le montant recalcule automatiquement le crédit (échéancier, solde) et le recouvrement RIA.</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant encaissé (FCFA)</label>
                <input type="number" min={1} value={editRembForm.montant} onChange={(e) => setEditRembForm((f) => ({ ...f, montant: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de collecte</label>
                  <input type="date" value={editRembForm.dateCollecte} onChange={(e) => setEditRembForm((f) => ({ ...f, dateCollecte: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">N° de jour</label>
                  <input type="number" min={1} value={editRembForm.numeroJour} onChange={(e) => setEditRembForm((f) => ({ ...f, numeroJour: e.target.value }))}
                    placeholder="—" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Agent collecteur</label>
                <select value={editRembForm.agentCollecteurId} onChange={(e) => setEditRembForm((f) => ({ ...f, agentCollecteurId: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500">
                  <option value="">— Inchangé / aucun —</option>
                  {collecteurs.map((c) => <option key={c.id} value={c.id}>{c.prenom} {c.nom}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observation</label>
                <textarea rows={2} value={editRembForm.observation} onChange={(e) => setEditRembForm((f) => ({ ...f, observation: e.target.value }))}
                  placeholder="Commentaire…" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-5 py-4 sticky bottom-0 bg-white flex-wrap border-t border-gray-100">
              <button onClick={() => setEditRemb(null)} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Annuler</button>
              <button onClick={saveEditRemb} disabled={editRembSaving}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-amber-600 hover:bg-amber-700 rounded-lg font-medium disabled:opacity-50">
                {editRembSaving ? <><Loader2 className="w-4 h-4 animate-spin" />Enregistrement…</> : <>Enregistrer</>}
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}

      {/* ── Modal remboursement crédit au comptoir ── */}
      {rembCreditId !== null && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[200]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-sm shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Banknote className="w-5 h-5 text-emerald-600" />
                Remboursement au comptoir
              </h3>
              <button onClick={() => setRembCreditId(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {rembCredit && (
                <CreditRappelInfo
                  reference={rembCredit.reference}
                  clientNom={rembCredit.clientNom}
                  dateDebut={rembCredit.dateDebut}
                  montantTotal={rembCredit.montantTotal}
                  montantRembourse={rembCredit.montantRembourse}
                  soldeRestant={rembCredit.soldeRestant}
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de collecte</label>
                  <input type="date" value={rembDate} onChange={(e) => setRembDate(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">N° de jour</label>
                  <select value={rembJour} onChange={(e) => setRembJour(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="">—</option>
                    {Array.from({ length: rembNbJours }, (_, i) => i + 1).map((j) => (
                      <option key={j} value={j}>Jour {j}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Agent collecteur</label>
                <select value={rembAgent} onChange={(e) => setRembAgent(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  <option value="">— Moi-même —</option>
                  {collecteurs.map((a) => (
                    <option key={a.id} value={a.id}>{a.prenom} {a.nom}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant attendu</label>
                <input type="text" readOnly
                  value={rembCredit?.montantJournalier ? formatCurrency(rembCredit.montantJournalier) : "—"}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-100 text-gray-500" />
                <p className="text-[11px] text-gray-400 mt-1">Montant journalier indicatif — l&apos;échéance exacte du jour est recalculée à l&apos;enregistrement.</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Montant encaissé (FCFA) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number" min="1" value={rembMontant}
                  onChange={(e) => setRembMontant(e.target.value)}
                  placeholder="Ex : 5 000"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observation (optionnel)</label>
                <textarea rows={2} value={rembNotes} onChange={(e) => setRembNotes(e.target.value)}
                  placeholder="Commentaire…"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-5 py-4 sticky bottom-0 bg-white flex-wrap border-t border-gray-100">
              <button onClick={() => setRembCreditId(null)}
                className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Annuler
              </button>
              <button onClick={handleRembourserCredit}
                disabled={rembLoading || !rembMontant || Number(rembMontant) <= 0}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg font-medium disabled:opacity-50">
                {rembLoading
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Traitement…</>
                  : <>Confirmer</>}
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}
      {showProForma       && <FactureModal proFormaMode searchClientsUrl="/api/caissier/clients" searchProduitsUrl="/api/caissier/produits" onClose={() => setShowProForma(false)} />}

      {/* Modal Versement */}
      {versementModal && selectedSouscription && (
        <Portal>
        <div className="modal-overlay bg-black/60 z-[300]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-emerald-50 p-3 rounded-xl"><Banknote className="text-emerald-600 w-6 h-6" /></div>
                <div>
                  <h2 className="text-xl font-bold text-slate-800">Encaisser un versement</h2>
                  <p className="text-sm text-slate-500">
                    {selectedSouscription?.client
                      ? `${selectedSouscription?.client.prenom} ${selectedSouscription?.client.nom}`
                      : selectedSouscription?.user
                      ? `${selectedSouscription?.user.prenom} ${selectedSouscription?.user.nom}`
                      : "—"}
                    {" · "}
                    {selectedSouscription?.pack.nom}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setVersementModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>

            {erreurVersement && (
              <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2">
                <AlertCircle className="text-red-500 w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-red-700 text-sm">{erreurVersement}</p>
              </div>
            )}

            <form onSubmit={handleCollecterVersement} className="p-6 space-y-4">
              {/* Résumé souscription */}
              <div className="bg-slate-50 rounded-xl p-4 space-y-2 border border-slate-200">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Montant total</span>
                  <span className="font-semibold">{formatCurrency(Number(selectedSouscription?.montantTotal))}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Déjà versé</span>
                  <span className="font-semibold text-emerald-600">{formatCurrency(Number(selectedSouscription?.montantVerse))}</span>
                </div>
                <div className="flex justify-between text-sm font-bold">
                  <span className="text-slate-600">Reste à payer</span>
                  <span className="text-amber-600">{formatCurrency(Number(selectedSouscription?.montantRestant))}</span>
                </div>
                {selectedSouscription?.echeances.length > 0 && (() => {
                  const enRetard = selectedSouscription?.echeances.filter((e) => e.statut === "EN_RETARD");
                  const prochaine = selectedSouscription?.echeances[0];
                  if (enRetard.length > 1) {
                    const totalRetard = enRetard.reduce((s, e) => s + Number(e.montant), 0);
                    return (
                      <div className="pt-1 border-t border-red-200 bg-red-50 rounded-lg px-2 py-1.5 mt-1">
                        <p className="text-xs text-red-600 font-semibold">
                          ⚠ {enRetard.length} échéances en retard — Total dû : {formatCurrency(totalRetard)}
                        </p>
                      </div>
                    );
                  }
                  return (
                    <div className="pt-1 border-t border-slate-200">
                      <p className="text-xs text-slate-500">
                        Prochaine échéance ({prochaine.statut === "EN_RETARD" ? (
                          <span className="text-red-500 font-medium">EN RETARD</span>
                        ) : (
                          <span>le {formatDate(prochaine.datePrevue)}</span>
                        )}) : {formatCurrency(Number(prochaine.montant))}
                      </p>
                    </div>
                  );
                })()}
              </div>

              {/* Montant */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Montant versé (FCFA)</label>
                <input
                  type="number"
                  min="1"
                  max={Number(selectedSouscription?.montantRestant)}
                  step="1"
                  value={versementMontant}
                  onChange={(e) => setVersementMontant(e.target.value)}
                  required
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                  placeholder="Ex : 5000"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Notes (optionnel)</label>
                <input
                  type="text"
                  value={versementNotes}
                  onChange={(e) => setVersementNotes(e.target.value)}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                  placeholder="Ex : paiement espèces"
                />
              </div>

              {/* Date de collecte */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Date de collecte
                </label>
                <input
                  type="date"
                  value={versementDate}
                  onChange={(e) => setVersementDate(e.target.value)}
                  max={new Date().toISOString().slice(0, 10)}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                />
                {versementDate && versementDate !== new Date().toISOString().slice(0, 10) && (
                  <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                    <AlertCircle size={12} />
                    Collecte antérieure enregistrée au {new Date(versementDate).toLocaleDateString("fr-FR")}
                  </p>
                )}
              </div>

              {/* Récapitulatif */}
              {versementMontant && Number(versementMontant) > 0 && (
                <div className="rounded-xl p-4 border bg-emerald-50 border-emerald-200 flex justify-between items-center">
                  <span className="text-sm font-medium text-slate-700">Montant à encaisser</span>
                  <span className="text-2xl font-bold text-emerald-700">{formatCurrency(Number(versementMontant))}</span>
                </div>
              )}

              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 px-6 pb-6 pt-3 bg-white border-t border-slate-100">
              <button
                type="submit"
                disabled={collectant}
                className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl hover:from-emerald-700 hover:to-teal-700 transition-all font-semibold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {collectant ? (
                  <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Enregistrement...</>
                ) : (
                  <><CheckCircle size={18} />Valider le versement</>
                )}
              </button>
              </div>
            </form>
          </div>
        </div>
        </Portal>
      )}

      {/* Modal Modifier un versement (date + montant) */}
      {editDateModal && (
        <Portal>
        <div className="modal-overlay bg-black/60 z-[300]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-sm shadow-xl">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-amber-50 p-3 rounded-xl"><Pencil className="text-amber-600 w-5 h-5" /></div>
                <div>
                  <h2 className="text-lg font-bold text-slate-800">Corriger le versement</h2>
                  <p className="text-xs text-slate-500">Versement #{editDateVersementId}</p>
                </div>
              </div>
              <button
                onClick={() => setEditDateModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEditDate} className="p-6 space-y-4">
              {/* Montant */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Montant versé (FCFA)
                </label>
                <input
                  type="number"
                  min="1"
                  max={editMontantMax > 0 ? editMontantMax : undefined}
                  step="1"
                  value={editMontantValue}
                  onChange={(e) => setEditMontantValue(e.target.value)}
                  required
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm"
                />
                {editMontantMax > 0 && (
                  <p className="text-xs text-slate-400 mt-1">Max : {formatCurrency(editMontantMax)}</p>
                )}
              </div>

              {/* Date */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Date de paiement
                </label>
                <input
                  type="date"
                  value={editDateValue}
                  onChange={(e) => setEditDateValue(e.target.value)}
                  max={new Date().toISOString().slice(0, 10)}
                  required
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm"
                />
                {editDateValue && editDateValue !== new Date().toISOString().slice(0, 10) && (
                  <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                    <AlertTriangle size={12} />
                    Collecte antérieure au {new Date(editDateValue).toLocaleDateString("fr-FR")}
                  </p>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Note (facultatif)
                </label>
                <textarea
                  value={editNotesValue}
                  onChange={(e) => setEditNotesValue(e.target.value)}
                  rows={2}
                  placeholder="Correction, remarque…"
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm resize-none"
                />
              </div>

              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 px-6 pb-6 pt-3 bg-white border-t border-slate-100 flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditDateModal(false)}
                  className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  {t('btn_cancel')}
                </button>
                <button
                  type="submit"
                  disabled={modifiantDate}
                  className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {modifiantDate ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <><CheckCircle size={16} />Enregistrer</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
        </Portal>
      )}

      {/* Overlay sidebar (mobile) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-emerald-950 bg-gradient-to-b from-emerald-800 to-emerald-950 text-white flex flex-col transition-transform duration-200 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:z-auto lg:flex-shrink-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Logo centré — la sidebar occupe toute la hauteur de l'écran et porte le logo */}
        <div className="flex-shrink-0 flex justify-center bg-white border-b border-white/10 py-2">
          <SidebarLogo className="h-36" />
        </div>
        <div className="h-16 flex items-center justify-between gap-3 px-5 border-b border-white/10 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">

            <DashboardBackButton />
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 bg-white/15 rounded-lg flex items-center justify-center flex-shrink-0">
                <Banknote className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-base font-bold truncate">Caisse</h1>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white/70 hover:text-white flex-shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => { setActiveTab(tab.key); setSidebarOpen(false); }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  activeTab === tab.key
                    ? "bg-white/15 text-white shadow-inner"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon size={17} />
                <span className="flex-1 text-left">{tab.label}</span>
                {tab.badge != null && tab.badge > 0 && (
                  <span className={`min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[11px] font-bold px-1 ${
                    activeTab === tab.key ? "bg-white text-emerald-700" : "bg-amber-500 text-white"
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Colonne principale */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="topbar-couleur shadow-sm border-b border-slate-200 sticky top-0 z-30">
          <div className="px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 text-slate-500 hover:text-slate-700"
              >
                <Menu size={22} />
              </button>
              <div className="hidden lg:block" />
              <div className="flex items-center gap-3">
                <MessagesLink />
                <CongesNavButton />
                <NotificationBell href="/dashboard/user/notifications" />
                <AccountMenuButton settingsHref="/dashboard/user/parametres" catalogueHref="/dashboard/user/catalogue" inline />
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1600px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* ── Header page ── */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-3xl font-bold text-slate-800 mb-1">Caisse</h2>
            <p className="text-slate-500">Encaissements, décaissements et gestion de la session de caisse</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={refetchAll}
              className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors bg-white border border-slate-200 shadow-sm"
              title="Actualiser"
            >
              <RefreshCw size={18} />
            </button>
            <button
              onClick={() => setActiveTab("packs")}
              className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl text-sm font-semibold hover:from-emerald-700 hover:to-teal-700 transition-all shadow-sm flex items-center gap-2"
            >
              <Plus size={16} />
              Encaisser
            </button>
            <UserPdvBadge />
            {isAllowed("comptes-courants") && (
              <Link href="/dashboard/admin/comptes-courants"
                className="px-3 py-2 bg-white border border-emerald-200 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-50 transition-all shadow-sm flex items-center gap-2">
                <Wallet size={16} />
                Comptes courants
              </Link>
            )}
          </div>
        </div>

        {/* ── Alertes prioritaires (uniquement sur l'onglet par défaut) ── */}
        {activeTab === "synthese" && (dashboard?.alertes ?? []).length > 0 && (
          <div className="space-y-2">
            {dashboard!.alertes.map((a, i) => (
              <div key={i} className={`flex items-center gap-3 p-3 rounded-xl border text-sm font-medium ${alertBg(a.type)}`}>
                {alertIcon(a.type)}
                <span className="text-slate-700">{a.message}</span>
              </div>
            ))}
          </div>
        )}

        {/* ============================================================
            TAB : SYNTHÈSE
        ============================================================ */}
        {activeTab === "synthese" && (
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
        )}
        {/* ============================================================
            TAB : SESSION DE CAISSE
        ============================================================ */}
        {activeTab === "session" && (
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
        )}

        {/* ============================================================
            TAB : ENCAISSEMENTS FINANCIERS
        ============================================================ */}
        {activeTab === "encaissement_caisse" && (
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
        )}

        {/* ============================================================
            TAB : DÉCAISSEMENTS
        ============================================================ */}
        {activeTab === "decaissement" && (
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
        )}

        {/* ============================================================
            TAB : TRANSFERTS
        ============================================================ */}
        {activeTab === "transferts" && (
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
        )}

        {/* ============================================================
            TAB : ENCAISSEMENT
        ============================================================ */}
        {activeTab === "packs" && (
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
        )}

        {/* ============================================================
            TAB : HISTORIQUE
        ============================================================ */}
        {activeTab === "historique" && (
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
        )}

        {/* ============================================================
            TAB : REÇUS
        ============================================================ */}
        {activeTab === "recus" && (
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
        )}

        {/* ============================================================
            TAB : FACTURES
        ============================================================ */}
        {activeTab === "factures" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <FileText size={20} className="text-sky-600" />
                  Factures
                </h3>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-slate-500">{facturesRes?.meta.total ?? 0} facture(s)</span>
                  <button
                    onClick={refetchFactures}
                    className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <RefreshCw size={16} />
                  </button>
                </div>
              </div>
              {(facturesRes?.data ?? []).length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <FileText className="w-12 h-12 mx-auto mb-3 text-slate-200" />
                  <p className="text-sm">Aucune facture enregistrée</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        {["Numéro", "Client", "Type", "Montant TTC", "Payé", "Statut", "Date", ""].map((h) => (
                          <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {facturesRes!.data.map((f) => {
                        const typeColors: Record<string, string> = {
                          COMPTANT: "bg-emerald-100 text-emerald-700",
                          CREDIT:   "bg-sky-100 text-sky-700",
                          PRO_FORMA:"bg-violet-100 text-violet-700",
                        };
                        const statutColors: Record<string, string> = {
                          EMISE:    "bg-blue-100 text-blue-700",
                          PAYEE:    "bg-emerald-100 text-emerald-700",
                          ANNULEE:  "bg-red-100 text-red-700",
                          EN_ATTENTE: "bg-amber-100 text-amber-700",
                        };
                        return (
                          <tr key={f.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-5 py-3.5 font-mono text-xs text-slate-600 font-semibold">{f.numero}</td>
                            <td className="px-5 py-3.5 text-slate-800 font-medium max-w-[140px] truncate">{f.clientNom}</td>
                            <td className="px-5 py-3.5">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${typeColors[f.type] ?? "bg-slate-100 text-slate-600"}`}>
                                {f.type === "PRO_FORMA" ? "Pro-forma" : f.type === "COMPTANT" ? "Comptant" : "Crédit"}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 font-bold text-slate-800">{formatCurrency(f.montantTTC)}</td>
                            <td className="px-5 py-3.5 text-slate-600">{formatCurrency(f.montantPaye)}</td>
                            <td className="px-5 py-3.5">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statutColors[f.statut] ?? "bg-slate-100 text-slate-600"}`}>
                                {f.statut}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-xs text-slate-500">{formatDate(f.dateEmission)}</td>
                            <td className="px-5 py-3.5">
                              <button
                                onClick={() => {
                                  if (f.creditClientId) setFactureCreditId(f.creditClientId);
                                  else if (f.venteDirecteId) setFactureVenteId(f.venteDirecteId);
                                }}
                                disabled={!f.creditClientId && !f.venteDirecteId}
                                className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors disabled:opacity-30"
                                title="Voir la facture"
                              >
                                <Eye size={15} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {facturesRes && facturesRes.meta.totalPages > 1 && (
                <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
                  <p className="text-sm text-slate-400">Page {facturesRes.meta.page} / {facturesRes.meta.totalPages}</p>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setFacturesPage((p) => Math.max(1, p - 1))} disabled={facturesPage <= 1} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                      <ChevronLeft size={14} />
                    </button>
                    <span className="px-3 py-1 bg-slate-800 text-white rounded-lg text-sm">{facturesPage}</span>
                    <button onClick={() => setFacturesPage((p) => Math.min(facturesRes.meta.totalPages, p + 1))} disabled={facturesPage >= facturesRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>

          </div>
        )}

        {/* ============================================================
            TAB : CRÉDITS CLIENTS — recouvrement / remboursement des crédits clients
        ============================================================ */}
        {activeTab === "credits_clients" && (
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
        )}

        {/* ============================================================
            TAB : CLÔTURE
        ============================================================ */}
        {activeTab === "cloture" && (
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
        )}

        {/* ============================================================
            TAB : À CONFIRMER
        ============================================================ */}
        {activeTab === "a_confirmer" && (
          <div className="space-y-6">
            {/* Modal confirmation / rejet */}
            {confirmTarget && (
              <Portal>
              <div className="modal-overlay bg-black/60 z-[300]">
                <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-md shadow-xl">
                  <div className="flex items-center justify-between p-6 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className={`${confirmAction === "CONFIRMER" ? "bg-emerald-50" : "bg-red-50"} p-3 rounded-xl`}>
                        {confirmAction === "CONFIRMER"
                          ? <CheckCircle className="text-emerald-600 w-6 h-6" />
                          : <XCircle className="text-red-500 w-6 h-6" />}
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-slate-800">
                          {confirmAction === "CONFIRMER" ? "Confirmer l'opération" : "Rejeter l'opération"}
                        </h2>
                        <p className="text-sm text-slate-500">{confirmTarget.label}</p>
                      </div>
                    </div>
                    <button onClick={() => { setConfirmTarget(null); setConfirmNotes(""); }} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                      <X size={20} />
                    </button>
                  </div>
                  <div className="p-6 space-y-4">
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-center">
                      <p className="text-xs text-slate-500 mb-1">Montant</p>
                      <p className="text-2xl font-bold text-slate-800">{formatCurrency(confirmTarget.montant)}</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1.5">
                        {confirmAction === "REJETER" ? "Motif du rejet (obligatoire)" : "Notes (optionnel)"}
                      </label>
                      <textarea
                        value={confirmNotes}
                        onChange={(e) => setConfirmNotes(e.target.value)}
                        rows={3}
                        placeholder={confirmAction === "REJETER" ? "Ex: Montant incorrect, client non identifié..." : ""}
                        className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="sticky bottom-0 z-10 -mx-6 -mb-6 px-6 pb-6 pt-3 bg-white border-t border-slate-100 flex gap-3">
                      <button
                        onClick={() => { setConfirmTarget(null); setConfirmNotes(""); }}
                        className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors"
                      >
                        Annuler
                      </button>
                      <button
                        disabled={confirmLoading || (confirmAction === "REJETER" && !confirmNotes.trim())}
                        onClick={async () => {
                          if (!confirmTarget) return;
                          setConfirmLoading(true);
                          try {
                            const url = confirmTarget.type === "versement"
                              ? `/api/caissier/versements/${confirmTarget.id}/confirmer`
                              : confirmTarget.type === "remboursement"
                              ? `/api/caissier/remboursements/${confirmTarget.id}/confirmer`
                              : `/api/caissier/ventes/${confirmTarget.id}/confirmer`;
                            const res = await fetch(url, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: confirmAction, notes: confirmNotes || undefined }),
                            });
                            if (res.ok) {
                              setConfirmTarget(null);
                              setConfirmNotes("");
                              refetchAConfirmer();
                              refetchDashboard();
                              refetchVersements();
                            }
                          } finally {
                            setConfirmLoading(false);
                          }
                        }}
                        className={`flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-all disabled:opacity-50 ${
                          confirmAction === "CONFIRMER"
                            ? "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700"
                            : "bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700"
                        }`}
                      >
                        {confirmLoading ? "..." : confirmAction === "CONFIRMER" ? "Confirmer" : "Rejeter"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              </Portal>
            )}

            {/* Bordereaux de remise de fonds (agents terrain) — billetage contradictoire */}
            <a href="/dashboard/user/caissiers/bordereaux-remise"
              className="flex items-center justify-between bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60 hover:border-teal-300 hover:shadow-md transition-all">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-teal-50 rounded-xl"><Wallet size={22} className="text-teal-600" /></div>
                <div>
                  <h3 className="font-bold text-slate-800 text-lg">Bordereaux de remise de fonds</h3>
                  <p className="text-sm text-slate-500">Comptage contradictoire du billetage remis par les agents terrain</p>
                </div>
              </div>
              {nbBordereauxAConfirmer > 0 && (
                <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2.5 py-1 rounded-full">{nbBordereauxAConfirmer} à traiter</span>
              )}
            </a>

            {/* Versements EN_ATTENTE */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-bold text-slate-800 flex items-center gap-2 text-lg">
                  <Banknote size={22} className="text-emerald-500" />
                  Versements packs à confirmer
                  {(aConfirmerRes?.meta.totalVersements ?? 0) > 0 && (
                    <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5 rounded-full">
                      {aConfirmerRes!.meta.totalVersements}
                    </span>
                  )}
                </h3>
                <button onClick={refetchAConfirmer} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                  <RefreshCw size={16} />
                </button>
              </div>
              {(aConfirmerRes?.data.versements ?? []).length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <CheckCircle size={36} className="mx-auto mb-2 text-emerald-300" />
                  <p className="text-sm">Aucun versement en attente</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Client</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Pack</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Collecté par</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Date</th>
                        <th className="text-right py-3 text-slate-500 font-semibold text-xs uppercase">Montant</th>
                        <th className="text-center py-3 text-slate-500 font-semibold text-xs uppercase">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aConfirmerRes!.data.versements.map((v) => (
                        <tr key={v.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                          <td className="py-3 font-medium text-slate-800">{v.client}</td>
                          <td className="py-3 text-slate-600">{v.pack}</td>
                          <td className="py-3 text-slate-500 text-xs">{v.collectePar}</td>
                          <td className="py-3 text-slate-500 text-xs">{formatDateTime(v.date)}</td>
                          <td className="py-3 text-right font-bold text-slate-800">{formatCurrency(v.montant)}</td>
                          <td className="py-3">
                            <div className="flex justify-center gap-2">
                              <button
                                onClick={() => { setConfirmAction("CONFIRMER"); setConfirmNotes(""); setConfirmTarget({ type: "versement", id: v.id, label: `${v.client} — ${v.pack}`, montant: v.montant }); }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-100 transition-colors"
                              >
                                <CheckCircle size={13} /> Confirmer
                              </button>
                              <button
                                onClick={() => { setConfirmAction("REJETER"); setConfirmNotes(""); setConfirmTarget({ type: "versement", id: v.id, label: `${v.client} — ${v.pack}`, montant: v.montant }); }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs font-semibold hover:bg-red-100 transition-colors"
                              >
                                <XCircle size={13} /> Rejeter
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Ventes terrain PAID */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-bold text-slate-800 flex items-center gap-2 text-lg">
                  <ShoppingBag size={22} className="text-violet-500" />
                  Ventes terrain à confirmer
                  {(aConfirmerRes?.meta.totalVentes ?? 0) > 0 && (
                    <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5 rounded-full">
                      {aConfirmerRes!.meta.totalVentes}
                    </span>
                  )}
                </h3>
              </div>
              {(aConfirmerRes?.data.ventes ?? []).length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <CheckCircle size={36} className="mx-auto mb-2 text-emerald-300" />
                  <p className="text-sm">Aucune vente terrain en attente</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Référence</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Client</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Vendeur</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Articles</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Date</th>
                        <th className="text-right py-3 text-slate-500 font-semibold text-xs uppercase">Montant</th>
                        <th className="text-center py-3 text-slate-500 font-semibold text-xs uppercase">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aConfirmerRes!.data.ventes.map((v) => (
                        <tr key={v.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                          <td className="py-3 font-mono text-xs text-slate-600">{v.reference}</td>
                          <td className="py-3 font-medium text-slate-800">{v.client}</td>
                          <td className="py-3 text-slate-500 text-xs">{v.vendeurNom}</td>
                          <td className="py-3 text-slate-500 text-xs">
                            {v.lignes.map((l, i) => (
                              <span key={i} className="inline-block mr-1">{l.produit} ×{l.quantite}</span>
                            ))}
                          </td>
                          <td className="py-3 text-slate-500 text-xs">{formatDateTime(v.date)}</td>
                          <td className="py-3 text-right font-bold text-slate-800">{formatCurrency(v.montant)}</td>
                          <td className="py-3">
                            <div className="flex justify-center gap-2">
                              <button
                                onClick={() => { setConfirmAction("CONFIRMER"); setConfirmNotes(""); setConfirmTarget({ type: "vente", id: v.id, label: `${v.client} — ${v.reference}`, montant: v.montant }); }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-100 transition-colors"
                              >
                                <CheckCircle size={13} /> Confirmer
                              </button>
                              <button
                                onClick={() => { setConfirmAction("REJETER"); setConfirmNotes(""); setConfirmTarget({ type: "vente", id: v.id, label: `${v.client} — ${v.reference}`, montant: v.montant }); }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs font-semibold hover:bg-red-100 transition-colors"
                              >
                                <XCircle size={13} /> Rejeter
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Remboursements EN_ATTENTE_CAISSIER */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/60">
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-bold text-slate-800 flex items-center gap-2 text-lg">
                  <CreditCard size={22} className="text-sky-500" />
                  Remboursements crédits à confirmer
                  {(aConfirmerRes?.meta.totalRemboursements ?? 0) > 0 && (
                    <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5 rounded-full">
                      {aConfirmerRes!.meta.totalRemboursements}
                    </span>
                  )}
                </h3>
              </div>
              {(aConfirmerRes?.data.remboursements ?? []).length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <CheckCircle size={36} className="mx-auto mb-2 text-emerald-300" />
                  <p className="text-sm">Aucun remboursement en attente</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Client</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Crédit</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Agent collecteur</th>
                        <th className="text-left py-3 text-slate-500 font-semibold text-xs uppercase">Date</th>
                        <th className="text-right py-3 text-slate-500 font-semibold text-xs uppercase">Attendu</th>
                        <th className="text-right py-3 text-slate-500 font-semibold text-xs uppercase">Encaissé</th>
                        <th className="text-right py-3 text-slate-500 font-semibold text-xs uppercase">Solde restant</th>
                        <th className="text-center py-3 text-slate-500 font-semibold text-xs uppercase">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aConfirmerRes!.data.remboursements.map((r) => (
                        <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                          <td className="py-3 font-medium text-slate-800">
                            {r.client}
                            {r.viaCC && (
                              <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-700" title={`Compte courant ${r.viaCC}`}>
                                via CC
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-slate-600 text-xs font-mono">{r.creditReference}</td>
                          <td className="py-3 text-slate-500 text-xs">
                            {r.agentCollecteur ?? r.collectePar}
                            {r.numeroJour != null && <span className="ml-1.5 text-slate-400">· J{r.numeroJour}</span>}
                          </td>
                          <td className="py-3 text-slate-500 text-xs">{formatDateTime(r.date)}</td>
                          <td className="py-3 text-right text-slate-500 text-xs">{r.montantAttendu != null ? formatCurrency(r.montantAttendu) : "—"}</td>
                          <td className="py-3 text-right font-bold text-slate-800">{formatCurrency(r.montant)}</td>
                          <td className="py-3 text-right text-slate-500 text-xs">{formatCurrency(r.soldeRestant)}</td>
                          <td className="py-3">
                            <div className="flex justify-center gap-2">
                              <button
                                onClick={() => { setConfirmAction("CONFIRMER"); setConfirmNotes(""); setConfirmTarget({ type: "remboursement", id: r.id, label: `${r.client} — ${r.creditReference}`, montant: r.montant }); }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-100 transition-colors"
                              >
                                <CheckCircle size={13} /> Confirmer
                              </button>
                              <button
                                onClick={() => { setConfirmAction("REJETER"); setConfirmNotes(""); setConfirmTarget({ type: "remboursement", id: r.id, label: `${r.client} — ${r.creditReference}`, montant: r.montant }); }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs font-semibold hover:bg-red-100 transition-colors"
                              >
                                <XCircle size={13} /> Rejeter
                              </button>
                              <button
                                onClick={() => setFactureCreditId(r.creditId)}
                                className="flex items-center gap-1 px-3 py-1.5 bg-sky-50 text-sky-700 rounded-lg text-xs font-semibold hover:bg-sky-100 transition-colors"
                                title="Générer la facture crédit"
                              >
                                <Receipt size={13} /> Facture
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

      </main>
      </div>
    </div>
  );
}

// ============================================================================
// MODAL — Nouvelle souscription pack (permet de recommencer après annulation/
// suppression d'une souscription mal saisie)
// ============================================================================
function ModalNouvelleSouscriptionPack({
  packs,
  onClose,
  onSuccess,
}: {
  packs: PackItem[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [clientSearch, setClientSearch] = useState("");
  const [dClientSearch, setDClientSearch] = useState("");
  const [selectedClient, setSelectedClient] = useState<ClientOptionCaissier | null>(null);
  const [packId, setPackId] = useState("");
  const [formuleRevendeur, setFormuleRevendeur] = useState("");
  const [frequenceVersement, setFrequenceVersement] = useState("HEBDOMADAIRE");
  const [montantTotal, setMontantTotal] = useState("");
  const [acompte, setAcompte] = useState("");
  const [dateDebut, setDateDebut] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [campagneId, setCampagneId] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDClientSearch(clientSearch), 400);
    return () => clearTimeout(t);
  }, [clientSearch]);

  const { data: clientsRes } = useApi<{ success: boolean; data: ClientOptionCaissier[] }>(
    step === 1 && dClientSearch.length >= 2
      ? `/api/caissier/clients?search=${encodeURIComponent(dClientSearch)}&limit=6`
      : null
  );
  const clients = clientsRes?.data ?? [];

  const { data: campagnesRes } = useApi<{ data: { id: number; code: string; nom: string }[] }>("/api/marketing/campagnes-actives");
  const campagnes = campagnesRes?.data ?? [];

  const selectedPack = packs.find((p) => p.id === parseInt(packId));

  useEffect(() => {
    if (!selectedPack) return;
    if (selectedPack.montantCredit) setMontantTotal(String(selectedPack.montantCredit));
    else if (selectedPack.montantVersement) setMontantTotal(String(selectedPack.montantVersement));
    if (selectedPack.acomptePercent && selectedPack.montantCredit) {
      const a = (Number(selectedPack.acomptePercent) / 100) * Number(selectedPack.montantCredit);
      setAcompte(String(Math.round(a)));
    }
    if (selectedPack.type === "REVENDEUR") setFormuleRevendeur(selectedPack.formuleRevendeur ?? "");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packId]);

  useEffect(() => {
    if (selectedPack?.type !== "URGENCE" || !selectedPack.acomptePercent || !montantTotal) return;
    const a = (parseFloat(montantTotal) * Number(selectedPack.acomptePercent)) / 100;
    if (!isNaN(a) && a > 0) setAcompte(String(Math.round(a)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [montantTotal]);

  const { mutate, loading } = useMutation<{ id: number }, Record<string, unknown>>(
    "/api/caissier/packs",
    "POST",
    { successMessage: "Souscription créée ✓" }
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClient || !packId || !montantTotal) return;

    const payload: Record<string, unknown> = {
      packId: parseInt(packId),
      clientId: selectedClient.id,
      montantTotal: parseFloat(montantTotal),
      dateDebut,
      notes: notes || undefined,
      campagneId: campagneId || undefined,
    };
    if (acompte && parseFloat(acompte) > 0) payload.acompteInitial = parseFloat(acompte);
    if (selectedPack?.type === "REVENDEUR" && formuleRevendeur) payload.formuleRevendeur = formuleRevendeur;
    if (selectedPack?.type === "FAMILIAL") payload.frequenceVersement = frequenceVersement;

    const res = await mutate(payload);
    if (res) { onSuccess(); onClose(); }
  }

  return (
    <Portal>
    <div className="modal-overlay bg-black/50 z-[130]">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 modal-panel overflow-y-auto relative">
        <button onClick={onClose} className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg font-bold text-lg transition-colors">×</button>

        <h2 className="text-xl font-bold text-slate-800 mb-1">Nouvelle souscription</h2>
        <p className="text-sm text-slate-500 mb-5">
          {step === 1 ? "Sélectionnez le client" : "Configurez la souscription"}
        </p>

        {/* Étape 1 : Recherche client */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                autoFocus
                value={clientSearch}
                onChange={(e) => { setClientSearch(e.target.value); setSelectedClient(null); }}
                placeholder="Nom, prénom ou téléphone…"
                className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50"
              />
            </div>
            {clients.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                {clients.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { setSelectedClient(c); setStep(2); }}
                    className={`w-full text-left px-4 py-3 hover:bg-emerald-50 transition-colors flex items-center justify-between group ${idx < clients.length - 1 ? "border-b border-slate-100" : ""}`}
                  >
                    <div>
                      <p className="font-medium text-slate-800 text-sm">{c.prenom} {c.nom}</p>
                      <p className="text-xs text-slate-500">{c.telephone}</p>
                    </div>
                    <ChevronRight className="text-slate-300 group-hover:text-emerald-500 w-4 h-4 transition-colors" />
                  </button>
                ))}
              </div>
            )}
            {dClientSearch.length >= 2 && clients.length === 0 && (
              <p className="text-center text-slate-400 text-sm py-4">Aucun client trouvé</p>
            )}
            {dClientSearch.length < 2 && (
              <p className="text-center text-slate-400 text-xs py-1">Saisissez au moins 2 caractères</p>
            )}
          </div>
        )}

        {/* Étape 2 : Configuration */}
        {step === 2 && selectedClient && (
          <form onSubmit={submit} className="space-y-4">
            <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2">
                <CheckCircle className="text-emerald-500 w-4 h-4 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-800 text-sm">{selectedClient.prenom} {selectedClient.nom}</p>
                  <p className="text-xs text-slate-500">{selectedClient.telephone}</p>
                </div>
              </div>
              <button type="button" onClick={() => { setStep(1); setSelectedClient(null); }}
                className="text-xs text-emerald-600 hover:text-emerald-800 font-medium underline underline-offset-2">
                Changer
              </button>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Pack *</label>
              <select required value={packId} onChange={(e) => setPackId(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white">
                <option value="">— Sélectionner —</option>
                {packs.map((p) => (
                  <option key={p.id} value={p.id}>{p.nom} ({PACK_TYPE_INFO[p.type]?.label ?? p.type})</option>
                ))}
              </select>
            </div>

            {selectedPack?.description && (
              <div className="p-3 bg-slate-50 rounded-xl text-sm text-slate-600">{selectedPack.description}</div>
            )}

            {selectedPack?.type === "REVENDEUR" && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Formule *</label>
                {selectedPack.formuleRevendeur ? (
                  <div className="p-3 rounded-xl border border-blue-300 bg-blue-50 text-blue-800 text-sm">
                    <p className="font-semibold">{selectedPack.formuleRevendeur === "FORMULE_1" ? "Formule 1" : "Formule 2"}</p>
                    <p className="text-xs mt-0.5 text-blue-600">
                      {selectedPack.formuleRevendeur === "FORMULE_1"
                        ? "50% upfront + tontine hebdo — définie par le pack"
                        : "Crédit total, remb. quotidien 16j — définie par le pack"}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { val: "FORMULE_1", label: "Formule 1", desc: "50% upfront + tontine hebdo" },
                      { val: "FORMULE_2", label: "Formule 2", desc: "Crédit total, remb. 16j" },
                    ].map((f) => (
                      <button key={f.val} type="button" onClick={() => setFormuleRevendeur(f.val)}
                        className={`p-3 rounded-xl border text-left text-sm transition-colors ${formuleRevendeur === f.val ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}>
                        <p className="font-medium">{f.label}</p>
                        <p className="text-xs mt-0.5 opacity-80">{f.desc}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedPack?.type === "FAMILIAL" && (
              <div className="p-4 bg-violet-50 rounded-xl border border-violet-200">
                <label className="block text-sm font-medium text-slate-700 mb-1">Fréquence de versement *</label>
                <select value={frequenceVersement} onChange={(e) => setFrequenceVersement(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-white">
                  <option value="HEBDOMADAIRE">Hebdomadaire</option>
                  <option value="BIMENSUEL">Bimensuel</option>
                </select>
                <p className="text-xs text-violet-600 mt-1">Cycles de 30 jours — hebdomadaire ou bimensuel uniquement</p>
              </div>
            )}

            {selectedPack?.type === "URGENCE" ? (
              <div className="p-4 bg-red-50 rounded-xl border border-red-200 space-y-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Prix du produit (FCFA) *</label>
                  <input type="number" min="1" required value={montantTotal} onChange={(e) => setMontantTotal(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 bg-white" placeholder="Ex : 40 000" />
                  <p className="text-xs text-slate-400 mt-1">Montant total du produit que le client souhaite acquérir</p>
                </div>
                {montantTotal && parseFloat(montantTotal) > 0 && selectedPack.acomptePercent && selectedPack.dureeJours && (
                  <div className="p-3 bg-red-100 rounded-xl text-sm text-red-800 space-y-1">
                    <p className="font-semibold">Récapitulatif automatique</p>
                    <div className="flex justify-between text-xs">
                      <span>Acompte à payer maintenant ({Number(selectedPack.acomptePercent)}%)</span>
                      <span className="font-bold">{Math.round(parseFloat(montantTotal) * Number(selectedPack.acomptePercent) / 100).toLocaleString("fr-FR")} FCFA</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span>Reste à rembourser</span>
                      <span className="font-bold">{Math.round(parseFloat(montantTotal) * (1 - Number(selectedPack.acomptePercent) / 100)).toLocaleString("fr-FR")} FCFA</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span>Versement/jour ({selectedPack.dureeJours} jours)</span>
                      <span className="font-bold">{Math.ceil((parseFloat(montantTotal) * (1 - Number(selectedPack.acomptePercent) / 100)) / Number(selectedPack.dureeJours)).toLocaleString("fr-FR")} FCFA</span>
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Acompte initial (calculé automatiquement)</label>
                  <div className="w-full border border-red-300 rounded-xl px-3 py-2.5 text-sm bg-white text-slate-700 font-semibold">
                    {acompte ? `${parseFloat(acompte).toLocaleString("fr-FR")} FCFA` : "—"}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Montant total *</label>
                  <input type="number" min="1" required value={montantTotal} onChange={(e) => setMontantTotal(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" placeholder="FCFA" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Acompte initial
                    {selectedPack?.acomptePercent && <span className="ml-1 text-xs text-slate-400">({Number(selectedPack.acomptePercent)}% min)</span>}
                  </label>
                  <input type="number" min="0" value={acompte} onChange={(e) => setAcompte(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" placeholder="0" />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Date de début</label>
              <input type="date" value={dateDebut} onChange={(e) => setDateDebut(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none" placeholder="Observations…" />
            </div>

            {campagnes.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Campagne marketing (optionnel)</label>
                <select value={campagneId} onChange={(e) => setCampagneId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  <option value="">— aucune —</option>
                  {campagnes.map((c) => <option key={c.id} value={c.id}>{c.nom} ({c.code})</option>)}
                </select>
              </div>
            )}

            <div className="sticky bottom-0 z-10 -mx-6 -mb-6 px-6 pb-6 pt-3 bg-white border-t border-slate-100 flex gap-3">
              <button type="button" onClick={() => setStep(1)}
                className="flex-1 py-2.5 border border-slate-200 text-slate-700 rounded-xl hover:bg-slate-50 text-sm font-medium transition-colors">
                Retour
              </button>
              <button type="submit" disabled={loading || !packId || !montantTotal}
                className="flex-1 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50 text-sm font-medium transition-colors flex items-center justify-center gap-2">
                {loading ? "Création..." : <><Package className="w-4 h-4" /> Créer la souscription</>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
    </Portal>
  );
}
