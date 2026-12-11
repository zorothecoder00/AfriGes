"use client";

import React, { useState, useEffect } from "react";
import {
  CreditCard, Search, RefreshCw, Loader2, Plus, X, Eye, Pencil,
  CheckCircle2, AlertCircle, TrendingDown, Calendar, Banknote,
  ChevronLeft, ChevronRight, ChevronDown, ChevronUp, User,
  PackageCheck, ArrowLeftRight, XCircle, Receipt, Edit3, Trash2, FolderTree, FileText, Ban, Menu, Printer,
} from "lucide-react";
import { STAT_CARD_HUES } from "@/components/ui/statCardTheme";
import NotificationBell from "@/components/NotificationBell";
import AccountMenuButton from "@/components/AccountMenuButton";
import MessagesLink from "@/components/MessagesLink";
import DashboardBackButton from "@/components/DashboardBackButton";
import AfriSimeLogo from "@/components/AfriSimeLogo";
import FactureModal from "@/components/FactureModal";
import { useApi } from "@/hooks/useApi";
import { usePermissions } from "@/hooks/usePermissions";
import { formatCurrency, formatDate } from "@/lib/format";
import { groupByMonth } from "@/lib/groupByMonth";
import { remunerationFormule, montantCreditReel, decomposerSoldeCredit } from "@/lib/formuleCredit";
import { MonthGroupHeaderRow, useCollapsedMonths } from "@/components/MonthGroupHeaderRow";
import { CreditRappelInfo } from "@/components/CreditRappelInfo";
import BordereauRemboursement, { type BordereauCredit, type BordereauClient } from "@/components/BordereauRemboursement";
import RecouvrementCreditPanel from "@/components/RecouvrementCreditPanel";
import { toast } from "sonner";

// ─── Types ─────────────────────────────────────────────────────────────────────

interface LigneCreditDetail {
  id: number;
  produitNom: string;
  quantite: number;
  prixUnitaire: number;
  remise: number;
  montantLigne: number;
  statut: string;
  estNouveauProduit: boolean;
  produitNomSaisi: string | null;
  notes: string | null;
  dateTraitement: string | null;
  produit: { id: number; nom: string } | null;
  produitSubstitut: { id: number; nom: string } | null;
  traitePar: { id: number; nom: string; prenom: string } | null;
}

interface CreditClient {
  id: number;
  reference: string;
  statut: string;
  montantTotal: number;
  montantInteret?: number | string;
  montantRembourse: number;
  soldeRestant: number;
  dureeJours: number;
  dateDebut: string;
  dateEcheanceFin: string;
  montantJournalier: number;
  createdAt: string;
  tauxPenalite?: number | string;
  delaiGraceJours?: number;
  fraisDossier?: number | string;
  assurance?: number | string;
  autresFrais?: number | string;
  fraisLivraison?: number | string;
  tauxInteret?: number | string;
  garantie?: string | null;
  garantNom?: string | null;
  garantTelephone?: string | null;
  garantAdresse?: string | null;
  garantTypeGarantie?: string | null;
  garantValeurEstimee?: number | string;
  client: { id: number; nom: string; prenom: string; codeClient: string | null; telephone: string };
  creePar: { id: number; nom: string; prenom: string };
  _count: { lignes: number; remboursements: number };
}

interface CreditDetail extends CreditClient {
  validePar: { id: number; nom: string; prenom: string } | null;
  dateValidation: string | null;
  tauxPenalite: number;
  garantie: string | null;
  observations: string | null;
  lignes: LigneCreditDetail[];
  echeances: { id: number; numeroEcheance: number; dateEcheance: string; montantDu: number; montantPaye: number; statut: string }[];
  remboursements: { id: number; montant: number; dateRemboursement: string; modePaiement: string; numeroJour: number | null; notes: string | null; enregistrePar: { id: number; nom: string; prenom: string }; agentCollecteur: { id: number; nom: string; prenom: string } | null }[];
}

interface CreditsResponse {
  data: CreditClient[];
  meta: {
    total: number; page: number; limit: number; totalPages: number;
    // Sous-totaux mensuels calculés côté serveur sur tout le filtre (hors pagination).
    parMois?: Record<string, { total: number; count: number }>;
    // Totaux par statut (tous statuts), scopés au PDV + agent/recherche courants.
    statsParStatut?: Record<string, { nb: number; montantTotal: number; soldeRestant: number }>;
  };
}

interface AgentOption { id: number; nom: string; prenom: string }

// ─── Helpers ───────────────────────────────────────────────────────────────────

const STATUT_STYLE: Record<string, string> = {
  EN_ATTENTE_VALIDATION: "bg-amber-100 text-amber-700",
  ACTIF:     "bg-emerald-100 text-emerald-700",
  EN_RETARD: "bg-red-100 text-red-700",
  SOLDE:     "bg-gray-100 text-gray-600",
  ANNULE:    "bg-gray-50 text-gray-400",
};
const STATUT_LABEL: Record<string, string> = {
  EN_ATTENTE_VALIDATION: "En attente",
  ACTIF:     "Actif",
  EN_RETARD: "En retard",
  SOLDE:     "Soldé",
  ANNULE:    "Annulé",
};

const LIGNE_STATUT_STYLE: Record<string, string> = {
  EN_ATTENTE:   "bg-amber-100 text-amber-700",
  LIVRE:        "bg-emerald-100 text-emerald-700",
  INDISPONIBLE: "bg-orange-100 text-orange-700",
  SUBSTITUE:    "bg-blue-100 text-blue-700",
  ANNULE:       "bg-gray-100 text-gray-500",
};
const LIGNE_STATUT_LABEL: Record<string, string> = {
  EN_ATTENTE:   "En attente",
  LIVRE:        "Livré",
  INDISPONIBLE: "Indisponible",
  SUBSTITUE:    "Substitué",
  ANNULE:       "Annulé",
};

// ─── NouveauCreditModal ────────────────────────────────────────────────────────

interface ClientOption { id: number; nom: string; prenom: string; telephone: string }
interface ProduitOption { id: number; nom: string; reference: string; unite: string | null; prixUnitaire: number; prixCredit?: number; quantite: number }
interface EligibiliteResponse {
  eligible: boolean;
  raisons: string[];
  alertes: string[];
  client: { limiteCredit: number | null };
  fidelite?: { niveau: string; reductionFraisDossier: number; prioriteCredit: boolean };
}

function NouveauCreditModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  // ── Données initiales ─────────────────────────────────────────────────────
  const { data: initData, loading: initLoading } = useApi<{ clients: ClientOption[]; produitsDispo: ProduitOption[] }>("/api/rvc/credits/init");
  const clients  = initData?.clients  ?? [];
  const produits = initData?.produitsDispo ?? [];

  // ── Étape 1 : sélection client + éligibilité ─────────────────────────────
  const [clientId,     setClientId]     = useState("");
  const [eligibilite,  setEligibilite]  = useState<EligibiliteResponse | null>(null);
  const [eligLoading,  setEligLoading]  = useState(false);

  // ── Inline : définir limite crédit si absente ─────────────────────────────
  const [showSetLimite, setShowSetLimite] = useState(false);
  const [limiteInput,   setLimiteInput]   = useState("");
  const [limiteLoading, setLimiteLoading] = useState(false);

  // ── Formulaire crédit ─────────────────────────────────────────────────────
  // Formule commerciale (module POPC) : QUINZAINE (16 échéances) ou TRENTAINE (31).
  // La durée est déterminée par la formule côté serveur.
  const [formule, setFormule] = useState<"QUINZAINE" | "TRENTAINE">("TRENTAINE");
  const [dateDebut,    setDateDebut]    = useState(new Date().toISOString().slice(0, 10));
  const [garantie,     setGarantie]     = useState("");
  const [observations, setObservations] = useState("");
  const [campagneId, setCampagneId] = useState(""); // Attribution marketing (CDC §85)
  const { data: campagnesActivesRes } = useApi<{ data: { id: number; code: string; nom: string }[] }>("/api/marketing/campagnes-actives");
  const campagnesActivesOptions = campagnesActivesRes?.data ?? [];
  const [fraisDossier,    setFraisDossier]    = useState("0");
  const [assurance,       setAssurance]       = useState("0");
  const [autresFrais,     setAutresFrais]     = useState("0");
  const [fraisLivraison,  setFraisLivraison]  = useState("0");
  const [tauxInteret] = useState("0"); // rémunération auto-calculée (formule) — saisie manuelle retirée
  const [delaiGraceJours, setDelaiGraceJours] = useState("0");
  const [garantNom,          setGarantNom]          = useState("");
  const [garantTelephone,    setGarantTelephone]    = useState("");
  const [garantAdresse,      setGarantAdresse]      = useState("");
  const [garantTypeGarantie, setGarantTypeGarantie] = useState("");
  const [garantValeurEstimee,setGarantValeurEstimee]= useState("0");
  const [lignes, setLignes] = useState([{ produitId: "", produitNom: "", quantite: "1", prixUnitaire: "", remise: "0" }]);
  const [submitLoading, setSubmitLoading] = useState(false);

  const checkEligibilite = async (cid: string) => {
    if (!cid) { setEligibilite(null); return; }
    setEligLoading(true);
    try {
      const r = await fetch(`/api/rvc/clients/${cid}/eligibilite-credit`);
      const j = await r.json();
      if (r.ok) {
        setEligibilite(j);
        setShowSetLimite(j.client?.limiteCredit === null);
      }
    } finally { setEligLoading(false); }
  };

  const handleSetLimite = async () => {
    if (!clientId || !limiteInput || Number(limiteInput) <= 0) return toast.error("Montant invalide");
    setLimiteLoading(true);
    try {
      const r = await fetch(`/api/rvc/clients/${clientId}/limite-credit`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limiteCredit: Number(limiteInput) }),
      });
      const j = await r.json();
      if (r.ok) {
        toast.success("Limite de crédit définie");
        setShowSetLimite(false);
        await checkEligibilite(clientId);
      } else {
        toast.error(j.error ?? "Erreur");
      }
    } finally { setLimiteLoading(false); }
  };

  const setLigne = (i: number, field: string, val: string) => {
    setLignes((prev) => {
      const next = [...prev];
      next[i] = { ...next[i], [field]: val };
      if (field === "produitId" && val) {
        const p = produits.find((p) => p.id === Number(val));
        if (p) { next[i].produitNom = p.nom; next[i].prixUnitaire = String(p.prixCredit ?? p.prixUnitaire); }
      }
      return next;
    });
  };

  const montantTotal = lignes.reduce((s, l) => {
    const qte = Number(l.quantite) || 0;
    const pu  = Number(l.prixUnitaire) || 0;
    const rem = Number(l.remise) || 0;
    return s + Math.max(0, qte * pu - rem);
  }, 0);
  // Rémunération (CDC : 1 mise supplémentaire) — auto selon la formule, comme le serveur.
  const remuneration = remunerationFormule(montantTotal, formule);

  const handleSubmit = async () => {
    if (!clientId) return toast.error("Sélectionnez un client");
    if (lignes.some((l) => !l.produitNom.trim())) return toast.error("Nom requis pour chaque produit");
    if (lignes.some((l) => !Number(l.prixUnitaire) || Number(l.prixUnitaire) <= 0)) return toast.error("Prix invalide");
    if (montantTotal <= 0) return toast.error("Montant total invalide");
    setSubmitLoading(true);
    try {
      const r = await fetch("/api/rvc/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId:     Number(clientId),
          formule,
          dateDebut,
          fraisDossier:    Number(fraisDossier || 0),
          assurance:       Number(assurance || 0),
          autresFrais:     Number(autresFrais || 0),
          fraisLivraison:  Number(fraisLivraison || 0),
          tauxInteret:     Number(tauxInteret || 0),
          delaiGraceJours: Number(delaiGraceJours || 0),
          garantNom:           garantNom || undefined,
          garantTelephone:     garantTelephone || undefined,
          garantAdresse:       garantAdresse || undefined,
          garantTypeGarantie:  garantTypeGarantie || undefined,
          garantValeurEstimee: Number(garantValeurEstimee || 0),
          garantie:     garantie || undefined,
          observations: observations || undefined,
          campagneId:   campagneId || undefined,
          lignes: lignes.map((l) => ({
            produitId:   l.produitId ? Number(l.produitId) : undefined,
            produitNom:  l.produitNom.trim(),
            quantite:    Number(l.quantite),
            prixUnitaire: Number(l.prixUnitaire),
            remise:      Number(l.remise) || 0,
          })),
        }),
      });
      const j = await r.json();
      if (r.ok) {
        const rupturesMsg = j.ruptures?.length
          ? ` — ${j.ruptures.length} produit(s) en rupture : commande interne créée automatiquement.`
          : "";
        toast.success(`Crédit créé (ACTIF)${rupturesMsg}`);
        onSuccess();
      } else {
        toast.error(j.error ?? "Erreur lors de la création");
      }
    } finally { setSubmitLoading(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
          <h2 className="text-base font-bold text-gray-900">Nouveau crédit client</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-6 space-y-5">
          {initLoading && <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-indigo-500" /></div>}

          {!initLoading && (
            <>
              {/* Client */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Client *</label>
                <select
                  value={clientId}
                  onChange={(e) => { setClientId(e.target.value); setEligibilite(null); setShowSetLimite(false); checkEligibilite(e.target.value); }}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Sélectionner un client --</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.prenom} {c.nom} — {c.telephone}</option>
                  ))}
                </select>

                {/* Éligibilité */}
                {eligLoading && <p className="mt-2 text-xs text-gray-400 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Vérification…</p>}
                {!eligLoading && eligibilite && (
                  <div className={`mt-2 p-3 rounded-xl text-xs space-y-1 ${eligibilite.eligible ? "bg-green-50 border border-green-200" : "bg-red-50 border border-red-200"}`}>
                    {eligibilite.raisons.map((r, i) => <p key={i} className="text-red-700">• {r}</p>)}
                    {eligibilite.alertes.map((a, i) => <p key={i} className="text-amber-700">⚠ {a}</p>)}
                    {eligibilite.eligible && !eligibilite.raisons.length && <p className="text-green-700">✓ Client éligible</p>}
                  </div>
                )}

              </div>

              {/* ── Indicateur d'étapes (visible dès qu'un client est sélectionné) */}
              {clientId && (
                <div className="flex items-center gap-2">
                  <div className={`flex items-center gap-1.5 text-xs font-medium ${showSetLimite ? "text-amber-700" : "text-emerald-600"}`}>
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center text-white text-xs font-bold ${showSetLimite ? "bg-amber-500" : "bg-emerald-500"}`}>1</span>
                    Limite de crédit
                  </div>
                  <div className="flex-1 h-px bg-gray-200" />
                  <div className={`flex items-center gap-1.5 text-xs font-medium ${!showSetLimite ? "text-indigo-700" : "text-gray-400"}`}>
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center text-white text-xs font-bold ${!showSetLimite ? "bg-indigo-600" : "bg-gray-300"}`}>2</span>
                    Détails du crédit
                  </div>
                </div>
              )}

              {/* ── Étape 1 : définir la limite de crédit ─────────────────────── */}
              {showSetLimite && (
                <div className="p-5 bg-amber-50 border border-amber-200 rounded-2xl space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                      <AlertCircle className="w-5 h-5 text-amber-600" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-amber-900">Limite de crédit non définie</p>
                      <p className="text-xs text-amber-700 mt-0.5">Ce client n&apos;a pas encore de plafond de crédit. Définissez-en un pour débloquer la création du crédit.</p>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-amber-800 mb-1.5">Plafond de crédit (FCFA) *</label>
                    <div className="flex gap-2">
                      <input
                        type="number" min={1} placeholder="ex. 500 000"
                        value={limiteInput} onChange={(e) => setLimiteInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSetLimite()}
                        className="flex-1 px-3 py-2.5 border border-amber-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
                      />
                      <button
                        onClick={handleSetLimite} disabled={limiteLoading || !limiteInput || Number(limiteInput) <= 0}
                        className="px-5 py-2.5 bg-amber-600 text-white rounded-xl text-sm font-semibold hover:bg-amber-700 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {limiteLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        Valider la limite
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-amber-600">Une fois la limite validée, vous pourrez renseigner les détails du crédit.</p>
                  </div>
                  <div className="flex gap-3 pt-1">
                    <button onClick={onClose} className="flex-1 py-2.5 border border-amber-300 rounded-xl text-sm font-medium text-amber-700 hover:bg-amber-100">
                      Annuler
                    </button>
                  </div>
                </div>
              )}

              {/* ── Étape 2 : formulaire du crédit ────────────────────────────── */}
              {!showSetLimite && clientId && (
                <>
                  {/* Durée + Date */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Formule *</label>
                      <select value={formule} onChange={(e) => setFormule(e.target.value as "QUINZAINE" | "TRENTAINE")}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
                        <option value="QUINZAINE">Quinzaine — 15 mises + 16ème</option>
                        <option value="TRENTAINE">Trentaine — 30 mises + 31ème</option>
                      </select>
                      <p className="mt-1 text-xs text-gray-400">
                        {formule === "QUINZAINE" ? "16 échéances (dont la 16ème collecte)" : "31 échéances (dont la 31ème collecte)"}
                      </p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Date de début *</label>
                      <input type="date" value={dateDebut} onChange={(e) => setDateDebut(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                  </div>

                  {/* Garantie + Observations */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Garantie</label>
                      <input type="text" value={garantie} placeholder="ex. titre foncier…" onChange={(e) => setGarantie(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Observations</label>
                      <input type="text" value={observations} onChange={(e) => setObservations(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Campagne marketing (optionnel)</label>
                      <select value={campagneId} onChange={(e) => setCampagneId(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                        <option value="">— aucune —</option>
                        {campagnesActivesOptions.map((c) => <option key={c.id} value={c.id}>{c.nom} ({c.code})</option>)}
                      </select>
                    </div>
                  </div>

                  {/* Frais & intérêts (inclus dans le total à rembourser) */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">Frais dossier</label>
                      <input type="number" min={0} step={100} value={fraisDossier} onChange={(e) => setFraisDossier(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                      {(eligibilite?.fidelite?.reductionFraisDossier ?? 0) > 0 && (
                        <p className="text-[11px] text-emerald-600 mt-1">
                          Fidélité {eligibilite?.fidelite?.niveau} : −{eligibilite?.fidelite?.reductionFraisDossier}% appliquée à la création
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">Assurance</label>
                      <input type="number" min={0} step={100} value={assurance} onChange={(e) => setAssurance(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">Autres frais</label>
                      <input type="number" min={0} step={100} value={autresFrais} onChange={(e) => setAutresFrais(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">Frais de livraison</label>
                      <input type="number" min={0} step={100} value={fraisLivraison} onChange={(e) => setFraisLivraison(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">
                        Rémunération ({formule === "TRENTAINE" ? "31ème" : "16ème"})
                      </label>
                      <div className="w-full px-3 py-2 border border-emerald-100 rounded-xl text-sm bg-emerald-50 text-emerald-700 font-medium"
                        title="1 mise supplémentaire — calculée automatiquement selon la formule">
                        {formatCurrency(remuneration)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">Délai grâce (j)</label>
                      <input type="number" min={0} step={1} value={delaiGraceJours} onChange={(e) => setDelaiGraceJours(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                  </div>

                  {/* Garant */}
                  <div className="border border-gray-100 rounded-xl p-3 bg-gray-50/60">
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Garant</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <input type="text" value={garantNom} onChange={(e) => setGarantNom(e.target.value)} placeholder="Nom du garant"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                      <input type="text" value={garantTelephone} onChange={(e) => setGarantTelephone(e.target.value)} placeholder="Téléphone"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                      <input type="text" value={garantAdresse} onChange={(e) => setGarantAdresse(e.target.value)} placeholder="Adresse"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                      <input type="text" value={garantTypeGarantie} onChange={(e) => setGarantTypeGarantie(e.target.value)} placeholder="Type (caution, gage…)"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                      <input type="number" min={0} step={1000} value={garantValeurEstimee} onChange={(e) => setGarantValeurEstimee(e.target.value)} placeholder="Valeur estimée"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                  </div>

                  {/* Lignes produits */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-medium text-gray-700">Produits *</label>
                      <button onClick={() => setLignes((p) => [...p, { produitId: "", produitNom: "", quantite: "1", prixUnitaire: "", remise: "0" }])}
                        className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                        <Plus className="w-3.5 h-3.5" /> Ajouter
                      </button>
                    </div>
                    <div className="space-y-3">
                      {lignes.map((l, i) => (
                        <div key={i} className="bg-gray-50 rounded-xl p-3 space-y-2">
                          <div className="flex items-center gap-2">
                            <select value={l.produitId} onChange={(e) => setLigne(i, "produitId", e.target.value)}
                              className="flex-1 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500">
                              <option value="">Hors catalogue (saisie libre)</option>
                              {produits.map((p) => (
                                <option key={p.id} value={p.id}>{p.nom} — {p.reference} (dispo: {p.quantite})</option>
                              ))}
                            </select>
                            {lignes.length > 1 && (
                              <button onClick={() => setLignes((p) => p.filter((_, j) => j !== i))} className="p-1.5 text-red-400 hover:text-red-600">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            <div className="col-span-2">
                              <input type="text" placeholder="Nom du produit *" value={l.produitNom} onChange={(e) => setLigne(i, "produitNom", e.target.value)}
                                className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                            </div>
                            <input type="number" placeholder="Qté" min={0.25} step={0.25} value={l.quantite} onChange={(e) => setLigne(i, "quantite", e.target.value)}
                              className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                            <input type="number" placeholder="Prix u." min={0} value={l.prixUnitaire} onChange={(e) => setLigne(i, "prixUnitaire", e.target.value)}
                              className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Total */}
                  <div className="p-3 bg-indigo-50 rounded-xl space-y-1">
                    <div className="flex items-center justify-between text-sm text-indigo-700">
                      <span>Montant produits</span><span>{formatCurrency(montantTotal)}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm text-emerald-700">
                      <span>Rémunération ({formule === "TRENTAINE" ? "31ème" : "16ème"})</span>
                      <span>+{formatCurrency(remuneration)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-indigo-100">
                      <span className="text-sm font-semibold text-indigo-800">Total à rembourser</span>
                      <span className="text-lg font-bold text-indigo-900">{formatCurrency(montantTotal + remuneration)}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-3 pt-2">
                    <button onClick={onClose} className="flex-1 py-3 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50">
                      Annuler
                    </button>
                    <button onClick={handleSubmit} disabled={submitLoading}
                      className="flex-1 py-3 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2">
                      {submitLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                      Créer le crédit
                    </button>
                  </div>
                </>
              )}

              {/* Actions si aucun client sélectionné */}
              {!clientId && (
                <div className="flex gap-3 pt-2">
                  <button onClick={onClose} className="flex-1 py-3 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50">
                    Annuler
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function RVCCreditsPage() {
  const [search,      setSearch]      = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [statut,      setStatut]      = useState("");
  const [agentId,     setAgentId]     = useState("");
  const [page,        setPage]        = useState(1);
  const LIMIT = 20;

  const [showNouveauCredit, setShowNouveauCredit] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [detailCredit,    setDetailCredit]    = useState<CreditDetail | null>(null);
  const [detailLoading,   setDetailLoading]   = useState(false);
  const [showEcheances,   setShowEcheances]   = useState(false);
  // Édition d'un remboursement déjà enregistré (correction montant/date)
  type RembItem = CreditDetail['remboursements'][number];
  const [editRemb, setEditRemb] = useState<RembItem | null>(null);
  const [editRembForm, setEditRembForm] = useState({ montant: '', dateCollecte: '', numeroJour: '', agentCollecteurId: '', observation: '' });
  const [editRembSaving, setEditRembSaving] = useState(false);
  const [factureId,       setFactureId]       = useState<number | null>(null);
  const { can } = usePermissions();
  const canAnnulerCredit = can("credits", "SUPPRESSION_LOGIQUE");
  const [validationLoading, setValidationLoading] = useState(false);
  const [annulationLoading, setAnnulationLoading] = useState(false);

  // Ligne action states
  const [ligneActionOpen,        setLigneActionOpen]        = useState(false);
  const [ligneActionCreditId,    setLigneActionCreditId]    = useState<number | null>(null);
  const [ligneActionLigneId,     setLigneActionLigneId]     = useState<number | null>(null);
  const [ligneActionStatut,      setLigneActionStatut]      = useState("");
  const [ligneActionNotes,       setLigneActionNotes]       = useState("");
  const [ligneActionProduitId,   setLigneActionProduitId]   = useState("");
  const [ligneActionProdSearch,  setLigneActionProdSearch]  = useState("");
  const [ligneActionProdResults, setLigneActionProdResults] = useState<{ id: number; nom: string; reference: string | null }[]>([]);
  const [ligneActionProdLoading, setLigneActionProdLoading] = useState(false);
  const [ligneActionLoading,     setLigneActionLoading]     = useState(false);
  const [ligneActionError,       setLigneActionError]       = useState("");

  // ── Refus d'une demande EN_ATTENTE_VALIDATION ──────────────────────────────
  const [refuserOpen,    setRefuserOpen]    = useState(false);
  const [refuserMotif,   setRefuserMotif]   = useState("");
  const [refuserLoading, setRefuserLoading] = useState(false);

  // ── Encaissement d'un remboursement de crédit ──────────────────────────────
  // rembCredit ≠ null ⇒ modal ouverte. Utilisable depuis la liste comme depuis le détail.
  const [rembCredit,  setRembCredit]  = useState<CreditClient | null>(null);
  const [rembMontant, setRembMontant] = useState("");
  const [rembMode,    setRembMode]    = useState("ESPECES");
  const [rembNotes,   setRembNotes]   = useState("");
  const [rembDate,    setRembDate]    = useState("");  // date de collecte
  const [rembJour,    setRembJour]    = useState("");  // N° de jour
  const [rembAgent,   setRembAgent]   = useState("");  // agent collecteur (User.id)
  const [rembLoading, setRembLoading] = useState(false);

  // ── Modification durée / date de début d'un crédit ─────────────────────────
  const [dureeCredit,  setDureeCredit]  = useState<CreditClient | null>(null);
  const [dureeForm,    setDureeForm]    = useState({
    dureeJours: "", dateDebut: "", tauxPenalite: "0", delaiGraceJours: "0",
    fraisDossier: "0", assurance: "0", autresFrais: "0", fraisLivraison: "0", tauxInteret: "0",
    garantNom: "", garantTelephone: "", garantAdresse: "", garantTypeGarantie: "", garantValeurEstimee: "0",
  });
  const [dureeLoading, setDureeLoading] = useState(false);
  const [dureeError,   setDureeError]   = useState("");
  const dureeClos = dureeCredit?.statut === "REJETE" || dureeCredit?.statut === "ANNULE";

  // ── Ajout / Modification d'une ligne (EN_ATTENTE_VALIDATION) ──────────────
  type LigneEditResults = { id: number; nom: string; reference: string | null; prixVente: string | null }[];
  const [ligneEditOpen,       setLigneEditOpen]       = useState(false);
  const [ligneEditId,         setLigneEditId]         = useState<number | null>(null); // null = nouvelle ligne
  const [ligneEditType,       setLigneEditType]       = useState<"catalogue" | "nouveau">("catalogue");
  const [ligneEditProdSearch, setLigneEditProdSearch] = useState("");
  const [ligneEditProdResults,setLigneEditProdResults]= useState<LigneEditResults>([]);
  const [ligneEditProdLoading,setLigneEditProdLoading]= useState(false);
  const [ligneEditProdId,     setLigneEditProdId]     = useState("");
  const [ligneEditProdNom,    setLigneEditProdNom]    = useState("");
  const [ligneEditNomSaisi,   setLigneEditNomSaisi]   = useState("");
  const [ligneEditQuantite,   setLigneEditQuantite]   = useState("1");
  const [ligneEditPrix,       setLigneEditPrix]       = useState("");
  const [ligneEditLoading,    setLigneEditLoading]    = useState(false);
  const [ligneEditError,      setLigneEditError]      = useState("");
  const [deletingLigneId,     setDeletingLigneId]     = useState<number | null>(null);

  const query = new URLSearchParams({
    page: String(page), limit: String(LIMIT),
    ...(search  && { search }),
    ...(statut  && { statut }),
    ...(agentId && { agentId }),
  }).toString();

  const { data: res, loading, refetch } = useApi<CreditsResponse>(`/api/rvc/credits?${query}`);
  const credits = res?.data ?? [];
  const meta    = res?.meta;

  // Agents terrain du PDV (pour le filtre par agent) — endpoint déjà scopé au RVC.
  const { data: agentsRes } = useApi<{ data: AgentOption[] }>('/api/rvc/collecteurs');
  const agents: AgentOption[] = agentsRes?.data ?? [];

  // Pliage des regroupements mensuels (liste des crédits + remboursements du détail)
  const credMonths = useCollapsedMonths();
  const rembMonths = useCollapsedMonths();

  // ── Édition durée / date du crédit ──────────────────────────────────────────
  // Le détail (GET) ne renvoie pas _count : on le reconstitue depuis les listes chargées.
  const creditDepuisDetail = (d: CreditDetail): CreditClient => ({
    ...d,
    _count: { lignes: d.lignes.length, remboursements: d.remboursements.length },
  });

  const openDureeEdit = (credit: CreditClient) => {
    setDureeForm({
      dureeJours: String(credit.dureeJours),
      dateDebut:  credit.dateDebut ? credit.dateDebut.slice(0, 10) : "",
      tauxPenalite:    String(credit.tauxPenalite ?? "0"),
      delaiGraceJours: String(credit.delaiGraceJours ?? "0"),
      fraisDossier:    String(credit.fraisDossier ?? "0"),
      assurance:       String(credit.assurance ?? "0"),
      autresFrais:     String(credit.autresFrais ?? "0"),
      fraisLivraison:  String(credit.fraisLivraison ?? "0"),
      tauxInteret:     String(credit.tauxInteret ?? "0"),
      garantNom:          credit.garantNom ?? "",
      garantTelephone:    credit.garantTelephone ?? "",
      garantAdresse:      credit.garantAdresse ?? "",
      garantTypeGarantie: credit.garantTypeGarantie ?? "",
      garantValeurEstimee: String(credit.garantValeurEstimee ?? "0"),
    });
    setDureeError("");
    setDureeCredit(credit);
  };

  const saveDuree = async () => {
    if (!dureeCredit) return;
    const payload: Record<string, unknown> = {};
    if (dureeForm.dureeJours !== String(dureeCredit.dureeJours)) {
      if (!dureeForm.dureeJours || Number(dureeForm.dureeJours) < 1) { setDureeError("La durée doit être d'au moins 1 jour"); return; }
      payload.dureeJours = Number(dureeForm.dureeJours);
    }
    if (dureeForm.dateDebut !== (dureeCredit.dateDebut ? dureeCredit.dateDebut.slice(0, 10) : "")) {
      if (!dureeForm.dateDebut) { setDureeError("Date de début requise"); return; }
      payload.dateDebut = dureeForm.dateDebut;
    }
    if (dureeForm.tauxPenalite    !== String(dureeCredit.tauxPenalite ?? "0"))    payload.tauxPenalite    = Number(dureeForm.tauxPenalite || 0);
    if (dureeForm.delaiGraceJours !== String(dureeCredit.delaiGraceJours ?? "0")) payload.delaiGraceJours = Number(dureeForm.delaiGraceJours || 0);
    if (dureeForm.fraisDossier    !== String(dureeCredit.fraisDossier ?? "0"))    payload.fraisDossier    = Number(dureeForm.fraisDossier || 0);
    if (dureeForm.assurance       !== String(dureeCredit.assurance ?? "0"))       payload.assurance       = Number(dureeForm.assurance || 0);
    if (dureeForm.autresFrais     !== String(dureeCredit.autresFrais ?? "0"))     payload.autresFrais     = Number(dureeForm.autresFrais || 0);
    if (dureeForm.fraisLivraison  !== String(dureeCredit.fraisLivraison ?? "0"))  payload.fraisLivraison  = Number(dureeForm.fraisLivraison || 0);
    if (dureeForm.tauxInteret     !== String(dureeCredit.tauxInteret ?? "0"))     payload.tauxInteret     = Number(dureeForm.tauxInteret || 0);
    if (dureeForm.garantNom          !== (dureeCredit.garantNom ?? ""))          payload.garantNom          = dureeForm.garantNom;
    if (dureeForm.garantTelephone    !== (dureeCredit.garantTelephone ?? ""))    payload.garantTelephone    = dureeForm.garantTelephone;
    if (dureeForm.garantAdresse      !== (dureeCredit.garantAdresse ?? ""))      payload.garantAdresse      = dureeForm.garantAdresse;
    if (dureeForm.garantTypeGarantie !== (dureeCredit.garantTypeGarantie ?? "")) payload.garantTypeGarantie = dureeForm.garantTypeGarantie;
    if (dureeForm.garantValeurEstimee !== String(dureeCredit.garantValeurEstimee ?? "0")) payload.garantValeurEstimee = Number(dureeForm.garantValeurEstimee || 0);
    if (Object.keys(payload).length === 0) { setDureeError("Aucune modification"); return; }
    setDureeLoading(true);
    setDureeError("");
    try {
      const r = await fetch(`/api/rvc/credits/${dureeCredit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (r.ok) { toast.success("Crédit mis à jour"); setDureeCredit(null); refetch(); }
      else setDureeError(j.error || "Erreur");
    } catch { setDureeError("Erreur réseau"); }
    finally { setDureeLoading(false); }
  };

  // ── Suppression d'un crédit (tout statut — erreur de saisie) ────────────────
  const [deletingCreditId, setDeletingCreditId] = useState<number | null>(null);
  const deleteCredit = async (credit: CreditClient) => {
    const nbRemb = credit._count.remboursements;
    if (!confirm(`Supprimer définitivement le crédit ${credit.reference} de ${credit.client.prenom} ${credit.client.nom} (${formatCurrency(Number(credit.montantTotal))}) ?`
      + (nbRemb > 0 ? `

Ses ${nbRemb} remboursement(s) seront aussi supprimés.` : "")
      + `
Le stock réservé et le solde du client seront réversés. Cette action est irréversible.`)) return;
    setDeletingCreditId(credit.id);
    try {
      const r = await fetch(`/api/admin/credits/${credit.id}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) {
        toast.success("Crédit supprimé");
        if (detailCredit?.id === credit.id) setDetailCredit(null);
        refetch();
      } else toast.error(j.message ?? j.error ?? "Erreur lors de la suppression");
    } catch { toast.error("Erreur réseau"); }
    finally { setDeletingCreditId(null); }
  };

  const { data: collecteursRes } = useApi<{ data: { id: number; nom: string; prenom: string }[] }>("/api/rvc/collecteurs");
  const collecteurs = collecteursRes?.data ?? [];

  const handleValiderCredit = async (creditId: number) => {
    setValidationLoading(true);
    try {
      const r = await fetch(`/api/admin/credits/${creditId}/valider`, { method: "POST" });
      const j = await r.json();
      if (r.ok) {
        toast.success("Crédit validé — stock réservé, magasinier notifié");
        refetch();
        await openDetail(creditId);
      } else {
        toast.error(j.message ?? "Erreur lors de la validation");
      }
    } catch { toast.error("Erreur réseau"); }
    finally { setValidationLoading(false); }
  };

  const handleAnnulerCredit = async (creditId: number) => {
    if (!confirm("Annuler ce crédit ? Les échéances non payées seront supprimées et le stock/solde réversés.")) return;
    setAnnulationLoading(true);
    try {
      const r = await fetch(`/api/admin/credits/${creditId}/annuler`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ANNULE" }),
      });
      const j = await r.json();
      if (r.ok) {
        toast.success("Crédit annulé");
        setDetailCredit(null);
        refetch();
      } else {
        toast.error(j.message ?? "Erreur lors de l'annulation");
      }
    } catch { toast.error("Erreur réseau"); }
    finally { setAnnulationLoading(false); }
  };

  const handleRefuserCredit = async () => {
    if (!detailCredit) return;
    setRefuserLoading(true);
    try {
      const r = await fetch(`/api/rvc/credits/${detailCredit.id}/refuser`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motif: refuserMotif || undefined }),
      });
      const j = await r.json();
      if (r.ok) {
        toast.success("Demande refusée — le demandeur a été notifié");
        setRefuserOpen(false);
        setRefuserMotif("");
        setDetailCredit(null);
        refetch();
      } else {
        toast.error(j.error ?? "Erreur lors du refus");
      }
    } catch { toast.error("Erreur réseau"); }
    finally { setRefuserLoading(false); }
  };

  const openEncaisser = (credit: CreditClient) => {
    setRembCredit(credit);
    setRembMontant(String(Number(credit.soldeRestant)));
    setRembMode("ESPECES");
    setRembNotes("");
    setRembDate(new Date().toISOString().slice(0, 10));
    setRembJour("");
    setRembAgent("");
  };

  const handleEncaisser = async () => {
    if (!rembCredit) return;
    const montant = Number(rembMontant);
    if (!montant || montant <= 0) return toast.error("Montant invalide");
    setRembLoading(true);
    try {
      const r = await fetch(`/api/rvc/credits/${rembCredit.id}/rembourser`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          montant, modePaiement: rembMode,
          observation: rembNotes || undefined,
          numeroJour: rembJour || undefined,
          dateCollecte: rembDate || undefined,
          agentCollecteurId: rembAgent || undefined,
        }),
      });
      const j = await r.json();
      if (r.ok) {
        toast.success("Encaissement enregistré ✓");
        const encaisseId = rembCredit.id;
        setRembCredit(null);
        refetch();
        // Rafraîchir le détail s'il est ouvert sur ce même crédit
        if (detailCredit?.id === encaisseId) await openDetail(encaisseId);
      } else {
        toast.error(j.error ?? "Erreur lors de l'encaissement");
      }
    } catch { toast.error("Erreur réseau"); }
    finally { setRembLoading(false); }
  };

  const openLigneEdit = (ligneId: number | null, l?: LigneCreditDetail) => {
    setLigneEditId(ligneId);
    setLigneEditError("");
    setLigneEditProdSearch("");
    setLigneEditProdResults([]);
    if (l) {
      setLigneEditType(l.estNouveauProduit ? "nouveau" : "catalogue");
      setLigneEditProdId(l.produit ? String(l.produit.id) : "");
      setLigneEditProdNom(l.produit?.nom ?? "");
      setLigneEditProdSearch(l.produit?.nom ?? "");
      setLigneEditNomSaisi(l.produitNomSaisi ?? l.produitNom);
      setLigneEditQuantite(String(l.quantite));
      setLigneEditPrix(String(Number(l.prixUnitaire)));
    } else {
      setLigneEditType("catalogue");
      setLigneEditProdId("");
      setLigneEditProdNom("");
      setLigneEditNomSaisi("");
      setLigneEditQuantite("1");
      setLigneEditPrix("");
    }
    setLigneEditOpen(true);
  };

  const handleSaveLigne = async () => {
    if (!detailCredit) return;
    if (ligneEditType === "catalogue" && !ligneEditProdId) { setLigneEditError("Sélectionnez un produit"); return; }
    if (ligneEditType === "nouveau" && !ligneEditNomSaisi.trim()) { setLigneEditError("Saisissez le nom du produit"); return; }
    if (!ligneEditQuantite || Number(ligneEditQuantite) <= 0) { setLigneEditError("Quantité invalide"); return; }
    setLigneEditLoading(true);
    setLigneEditError("");
    try {
      const body = {
        produitId:      ligneEditType === "catalogue" ? Number(ligneEditProdId) : undefined,
        produitNomSaisi: ligneEditType === "nouveau" ? ligneEditNomSaisi : (ligneEditProdNom || ligneEditNomSaisi),
        quantite:       Number(ligneEditQuantite),
        prixUnitaire:   Number(ligneEditPrix || 0),
      };
      const url = ligneEditId
        ? `/api/rvc/credits/${detailCredit.id}/lignes/${ligneEditId}`
        : `/api/rvc/credits/${detailCredit.id}/lignes`;
      const r = await fetch(url, {
        method: ligneEditId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (r.ok) {
        toast.success(ligneEditId ? "Ligne modifiée" : "Ligne ajoutée");
        setLigneEditOpen(false);
        await openDetail(detailCredit.id);
        refetch();
      } else {
        setLigneEditError(j.error ?? "Erreur");
      }
    } catch { setLigneEditError("Erreur réseau"); }
    finally { setLigneEditLoading(false); }
  };

  const handleDeleteLigne = async (ligneId: number) => {
    if (!detailCredit) return;
    setDeletingLigneId(ligneId);
    try {
      const r = await fetch(`/api/rvc/credits/${detailCredit.id}/lignes/${ligneId}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) {
        toast.success("Ligne supprimée");
        await openDetail(detailCredit.id);
        refetch();
      } else {
        toast.error(j.error ?? "Erreur");
      }
    } catch { toast.error("Erreur réseau"); }
    finally { setDeletingLigneId(null); }
  };

  const openDetail = async (id: number) => {
    setDetailLoading(true);
    setDetailCredit(null);
    setShowEcheances(false);
    try {
      const r = await fetch(`/api/rvc/credits/${id}`);
      const j = await r.json();
      if (r.ok) setDetailCredit(j.data);
      else toast.error(j.error ?? "Erreur");
    } catch { toast.error("Erreur réseau"); }
    finally { setDetailLoading(false); }
  };

  // ── Bordereau de remboursement (accès direct depuis la liste) ───────────────
  const [bordereauData, setBordereauData] = useState<{ credit: BordereauCredit; client: BordereauClient } | null>(null);
  const [bordereauLoadingId, setBordereauLoadingId] = useState<number | null>(null);
  const openBordereau = async (id: number) => {
    setBordereauLoadingId(id);
    try {
      const r = await fetch(`/api/rvc/credits/${id}`);
      const j = await r.json();
      if (r.ok) setBordereauData({ credit: j.data as BordereauCredit, client: j.data.client as BordereauClient });
      else toast.error(j.error ?? "Erreur");
    } catch { toast.error("Erreur réseau"); }
    finally { setBordereauLoadingId(null); }
  };

  // ── Éditer un remboursement déjà enregistré (via l'endpoint admin/RVC) ───────
  const openEditRemb = (r: RembItem) => {
    setEditRemb(r);
    setEditRembForm({
      montant: String(Number(r.montant)),
      dateCollecte: r.dateRemboursement ? r.dateRemboursement.slice(0, 10) : '',
      numeroJour: r.numeroJour != null ? String(r.numeroJour) : '',
      agentCollecteurId: r.agentCollecteur ? String(r.agentCollecteur.id) : '',
      observation: r.notes ?? '',
    });
  };
  const saveEditRemb = async () => {
    if (!editRemb || !detailCredit) return;
    const montantNum = Number(editRembForm.montant);
    if (!montantNum || montantNum <= 0) { toast.error("Montant invalide"); return; }
    setEditRembSaving(true);
    try {
      const creditId = detailCredit.id;
      const r = await fetch(`/api/admin/credits/${creditId}/remboursements/${editRemb.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          montant: montantNum !== Number(editRemb.montant) ? montantNum : undefined,
          dateCollecte: editRembForm.dateCollecte || undefined,
          numeroJour: editRembForm.numeroJour === '' ? null : Number(editRembForm.numeroJour),
          agentCollecteurId: editRembForm.agentCollecteurId === '' ? null : Number(editRembForm.agentCollecteurId),
          observation: editRembForm.observation,
        }),
      });
      const j = await r.json();
      if (r.ok) { toast.success("Remboursement corrigé"); setEditRemb(null); await openDetail(creditId); }
      else toast.error(j.error ?? j.message ?? "Erreur");
    } catch { toast.error("Erreur réseau"); }
    finally { setEditRembSaving(false); }
  };

  const deleteRemb = async (r: { id: number; montant: string | number; dateRemboursement: string }) => {
    if (!detailCredit) return;
    if (!confirm(`Supprimer le remboursement de ${formatCurrency(Number(r.montant))} du ${formatDate(r.dateRemboursement)} ?
Le crédit et le solde du client seront recalculés.`)) return;
    try {
      const creditId = detailCredit.id;
      const res = await fetch(`/api/admin/credits/${creditId}/remboursements/${r.id}`, { method: "DELETE" });
      const j = await res.json();
      if (res.ok) { toast.success("Remboursement supprimé — crédit recalculé"); await openDetail(creditId); }
      else toast.error(j.error ?? j.message ?? "Erreur");
    } catch { toast.error("Erreur réseau"); }
  };

  const openLigneAction = (creditId: number, ligneId: number, statut: string) => {
    setLigneActionCreditId(creditId);
    setLigneActionLigneId(ligneId);
    setLigneActionStatut(statut);
    setLigneActionNotes("");
    setLigneActionProduitId("");
    setLigneActionProdSearch("");
    setLigneActionProdResults([]);
    setLigneActionError("");
    setLigneActionOpen(true);
  };

  const handleLigneAction = async () => {
    if (!ligneActionCreditId || !ligneActionLigneId) return;
    if (ligneActionStatut === "SUBSTITUE" && !ligneActionProduitId) {
      setLigneActionError("Sélectionnez un produit substitut"); return;
    }
    setLigneActionLoading(true);
    setLigneActionError("");
    try {
      const r = await fetch(`/api/rvc/credits/${ligneActionCreditId}/lignes/${ligneActionLigneId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statut: ligneActionStatut,
          notes: ligneActionNotes || undefined,
          ...(ligneActionStatut === "SUBSTITUE" && { produitSubstitutId: Number(ligneActionProduitId) }),
        }),
      });
      const j = await r.json();
      if (r.ok) {
        toast.success(`Ligne : ${LIGNE_STATUT_LABEL[ligneActionStatut] ?? ligneActionStatut}`);
        setLigneActionOpen(false);
        if (detailCredit) await openDetail(detailCredit.id);
      } else {
        setLigneActionError(j.error ?? "Erreur");
      }
    } catch { setLigneActionError("Erreur réseau"); }
    finally { setLigneActionLoading(false); }
  };

  // Recherche produit substitut
  useEffect(() => {
    if (ligneActionStatut !== "SUBSTITUE" || ligneActionProdSearch.trim().length < 2) {
      setLigneActionProdResults([]); return;
    }
    setLigneActionProdLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/rvc/produits?search=${encodeURIComponent(ligneActionProdSearch)}&limit=8`);
        const j = await r.json();
        setLigneActionProdResults(j.data ?? []);
      } catch { /* ignore */ }
      finally { setLigneActionProdLoading(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [ligneActionProdSearch, ligneActionStatut]);

  // Recherche produit pour édition/ajout de ligne
  useEffect(() => {
    if (ligneEditType !== "catalogue" || ligneEditProdSearch.trim().length < 2) {
      setLigneEditProdResults([]); return;
    }
    setLigneEditProdLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/rvc/produits?search=${encodeURIComponent(ligneEditProdSearch)}&limit=8`);
        const j = await r.json();
        setLigneEditProdResults(j.data ?? []);
      } catch { /* ignore */ }
      finally { setLigneEditProdLoading(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [ligneEditProdSearch, ligneEditType]);

  // Échap ferme la modale du dessus (puis le drawer détail)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editRemb) setEditRemb(null);
      else if (ligneActionOpen) setLigneActionOpen(false);
      else if (ligneEditOpen) setLigneEditOpen(false);
      else if (refuserOpen) setRefuserOpen(false);
      else if (rembCredit) setRembCredit(null);
      else if (dureeCredit) setDureeCredit(null);
      else if (detailCredit) setDetailCredit(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editRemb, ligneActionOpen, ligneEditOpen, refuserOpen, rembCredit, dureeCredit, detailCredit]);

  return (
    <div className="min-h-screen bg-[#dbe7f5] lg:flex">
      {/* Overlay sidebar (mobile) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-emerald-950 bg-gradient-to-b from-emerald-800 to-emerald-950 text-white flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static lg:z-auto lg:flex-shrink-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 flex items-center gap-3 px-5 border-b border-white/10 flex-shrink-0">
          <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center flex-shrink-0 overflow-hidden shadow-sm">
            <AfriSimeLogo className="w-full h-full object-contain" />
          </div>
          <DashboardBackButton />
          <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0">
            <CreditCard size={16} className="text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold truncate">Crédits clients</h1>
            <p className="text-xs text-emerald-100/70 truncate">Suivi des lignes de crédit</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white/70 hover:text-white flex-shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          <span className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-white/15 text-white shadow-inner">
            <CreditCard size={17} />
            Crédits clients
          </span>
          <a
            href="/dashboard/user/responsablesVenteCredit/credits/saisie-rapide"
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-emerald-100/80 hover:bg-white/10 hover:text-white transition-all"
          >
            <Banknote size={17} />
            Saisie rapide
          </a>
          <a
            href="/dashboard/user/responsablesVenteCredit/archivage"
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-emerald-100/80 hover:bg-white/10 hover:text-white transition-all"
          >
            <FolderTree size={17} />
            Archivage
          </a>
        </nav>
      </aside>

      {/* Colonne principale */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="topbar-couleur shadow-sm border-b border-gray-200 sticky top-0 z-30">
          <div className="px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 text-gray-500 hover:text-gray-700"
              >
                <Menu size={22} />
              </button>
              <div className="hidden lg:block" />
              <div className="flex items-center gap-3">
                <MessagesLink />
                <NotificationBell href="/dashboard/user/notifications" />
                <AccountMenuButton settingsHref="/dashboard/user/parametres" catalogueHref="/dashboard/user/catalogue" inline />
              </div>
            </div>
          </div>
        </header>

      <main className="max-w-screen-xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        {/* Stats par statut — se recalculent selon l'agent sélectionné */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {([
            { statut: 'EN_ATTENTE_VALIDATION', label: 'En attente',  montantCle: 'soldeRestant' as const, hue: 'amber' },
            { statut: 'ACTIF',                 label: 'Actifs',      montantCle: 'soldeRestant' as const, hue: 'emerald' },
            { statut: 'EN_RETARD',             label: 'Impayés',     montantCle: 'soldeRestant' as const, hue: 'red' },
            { statut: 'SOLDE',                 label: 'Soldés',      montantCle: 'montantTotal' as const, hue: 'blue' },
            { statut: 'ANNULE',                label: 'Annulés',     montantCle: 'montantTotal' as const, hue: 'slate' },
          ]).map((s) => {
            const stat = meta?.statsParStatut?.[s.statut];
            return (
              <button key={s.label} onClick={() => { setStatut(s.statut); setPage(1); }}
                className={`${STAT_CARD_HUES[s.hue].solid} border rounded-xl p-3 text-left shadow-sm hover:-translate-y-0.5 hover:shadow-lg transition-all duration-300`}>
                <p className="text-xs text-white/80 font-medium">{s.label}{agentId ? " · agent" : ""}</p>
                <p className="text-xl font-bold text-white mt-0.5">{stat?.nb ?? 0}</p>
                <p className="text-xs font-semibold text-white/85 truncate">{formatCurrency(stat?.[s.montantCle] ?? 0)}</p>
              </button>
            );
          })}
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input type="text" value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { setSearch(searchInput); setPage(1); } }}
                placeholder="Référence, client, téléphone…"
                className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              />
            </div>
            <button onClick={() => { setSearch(searchInput); setPage(1); }}
              className="px-3 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
              Chercher
            </button>
            {search && (
              <button onClick={() => { setSearch(""); setSearchInput(""); setPage(1); }} className="p-2 text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select value={statut} onChange={(e) => { setStatut(e.target.value); setPage(1); }}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
              <option value="">Tous les statuts</option>
              <option value="EN_ATTENTE_VALIDATION">En attente</option>
              <option value="ACTIF">Actif</option>
              <option value="EN_RETARD">En retard</option>
              <option value="SOLDE">Soldé</option>
              <option value="ANNULE">Annulé</option>
            </select>
            <select value={agentId} onChange={(e) => { setAgentId(e.target.value); setPage(1); }}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
              <option value="">Tous les agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>{a.prenom} {a.nom}</option>
              ))}
            </select>
            {(statut || search || agentId) && (
              <button onClick={() => { setStatut(""); setSearch(""); setSearchInput(""); setAgentId(""); setPage(1); }}
                className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1 px-2">
                <X className="w-3.5 h-3.5" /> Réinitialiser
              </button>
            )}
            <button
              onClick={() => setShowNouveauCredit(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
            >
              <Plus size={14} /> Nouveau crédit
            </button>
            <button onClick={refetch} className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-500">
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* Tableau */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loading && !res ? (
            <div className="flex items-center justify-center py-20 text-gray-400">
              <Loader2 className="w-6 h-6 animate-spin mr-3" /> Chargement…
            </div>
          ) : !credits.length ? (
            <div className="text-center py-20">
              <CreditCard className="w-12 h-12 text-gray-200 mx-auto mb-3" />
              <p className="text-gray-400 font-medium">Aucun crédit</p>
              <p className="text-gray-300 text-sm mt-1">Créez un premier crédit depuis la page Ventes à Crédit</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="px-5 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Référence</th>
                      <th className="px-5 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Client</th>
                      <th className="px-5 py-3.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Montant</th>
                      <th className="px-5 py-3.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Solde restant</th>
                      <th className="px-5 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">Fin</th>
                      <th className="px-5 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut</th>
                      <th className="px-5 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {groupByMonth(credits, (c) => c.dateDebut, (c) => montantCreditReel(c)).map((grp) => (
                      <React.Fragment key={grp.key}>
                        <MonthGroupHeaderRow
                          label={grp.label}
                          total={meta?.parMois?.[grp.key]?.total ?? grp.total}
                          count={meta?.parMois?.[grp.key]?.count ?? grp.count}
                          shown={grp.count}
                          colSpan={7}
                          open={credMonths.isOpen(grp.key)} onToggle={() => credMonths.toggle(grp.key)}
                        />
                        {credMonths.isOpen(grp.key) && grp.items.map((credit) => {
                      const dec = decomposerSoldeCredit(credit);
                      const pct = dec.pctReel;
                      return (
                        <tr key={credit.id} className="hover:bg-gray-50/60 transition-colors">
                          <td className="px-5 py-4">
                            <p className="font-mono text-xs font-semibold text-gray-700">{credit.reference}</p>
                            <p className="text-xs text-gray-400 mt-0.5">{formatDate(credit.dateDebut)}</p>
                          </td>
                          <td className="px-5 py-4">
                            <p className="font-medium text-gray-800">{credit.client.prenom} {credit.client.nom}</p>
                            <p className="text-xs text-gray-400">{credit.client.telephone}</p>
                          </td>
                          <td className="px-5 py-4 text-right">
                            <p className="font-semibold text-gray-800">{formatCurrency(montantCreditReel(credit))}</p>
                            <p className="text-xs text-gray-400">{credit._count.lignes} produit(s)</p>
                          </td>
                          <td className="px-5 py-4 text-right">
                            <p className={`font-bold ${Number(credit.soldeRestant) > 0 && credit.statut !== "SOLDE" ? "text-red-600" : "text-gray-500"}`}>
                              {formatCurrency(dec.soldeReel)}
                            </p>
                            {dec.remunerationRestante > 0 && (
                              <p className="text-[11px] text-emerald-700 whitespace-nowrap">+ {formatCurrency(dec.remunerationRestante)} de 16ème/31ème</p>
                            )}
                            <div className="w-16 ml-auto mt-1">
                              <div className="w-full bg-gray-100 rounded-full h-1">
                                <div className={`h-1 rounded-full ${pct >= 100 ? "bg-emerald-500" : pct >= 50 ? "bg-blue-500" : "bg-amber-400"}`}
                                  style={{ width: `${pct}%` }} />
                              </div>
                              <p className="text-xs text-gray-400 text-right mt-0.5">{pct}%</p>
                            </div>
                          </td>
                          <td className="px-5 py-4 text-center">
                            <p className="text-xs font-medium text-gray-700">{credit.dureeJours}j</p>
                            <p className="text-xs text-gray-400">{formatDate(credit.dateEcheanceFin)}</p>
                          </td>
                          <td className="px-5 py-4 text-center">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${STATUT_STYLE[credit.statut] ?? "bg-gray-100 text-gray-600"}`}>
                              {STATUT_LABEL[credit.statut] ?? credit.statut}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {(credit.statut === "ACTIF" || credit.statut === "EN_RETARD") && Number(credit.soldeRestant) > 0 && (
                                <button onClick={() => openEncaisser(credit)}
                                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
                                  title="Encaisser un remboursement">
                                  <Banknote className="w-4 h-4" /> Encaisser
                                </button>
                              )}
                              <button onClick={() => openDetail(credit.id)}
                                className="p-2 text-indigo-500 hover:bg-indigo-50 rounded-lg transition-colors" title="Voir le détail">
                                <Eye className="w-4 h-4" />
                              </button>
                              <button onClick={() => openBordereau(credit.id)} disabled={bordereauLoadingId === credit.id}
                                className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors disabled:opacity-50" title="Bordereau de remboursement">
                                {bordereauLoadingId === credit.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                              </button>
                              <button onClick={() => openDureeEdit(credit)}
                                className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title="Modifier le crédit">
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button onClick={() => deleteCredit(credit)} disabled={deletingCreditId === credit.id}
                                className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50" title="Supprimer le crédit">
                                {deletingCreditId === credit.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                              </button>
                              <button onClick={() => setFactureId(credit.id)}
                                className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors" title="Facture crédit">
                                <Receipt className="w-4 h-4" />
                              </button>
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

              {meta && meta.totalPages > 1 && (
                <div className="flex items-center justify-between px-5 py-4 border-t border-gray-100 text-sm text-gray-500">
                  <span>{meta.total} crédit(s) · page {meta.page}/{meta.totalPages}</span>
                  <div className="flex gap-2">
                    <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}
                      className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50 text-xs">
                      <ChevronLeft className="w-3.5 h-3.5" /> Préc.
                    </button>
                    <button disabled={page === meta.totalPages} onClick={() => setPage((p) => p + 1)}
                      className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50 text-xs">
                      Suiv. <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      </div>

      {/* ── Drawer détail ─────────────────────────────────────────────────────── */}
      {(detailCredit || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDetailCredit(null)} />
          <div className="relative w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 flex-shrink-0">
              <div className="flex items-center gap-3">
                <CreditCard className="w-5 h-5 text-indigo-600" />
                <div>
                  <h3 className="font-bold text-gray-900">{detailCredit?.reference ?? "…"}</h3>
                  {detailCredit && (
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${STATUT_STYLE[detailCredit.statut] ?? ""}`}>
                      {STATUT_LABEL[detailCredit.statut] ?? detailCredit.statut}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {detailCredit?.statut === "EN_ATTENTE_VALIDATION" && (
                  <>
                    <button
                      onClick={() => handleValiderCredit(detailCredit.id)}
                      disabled={validationLoading}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg font-medium"
                    >
                      {validationLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      Valider
                    </button>
                    <button
                      onClick={() => { setRefuserMotif(""); setRefuserOpen(true); }}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-red-100 text-red-700 hover:bg-red-200 rounded-lg font-medium"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Refuser
                    </button>
                  </>
                )}
                {detailCredit && (detailCredit.statut === "ACTIF" || detailCredit.statut === "EN_RETARD") && Number(detailCredit.soldeRestant) > 0 && (
                  <button onClick={() => openEncaisser(detailCredit)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg font-medium">
                    <Banknote className="w-3.5 h-3.5" /> Encaisser
                  </button>
                )}
                {canAnnulerCredit && detailCredit && (detailCredit.statut === "ACTIF" || detailCredit.statut === "EN_RETARD") && (
                  <button onClick={() => handleAnnulerCredit(detailCredit.id)} disabled={annulationLoading}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50 rounded-lg font-medium">
                    {annulationLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />} Annuler
                  </button>
                )}
                {detailCredit && detailCredit.statut !== "EN_ATTENTE_VALIDATION" && (
                  <button onClick={() => setFactureId(detailCredit.id)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs border border-emerald-200 text-emerald-700 hover:bg-emerald-50 rounded-lg">
                    <Receipt className="w-3.5 h-3.5" /> Facture
                  </button>
                )}
                {detailCredit && (
                  <>
                    <button onClick={() => openDureeEdit(creditDepuisDetail(detailCredit))}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg">
                      <Pencil className="w-3.5 h-3.5" /> Modifier
                    </button>
                    <button onClick={() => deleteCredit(creditDepuisDetail(detailCredit))} disabled={deletingCreditId === detailCredit.id}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-lg">
                      {deletingCreditId === detailCredit.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Supprimer
                    </button>
                  </>
                )}
                <button onClick={() => setDetailCredit(null)} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {detailLoading ? (
              <div className="flex-1 flex items-center justify-center text-gray-400">
                <Loader2 className="w-6 h-6 animate-spin mr-2" /> Chargement…
              </div>
            ) : detailCredit ? (
              <div className="flex-1 overflow-y-auto p-6 space-y-5">

                {/* Infos générales */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: "Montant du crédit", value: formatCurrency(montantCreditReel(detailCredit)), icon: <CreditCard className="w-3.5 h-3.5" />,
                      sub: Number(detailCredit.montantInteret ?? 0) > 0 ? `+ ${formatCurrency(Number(detailCredit.montantInteret))} de 16ème/31ème (dernière échéance)` : undefined },
                    { label: "Solde restant",   value: formatCurrency(decomposerSoldeCredit(detailCredit).soldeReel),     icon: <TrendingDown className="w-3.5 h-3.5" />,
                      sub: decomposerSoldeCredit(detailCredit).remunerationRestante > 0 ? `+ ${formatCurrency(decomposerSoldeCredit(detailCredit).remunerationRestante)} de 16ème/31ème restant dû` : undefined },
                    { label: "Remboursé",       value: formatCurrency(decomposerSoldeCredit(detailCredit).rembourseReel), icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                      sub: decomposerSoldeCredit(detailCredit).remunerationPayee > 0 ? `+ ${formatCurrency(decomposerSoldeCredit(detailCredit).remunerationPayee)} de 16ème/31ème payé` : undefined },
                    { label: "Montant/jour",    value: formatCurrency(Number(detailCredit.montantJournalier)),icon: <Banknote className="w-3.5 h-3.5" /> },
                    { label: "Début",           value: formatDate(detailCredit.dateDebut),                   icon: <Calendar className="w-3.5 h-3.5" /> },
                    { label: "Fin d'échéance",  value: formatDate(detailCredit.dateEcheanceFin),              icon: <Calendar className="w-3.5 h-3.5" /> },
                  ].map((f) => (
                    <div key={f.label} className="bg-gray-50 rounded-lg px-3 py-2.5">
                      <p className="text-xs text-gray-400 flex items-center gap-1">{f.icon}{f.label}</p>
                      <p className="text-sm font-semibold text-gray-800 mt-0.5">{f.value}</p>
                      {f.sub && <p className="text-[11px] text-emerald-700 mt-0.5">{f.sub}</p>}
                    </div>
                  ))}
                </div>

                {/* Client */}
                <div className="border border-gray-100 rounded-xl p-4">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2 flex items-center gap-1">
                    <User className="w-3.5 h-3.5" />Client
                  </p>
                  <p className="text-sm font-semibold text-gray-800">{detailCredit.client.prenom} {detailCredit.client.nom}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{detailCredit.client.telephone}</p>
                  {detailCredit.client.codeClient && <p className="text-xs text-gray-400 font-mono">{detailCredit.client.codeClient}</p>}
                  <a href={`/dashboard/user/responsablesVenteCredit/clients/${detailCredit.client.id}`}
                    className="inline-flex items-center gap-1 mt-2 text-xs text-indigo-600 hover:underline">
                    <User className="w-3 h-3" /> Voir la fiche client
                  </a>
                </div>

                {/* Lignes produits */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Produits ({detailCredit.lignes.length})
                    </p>
                    {detailCredit.statut === "EN_ATTENTE_VALIDATION" && (
                      <button
                        onClick={() => openLigneEdit(null)}
                        className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                      >
                        <Plus className="w-3.5 h-3.5" /> Ajouter
                      </button>
                    )}
                  </div>
                  {detailCredit.lignes.length > 0 ? (
                    <div className="space-y-2">
                      {detailCredit.lignes.map((l) => (
                        <div key={l.id} className="bg-gray-50 rounded-lg px-3 py-2.5 text-sm">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className="text-gray-700 font-medium">{l.produitNom}</span>
                              <span className="text-gray-400 ml-1.5">× {l.quantite}</span>
                              {l.estNouveauProduit && (
                                <span className="ml-1.5 text-xs bg-purple-100 text-purple-600 px-1.5 py-0.5 rounded-full font-medium">nouveau</span>
                              )}
                              {Number(l.prixUnitaire) > 0 && (
                                <span className="ml-1.5 text-xs text-gray-400">{formatCurrency(Number(l.prixUnitaire))}/u</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              {detailCredit.statut !== "EN_ATTENTE_VALIDATION" && (
                                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${LIGNE_STATUT_STYLE[l.statut] ?? "bg-gray-100 text-gray-500"}`}>
                                  {LIGNE_STATUT_LABEL[l.statut] ?? l.statut}
                                </span>
                              )}
                              <span className="font-medium text-gray-800 text-xs">{formatCurrency(Number(l.montantLigne))}</span>
                              {/* Actions EN_ATTENTE_VALIDATION : modifier / supprimer */}
                              {detailCredit.statut === "EN_ATTENTE_VALIDATION" && (
                                <>
                                  <button
                                    onClick={() => openLigneEdit(l.id, l)}
                                    className="p-1 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                                    title="Modifier"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteLigne(l.id)}
                                    disabled={deletingLigneId === l.id}
                                    className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                                    title="Supprimer"
                                  >
                                    {deletingLigneId === l.id
                                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      : <Trash2 className="w-3.5 h-3.5" />}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {l.produitSubstitut && (
                            <div className="mt-1 text-xs text-blue-600 flex items-center gap-1">
                              <ArrowLeftRight className="w-3 h-3" />
                              Substitué par : <span className="font-medium ml-0.5">{l.produitSubstitut.nom}</span>
                            </div>
                          )}
                          {l.traitePar && (
                            <div className="mt-1 text-xs text-gray-400">
                              Traité par {l.traitePar.prenom} {l.traitePar.nom}
                              {l.dateTraitement && <> · {formatDate(l.dateTraitement)}</>}
                            </div>
                          )}
                          {l.notes && <div className="mt-1 text-xs text-gray-500 italic">{l.notes}</div>}

                          {/* Actions ACTIF/EN_RETARD : livraison */}
                          {detailCredit.statut !== "EN_ATTENTE_VALIDATION" && l.statut === "EN_ATTENTE" && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              <button onClick={() => openLigneAction(detailCredit.id, l.id, "LIVRE")}
                                className="flex items-center gap-1 px-2 py-1 text-xs bg-emerald-100 text-emerald-700 hover:bg-emerald-200 rounded-lg font-medium">
                                <PackageCheck className="w-3 h-3" /> Livré
                              </button>
                              <button onClick={() => openLigneAction(detailCredit.id, l.id, "INDISPONIBLE")}
                                className="flex items-center gap-1 px-2 py-1 text-xs bg-orange-100 text-orange-700 hover:bg-orange-200 rounded-lg font-medium">
                                <AlertCircle className="w-3 h-3" /> Indisponible
                              </button>
                              <button onClick={() => openLigneAction(detailCredit.id, l.id, "SUBSTITUE")}
                                className="flex items-center gap-1 px-2 py-1 text-xs bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg font-medium">
                                <ArrowLeftRight className="w-3 h-3" /> Substituer
                              </button>
                              <button onClick={() => openLigneAction(detailCredit.id, l.id, "ANNULE")}
                                className="flex items-center gap-1 px-2 py-1 text-xs bg-red-100 text-red-600 hover:bg-red-200 rounded-lg font-medium">
                                <XCircle className="w-3 h-3" /> Annuler
                              </button>
                            </div>
                          )}
                          {detailCredit.statut !== "EN_ATTENTE_VALIDATION" && (l.statut === "INDISPONIBLE" || l.statut === "SUBSTITUE") && (
                            <div className="mt-2">
                              <button onClick={() => openLigneAction(detailCredit.id, l.id, "ANNULE")}
                                className="flex items-center gap-1 px-2 py-1 text-xs bg-red-100 text-red-600 hover:bg-red-200 rounded-lg font-medium">
                                <XCircle className="w-3 h-3" /> Annuler
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 italic">Aucune ligne — ajoutez des produits.</p>
                  )}
                </div>

                {/* Échéancier */}
                {detailCredit.echeances.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <button onClick={() => setShowEcheances((v) => !v)}
                        className="flex-1 flex items-center justify-between text-xs font-semibold text-gray-500 uppercase tracking-wide hover:text-gray-700">
                        <span>Échéancier ({detailCredit.echeances.length} jours)</span>
                        {showEcheances ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                      <a href={`/api/admin/credits/${detailCredit.id}/avis-echeance/pdf`} target="_blank" rel="noreferrer"
                        title="Imprimer un avis d'échéance / de retard"
                        className="ml-2 flex items-center gap-1 px-2 py-1 text-xs text-gray-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg">
                        <Printer className="w-3.5 h-3.5" /> Avis
                      </a>
                    </div>
                    {showEcheances && (
                      <div className="space-y-1 max-h-60 overflow-y-auto">
                        {detailCredit.echeances.map((e) => {
                          const retard = e.statut !== "PAYE" && new Date(e.dateEcheance) < new Date();
                          return (
                            <div key={e.id} className={`flex items-center gap-3 text-xs rounded-lg px-3 py-2 ${retard ? "bg-red-50" : "bg-gray-50"}`}>
                              <span className="text-gray-400 w-8 text-right font-mono">#{e.numeroEcheance}</span>
                              <span className={`flex-1 ${retard ? "text-red-600" : "text-gray-600"}`}>{formatDate(e.dateEcheance)}</span>
                              <span className="font-medium text-gray-700">{formatCurrency(Number(e.montantDu))}</span>
                              <span className={`px-1.5 py-0.5 rounded-full font-semibold ${
                                e.statut === "PAYE"       ? "bg-emerald-50 text-emerald-600" :
                                e.statut === "PARTIEL"    ? "bg-blue-50 text-blue-600"       :
                                retard                    ? "bg-red-50 text-red-500"          :
                                                            "bg-amber-50 text-amber-600"
                              }`}>
                                {e.statut === "PAYE" ? "Payé" : e.statut === "PARTIEL" ? "Part." : retard ? "Retard" : "Att."}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Remboursements */}
                {detailCredit.remboursements.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                      Remboursements ({detailCredit.remboursements.length})
                    </p>
                    <div className="space-y-1.5">
                      {groupByMonth(detailCredit.remboursements, (r) => r.dateRemboursement, (r) => Number(r.montant)).map((grp) => (
                        <div key={grp.key} className="space-y-1">
                          <button type="button" onClick={() => rembMonths.toggle(grp.key)}
                            className="w-full flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-100 rounded-lg text-xs font-semibold text-slate-600 capitalize hover:bg-slate-200 transition-colors">
                            <span className="flex items-center gap-1.5">
                              {rembMonths.isOpen(grp.key) ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              {grp.label} <span className="font-normal text-slate-400">· {grp.count}</span>
                            </span>
                            <span className="text-emerald-700">{formatCurrency(grp.total)}</span>
                          </button>
                          {rembMonths.isOpen(grp.key) && grp.items.map((r) => (
                        <div key={r.id} className="bg-emerald-50 rounded-lg px-3 py-2 text-xs space-y-1.5">
                          <div className="flex items-center gap-3">
                            <span className="text-gray-500">{formatDate(r.dateRemboursement)}</span>
                            {r.numeroJour != null && <span className="text-gray-400">J{r.numeroJour}</span>}
                            <span className="flex-1 text-gray-600 truncate">
                              {r.agentCollecteur ? `${r.agentCollecteur.prenom} ${r.agentCollecteur.nom}` : "—"}
                            </span>
                            <span className="text-gray-400">{r.modePaiement.replace("_", " ")}</span>
                            <span className="font-bold text-emerald-700">{formatCurrency(Number(r.montant))}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <a href={`/api/admin/credits/${detailCredit.id}/remboursements/${r.id}/pdf`} target="_blank" rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 font-medium text-emerald-700 bg-white border border-emerald-200 rounded-md hover:bg-emerald-100" title="Imprimer le reçu">
                              <Printer className="w-3.5 h-3.5" /> Reçu
                            </a>
                            <button type="button" onClick={() => openEditRemb(r)}
                              className="inline-flex items-center gap-1 px-2 py-1 font-medium text-amber-700 bg-white border border-amber-200 rounded-md hover:bg-amber-50" title="Corriger ce remboursement">
                              <Pencil className="w-3.5 h-3.5" /> Modifier
                            </button>
                            <button type="button" onClick={() => deleteRemb(r)}
                              className="inline-flex items-center gap-1 px-2 py-1 font-medium text-red-600 bg-white border border-red-200 rounded-md hover:bg-red-50" title="Supprimer ce remboursement">
                              <Trash2 className="w-3.5 h-3.5" /> Supprimer
                            </button>
                          </div>
                        </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recouvrement (CDC digitalisation §5.4, Phase 3) */}
                <RecouvrementCreditPanel creditId={detailCredit.id} />

                {Number(detailCredit.soldeRestant) <= 0 && (
                  <a href={`/api/admin/credits/${detailCredit.id}/attestation-solde/pdf`} target="_blank" rel="noreferrer"
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium mt-3">
                    <Printer className="w-3.5 h-3.5" /> Attestation de solde / quittance finale
                  </a>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* ── Modal correction d'un remboursement ────────────────────────────────── */}
      {editRemb && (
        <div className="fixed inset-0 bg-black/50 flex z-[200] p-4 overflow-y-auto overscroll-contain" onClick={(e) => { if (e.target === e.currentTarget) setEditRemb(null); }}>
          <div className="m-auto bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Pencil className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-bold text-gray-900">Corriger le remboursement</h3>
              </div>
              <button onClick={() => setEditRemb(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                Corriger le montant recalcule automatiquement l&apos;échéancier, le solde du crédit et du client, ainsi que le recouvrement RIA des financements liés.
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant (FCFA)</label>
                <input type="number" min={1} value={editRembForm.montant}
                  onChange={(e) => setEditRembForm((f) => ({ ...f, montant: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Date de collecte</label>
                <input type="date" value={editRembForm.dateCollecte}
                  onChange={(e) => setEditRembForm((f) => ({ ...f, dateCollecte: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">N° de jour (1 à {detailCredit?.dureeJours ?? "…"})</label>
                <input type="number" min={1} max={detailCredit?.dureeJours} value={editRembForm.numeroJour} placeholder="Optionnel"
                  onChange={(e) => setEditRembForm((f) => ({ ...f, numeroJour: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Agent collecteur</label>
                <select value={editRembForm.agentCollecteurId}
                  onChange={(e) => setEditRembForm((f) => ({ ...f, agentCollecteurId: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500">
                  <option value="">— Aucun —</option>
                  {editRemb.agentCollecteur && !collecteurs.some((c) => c.id === editRemb.agentCollecteur!.id) && (
                    <option value={editRemb.agentCollecteur.id}>{editRemb.agentCollecteur.prenom} {editRemb.agentCollecteur.nom}</option>
                  )}
                  {collecteurs.map((c) => <option key={c.id} value={c.id}>{c.prenom} {c.nom}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observation</label>
                <textarea rows={2} value={editRembForm.observation}
                  onChange={(e) => setEditRembForm((f) => ({ ...f, observation: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <p className="text-xs text-gray-500">Si le client n&apos;a rien payé, supprimez plutôt le remboursement (icône corbeille).</p>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setEditRemb(null)} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Annuler</button>
              <button onClick={saveEditRemb} disabled={editRembSaving}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-amber-600 hover:bg-amber-700 rounded-lg font-medium disabled:opacity-50">
                {editRembSaving ? <><Loader2 className="w-4 h-4 animate-spin" />Enregistrement…</> : <>Enregistrer</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal ligne action ─────────────────────────────────────────────────── */}
      {ligneActionOpen && (
        <div className="fixed inset-0 bg-black/50 flex z-[200] p-4 overflow-y-auto overscroll-contain" onClick={(e) => { if (e.target === e.currentTarget) setLigneActionOpen(false); }}>
          <div className="m-auto bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                {ligneActionStatut === "LIVRE"        && <PackageCheck  className="w-5 h-5 text-emerald-600" />}
                {ligneActionStatut === "INDISPONIBLE" && <AlertCircle   className="w-5 h-5 text-orange-500" />}
                {ligneActionStatut === "SUBSTITUE"    && <ArrowLeftRight className="w-5 h-5 text-blue-600" />}
                {ligneActionStatut === "ANNULE"       && <XCircle       className="w-5 h-5 text-red-500" />}
                <h3 className="text-base font-bold text-gray-900">
                  {ligneActionStatut === "LIVRE"        && "Marquer comme livré"}
                  {ligneActionStatut === "INDISPONIBLE" && "Marquer comme indisponible"}
                  {ligneActionStatut === "SUBSTITUE"    && "Substituer le produit"}
                  {ligneActionStatut === "ANNULE"       && "Annuler cette ligne"}
                </h3>
              </div>
              <button onClick={() => setLigneActionOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-3">
              {ligneActionError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />{ligneActionError}
                </div>
              )}

              {ligneActionStatut === "SUBSTITUE" && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    Produit de remplacement <span className="text-red-500">*</span>
                  </label>
                  {ligneActionProduitId ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg">
                      <span className="text-sm font-medium text-blue-800">
                        {ligneActionProdResults.find(p => String(p.id) === ligneActionProduitId)?.nom ?? `Produit #${ligneActionProduitId}`}
                      </span>
                      <button onClick={() => { setLigneActionProduitId(""); setLigneActionProdSearch(""); setLigneActionProdResults([]); }}
                        className="text-blue-400 hover:text-blue-600 ml-2"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input type="text" value={ligneActionProdSearch}
                        onChange={(e) => setLigneActionProdSearch(e.target.value)}
                        placeholder="Rechercher un produit…"
                        className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50"
                      />
                      {(ligneActionProdLoading || ligneActionProdResults.length > 0) && (
                        <div className="absolute z-10 top-full mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                          {ligneActionProdLoading ? (
                            <div className="flex items-center gap-2 px-3 py-3 text-sm text-gray-400">
                              <Loader2 className="w-4 h-4 animate-spin" /> Recherche…
                            </div>
                          ) : ligneActionProdResults.map(p => (
                            <button key={p.id} type="button"
                              onClick={() => { setLigneActionProduitId(String(p.id)); setLigneActionProdSearch(p.nom); setLigneActionProdResults([]); }}
                              className="w-full text-left px-3 py-2.5 hover:bg-blue-50 text-sm border-b border-gray-50 last:border-0">
                              <span className="font-medium text-gray-800">{p.nom}</span>
                              {p.reference && <span className="ml-2 text-xs text-gray-400 font-mono">{p.reference}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Notes (optionnel)</label>
                <textarea rows={2} value={ligneActionNotes} onChange={(e) => setLigneActionNotes(e.target.value)}
                  placeholder="Raison, remarques…"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setLigneActionOpen(false)}
                className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Annuler
              </button>
              <button onClick={handleLigneAction}
                disabled={ligneActionLoading || (ligneActionStatut === "SUBSTITUE" && !ligneActionProduitId)}
                className={`flex items-center gap-2 px-5 py-2 text-sm text-white rounded-lg font-medium disabled:opacity-50 ${
                  ligneActionStatut === "LIVRE"        ? "bg-emerald-600 hover:bg-emerald-700" :
                  ligneActionStatut === "INDISPONIBLE" ? "bg-orange-500 hover:bg-orange-600"  :
                  ligneActionStatut === "SUBSTITUE"    ? "bg-blue-600   hover:bg-blue-700"    :
                                                         "bg-red-500    hover:bg-red-600"
                }`}>
                {ligneActionLoading
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Traitement…</>
                  : <>Confirmer</>
                }
              </button>
            </div>
          </div>
        </div>
      )}

      {factureId !== null && (
        <FactureModal creditClientId={factureId} onClose={() => setFactureId(null)} />
      )}

      {bordereauData && (
        <BordereauRemboursement
          credit={bordereauData.credit}
          client={bordereauData.client}
          onClose={() => setBordereauData(null)}
        />
      )}

      {/* ── Modal : modifier le crédit (durée, dates, frais, garant…) ─────────── */}
      {dureeCredit && (
        <div className="fixed inset-0 bg-black/50 flex z-[200] p-4 overflow-y-auto overscroll-contain" onClick={(e) => { if (e.target === e.currentTarget) setDureeCredit(null); }}>
          <div className="m-auto bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-bold text-gray-900">Modifier le crédit</h3>
              </div>
              <button onClick={() => setDureeCredit(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-4">
              {dureeError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />{dureeError}
                </div>
              )}
              <CreditRappelInfo
                reference={dureeCredit.reference}
                clientNom={`${dureeCredit.client.prenom} ${dureeCredit.client.nom}`}
                dateDebut={dureeCredit.dateDebut}
                montantTotal={Number(dureeCredit.montantTotal)}
                montantRembourse={Number(dureeCredit.montantRembourse)}
                soldeRestant={Number(dureeCredit.soldeRestant)}
              />
              {(dureeCredit.statut === "ACTIF" || dureeCredit.statut === "EN_RETARD" || dureeCredit.statut === "SOLDE") && dureeCredit._count.remboursements > 0 && (
                <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 text-xs text-orange-700 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  Ce crédit a déjà des remboursements : l&apos;échéancier sera régénéré, le déjà-payé réimputé et le statut recalculé
                  {dureeCredit.statut === "SOLDE" ? " (un crédit soldé à tort repassera en cours si le solde redevient positif)" : ""}.
                  Pour corriger un montant encaissé, modifiez le remboursement lui-même (fiche du crédit).
                </div>
              )}
              {(dureeCredit.statut === "REJETE" || dureeCredit.statut === "ANNULE") && (
                <div className="bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-xs text-gray-600 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  Crédit {dureeCredit.statut === "REJETE" ? "rejeté" : "annulé"} : seuls le garant et la pénalité sont modifiables.
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Durée (jours) <span className="text-red-500">*</span></label>
                  <input type="number" min={1} value={dureeForm.dureeJours} disabled={dureeClos}
                    onChange={(e) => setDureeForm(f => ({ ...f, dureeJours: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de début <span className="text-red-500">*</span></label>
                  <input type="date" value={dureeForm.dateDebut} disabled={dureeClos}
                    onChange={(e) => setDureeForm(f => ({ ...f, dateDebut: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Taux pénalité (% / jour)</label>
                  <input type="number" min={0} step={0.1} value={dureeForm.tauxPenalite}
                    onChange={(e) => setDureeForm(f => ({ ...f, tauxPenalite: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Délai de grâce (jours)</label>
                  <input type="number" min={0} step={1} value={dureeForm.delaiGraceJours}
                    onChange={(e) => setDureeForm(f => ({ ...f, delaiGraceJours: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </div>
              </div>

              {/* Frais & intérêts (recomposent le total à rembourser) */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Frais & intérêts (bordereau)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input type="number" min={0} step={100} value={dureeForm.fraisDossier} disabled={dureeClos}
                    onChange={(e) => setDureeForm(f => ({ ...f, fraisDossier: e.target.value }))} placeholder="Frais dossier"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50" />
                  <input type="number" min={0} step={100} value={dureeForm.assurance} disabled={dureeClos}
                    onChange={(e) => setDureeForm(f => ({ ...f, assurance: e.target.value }))} placeholder="Assurance"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50" />
                  <input type="number" min={0} step={100} value={dureeForm.autresFrais} disabled={dureeClos}
                    onChange={(e) => setDureeForm(f => ({ ...f, autresFrais: e.target.value }))} placeholder="Autres frais"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50" />
                  <input type="number" min={0} step={100} value={dureeForm.fraisLivraison} disabled={dureeClos}
                    onChange={(e) => setDureeForm(f => ({ ...f, fraisLivraison: e.target.value }))} placeholder="Frais livraison"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50" />
                  <input type="number" min={0} step={0.1} value={dureeForm.tauxInteret} disabled={dureeClos}
                    onChange={(e) => setDureeForm(f => ({ ...f, tauxInteret: e.target.value }))} placeholder="Taux intérêt %"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50" />
                </div>

              </div>

              {/* Garant (bordereau de remboursement) */}
              <div className="border border-gray-100 rounded-lg p-3 bg-gray-50/60">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Garant</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input type="text" value={dureeForm.garantNom} onChange={(e) => setDureeForm(f => ({ ...f, garantNom: e.target.value }))} placeholder="Nom du garant"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400" />
                  <input type="text" value={dureeForm.garantTelephone} onChange={(e) => setDureeForm(f => ({ ...f, garantTelephone: e.target.value }))} placeholder="Téléphone"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400" />
                  <input type="text" value={dureeForm.garantAdresse} onChange={(e) => setDureeForm(f => ({ ...f, garantAdresse: e.target.value }))} placeholder="Adresse"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400" />
                  <input type="text" value={dureeForm.garantTypeGarantie} onChange={(e) => setDureeForm(f => ({ ...f, garantTypeGarantie: e.target.value }))} placeholder="Type (caution, gage…)"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400" />
                  <input type="number" min={0} step={1000} value={dureeForm.garantValeurEstimee} onChange={(e) => setDureeForm(f => ({ ...f, garantValeurEstimee: e.target.value }))} placeholder="Valeur estimée"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setDureeCredit(null)}
                className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Annuler
              </button>
              <button onClick={saveDuree} disabled={dureeLoading}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-amber-600 hover:bg-amber-700 rounded-lg font-medium disabled:opacity-50">
                {dureeLoading ? <><Loader2 className="w-4 h-4 animate-spin" />Traitement…</> : "Enregistrer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showNouveauCredit && (
        <NouveauCreditModal
          onClose={() => setShowNouveauCredit(false)}
          onSuccess={() => { setShowNouveauCredit(false); refetch(); }}
        />
      )}

      {/* ── Modal refus ────────────────────────────────────────────────────────── */}
      {refuserOpen && detailCredit && (
        <div className="fixed inset-0 bg-black/50 flex z-[200] p-4 overflow-y-auto overscroll-contain" onClick={(e) => { if (e.target === e.currentTarget) setRefuserOpen(false); }}>
          <div className="m-auto bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-500" />
                <h3 className="text-base font-bold text-gray-900">Refuser la demande</h3>
              </div>
              <button onClick={() => setRefuserOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <p className="text-sm text-gray-600">
                La demande <span className="font-semibold">{detailCredit.reference}</span> sera annulée et le demandeur sera notifié.
              </p>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Motif du refus (optionnel)</label>
                <textarea
                  rows={3}
                  value={refuserMotif}
                  onChange={(e) => setRefuserMotif(e.target.value)}
                  placeholder="Expliquez la raison du refus…"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-400 resize-none bg-gray-50"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setRefuserOpen(false)}
                className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Annuler
              </button>
              <button onClick={handleRefuserCredit} disabled={refuserLoading}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-red-600 hover:bg-red-700 rounded-lg font-medium disabled:opacity-50">
                {refuserLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                Confirmer le refus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal encaissement remboursement ───────────────────────────────────── */}
      {rembCredit && (
        <div className="fixed inset-0 bg-black/50 flex z-[200] p-4 overflow-y-auto overscroll-contain" onClick={(e) => { if (e.target === e.currentTarget) setRembCredit(null); }}>
          <div className="m-auto bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Banknote className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-bold text-gray-900">Encaisser un remboursement</h3>
              </div>
              <button onClick={() => setRembCredit(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <CreditRappelInfo
                reference={rembCredit.reference}
                clientNom={`${rembCredit.client.prenom} ${rembCredit.client.nom}`}
                dateDebut={rembCredit.dateDebut}
                montantTotal={Number(rembCredit.montantTotal)}
                montantRembourse={Number(rembCredit.montantRembourse)}
                soldeRestant={Number(rembCredit.soldeRestant)}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de collecte</label>
                  <input type="date" value={rembDate} onChange={(e) => setRembDate(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-gray-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">N° de jour</label>
                  <select value={rembJour} onChange={(e) => setRembJour(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-400">
                    <option value="">—</option>
                    {Array.from({ length: rembCredit.dureeJours }, (_, i) => i + 1).map((j) => {
                      const dejaSolde = detailCredit?.id === rembCredit.id
                        && detailCredit?.echeances.some((e) => e.numeroEcheance === j && e.statut === 'PAYE');
                      return (
                        <option key={j} value={j} disabled={dejaSolde}>
                          Jour {j}{dejaSolde ? ' (déjà soldé)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Agent collecteur</label>
                <select value={rembAgent} onChange={(e) => setRembAgent(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-400">
                  <option value="">— Moi-même —</option>
                  {collecteurs.map((a) => (
                    <option key={a.id} value={a.id}>{a.prenom} {a.nom}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant attendu</label>
                <input type="text" readOnly value={formatCurrency(Number(rembCredit.montantJournalier))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-100 text-gray-500" />
                <p className="text-[11px] text-gray-400 mt-1">Montant journalier indicatif — l&apos;échéance exacte du jour est recalculée à l&apos;enregistrement.</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant encaissé (FCFA)</label>
                <input
                  type="number" min="1" max={Number(rembCredit.soldeRestant)}
                  value={rembMontant}
                  onChange={(e) => setRembMontant(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-gray-50"
                />
                <p className="text-xs text-gray-400 mt-1">Au-delà du solde, le surplus est ignoré (plafonné au solde restant).</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Mode de paiement</label>
                <select
                  value={rembMode}
                  onChange={(e) => setRembMode(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-gray-50"
                >
                  <option value="ESPECES">Espèces</option>
                  <option value="VIREMENT">Virement</option>
                  <option value="MOBILE_MONEY">Mobile Money</option>
                  <option value="CHEQUE">Chèque</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observation (optionnel)</label>
                <textarea
                  rows={2}
                  value={rembNotes}
                  onChange={(e) => setRembNotes(e.target.value)}
                  placeholder="Commentaire…"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 resize-none bg-gray-50"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setRembCredit(null)}
                className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Annuler
              </button>
              <button onClick={handleEncaisser} disabled={rembLoading}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg font-medium disabled:opacity-50">
                {rembLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
                Encaisser
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal ajout / édition ligne ────────────────────────────────────────── */}
      {ligneEditOpen && detailCredit && (
        <div className="fixed inset-0 bg-black/50 flex z-[200] p-4 overflow-y-auto overscroll-contain" onClick={(e) => { if (e.target === e.currentTarget) setLigneEditOpen(false); }}>
          <div className="m-auto bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">
                {ligneEditId ? "Modifier la ligne" : "Ajouter une ligne"}
              </h3>
              <button onClick={() => setLigneEditOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-4">
              {ligneEditError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />{ligneEditError}
                </div>
              )}

              {/* Type catalogue / nouveau */}
              <div className="flex gap-2">
                {(["catalogue", "nouveau"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => { setLigneEditType(t); setLigneEditProdId(""); setLigneEditProdNom(""); setLigneEditProdSearch(""); }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      ligneEditType === t ? (t === "catalogue" ? "bg-indigo-600 text-white" : "bg-purple-600 text-white") : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {t === "catalogue" ? "Catalogue" : "Nouveau produit"}
                  </button>
                ))}
              </div>

              {/* Produit */}
              {ligneEditType === "catalogue" ? (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Produit *</label>
                  {ligneEditProdId ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-indigo-50 border border-indigo-200 rounded-lg">
                      <span className="text-sm font-medium text-indigo-800">{ligneEditProdNom}</span>
                      <button onClick={() => { setLigneEditProdId(""); setLigneEditProdNom(""); setLigneEditProdSearch(""); }}
                        className="text-indigo-400 hover:text-indigo-600 ml-2"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input type="text" value={ligneEditProdSearch}
                        onChange={(e) => setLigneEditProdSearch(e.target.value)}
                        placeholder="Rechercher…"
                        className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50"
                      />
                      {(ligneEditProdLoading || ligneEditProdResults.length > 0) && (
                        <div className="absolute z-10 top-full mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                          {ligneEditProdLoading ? (
                            <div className="flex items-center gap-2 px-3 py-3 text-sm text-gray-400">
                              <Loader2 className="w-4 h-4 animate-spin" /> Recherche…
                            </div>
                          ) : ligneEditProdResults.map((p) => (
                            <button key={p.id} type="button"
                              onClick={() => {
                                setLigneEditProdId(String(p.id));
                                setLigneEditProdNom(p.nom);
                                setLigneEditProdSearch(p.nom);
                                setLigneEditProdResults([]);
                                if (p.prixVente) setLigneEditPrix(String(Number(p.prixVente)));
                              }}
                              className="w-full text-left px-3 py-2.5 hover:bg-indigo-50 text-sm border-b border-gray-50 last:border-0">
                              <span className="font-medium text-gray-800">{p.nom}</span>
                              {p.reference && <span className="ml-2 text-xs text-gray-400 font-mono">{p.reference}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Nom du produit *</label>
                  <input type="text" value={ligneEditNomSaisi}
                    onChange={(e) => setLigneEditNomSaisi(e.target.value)}
                    placeholder="Nom du produit à créer…"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 bg-gray-50"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Quantité *</label>
                  <input type="number" step="0.25" value={ligneEditQuantite}
                    onChange={(e) => setLigneEditQuantite(e.target.value)}
                    min="0.25" placeholder="1"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Prix unitaire (FCFA)</label>
                  <input type="number" value={ligneEditPrix}
                    onChange={(e) => setLigneEditPrix(e.target.value)}
                    min={0} placeholder="0"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50"
                  />
                </div>
              </div>

              {ligneEditQuantite && ligneEditPrix && (
                <p className="text-xs text-right text-gray-500">
                  Sous-total : <span className="font-semibold text-gray-700">
                    {formatCurrency(Number(ligneEditQuantite) * Number(ligneEditPrix))}
                  </span>
                </p>
              )}
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setLigneEditOpen(false)}
                className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Annuler
              </button>
              <button onClick={handleSaveLigne} disabled={ligneEditLoading}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg font-medium disabled:opacity-50">
                {ligneEditLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {ligneEditId ? "Enregistrer" : "Ajouter"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
