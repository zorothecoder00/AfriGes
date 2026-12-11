"use client";

import { useState, useCallback } from "react";
import {
  Search, RefreshCw, Filter, Plus, X, Save, Trash2,
  DollarSign, CheckCircle, Clock, CreditCard, ArrowLeft,
  ChevronDown, ChevronUp, ShieldCheck, Eye, Info,
  BarChart2, TrendingUp, Banknote, Users, Send, Settings, Download, FileText,
} from "lucide-react"

import Link from "next/link";
import { useApi, useMutation } from "@/hooks/useApi";
import { formatDate } from "@/lib/format";
import { getStatCardHue } from "@/components/ui/statCardTheme";
import { toast } from "sonner";
import { exportToXlsx } from "@/lib/exportXlsx";

// ── Types ────────────────────────────────────────────────────────────────────

interface Composant { id?: number; type: string; libelle: string; montant: number; isRetenue: boolean }

interface FichePaie {
  id: number; mois: number; annee: number;
  salaireBase: number; totalBrut: number; totalRetenues: number; netAPayer: number;
  statut: string; notes: string | null; createdAt: string;
  composants: Composant[];
  profilRH: {
    id: number; matricule: string;
    gestionnaire: { member: { nom: string; prenom: string; photo: string | null } };
  };
}

interface FichesResponse {
  data: FichePaie[];
  meta: { page: number; limit: number; total: number; totalPages: number };
  stats: Record<string, number>;
}

interface CollabsResponse {
  data: { id: number; matricule: string; gestionnaire: { member: { nom: string; prenom: string } } }[];
}

interface DashboardData {
  annee: number; moisCourant: number;
  masseMensuelle: { mois: number; netAPayer: number; totalBrut: number; totalRetenues: number }[];
  totauxAnnee: { netAPayer: number; totalBrut: number; totalRetenues: number };
  statuts: Record<string, number>;
  avancesEnCours: { count: number; montantTotal: number };
  pretsEnCours: { count: number; montantTotal: number };
  parDepartement: Record<string, number>;
  parEquipe: Record<string, number>;
  topCollaborateurs: { nom: string; montant: number }[];
  variables: { commissions: number; bonus: number; primes: number };
  variablesMensuelles: { mois: number; commissions: number; bonus: number; primes: number }[];
  composantsMoisCourant?: Record<string, number>;
}

interface Avance {
  id: number; montant: number; montantRestant: number; statut: string;
  motif: string | null; echeancesMois: number; createdAt: string;
  profilRH: { id: number; matricule: string; gestionnaire: { member: { nom: string; prenom: string } } };
}

interface Pret {
  id: number; montant: number; montantRestant: number; montantMensuel: number;
  tauxInteret: number; dureesMois: number; statut: string; notes: string | null; createdAt: string;
  profilRH: { id: number; matricule: string; gestionnaire: { member: { nom: string; prenom: string } } };
}

interface ListResponse<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface OrdreItem {
  id: number; mois: number; annee: number; netAPayer: number;
  statut: string; modePaiement: string | null;
  profilRH: { id: number; matricule: string; gestionnaire: { member: { nom: string; prenom: string } } };
}

interface ListeGroupe { fiches: OrdreItem[]; total: number; count: number }
interface OrdresRes { data: OrdreItem[]; total: number; listes: Record<string, ListeGroupe> }

interface GrilleSalariale { id: number; categorie: string; niveau: string; salaireMin: number; salaireMax: number; description: string | null }
interface TypeComposant   { id: number; code: string; libelle: string; categorie: string; isRetenue: boolean }
interface Bareme          { id: number; libelle: string; profilCible: string; type: string; valeur: number | null; paliers: unknown }

// ── Constantes ───────────────────────────────────────────────────────────────

const MOIS_LABELS = ["", "Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Aoû", "Sep", "Oct", "Nov", "Déc"];
const ANNEE_COURANTE = new Date().getFullYear();
const ANNEES = Array.from({ length: 3 }, (_, i) => ANNEE_COURANTE - i);

const STATUT_CFG: Record<string, { label: string; badge: string; icon: React.ReactNode }> = {
  BROUILLON:      { label: "Brouillon",         badge: "bg-slate-100 text-slate-600",    icon: <Clock       className="w-3 h-3" /> },
  CONTROLE:       { label: "En contrôle RH",    badge: "bg-yellow-100 text-yellow-700",  icon: <ShieldCheck className="w-3 h-3" /> },
  CONTROLE_VALIDE:{ label: "Attente Direction", badge: "bg-orange-100 text-orange-700",  icon: <ShieldCheck className="w-3 h-3" /> },
  VALIDE:      { label: "Validée",     badge: "bg-blue-100 text-blue-700",      icon: <CheckCircle className="w-3 h-3" /> },
  EN_PAIEMENT: { label: "En paiement", badge: "bg-purple-100 text-purple-700",  icon: <CreditCard  className="w-3 h-3" /> },
  PAYE:        { label: "Payée",       badge: "bg-emerald-100 text-emerald-700",icon: <CreditCard  className="w-3 h-3" /> },
};

const TYPE_COMPOSANT_OPTS = [
  { value: "SALAIRE_BASE",           label: "Salaire de base",         isRetenue: false },
  { value: "PRIME_PERFORMANCE",      label: "Prime de performance",    isRetenue: false },
  { value: "PRIME_ANCIENNETE",       label: "Prime d'ancienneté",      isRetenue: false },
  { value: "PRIME_TRANSPORT",        label: "Prime de transport",      isRetenue: false },
  { value: "PRIME_LOGEMENT",         label: "Prime de logement",       isRetenue: false },
  { value: "PRIME_FONCTION",         label: "Prime de fonction",       isRetenue: false },
  { value: "COMMISSION",             label: "Commission",              isRetenue: false },
  { value: "BONUS",                  label: "Bonus",                   isRetenue: false },
  { value: "HEURES_SUPPLEMENTAIRES", label: "Heures supplémentaires",  isRetenue: false },
  { value: "AUTRE_GAIN",             label: "Autre gain",              isRetenue: false },
  { value: "DEDUCTION_ABSENCE",      label: "Déduction absence",       isRetenue: true  },
  { value: "COTISATION_RETRAITE",    label: "Cotisation retraite",     isRetenue: true  },
  { value: "COTISATION_SANTE",       label: "Cotisation santé",        isRetenue: true  },
  { value: "IMPOT_REVENU",           label: "Impôt sur le revenu",     isRetenue: true  },
  { value: "AVANCE_SUR_SALAIRE",     label: "Avance sur salaire",      isRetenue: true  },
  { value: "REMBOURSEMENT_PRET",     label: "Remboursement prêt",      isRetenue: true  },
  { value: "AUTRE_RETENUE",          label: "Autre retenue",           isRetenue: true  },
];

const AVANCE_STATUT: Record<string, string> = {
  EN_ATTENTE:     "bg-yellow-100 text-yellow-700",
  VALIDE_MANAGER: "bg-indigo-100 text-indigo-700",
  APPROUVE:       "bg-blue-100 text-blue-700",
  REJETE:         "bg-red-100 text-red-600",
  REMBOURSE:      "bg-emerald-100 text-emerald-700",
  ANNULE:         "bg-slate-100 text-slate-500",
};

const PRET_STATUT: Record<string, string> = {
  EN_ATTENTE:     "bg-yellow-100 text-yellow-700",
  VALIDE_MANAGER: "bg-indigo-100 text-indigo-700",
  EN_COURS:       "bg-blue-100 text-blue-700",
  SOLDE:          "bg-emerald-100 text-emerald-700",
  EN_DEFAUT:      "bg-red-100 text-red-600",
  REJETE:         "bg-red-100 text-red-600",
  ANNULE:         "bg-slate-100 text-slate-500",
};

const MODES_PAIEMENT = [
  { key: "VIREMENT",     label: "Virement bancaire", dot: "bg-blue-500",    head: "bg-blue-50 border-blue-200",       text: "text-blue-700" },
  { key: "MOBILE_MONEY", label: "Mobile Money",      dot: "bg-amber-500",   head: "bg-amber-50 border-amber-200",     text: "text-amber-700" },
  { key: "ESPECES",      label: "Espèces",           dot: "bg-emerald-500", head: "bg-emerald-50 border-emerald-200", text: "text-emerald-700" },
] as const;

const TABS = [
  { id: "fiches",    label: "Fiches de paie",   icon: <DollarSign className="w-4 h-4" /> },
  { id: "avances",   label: "Avances & Prêts",  icon: <Banknote   className="w-4 h-4" /> },
  { id: "ordres",    label: "Paiements",        icon: <Send       className="w-4 h-4" /> },
  { id: "retenues",  label: "État des retenues",icon: <FileText   className="w-4 h-4" /> },
  { id: "cnss",      label: "État CNSS/fiscal", icon: <ShieldCheck className="w-4 h-4" /> },
  { id: "config",    label: "Configuration",    icon: <Settings   className="w-4 h-4" /> },
  { id: "dashboard", label: "Tableau de bord",  icon: <TrendingUp className="w-4 h-4" /> },
];

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(Math.round(n));

// ── Page ────────────────────────────────────────────────────────────────────

export default function RHPaiePage() {
  const [activeTab, setActiveTab] = useState("fiches");

  return (
    <div className="min-h-screen bg-[#dbe7f5]">
      <div className="p-6 max-w-6xl mx-auto space-y-5">

        {/* En-tête */}
        <div>
          <Link href="/dashboard/user/responsablesRH" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 mb-2">
            <ArrowLeft size={15} /> Dashboard RH
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Paie & Rémunération</h1>
          <p className="text-sm text-slate-500 mt-0.5">Fiches de paie de votre équipe — Contrôle RH</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 overflow-x-auto">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg whitespace-nowrap transition-all ${
                activeTab === t.id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
              }`}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {activeTab === "fiches"    && <FichesTab />}
        {activeTab === "avances"   && <AvancesPretsTab />}
        {activeTab === "ordres"    && <OrdresPaiementTab />}
        {activeTab === "retenues"  && <RetenuesTab />}
        {activeTab === "cnss"      && <CnssFiscalTab />}
        {activeTab === "config"    && <ConfigTab />}
        {activeTab === "dashboard" && <DashboardTab />}

      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB — FICHES DE PAIE
// ════════════════════════════════════════════════════════════════════════════

function FichesTab() {
  const [statut, setStatut] = useState("");
  const [annee,  setAnnee]  = useState(String(ANNEE_COURANTE));
  const [mois,   setMois]   = useState("");
  const [search, setSearch] = useState("");
  const [page,   setPage]   = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [selected,   setSelected]   = useState<FichePaie | null>(null);

  const params = new URLSearchParams();
  if (statut) params.set("statut", statut);
  if (annee)  params.set("annee",  annee);
  if (mois)   params.set("mois",   mois);
  if (search) params.set("search", search);
  params.set("page", String(page));
  params.set("limit", "20");

  const { data: res, loading, refetch } = useApi<FichesResponse>(`/api/responsableRH/paie?${params}`);
  const fiches = res?.data ?? [];
  const meta   = res?.meta;
  const stats  = res?.stats ?? {};

  const handleSearch = useCallback((v: string) => { setSearch(v); setPage(1); }, []);

  // Fiches nécessitant action de contrôle
  const aControler = stats["CONTROLE"] ?? 0;

  return (
    <div className="space-y-5">

        {/* Alerte contrôle en attente */}
        {aControler > 0 && (
          <div className="flex items-center gap-3 px-4 py-3 bg-yellow-50 border border-yellow-200 rounded-xl">
            <ShieldCheck className="w-5 h-5 text-yellow-600 flex-shrink-0" />
            <p className="text-sm text-yellow-800 font-medium">
              {aControler} fiche{aControler > 1 ? "s" : ""} en attente de votre contrôle RH
            </p>
            <button onClick={() => setStatut(statut === "CONTROLE" ? "" : "CONTROLE")}
              className="ml-auto text-xs font-medium text-yellow-700 hover:text-yellow-900 underline">
              Filtrer
            </button>
          </div>
        )}

        {/* Stats KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Object.entries(STATUT_CFG).map(([key, cfg]) => (
            <button key={key} onClick={() => setStatut(statut === key ? "" : key)}
              className={`p-3 rounded-xl border text-left transition-all ${statut === key ? "border-emerald-400 bg-emerald-50 ring-1 ring-emerald-400" : "bg-white border-slate-200 hover:border-slate-300"}`}>
              <div className="flex items-center gap-1.5 mb-1">
                <span className={`p-1 rounded-md ${cfg.badge}`}>{cfg.icon}</span>
              </div>
              <p className="text-xl font-bold text-slate-900">{stats[key] ?? 0}</p>
              <p className="text-xs text-slate-500">{cfg.label}</p>
            </button>
          ))}
        </div>

        {/* Filtres */}
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input value={search} onChange={(e) => handleSearch(e.target.value)}
              placeholder="Rechercher un collaborateur…"
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select value={annee} onChange={(e) => { setAnnee(e.target.value); setPage(1); }}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              {ANNEES.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select value={mois} onChange={(e) => { setMois(e.target.value); setPage(1); }}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="">Tous mois</option>
              {MOIS_LABELS.slice(1).map((l, i) => <option key={i+1} value={i+1}>{l}</option>)}
            </select>
          </div>
          <button onClick={refetch} className="p-2 text-slate-500 hover:text-slate-700 bg-white border border-slate-200 rounded-lg">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700">
            <Plus className="w-4 h-4" /> Nouvelle fiche
          </button>
        </div>

        {/* Liste */}
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…
          </div>
        ) : fiches.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center py-16 text-slate-400">
            <DollarSign className="w-10 h-10 mb-2 opacity-30" />
            <p className="text-sm">Aucune fiche de paie</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="divide-y divide-slate-100">
              {fiches.map((f) => (
                <FicheRow key={f.id} fiche={f} onOpen={() => setSelected(f)} onRefetch={refetch} />
              ))}
            </div>
          </div>
        )}

        {/* Pagination */}
        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">{meta.total} fiches</p>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50">Précédent</button>
              <span className="px-3 py-1.5 text-sm text-slate-600">{page} / {meta.totalPages}</span>
              <button disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50">Suivant</button>
            </div>
          </div>
        )}

      {showCreate && <CreateFicheModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); refetch(); }} />}
      {selected   && <FicheDetailModal fiche={selected} onClose={() => setSelected(null)} onUpdated={() => { setSelected(null); refetch(); }} />}
    </div>
  );
}

// ── Ligne fiche ───────────────────────────────────────────────────────────────

function FicheRow({ fiche, onOpen, onRefetch }: { fiche: FichePaie; onOpen: () => void; onRefetch: () => void }) {
  const { mutate, loading } = useMutation(`/api/responsableRH/paie/${fiche.id}`, "PATCH");
  const cfg    = STATUT_CFG[fiche.statut] ?? STATUT_CFG.BROUILLON;
  const member = fiche.profilRH.gestionnaire.member;

  const doAction = async (action: string) => {
    const r = await mutate({ action });
    if (r) { toast.success("Statut mis à jour"); onRefetch(); }
  };

  return (
    <div className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 group">
      <div className="w-9 h-9 rounded-full bg-emerald-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
        {member.prenom[0]}{member.nom[0]}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <Link href={`/dashboard/admin/rh/collaborateurs/${fiche.profilRH.id}`}
            className="text-sm font-semibold text-slate-800 hover:text-emerald-600">
            {member.prenom} {member.nom}
          </Link>
          <span className="text-xs text-slate-400 font-mono">{fiche.profilRH.matricule}</span>
          <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.badge}`}>
            {cfg.icon} {cfg.label}
          </span>
        </div>
        <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
          <span>{MOIS_LABELS[fiche.mois]} {fiche.annee}</span>
          <span>Brut : <b className="text-slate-700">{fmt(fiche.totalBrut)}</b></span>
          <span>Net : <b className="text-emerald-700">{fmt(fiche.netAPayer)} FCFA</b></span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0 opacity-0 group-hover:opacity-100">
        {fiche.statut === "BROUILLON" && (
          <button onClick={() => doAction("SOUMETTRE_CONTROLE")} disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg hover:bg-yellow-100 disabled:opacity-50">
            Soumettre au contrôle
          </button>
        )}
        {fiche.statut === "CONTROLE" && (
          <>
            <button onClick={() => doAction("REFUSER_CONTROLE")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50">
              Refuser
            </button>
            <button onClick={() => doAction("CONTROLER")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-orange-700 bg-orange-50 border border-orange-200 rounded-lg hover:bg-orange-100 disabled:opacity-50">
              Contrôler ✓
            </button>
          </>
        )}
        {fiche.statut === "CONTROLE_VALIDE" && (
          <span className="px-2.5 py-1.5 text-xs font-medium text-orange-600 bg-orange-50 border border-orange-200 rounded-lg">
            En attente Direction
          </span>
        )}
        {fiche.statut === "PAYE" && (
          <Link href={`/dashboard/user/responsablesRH/paie/${fiche.id}/bulletin`}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100">
            Bulletin
          </Link>
        )}
        <button onClick={onOpen} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
          <Eye className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

// ── Modal création ────────────────────────────────────────────────────────────

function CreateFicheModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { mutate, loading } = useMutation("/api/responsableRH/paie", "POST");
  const { data: collabRes } = useApi<CollabsResponse>("/api/responsableRH/collaborateurs?limit=200&statut=ACTIF");
  const collabs = collabRes?.data ?? [];

  const [form, setForm] = useState({ profilRHId: "", mois: String(new Date().getMonth() + 1), annee: String(ANNEE_COURANTE), salaireBase: "", notes: "" });
  const [composants, setComposants] = useState<Composant[]>([]);
  const [showComp,   setShowComp]   = useState(false);
  const [newComp,    setNewComp]    = useState({ type: "", libelle: "", montant: "", isRetenue: false });

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const addComp = () => {
    if (!newComp.type || !newComp.montant) { toast.error("Type et montant obligatoires"); return; }
    const opt = TYPE_COMPOSANT_OPTS.find((o) => o.value === newComp.type);
    setComposants((prev) => [...prev, { type: newComp.type, libelle: newComp.libelle || (opt?.label ?? newComp.type), montant: Number(newComp.montant), isRetenue: opt?.isRetenue ?? false }]);
    setNewComp({ type: "", libelle: "", montant: "", isRetenue: false });
  };

  const totalBrut     = composants.filter((c) => !c.isRetenue).reduce((s, c) => s + c.montant, Number(form.salaireBase || 0));
  const totalRetenues = composants.filter((c) =>  c.isRetenue).reduce((s, c) => s + c.montant, 0);

  const handleSubmit = async () => {
    if (!form.profilRHId) { toast.error("Sélectionnez un collaborateur"); return; }
    const r = await mutate({ profilRHId: Number(form.profilRHId), mois: Number(form.mois), annee: Number(form.annee), salaireBase: Number(form.salaireBase || 0), composants, notes: form.notes || null });
    if (r) { toast.success("Fiche créée"); onCreated(); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-900">Nouvelle fiche de paie</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <div className="overflow-y-auto flex-1 p-6 space-y-4">
          <PField label="Collaborateur *">
            <select value={form.profilRHId} onChange={(e) => set("profilRHId", e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="">— Sélectionner —</option>
              {collabs.map((c) => <option key={c.id} value={c.id}>{c.gestionnaire.member.prenom} {c.gestionnaire.member.nom} ({c.matricule})</option>)}
            </select>
          </PField>
          <div className="grid grid-cols-3 gap-3">
            <PField label="Mois *">
              <select value={form.mois} onChange={(e) => set("mois", e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none">
                {MOIS_LABELS.slice(1).map((l, i) => <option key={i+1} value={i+1}>{l}</option>)}
              </select>
            </PField>
            <PField label="Année *">
              <select value={form.annee} onChange={(e) => set("annee", e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none">
                {ANNEES.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </PField>
            <PField label="Salaire base">
              <input type="number" value={form.salaireBase} onChange={(e) => set("salaireBase", e.target.value)} placeholder="0"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </PField>
          </div>

          {/* Info retenues/gains auto */}
          <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2.5 text-xs text-blue-800">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>À la création : <strong>prime d&apos;ancienneté</strong> (% du salaire de base selon les années de service) et <strong>commissions</strong> (barème du rôle × activité) ajoutées en gains ; <strong>prêts</strong> + <strong>avances</strong> + <strong>absences</strong> (depuis les pointages) en retenues. Soldes prêts/avances décrémentés.</span>
          </div>

          <div>
            <button onClick={() => setShowComp((v) => !v)} className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
              {showComp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              Composants ({composants.length})
            </button>
            {showComp && (
              <div className="space-y-2 p-4 bg-slate-50 rounded-xl">
                {composants.map((c, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className={`w-2 h-2 rounded-full ${c.isRetenue ? "bg-red-400" : "bg-emerald-400"}`} />
                    <span className="flex-1 text-slate-700">{c.libelle}</span>
                    <span className={`font-medium ${c.isRetenue ? "text-red-600" : "text-emerald-600"}`}>{c.isRetenue ? "-" : "+"}{fmt(c.montant)}</span>
                    <button onClick={() => setComposants((prev) => prev.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
                <div className="flex gap-2 pt-2 border-t border-slate-200">
                  <select value={newComp.type}
                    onChange={(e) => {
                      const opt = TYPE_COMPOSANT_OPTS.find((o) => o.value === e.target.value);
                      setNewComp((n) => ({ ...n, type: e.target.value, isRetenue: opt?.isRetenue ?? false, libelle: opt?.label ?? "" }));
                    }}
                    className="flex-1 px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none">
                    <option value="">Type…</option>
                    {TYPE_COMPOSANT_OPTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <input value={newComp.montant} onChange={(e) => setNewComp((n) => ({ ...n, montant: e.target.value }))}
                    type="number" placeholder="Montant"
                    className="w-28 px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none" />
                  <button onClick={addComp} className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"><Plus className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 bg-slate-50 rounded-xl space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Total brut</span><span>{fmt(totalBrut)} FCFA</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Total retenues</span><span className="text-red-600">-{fmt(totalRetenues)} FCFA</span></div>
            <div className="flex justify-between border-t pt-1.5">
              <span className="font-bold text-slate-700">Net à payer</span>
              <span className="font-bold text-emerald-700">{fmt(totalBrut - totalRetenues)} FCFA</span>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
          <button onClick={handleSubmit} disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50">
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Créer
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Modal détail ──────────────────────────────────────────────────────────────

function FicheDetailModal({ fiche, onClose, onUpdated }: { fiche: FichePaie; onClose: () => void; onUpdated: () => void }) {
  const { mutate, loading } = useMutation(`/api/responsableRH/paie/${fiche.id}`, "PATCH");
  const cfg    = STATUT_CFG[fiche.statut] ?? STATUT_CFG.BROUILLON;
  const member = fiche.profilRH.gestionnaire.member;
  const gains  = fiche.composants.filter((c) => !c.isRetenue);
  const retenues = fiche.composants.filter((c) => c.isRetenue);

  const doAction = async (action: string) => {
    const r = await mutate({ action });
    if (r) { toast.success("Statut mis à jour"); onUpdated(); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-900">{MOIS_LABELS[fiche.mois]} {fiche.annee}</span>
              <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.badge}`}>{cfg.icon} {cfg.label}</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{member.prenom} {member.nom} — {fiche.profilRH.matricule}</p>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-4">
          {gains.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Gains</p>
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Salaire de base</span><span className="font-medium text-slate-700">{fmt(fiche.salaireBase)}</span>
                </div>
                {gains.map((c, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className="text-slate-600">{c.libelle}</span>
                    <span className="font-medium text-emerald-700">+{fmt(c.montant)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {retenues.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Retenues</p>
              <div className="space-y-1">
                {retenues.map((c, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className="text-slate-600">{c.libelle}</span>
                    <span className="font-medium text-red-600">-{fmt(c.montant)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="p-4 bg-slate-50 rounded-xl space-y-1.5 text-sm border border-slate-200">
            <div className="flex justify-between"><span className="text-slate-500">Total brut</span><span>{fmt(fiche.totalBrut)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Total retenues</span><span className="text-red-600">-{fmt(fiche.totalRetenues)}</span></div>
            <div className="flex justify-between border-t pt-1.5">
              <span className="font-bold text-slate-700">Net à payer</span>
              <span className="font-bold text-emerald-700">{fmt(fiche.netAPayer)} FCFA</span>
            </div>
          </div>

          {/* Workflow info */}
          {fiche.statut === "CONTROLE" && (
            <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-xl">
              <p className="text-xs font-semibold text-yellow-700 mb-1">Contrôle RH requis</p>
              <p className="text-xs text-yellow-600">Vérifiez les composants puis contrôlez (transmission à la Direction) ou refusez cette fiche.</p>
            </div>
          )}
          {fiche.statut === "CONTROLE_VALIDE" && (
            <div className="p-3 bg-orange-50 border border-orange-200 rounded-xl">
              <p className="text-xs font-semibold text-orange-700 mb-1">En attente de validation Direction</p>
              <p className="text-xs text-orange-600">Cette fiche a été contrôlée et attend la validation de la Direction (admin/superadmin).</p>
            </div>
          )}
          {fiche.notes && <p className="text-xs text-slate-400 italic">{fiche.notes}</p>}
        </div>

        <div className="flex justify-between gap-3 px-6 py-4 border-t border-slate-200">
          <div className="flex gap-2">
            {fiche.statut === "PAYE" && (
              <Link href={`/dashboard/user/responsablesRH/paie/${fiche.id}/bulletin`}
                className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100">
                Bulletin
              </Link>
            )}
            {fiche.statut === "CONTROLE" && (
              <button onClick={() => doAction("REFUSER_CONTROLE")} disabled={loading}
                className="px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50">
                Refuser
              </button>
            )}
            {fiche.statut === "CONTROLE_VALIDE" && (
              <button onClick={() => doAction("REPRENDRE_CONTROLE")} disabled={loading}
                className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50">
                Reprendre le contrôle
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Fermer</button>
            {fiche.statut === "BROUILLON" && (
              <button onClick={() => doAction("SOUMETTRE_CONTROLE")} disabled={loading}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg hover:bg-yellow-100 disabled:opacity-50">
                <ShieldCheck className="w-4 h-4" /> Soumettre
              </button>
            )}
            {fiche.statut === "CONTROLE" && (
              <button onClick={() => doAction("CONTROLER")} disabled={loading}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-50">
                {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} Contrôler
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB — AVANCES & PRÊTS (scopé PDV, gestion complète)
// ════════════════════════════════════════════════════════════════════════════

function AvancesPretsTab() {
  const [sub, setSub] = useState<"avances" | "prets">("avances");
  return (
    <div className="space-y-4">
      <div className="flex gap-1 w-fit bg-slate-100 rounded-lg p-1">
        {(["avances", "prets"] as const).map((s) => (
          <button key={s} onClick={() => setSub(s)}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all ${sub === s ? "bg-white shadow-sm text-slate-900" : "text-slate-600 hover:text-slate-800"}`}>
            {s === "avances" ? "Avances sur salaire" : "Prêts employés"}
          </button>
        ))}
      </div>
      {sub === "avances" ? <AvancesSubTab /> : <PretsSubTab />}
    </div>
  );
}

function AvancesSubTab() {
  const [showCreate, setShowCreate] = useState(false);
  const [statutFilter, setStatutFilter] = useState("");

  const params = new URLSearchParams();
  if (statutFilter) params.set("statut", statutFilter);
  params.set("limit", "30");

  const { data: res, loading, refetch } = useApi<ListResponse<Avance>>(`/api/responsableRH/paie/avances?${params}`);
  const avances = res?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <select value={statutFilter} onChange={(e) => setStatutFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          <option value="">Tous statuts</option>
          <option value="EN_ATTENTE">En attente</option>
          <option value="APPROUVE">Approuvée</option>
          <option value="REJETE">Rejetée</option>
          <option value="REMBOURSE">Remboursée</option>
        </select>
        <button onClick={refetch} className="p-2 text-slate-500 hover:text-slate-700 bg-white border border-slate-200 rounded-lg"><RefreshCw className="w-4 h-4" /></button>
        <button
          onClick={() => exportToXlsx(
            avances.map((a) => ({
              Collaborateur: `${a.profilRH.gestionnaire.member.prenom} ${a.profilRH.gestionnaire.member.nom}`,
              Matricule: a.profilRH.matricule,
              Montant: a.montant,
              MontantRestant: a.montantRestant,
              EcheancesMois: a.echeancesMois,
              Statut: a.statut,
              Motif: a.motif ?? "",
              DateCreation: new Date(a.createdAt),
            })),
            [
              { label: "Collaborateur", key: "Collaborateur" },
              { label: "Matricule", key: "Matricule" },
              { label: "Montant", key: "Montant", type: "currency" },
              { label: "Montant restant", key: "MontantRestant", type: "currency" },
              { label: "Échéances (mois)", key: "EcheancesMois" },
              { label: "Statut", key: "Statut" },
              { label: "Motif", key: "Motif" },
              { label: "Date de création", key: "DateCreation", type: "date" },
            ],
            "avances-salaire.xlsx",
            { sheetName: "Avances", title: "Avances sur salaire" },
          )}
          disabled={avances.length === 0}
          className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed bg-white"
        >
          <Download className="w-4 h-4" /> Exporter
        </button>
        <button onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 ml-auto">
          <Plus className="w-4 h-4" /> Nouvelle avance
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…</div>
      ) : avances.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center py-12 text-slate-400">
          <Banknote className="w-8 h-8 mb-2 opacity-30" /><p className="text-sm">Aucune avance</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {avances.map((a) => <AvanceRow key={a.id} avance={a} onRefetch={refetch} />)}
        </div>
      )}

      {showCreate && <AvanceModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); refetch(); }} />}
    </div>
  );
}

function AvanceRow({ avance, onRefetch }: { avance: Avance; onRefetch: () => void }) {
  const { mutate, loading } = useMutation(`/api/responsableRH/paie/avances/${avance.id}`, "PATCH");
  const member = avance.profilRH.gestionnaire.member;

  const doAction = async (action: string) => {
    const r = await mutate({ action });
    if (r) { toast.success("Avance mise à jour"); onRefetch(); }
  };

  return (
    <div className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 group">
      <div className="w-8 h-8 rounded-full bg-slate-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
        {member.prenom[0]}{member.nom[0]}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-800">{member.prenom} {member.nom}</span>
          <span className="text-xs text-slate-400 font-mono">{avance.profilRH.matricule}</span>
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${AVANCE_STATUT[avance.statut] ?? "bg-slate-100 text-slate-600"}`}>{avance.statut.replace("_", " ")}</span>
        </div>
        <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
          <span>Montant : <b className="text-slate-700">{fmt(avance.montant)} FCFA</b></span>
          {avance.montantRestant > 0 && avance.statut === "APPROUVE" && (
            <span>Restant : <b className="text-orange-600">{fmt(avance.montantRestant)} FCFA</b></span>
          )}
          {avance.motif && <span>{avance.motif}</span>}
          <span>{formatDate(avance.createdAt)}</span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0 opacity-0 group-hover:opacity-100">
        {avance.statut === "EN_ATTENTE" && (
          <button onClick={() => doAction("VALIDER_MANAGER")} disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50">
            Valider (manager)
          </button>
        )}
        {(avance.statut === "EN_ATTENTE" || avance.statut === "VALIDE_MANAGER") && (
          <>
            <button onClick={() => doAction("APPROUVER")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50">
              Approuver
            </button>
            <button onClick={() => doAction("REJETER")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50">
              Rejeter
            </button>
          </>
        )}
        {avance.statut === "APPROUVE" && (
          <button onClick={() => doAction("REMBOURSER")} disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50">
            Solder
          </button>
        )}
      </div>
    </div>
  );
}

function AvanceModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { mutate, loading } = useMutation("/api/responsableRH/paie/avances", "POST");
  const { data: collabRes } = useApi<CollabsResponse>("/api/responsableRH/collaborateurs?limit=200&statut=ACTIF");
  const collabs = collabRes?.data ?? [];
  const [form, setForm] = useState({ profilRHId: "", montant: "", motif: "", echeancesMois: "1" });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    if (!form.profilRHId || !form.montant) { toast.error("Collaborateur et montant obligatoires"); return; }
    const r = await mutate({ profilRHId: Number(form.profilRHId), montant: Number(form.montant), motif: form.motif || null, echeancesMois: Number(form.echeancesMois) });
    if (r) { toast.success("Avance créée"); onCreated(); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-900">Nouvelle avance sur salaire</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-6 space-y-4">
          <PField label="Collaborateur *">
            <select value={form.profilRHId} onChange={(e) => set("profilRHId", e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="">— Sélectionner —</option>
              {collabs.map((c) => <option key={c.id} value={c.id}>{c.gestionnaire.member.prenom} {c.gestionnaire.member.nom} ({c.matricule})</option>)}
            </select>
          </PField>
          <div className="grid grid-cols-2 gap-3">
            <PField label="Montant *">
              <input type="number" value={form.montant} onChange={(e) => set("montant", e.target.value)} placeholder="0"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </PField>
            <PField label="Échéances (mois)">
              <input type="number" min="1" value={form.echeancesMois} onChange={(e) => set("echeancesMois", e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </PField>
          </div>
          <PField label="Motif">
            <input value={form.motif} onChange={(e) => set("motif", e.target.value)} placeholder="Optionnel"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </PField>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
          <button onClick={handleSubmit} disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50">
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Créer
          </button>
        </div>
      </div>
    </div>
  );
}

function PretsSubTab() {
  const [showCreate, setShowCreate] = useState(false);
  const [statutFilter, setStatutFilter] = useState("");

  const params = new URLSearchParams();
  if (statutFilter) params.set("statut", statutFilter);
  params.set("limit", "30");

  const { data: res, loading, refetch } = useApi<ListResponse<Pret>>(`/api/responsableRH/paie/prets?${params}`);
  const prets = res?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <select value={statutFilter} onChange={(e) => setStatutFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          <option value="">Tous statuts</option>
          <option value="EN_COURS">En cours</option>
          <option value="SOLDE">Soldé</option>
          <option value="EN_DEFAUT">En défaut</option>
        </select>
        <button onClick={refetch} className="p-2 text-slate-500 hover:text-slate-700 bg-white border border-slate-200 rounded-lg"><RefreshCw className="w-4 h-4" /></button>
        <button
          onClick={() => exportToXlsx(
            prets.map((p) => ({
              Collaborateur: `${p.profilRH.gestionnaire.member.prenom} ${p.profilRH.gestionnaire.member.nom}`,
              Matricule: p.profilRH.matricule,
              Montant: p.montant,
              MontantRestant: p.montantRestant,
              MontantMensuel: p.montantMensuel,
              TauxInteret: p.tauxInteret,
              DureeMois: p.dureesMois,
              Statut: p.statut,
              Notes: p.notes ?? "",
              DateCreation: new Date(p.createdAt),
            })),
            [
              { label: "Collaborateur", key: "Collaborateur" },
              { label: "Matricule", key: "Matricule" },
              { label: "Montant", key: "Montant", type: "currency" },
              { label: "Montant restant", key: "MontantRestant", type: "currency" },
              { label: "Mensualité", key: "MontantMensuel", type: "currency" },
              { label: "Taux d'intérêt", key: "TauxInteret" },
              { label: "Durée (mois)", key: "DureeMois" },
              { label: "Statut", key: "Statut" },
              { label: "Notes", key: "Notes" },
              { label: "Date de création", key: "DateCreation", type: "date" },
            ],
            "prets-employes.xlsx",
            { sheetName: "Prêts", title: "Prêts employés" },
          )}
          disabled={prets.length === 0}
          className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed bg-white"
        >
          <Download className="w-4 h-4" /> Exporter
        </button>
        <button onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 ml-auto">
          <Plus className="w-4 h-4" /> Nouveau prêt
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…</div>
      ) : prets.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center py-12 text-slate-400">
          <CreditCard className="w-8 h-8 mb-2 opacity-30" /><p className="text-sm">Aucun prêt</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {prets.map((p) => <PretRow key={p.id} pret={p} onRefetch={refetch} />)}
        </div>
      )}

      {showCreate && <PretModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); refetch(); }} />}
    </div>
  );
}

function PretRow({ pret, onRefetch }: { pret: Pret; onRefetch: () => void }) {
  const { mutate, loading } = useMutation(`/api/responsableRH/paie/prets/${pret.id}`, "PATCH");
  const member = pret.profilRH.gestionnaire.member;
  const progres = Math.round(((pret.montant - pret.montantRestant) / pret.montant) * 100);

  const doAction = async (action: string) => {
    const r = await mutate({ action });
    if (r) { toast.success("Prêt mis à jour"); onRefetch(); }
  };

  return (
    <div className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 group">
      <div className="w-8 h-8 rounded-full bg-purple-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
        {member.prenom[0]}{member.nom[0]}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-800">{member.prenom} {member.nom}</span>
          <span className="text-xs text-slate-400 font-mono">{pret.profilRH.matricule}</span>
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PRET_STATUT[pret.statut] ?? "bg-slate-100 text-slate-600"}`}>{pret.statut.replace("_", " ")}</span>
        </div>
        <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
          <span>Capital : <b className="text-slate-700">{fmt(pret.montant)} FCFA</b></span>
          <span>Restant : <b className={pret.statut === "EN_DEFAUT" ? "text-red-600" : "text-orange-600"}>{fmt(pret.montantRestant)} FCFA</b></span>
          <span>Mensualité : <b className="text-slate-700">{fmt(pret.montantMensuel)}</b></span>
          <span>{pret.dureesMois} mois / {pret.tauxInteret}%</span>
        </div>
        {pret.statut === "EN_COURS" && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 bg-slate-200 rounded-full h-1.5">
              <div className="bg-purple-500 h-1.5 rounded-full" style={{ width: `${progres}%` }} />
            </div>
            <span className="text-xs text-slate-400">{progres}%</span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0 opacity-0 group-hover:opacity-100">
        {pret.statut === "EN_ATTENTE" && (
          <button onClick={() => doAction("VALIDER_MANAGER")} disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50">
            Valider (manager)
          </button>
        )}
        {(pret.statut === "EN_ATTENTE" || pret.statut === "VALIDE_MANAGER") && (
          <>
            <button onClick={() => doAction("APPROUVER")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50">
              Approuver &amp; décaisser
            </button>
            <button onClick={() => doAction("REJETER")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50">
              Rejeter
            </button>
          </>
        )}
        {pret.statut === "EN_COURS" && (
          <>
            <button onClick={() => doAction("SOLDER")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50">
              Solder
            </button>
            <button onClick={() => doAction("EN_DEFAUT")} disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50">
              Défaut
            </button>
          </>
        )}
        {(pret.statut === "EN_DEFAUT" || pret.statut === "SOLDE") && (
          <button onClick={() => doAction("REACTIVER")} disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50">
            Réactiver
          </button>
        )}
      </div>
    </div>
  );
}

function PretModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { mutate, loading } = useMutation("/api/responsableRH/paie/prets", "POST");
  const { data: collabRes } = useApi<CollabsResponse>("/api/responsableRH/collaborateurs?limit=200&statut=ACTIF");
  const collabs = collabRes?.data ?? [];
  const [form, setForm] = useState({ profilRHId: "", montant: "", tauxInteret: "0", dureesMois: "12", notes: "" });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const capital    = Number(form.montant || 0);
  const taux       = Number(form.tauxInteret || 0);
  const duree      = Number(form.dureesMois || 1);
  const totalDu    = capital * (1 + taux / 100);
  const mensualite = duree > 0 ? Math.ceil(totalDu / duree) : 0;

  const handleSubmit = async () => {
    if (!form.profilRHId || !form.montant || !form.dureesMois) { toast.error("Collaborateur, montant et durée obligatoires"); return; }
    const r = await mutate({ profilRHId: Number(form.profilRHId), montant: capital, tauxInteret: taux, dureesMois: duree, notes: form.notes || null });
    if (r) { toast.success("Prêt créé"); onCreated(); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-900">Nouveau prêt employé</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-6 space-y-4">
          <PField label="Collaborateur *">
            <select value={form.profilRHId} onChange={(e) => set("profilRHId", e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="">— Sélectionner —</option>
              {collabs.map((c) => <option key={c.id} value={c.id}>{c.gestionnaire.member.prenom} {c.gestionnaire.member.nom} ({c.matricule})</option>)}
            </select>
          </PField>
          <div className="grid grid-cols-3 gap-3">
            <PField label="Montant *">
              <input type="number" value={form.montant} onChange={(e) => set("montant", e.target.value)} placeholder="0"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </PField>
            <PField label="Taux (%)">
              <input type="number" min="0" step="0.1" value={form.tauxInteret} onChange={(e) => set("tauxInteret", e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </PField>
            <PField label="Durée (mois)">
              <input type="number" min="1" value={form.dureesMois} onChange={(e) => set("dureesMois", e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </PField>
          </div>
          {capital > 0 && (
            <div className="p-3 bg-slate-50 rounded-lg text-sm flex justify-between">
              <span className="text-slate-500">Mensualité estimée</span>
              <span className="font-bold text-slate-800">{fmt(mensualite)} FCFA</span>
            </div>
          )}
          <PField label="Notes">
            <input value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Optionnel"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </PField>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
          <button onClick={handleSubmit} disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50">
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Créer
          </button>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB — PAIEMENTS (scopé PDV, lecture seule — le marquage payé reste à l'admin)
// ════════════════════════════════════════════════════════════════════════════

function OrdresPaiementTab() {
  const [mois,  setMois]  = useState(String(new Date().getMonth() + 1));
  const [annee, setAnnee] = useState(String(ANNEE_COURANTE));
  const [allPeriods, setAllPeriods] = useState(false);

  const buildParams = (statut: string) => {
    const p = new URLSearchParams({ statut });
    if (!allPeriods && mois)  p.set("mois",  mois);
    if (!allPeriods && annee) p.set("annee", annee);
    return p.toString();
  };

  const { data: res,    loading, refetch }             = useApi<OrdresRes>(`/api/responsableRH/paie/ordres-paiement?${buildParams("EN_PAIEMENT")}`);
  const { data: valRes,          refetch: refetchVal } = useApi<OrdresRes>(`/api/responsableRH/paie/ordres-paiement?${buildParams("VALIDE")}`);
  const listes = res?.listes;
  const total  = res?.total ?? 0;

  const validees = valRes?.data  ?? [];
  const totalVal = valRes?.total ?? 0;

  const refreshAll   = () => { refetch(); refetchVal(); };
  const periodeLabel = allPeriods ? "toutes périodes" : `${MOIS_LABELS[Number(mois)]} ${annee}`;

  return (
    <div className="space-y-5">
      {/* Bandeau lecture seule */}
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 text-xs text-blue-800">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>Vue <strong>lecture seule</strong> des paiements de votre point de vente. La mise en paiement et le marquage « payé » sont réalisés par l&apos;administration.</span>
      </div>

      {/* Filtres */}
      <div className="flex gap-3 flex-wrap items-center">
        <select value={mois} onChange={(e) => setMois(e.target.value)} disabled={allPeriods}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 disabled:bg-slate-50">
          {MOIS_LABELS.slice(1).map((l, i) => <option key={i+1} value={i+1}>{l}</option>)}
        </select>
        <select value={annee} onChange={(e) => setAnnee(e.target.value)} disabled={allPeriods}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 disabled:bg-slate-50">
          {ANNEES.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
          <input type="checkbox" checked={allPeriods} onChange={(e) => setAllPeriods(e.target.checked)}
            className="rounded border-slate-300 text-purple-600 focus:ring-purple-500" />
          Toutes périodes
        </label>
        <button onClick={refreshAll} className="p-2 text-slate-500 hover:text-slate-700 bg-white border border-slate-200 rounded-lg"><RefreshCw className="w-4 h-4" /></button>
        {total > 0 && (
          <div className="ml-auto bg-purple-50 border border-purple-200 rounded-xl px-4 py-2 text-sm">
            <span className="text-purple-700">Total à décaisser — {periodeLabel} : </span>
            <span className="font-bold text-purple-900">{fmt(total)} FCFA</span>
          </div>
        )}
      </div>

      {/* Fiches validées prêtes (en attente de mise en paiement par l'admin) */}
      {validees.length > 0 && (
        <div className="bg-white border border-blue-300 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 px-5 py-3 bg-blue-50 border-b border-blue-200">
            <CheckCircle className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-semibold text-blue-800">
              {validees.length} fiche(s) validée(s) prête(s) — {fmt(totalVal)} FCFA
            </span>
            <span className="ml-auto text-xs text-blue-600">En attente de mise en paiement par l&apos;administration</span>
          </div>
          <div className="divide-y divide-slate-100">
            {validees.map((o) => {
              const mb = o.profilRH.gestionnaire.member;
              return (
                <div key={o.id} className="flex items-center gap-4 px-5 py-2.5">
                  <span className="w-2 h-2 rounded-full bg-blue-400" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-800">{mb.prenom} {mb.nom}</div>
                    <div className="text-xs text-slate-400">{o.profilRH.matricule} — {MOIS_LABELS[o.mois]} {o.annee}</div>
                  </div>
                  <div className="text-sm font-bold text-slate-900">{fmt(o.netAPayer)} FCFA</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…</div>
      ) : total === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center py-12 text-center text-slate-400 px-6">
          <Send className="w-8 h-8 mb-2 opacity-30" />
          <p className="text-sm font-medium text-slate-500">Aucune fiche en attente de paiement — {periodeLabel}</p>
          {!allPeriods && (
            <button onClick={() => setAllPeriods(true)}
              className="mt-3 text-xs font-medium text-purple-600 hover:underline">
              Voir toutes les périodes
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {MODES_PAIEMENT.map((m) => {
            const g = listes?.[m.key];
            return (
              <div key={m.key} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className={`flex items-center gap-2 px-4 py-3 border-b ${m.head}`}>
                  <span className={`w-2.5 h-2.5 rounded-full ${m.dot}`} />
                  <span className={`text-sm font-semibold ${m.text}`}>{m.label}</span>
                  <span className="ml-auto text-xs text-slate-500">{g?.count ?? 0} · {fmt(g?.total ?? 0)} FCFA</span>
                </div>
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {(g?.fiches ?? []).length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">Aucune fiche</p>
                  ) : (
                    (g?.fiches ?? []).map((o) => {
                      const mb = o.profilRH.gestionnaire.member;
                      return (
                        <div key={o.id} className="flex items-center gap-3 px-4 py-2.5">
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-slate-800 truncate">{mb.prenom} {mb.nom}</div>
                            <div className="text-xs text-slate-400">{o.profilRH.matricule} — {MOIS_LABELS[o.mois]} {o.annee}</div>
                          </div>
                          <div className="text-sm font-semibold text-slate-900">{fmt(o.netAPayer)}</div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
          {/* Non affecté */}
          {listes?.NON_AFFECTE && listes.NON_AFFECTE.count > 0 && (
            <div className="bg-white rounded-xl border border-amber-200 overflow-hidden lg:col-span-3">
              <div className="flex items-center gap-2 px-4 py-3 border-b bg-amber-50 border-amber-200">
                <Info className="w-4 h-4 text-amber-600" />
                <span className="text-sm font-semibold text-amber-800">Sans mode de paiement affecté</span>
                <span className="ml-auto text-xs text-slate-500">{listes.NON_AFFECTE.count} · {fmt(listes.NON_AFFECTE.total)} FCFA</span>
              </div>
              <div className="divide-y divide-slate-100">
                {listes.NON_AFFECTE.fiches.map((o) => {
                  const mb = o.profilRH.gestionnaire.member;
                  return (
                    <div key={o.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-800">{mb.prenom} {mb.nom}</div>
                        <div className="text-xs text-slate-400">{o.profilRH.matricule} — {MOIS_LABELS[o.mois]} {o.annee}</div>
                      </div>
                      <div className="text-sm font-semibold text-slate-900">{fmt(o.netAPayer)} FCFA</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB — ÉTAT DES RETENUES
// ════════════════════════════════════════════════════════════════════════════

interface RetenuesRes {
  totalRetenues: number;
  parType: { type: string; libelle: string; total: number; nombre: number }[];
  parCollaborateur: {
    profilRH: { id: number; matricule: string; departement: string | null; nom: string; prenom: string };
    total: number;
    detail: { type: string; libelle: string; montant: number }[];
  }[];
  periode: { mois: number | null; annee: number };
}

function RetenuesTab() {
  const [mois,  setMois]  = useState("");
  const [annee, setAnnee] = useState(String(ANNEE_COURANTE));

  const params = new URLSearchParams({ annee });
  if (mois) params.set("mois", mois);

  const { data, loading, refetch } = useApi<RetenuesRes>(`/api/responsableRH/paie/retenues?${params}`);
  const parType = data?.parType ?? [];
  const parCollab = data?.parCollaborateur ?? [];

  return (
    <div className="space-y-5">
      <div className="flex gap-3 flex-wrap items-center">
        <select value={mois} onChange={(e) => setMois(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          <option value="">Tous les mois</option>
          {MOIS_LABELS.slice(1).map((l, i) => <option key={i+1} value={i+1}>{l}</option>)}
        </select>
        <select value={annee} onChange={(e) => setAnnee(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          {ANNEES.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button onClick={refetch} className="p-2 text-slate-500 hover:text-slate-700 bg-white border border-slate-200 rounded-lg"><RefreshCw className="w-4 h-4" /></button>
        <button
          onClick={() => exportToXlsx(
            parCollab.map((c) => ({
              Collaborateur: `${c.profilRH.prenom} ${c.profilRH.nom}`,
              Matricule: c.profilRH.matricule,
              Departement: c.profilRH.departement ?? "",
              TotalRetenues: c.total,
              Detail: c.detail.map((d) => `${d.libelle}: ${fmt(d.montant)}`).join(" | "),
            })),
            [
              { label: "Collaborateur", key: "Collaborateur" },
              { label: "Matricule", key: "Matricule" },
              { label: "Département", key: "Departement" },
              { label: "Total retenues", key: "TotalRetenues", type: "currency" },
              { label: "Détail", key: "Detail" },
            ],
            `etat-retenues-${annee}${mois ? `-${mois}` : ""}.xlsx`,
            { sheetName: "État des retenues", title: "État des retenues" },
          )}
          disabled={parCollab.length === 0}
          className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed bg-white ml-auto"
        >
          <Download className="w-4 h-4" /> Exporter
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…</div>
      ) : parCollab.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center justify-center py-16 text-slate-400">
          <FileText className="w-10 h-10 mb-2 opacity-30" />
          <p className="text-sm">Aucune retenue sur cette période</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="shadow-sm bg-red-700 border-red-800 rounded-xl border p-4">
              <p className="text-xs text-white/80 mb-1">Total des retenues</p>
              <p className="text-2xl font-bold text-white">{fmt(data?.totalRetenues ?? 0)} FCFA</p>
            </div>
            <div className="shadow-sm bg-emerald-700 border-emerald-800 rounded-xl border p-4">
              <p className="text-xs font-semibold text-white/80 uppercase mb-2">Répartition par type</p>
              <div className="space-y-1.5">
                {parType.map((t) => (
                  <div key={t.type} className="flex justify-between text-sm">
                    <span className="text-white/80">{t.libelle} <span className="text-white/80 text-xs">×{t.nombre}</span></span>
                    <span className="font-medium text-white/80">{fmt(t.total)} FCFA</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="divide-y divide-slate-100">
              {parCollab.map((c) => (
                <div key={c.profilRH.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{c.profilRH.prenom} {c.profilRH.nom}</p>
                    <p className="text-xs text-slate-400 font-mono">{c.profilRH.matricule}{c.profilRH.departement ? ` · ${c.profilRH.departement}` : ""}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{c.detail.map((d) => d.libelle).join(", ")}</p>
                  </div>
                  <span className="text-sm font-bold text-red-600 flex-shrink-0">-{fmt(c.total)} FCFA</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB — ÉTAT CNSS/FISCAL
// ════════════════════════════════════════════════════════════════════════════

interface CnssCollab {
  profilRH: { id: number; matricule: string; departement: string | null; nom: string; prenom: string };
  mois: number; annee: number;
  totalBrut: number; cnssSalariale: number; cnssPatronale: number; cnssTotal: number; irpp: number;
}
interface CnssFiscalRes {
  taux: { salarial: number; patronal: number; total: number };
  totalBrutPeriode: number; totalSalariale: number; totalPatronale: number; totalCnss: number; totalIrpp: number;
  parCollaborateur: CnssCollab[];
  periode: { mois: number | null; annee: number };
}

function CnssFiscalTab() {
  const [mois,  setMois]  = useState("");
  const [annee, setAnnee] = useState(String(ANNEE_COURANTE));

  const params = new URLSearchParams({ annee });
  if (mois) params.set("mois", mois);

  const { data, loading, refetch } = useApi<CnssFiscalRes>(`/api/responsableRH/paie/cnss-fiscal?${params}`);
  const parCollab = data?.parCollaborateur ?? [];

  return (
    <div className="space-y-5">
      <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2 text-sm text-amber-800">
        <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <p>CNSS (21,50 % du brut : 4 % salarial + 17,50 % patronal) et IRPP (barème progressif, quotient familial selon situation matrimoniale/enfants) calculés automatiquement à la création de chaque fiche de paie.</p>
      </div>

      <div className="flex gap-3 flex-wrap items-center">
        <select value={mois} onChange={(e) => setMois(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          <option value="">Tous les mois</option>
          {MOIS_LABELS.slice(1).map((l, i) => <option key={i+1} value={i+1}>{l}</option>)}
        </select>
        <select value={annee} onChange={(e) => setAnnee(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          {ANNEES.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button onClick={refetch} className="p-2 text-slate-500 hover:text-slate-700 bg-white border border-slate-200 rounded-lg"><RefreshCw className="w-4 h-4" /></button>
        <button
          onClick={() => exportToXlsx(
            parCollab.map((c) => ({
              Collaborateur: `${c.profilRH.prenom} ${c.profilRH.nom}`,
              Matricule: c.profilRH.matricule,
              Departement: c.profilRH.departement ?? "",
              Mois: MOIS_LABELS[c.mois],
              Annee: c.annee,
              SalaireBrut: c.totalBrut,
              CnssSalariale: c.cnssSalariale,
              CnssPatronale: c.cnssPatronale,
              CnssTotal: c.cnssTotal,
              Irpp: c.irpp,
            })),
            [
              { label: "Collaborateur", key: "Collaborateur" },
              { label: "Matricule", key: "Matricule" },
              { label: "Département", key: "Departement" },
              { label: "Mois", key: "Mois" },
              { label: "Année", key: "Annee" },
              { label: "Salaire brut", key: "SalaireBrut", type: "currency" },
              { label: "CNSS salariale (4%)", key: "CnssSalariale", type: "currency" },
              { label: "CNSS patronale (17,50%)", key: "CnssPatronale", type: "currency" },
              { label: "CNSS totale (21,50%)", key: "CnssTotal", type: "currency" },
              { label: "IRPP", key: "Irpp", type: "currency" },
            ],
            `etat-cnss-fiscal-${annee}${mois ? `-${mois}` : ""}.xlsx`,
            { sheetName: "État CNSS-fiscal", title: "État CNSS/fiscal" },
          )}
          disabled={parCollab.length === 0}
          className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed bg-white ml-auto"
        >
          <Download className="w-4 h-4" /> Exporter
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…</div>
      ) : parCollab.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center justify-center py-16 text-slate-400">
          <ShieldCheck className="w-10 h-10 mb-2 opacity-30" />
          <p className="text-sm">Aucune fiche de paie sur cette période</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="shadow-sm bg-red-700 border-red-800 rounded-xl border p-4">
              <p className="text-xs text-white/80 mb-1">CNSS salariale (4 %)</p>
              <p className="text-2xl font-bold text-white">{fmt(data?.totalSalariale ?? 0)} FCFA</p>
            </div>
            <div className="shadow-sm bg-orange-700 border-orange-800 rounded-xl border p-4">
              <p className="text-xs text-white/80 mb-1">CNSS patronale (17,50 %)</p>
              <p className="text-2xl font-bold text-white">{fmt(data?.totalPatronale ?? 0)} FCFA</p>
            </div>
            <div className="shadow-sm bg-amber-600 border-amber-700 rounded-xl border p-4">
              <p className="text-xs text-white/80 mb-1">Total CNSS à reverser (21,50 %)</p>
              <p className="text-2xl font-bold text-white">{fmt(data?.totalCnss ?? 0)} FCFA</p>
            </div>
            <div className="shadow-sm bg-purple-700 border-purple-800 rounded-xl border p-4">
              <p className="text-xs text-white/80 mb-1">IRPP à reverser (OTR)</p>
              <p className="text-2xl font-bold text-white">{fmt(data?.totalIrpp ?? 0)} FCFA</p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 text-xs">Collaborateur</th>
                    <th className="text-right px-3 py-3 font-semibold text-slate-600 text-xs">Brut</th>
                    <th className="text-right px-3 py-3 font-semibold text-red-600 text-xs">Salariale</th>
                    <th className="text-right px-3 py-3 font-semibold text-orange-600 text-xs">Patronale</th>
                    <th className="text-right px-3 py-3 font-semibold text-slate-600 text-xs">Total CNSS</th>
                    <th className="text-right px-4 py-3 font-semibold text-purple-600 text-xs">IRPP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parCollab.map((c) => (
                    <tr key={`${c.profilRH.id}-${c.mois}-${c.annee}`} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{c.profilRH.prenom} {c.profilRH.nom}</p>
                        <p className="text-xs text-slate-400 font-mono">{c.profilRH.matricule} · {MOIS_LABELS[c.mois]} {c.annee}</p>
                      </td>
                      <td className="text-right px-3 py-3 text-slate-600">{fmt(c.totalBrut)}</td>
                      <td className="text-right px-3 py-3 text-red-600">{fmt(c.cnssSalariale)}</td>
                      <td className="text-right px-3 py-3 text-orange-600">{fmt(c.cnssPatronale)}</td>
                      <td className="text-right px-3 py-3 font-bold text-slate-800">{fmt(c.cnssTotal)}</td>
                      <td className="text-right px-4 py-3 font-bold text-purple-600">{fmt(c.irpp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB — CONFIGURATION (lecture seule — paramètres globaux entreprise)
// ════════════════════════════════════════════════════════════════════════════

function ConfigTab() {
  const [sub, setSub] = useState<"grilles" | "types" | "baremes">("grilles");
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 text-xs text-blue-800">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>Configuration de paie <strong>globale à l&apos;entreprise</strong>, en <strong>lecture seule</strong>. La création et la modification (grilles, types, barèmes) sont réservées à l&apos;administration.</span>
      </div>
      <div className="flex gap-1 w-fit bg-slate-100 rounded-lg p-1">
        {([["grilles", "Grilles salariales"], ["types", "Types de composants"], ["baremes", "Barèmes commissions"]] as const).map(([s, l]) => (
          <button key={s} onClick={() => setSub(s)}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all ${sub === s ? "bg-white shadow-sm text-slate-900" : "text-slate-600 hover:text-slate-800"}`}>
            {l}
          </button>
        ))}
      </div>
      {sub === "grilles" && <GrillesSubTab />}
      {sub === "types"   && <TypesSubTab />}
      {sub === "baremes" && <BaremesSubTab />}
    </div>
  );
}

function GrillesSubTab() {
  const { data: res, loading, refetch } = useApi<{ data: GrilleSalariale[] }>("/api/responsableRH/paie/config/grilles");
  const grilles = res?.data ?? [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-700">Grilles salariales</span>
        <button onClick={refetch} className="p-1.5 text-slate-400 hover:text-slate-600"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400"><RefreshCw className="w-4 h-4 animate-spin mr-2" /> Chargement…</div>
      ) : grilles.length === 0 ? (
        <div className="flex items-center justify-center py-10 text-slate-400 text-sm">Aucune grille</div>
      ) : (
        <div className="divide-y divide-slate-100">
          {grilles.map((g) => (
            <div key={g.id} className="flex items-center gap-3 px-5 py-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-800">{g.categorie} — {g.niveau}</div>
                <div className="text-xs text-slate-400">{fmt(g.salaireMin)} – {fmt(g.salaireMax)} FCFA</div>
                {g.description && <div className="text-xs text-slate-400 italic mt-0.5">{g.description}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TypesSubTab() {
  const { data: res, loading, refetch } = useApi<{ data: TypeComposant[] }>("/api/responsableRH/paie/config/types");
  const types = res?.data ?? [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-700">Types de composants</span>
        <button onClick={refetch} className="p-1.5 text-slate-400 hover:text-slate-600"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400"><RefreshCw className="w-4 h-4 animate-spin mr-2" /> Chargement…</div>
      ) : types.length === 0 ? (
        <div className="flex items-center justify-center py-10 text-slate-400 text-sm">Aucun type personnalisé</div>
      ) : (
        <div className="divide-y divide-slate-100">
          {types.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-5 py-3">
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${t.isRetenue ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
                {t.isRetenue ? "Retenue" : "Gain"}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-800">{t.libelle}</div>
                <div className="text-xs text-slate-400 font-mono">{t.code} · {t.categorie}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BaremesSubTab() {
  const { data: res, loading, refetch } = useApi<{ data: Bareme[] }>("/api/responsableRH/paie/config/commissions");
  const baremes = res?.data ?? [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-700">Barèmes de commissions</span>
        <button onClick={refetch} className="p-1.5 text-slate-400 hover:text-slate-600"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400"><RefreshCw className="w-4 h-4 animate-spin mr-2" /> Chargement…</div>
      ) : baremes.length === 0 ? (
        <div className="flex items-center justify-center py-10 text-slate-400 text-sm">Aucun barème</div>
      ) : (
        <div className="divide-y divide-slate-100">
          {baremes.map((b) => (
            <div key={b.id} className="flex items-center gap-3 px-5 py-3">
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">{b.type}</span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-800">{b.libelle}</div>
                <div className="text-xs text-slate-400">
                  {b.profilCible}
                  {b.valeur != null && ` · ${b.type === "POURCENTAGE" ? `${b.valeur}%` : `${fmt(b.valeur)} FCFA`}`}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB — TABLEAU DE BORD (scopé PDV du RESPONSABLE_RH)
// ════════════════════════════════════════════════════════════════════════════

function DashboardTab() {
  const [annee, setAnnee] = useState(String(ANNEE_COURANTE));
  const [masseView, setMasseView] = useState<"mensuel" | "trimestriel">("mensuel");
  const [coutView,  setCoutView]  = useState<"departement" | "collaborateur">("departement");
  const { data: res, loading, refetch } = useApi<{ data: DashboardData }>(`/api/responsableRH/paie/dashboard?annee=${annee}`);
  const d = res?.data;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <select value={annee} onChange={(e) => setAnnee(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          {ANNEES.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button onClick={refetch} className="p-2 text-slate-500 hover:text-slate-700 bg-white border border-slate-200 rounded-lg"><RefreshCw className="w-4 h-4" /></button>
        <span className="text-xs text-slate-400">Périmètre : votre point de vente</span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…</div>
      ) : !d ? (
        <div className="flex items-center justify-center py-16 text-slate-400 text-sm">Aucune donnée</div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title="Masse salariale (année)" value={`${fmt(d.totauxAnnee.netAPayer)} FCFA`} sub="Net cumulé" color="bg-emerald-50 text-emerald-700" icon={<TrendingUp className="w-5 h-5" />} />
            <KpiCard title="Total brut (année)" value={`${fmt(d.totauxAnnee.totalBrut)} FCFA`} sub="Avant retenues" color="bg-blue-50 text-blue-700" icon={<DollarSign className="w-5 h-5" />} />
            <KpiCard title="Avances en cours" value={`${d.avancesEnCours.count}`} sub={`${fmt(d.avancesEnCours.montantTotal)} FCFA restants`} color="bg-yellow-50 text-yellow-700" icon={<Banknote className="w-5 h-5" />} />
            <KpiCard title="Prêts en cours" value={`${d.pretsEnCours.count}`} sub={`${fmt(d.pretsEnCours.montantTotal)} FCFA restants`} color="bg-purple-50 text-purple-700" icon={<CreditCard className="w-5 h-5" />} />
          </div>

          {/* Statuts fiches */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="text-sm font-semibold text-slate-700 mb-4">Répartition des fiches {annee}</h3>
            <div className="flex flex-wrap gap-3">
              {Object.entries(STATUT_CFG).map(([key, cfg]) => (
                <div key={key} className={`flex items-center gap-2 px-3 py-2 rounded-lg ${cfg.badge}`}>
                  {cfg.icon}
                  <span className="text-sm font-medium">{d.statuts[key] ?? 0}</span>
                  <span className="text-xs">{cfg.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Masse salariale — mensuelle / trimestrielle */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
              <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <BarChart2 className="w-4 h-4" /> Masse salariale {masseView === "mensuel" ? "mensuelle" : "trimestrielle"} {annee}
              </h3>
              <div className="flex gap-1 bg-slate-100 rounded-lg p-0.5">
                {([["mensuel", "Mensuelle"], ["trimestriel", "Trimestrielle"]] as const).map(([v, l]) => (
                  <button key={v} onClick={() => setMasseView(v)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${masseView === v ? "bg-white shadow-sm text-slate-900" : "text-slate-500 hover:text-slate-700"}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {masseView === "mensuel"
              ? <MasseMensuelleChart data={d.masseMensuelle} moisCourant={d.moisCourant} />
              : <MasseTrimestrielleChart data={d.masseMensuelle} />}
          </div>

          {/* Variables — commissions & bonus versés */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="text-sm font-semibold text-slate-700 mb-1 flex items-center gap-2">
              <TrendingUp className="w-4 h-4" /> Rémunération variable {annee}
            </h3>
            <p className="text-xs text-slate-400 mb-4">Montants effectivement <b>versés</b> (fiches payées uniquement) — distinct de la masse salariale engagée.</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
              <div className="rounded-xl border bg-emerald-700 border-emerald-800 shadow-sm p-4">
                <p className="text-xs text-white/80 font-medium">Commissions versées</p>
                <p className="text-2xl font-bold text-white mt-1">{fmt(d.variables.commissions)} FCFA</p>
              </div>
              <div className="rounded-xl border bg-amber-600 border-amber-700 shadow-sm p-4">
                <p className="text-xs text-white/80 font-medium">Bonus versés</p>
                <p className="text-2xl font-bold text-white mt-1">{fmt(d.variables.bonus)} FCFA</p>
              </div>
              <div className="rounded-xl border bg-indigo-700 border-indigo-800 shadow-sm p-4">
                <p className="text-xs text-white/80 font-medium">Primes versées</p>
                <p className="text-2xl font-bold text-white mt-1">{fmt(d.variables.primes)} FCFA</p>
              </div>
            </div>
            <VariablesChart data={d.variablesMensuelles} moisCourant={d.moisCourant} />
          </div>

          {/* Coût RH — par département / collaborateur */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <Users className="w-4 h-4" /> Coût RH {annee} — net cumulé
              </h3>
              <div className="flex gap-1 bg-slate-100 rounded-lg p-0.5">
                {([["departement", "Département"], ["collaborateur", "Collaborateur"]] as const).map(([v, l]) => (
                  <button key={v} onClick={() => setCoutView(v)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${coutView === v ? "bg-white shadow-sm text-slate-900" : "text-slate-500 hover:text-slate-700"}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {(() => {
              const rows = coutView === "departement"
                ? (Object.entries(d.parDepartement) as [string, number][]).map(([label, montant]) => ({ label, montant }))
                : d.topCollaborateurs.map((c) => ({ label: c.nom, montant: c.montant }));
              return <BreakdownBars rows={rows} emptyLabel="Aucune donnée pour cette vue" />;
            })()}
            {coutView === "collaborateur" && d.topCollaborateurs.length >= 10 && (
              <p className="text-xs text-slate-400 mt-3">Top 10 collaborateurs par coût net.</p>
            )}
          </div>

          {/* Composants mois courant */}
          {Object.keys(d.composantsMoisCourant ?? {}).length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="text-sm font-semibold text-slate-700 mb-4">Composants — {MOIS_LABELS[d.moisCourant]}</h3>
              <div className="space-y-2">
                {(Object.entries(d.composantsMoisCourant ?? {}) as [string, number][])
                  .sort(([, a], [, b]) => b - a)
                  .map(([type, val]) => {
                    const opt = TYPE_COMPOSANT_OPTS.find((o) => o.value === type);
                    return (
                      <div key={type} className="flex items-center justify-between py-1 border-b border-slate-50">
                        <span className="text-sm text-slate-600">{opt?.label ?? type}</span>
                        <span className="text-sm font-medium text-slate-800">{fmt(val)} FCFA</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MasseMensuelleChart({ data, moisCourant }: { data: DashboardData["masseMensuelle"]; moisCourant: number }) {
  const maxVal = Math.max(...data.map((m) => m.netAPayer), 1);
  return (
    <div className="flex items-end gap-1 h-36">
      {data.map((m) => {
        const h = Math.round((m.netAPayer / maxVal) * 100);
        const isCurrent = m.mois === moisCourant;
        return (
          <div key={m.mois} className="flex-1 flex flex-col items-center gap-1 group relative">
            {m.netAPayer > 0 && (
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-xs px-2 py-1 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-10">
                {fmt(m.netAPayer)}
              </div>
            )}
            <div
              className={`w-full rounded-t transition-all ${isCurrent ? "bg-emerald-500" : m.netAPayer > 0 ? "bg-emerald-200 hover:bg-emerald-300" : "bg-slate-100"}`}
              style={{ height: `${Math.max(h, m.netAPayer > 0 ? 4 : 0)}%` }}
            />
            <span className={`text-xs ${isCurrent ? "text-emerald-700 font-medium" : "text-slate-400"}`}>{MOIS_LABELS[m.mois]}</span>
          </div>
        );
      })}
    </div>
  );
}

function MasseTrimestrielleChart({ data }: { data: DashboardData["masseMensuelle"] }) {
  const trimestres = [0, 1, 2, 3].map((t) => {
    const mois = data.filter((m) => Math.floor((m.mois - 1) / 3) === t);
    return {
      label:     `T${t + 1}`,
      netAPayer: mois.reduce((s, m) => s + m.netAPayer, 0),
    };
  });
  const max = Math.max(...trimestres.map((t) => t.netAPayer), 1);
  return (
    <div className="flex items-end gap-6 h-40 pt-6">
      {trimestres.map((t) => {
        const h = Math.round((t.netAPayer / max) * 100);
        return (
          <div key={t.label} className="flex-1 flex flex-col items-center gap-1 relative">
            <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs font-medium text-slate-600 whitespace-nowrap">
              {t.netAPayer > 0 ? fmt(t.netAPayer) : ""}
            </span>
            <div className="w-full rounded-t bg-emerald-300 hover:bg-emerald-400 transition-all"
              style={{ height: `${Math.max(h, t.netAPayer > 0 ? 4 : 0)}%` }} />
            <span className="text-xs text-slate-500 font-medium">{t.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function VariablesChart({ data, moisCourant }: { data: DashboardData["variablesMensuelles"]; moisCourant: number }) {
  const max   = Math.max(...data.map((m) => Math.max(m.commissions, m.bonus, m.primes)), 1);
  const total = data.reduce((s, m) => s + m.commissions + m.bonus + m.primes, 0);
  if (total === 0) return <p className="text-sm text-slate-400 text-center py-4">Aucune rémunération variable cette année.</p>;
  return (
    <div>
      <div className="flex items-end gap-1 h-28">
        {data.map((m) => (
          <div key={m.mois} className="flex-1 flex flex-col items-center gap-0.5 group relative">
            <div className="absolute -top-14 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-[10px] px-2 py-1 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-10 text-center leading-tight">
              Comm. {fmt(m.commissions)}<br />Bonus {fmt(m.bonus)}<br />Primes {fmt(m.primes)}
            </div>
            <div className="w-full flex justify-center items-end gap-px h-full">
              <div className="w-1/3 rounded-t bg-emerald-400" style={{ height: `${(m.commissions / max) * 100}%` }} />
              <div className="w-1/3 rounded-t bg-amber-400"   style={{ height: `${(m.bonus       / max) * 100}%` }} />
              <div className="w-1/3 rounded-t bg-indigo-400"  style={{ height: `${(m.primes      / max) * 100}%` }} />
            </div>
            <span className={`text-[10px] ${m.mois === moisCourant ? "text-slate-700 font-medium" : "text-slate-400"}`}>{MOIS_LABELS[m.mois]}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-4 mt-3 text-xs flex-wrap">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-400" /> Commissions</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-400" /> Bonus</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-indigo-400" /> Primes</span>
      </div>
    </div>
  );
}

function BreakdownBars({ rows, emptyLabel }: { rows: { label: string; montant: number }[]; emptyLabel: string }) {
  if (rows.length === 0) return <p className="text-sm text-slate-400 py-4 text-center">{emptyLabel}</p>;
  const sorted = [...rows].sort((a, b) => b.montant - a.montant);
  const max    = Math.max(...sorted.map((r) => r.montant), 1);
  return (
    <div className="space-y-2">
      {sorted.map((r) => (
        <div key={r.label} className="flex items-center gap-3">
          <span className="text-sm text-slate-600 w-44 truncate">{r.label}</span>
          <div className="flex-1 bg-slate-100 rounded-full h-2">
            <div className="bg-emerald-500 h-2 rounded-full transition-all" style={{ width: `${(r.montant / max) * 100}%` }} />
          </div>
          <span className="text-sm font-medium text-slate-700 text-right w-36">{fmt(r.montant)} FCFA</span>
        </div>
      ))}
    </div>
  );
}

function KpiCard({ title, value, sub, color, icon }: { title: string; value: string; sub: string; color: string; icon: React.ReactNode }) {
  const h = getStatCardHue(color);
  return (
    <div className={`group relative overflow-hidden ${h.solid} rounded-xl border p-4 transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl`}>
      <div className="flex items-center gap-2 mb-2">
        <span className={`p-2 rounded-lg transition-transform duration-300 ease-out group-hover:scale-110 bg-white/20 text-white [&_svg]:text-white`}>{icon}</span>
      </div>
      <p className={`text-lg font-bold leading-tight transition-transform duration-300 group-hover:scale-105 origin-left text-white`}>{value}</p>
      <p className={`text-xs font-medium mt-0.5 text-white/85`}>{title}</p>
      <p className="text-xs text-white/70">{sub}</p>
    </div>
  );
}

function PField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
      {children}
    </div>
  );
}
