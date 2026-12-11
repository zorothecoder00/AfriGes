"use client";

import React, { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Package, Users, ShoppingCart, TrendingUp, AlertTriangle, Archive,
  Search, Eye, RefreshCw, Plus, BarChart3, Clock,
  CheckCircle, XCircle, ChevronLeft, ChevronRight, X, Truck,
  ArrowUpCircle, ArrowDownCircle, ArrowRightLeft, Banknote,
  Lock, Filter, Pencil, Trash2, CalendarDays, Boxes,
  MapPin, FileText, Info, Download, Printer,
  UserPlus, Star, Activity, ShoppingBag, Wrench, UserCircle, CreditCard, Receipt,
  Inbox, Send, Menu, LayoutGrid, Stamp, PackageMinus,
} from "lucide-react";
import NotificationBell from "@/components/NotificationBell";
import AccountMenuButton from "@/components/AccountMenuButton";
import CongesNavButton from "@/components/CongesNavButton";
import MessagesLink from "@/components/MessagesLink";
import UserPdvBadge from "@/components/UserPdvBadge";
import BeneficiairePicker, { type MembreBeneficiaire } from "@/components/BeneficiairePicker";
import DashboardBackButton from "@/components/DashboardBackButton";
import SidebarLogo from "@/components/SidebarLogo";
import ClientSegmentTags from "@/components/ClientSegmentTags";
import FactureModal from "@/components/FactureModal";
import { useApi, useMutation } from "@/hooks/useApi";
import { toast } from "sonner";
import { exportRowsToXlsx, type XlsxColumnType } from "@/lib/exportXlsx";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { useT } from "@/contexts/AppSettingsContext";
import { getStatCardHue } from "@/components/ui/statCardTheme";
import { usePageAccess } from "@/hooks/usePageAccess";
import { teinteCarte } from "@/lib/carte3d";

// ============================================================================
// TYPES
// ============================================================================

type TabKey      = "synthese" | "ventes" | "stock" | "approvisionnement" | "reappro" | "livraisons" | "caisse" | "clients" | "equipe" | "ventes-terrain" | "rapports";
type StockSub    = "inventaire" | "journal";
type StatutStock = "EN_STOCK" | "STOCK_FAIBLE" | "RUPTURE";
type TypeLiv     = "FOURNISSEUR" | "INTERNE";
type StatutLiv   = "BROUILLON" | "EN_COURS" | "RECU" | "VALIDE" | "ANNULE";

interface Produit {
  id: number; nom: string; description: string | null;
  prixUnitaire: number; prixDetail?: number; prixAchat?: number | null;
  stock: number; totalStock?: number;
  quantiteReservee?: number; quantiteEnTransit?: number; quantiteEndommagee?: number; stockTheorique?: number;
  alerteStock: number;
  createdAt: string; updatedAt: string;
}
interface ProduitsResponse {
  success: boolean; data: Produit[];
  stats: { totalProduits: number; enRupture: number; stockFaible: number; valeurTotale: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

interface Mouvement {
  id: number; produitId: number; type: "ENTREE" | "SORTIE" | "AJUSTEMENT";
  quantite: number; motif: string | null; reference: string; dateMouvement: string;
  produit: { id: number; nom: string; stock: number; prixUnitaire: number | string };
}
interface MouvementsResponse {
  success: boolean; data: Mouvement[];
  stats: {
    entrees30j:     { quantite: number; count: number };
    sorties30j:     { quantite: number; count: number };
    ajustements30j: { quantite: number; count: number };
  };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

interface LivraisonLigne {
  id: number; produitId: number; quantitePrevue: number; quantiteRecue: number | null;
  produit: { id: number; nom: string; stock: number; prixUnitaire: number | string };
}
interface Livraison {
  id: number; reference: string; type: TypeLiv; statut: StatutLiv;
  fournisseurNom: string | null; destinataireNom: string | null;
  datePrevisionnelle: string; dateLivraison: string | null;
  notes: string | null; planifiePar: string;
  lignes: LivraisonLigne[];
  createdAt: string; updatedAt: string;
}  
interface LivraisonsResponse {
  success: boolean; data: Livraison[];
  stats: { brouillon: number; enCours: number; recu: number; valide: number; annule: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

interface Vente {
  id: number; quantite: number; prixUnitaire: string; createdAt: string;
  produit: { nom: string };
}
interface VentesResponse {
  success: boolean; data: Vente[];
  stats: { totalVentes: number; montantTotal: number; panierMoyen: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

interface ClotureCaisse {
  id: number; date: string; caissierNom: string;
  totalVentes: number; montantTotal: number; panierMoyen: number;
  nbClients: number; notes: string | null;
}
interface ClotureResponse {
  success: boolean;
  jourEnCours: { totalVentes: number; montantTotal: number; panierMoyen: number; dejaClothuree: boolean };
  historique: { data: ClotureCaisse[]; meta: { total: number; totalPages: number; page: number; limit: number } };
}

interface MembrePerf {
  nbVentes: number; montantTotal: number; panierMoyen: number;
  nbAnnulees: number; nbClientsDistincts: number;
}
interface MembreEquipe {
  id: number; role: string; actif: boolean;
  member: { id: number; nom: string; prenom: string; email: string; telephone: string | null; etat: string; dateAdhesion: string };
  performance: MembrePerf | null;
}
interface EquipeResponse {
  success: boolean; data: MembreEquipe[];
  stats: { total: number; actifs: number; parRole: Record<string, { total: number; actifs: number }> };
}

interface DashboardData {
  today: { date: string };
  ventes: {
    total: number; montant: number; panierMoyen: number;
    semaine: { total: number; montant: number };
    mois:    { total: number; montant: number };
    recentes: { id: number; produitNom: string; quantite: number; montant: number; clientNom: string; heure: string; type?: string }[];
    evolution: { heure: number; count: number; montant: number }[];
  };
  stock: { total: number; enRupture: number; stockFaible: number; valeurStock: number; alertesProduits: { id: number; nom: string; stock: number; alerteStock: number }[] };
  livraisons: { brouillon: number; enCours: number; prochaines: { id: number; reference: string; type: TypeLiv; statut: StatutLiv; partieNom: string; datePrevisionnelle: string; nbLignes: number }[] };
  derniereCloture: ClotureCaisse | null;
  mouvementsRecents: { id: number; type: string; quantite: number; motif: string | null; dateMouvement: string; produitNom: string }[];
  equipe: Record<string, number>;
  sessionsCaisses:    { id: number; caissierNom: string; statut: string; dateOuverture: string; fondsCaisse: number }[];
  topProduitsLivres:  { produitId: number; nom: string; quantite: number; nbLivraisons: number }[];
  activitesRecentes:  { id: number; action: string; entite: string; entiteId: number | null; createdAt: string; userNom: string }[];
}
interface DashboardResponse { success: boolean; data: DashboardData }

interface ClientPDV {
  id: number; nom: string; prenom: string; telephone: string;
  adresse: string | null; etat: string; createdAt: string;
  segment?: string;
  tags?: { tag: { id: number; nom: string; couleur: string } }[];
  _count: { souscriptionsPacks: number };
}
interface ClientsResponse {
  success: boolean; data: ClientPDV[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

// ── Ventes RPV ────────────────────────────────────────────────────────────────
interface VenteLigne {
  id: number; quantite: number; prixUnitaire: string; montant: string;
  produit: { id: number; nom: string; unite: string | null };
}
interface VenteRPV {
  id: number; reference: string; statut: string; modePaiement: string;
  montantTotal: string; montantPaye: string; monnaieRendue: string;
  notes: string | null; createdAt: string;
  clientNom: string | null; clientTelephone: string | null;
  client: { id: number; nom: string; prenom: string; telephone: string } | null;
  vendeur: { id: number; nom: string; prenom: string };
  lignes: VenteLigne[];
}
interface VentesRPVResponse {
  data: VenteRPV[];
  produitsDispo: { id: number; quantite: number; produit: { id: number; nom: string; reference: string; unite: string | null; prixUnitaire: number } }[];
  clients: { id: number; nom: string; prenom: string; telephone: string }[];
  stats: { total: number; montantTotal: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

// ── Caisse PDV ────────────────────────────────────────────────────────────────
interface OperationCaisse {
  id: number; type: string; montant: string; motif: string;
  mode: string | null; categorie: string | null; reference: string;
  operateurNom: string; createdAt: string;
}
interface CaissePDVData {
  id: number; nom: string; statut: string; fondsCaisse: string;
  dateOuverture: string; dateFermeture: string | null; notes: string | null;
  pointDeVente: { id: number; nom: string; code: string };
  operations: OperationCaisse[];
}
interface CaissePDVHistoriqueItem {
  id: number; nom: string; statut: string; fondsCaisse: string;
  dateOuverture: string; dateFermeture: string | null;
  pointDeVente: { id: number; nom: string };
}
interface CaissePDVResponse {
  data: CaissePDVData | null;
  historique?: CaissePDVHistoriqueItem[];
  stats?: { ventesAujourdHui: number; montantAujourdHui: number };
}

type StatutRecPack = "PLANIFIEE" | "LIVREE" | "ANNULEE";
interface ReceptionPack {
  id: number; souscriptionId: number; statut: StatutRecPack;
  datePrevisionnelle: string; dateLivraison: string | null;
  livreurNom: string | null; notes: string | null; createdAt: string;
  souscription: {
    pack:   { nom: string; type: string };
    user:   { nom: string; prenom: string; telephone: string } | null;
    client: { nom: string; prenom: string; telephone: string } | null;
  };
  lignes: { id: number; quantite: number; prixUnitaire: string; produit: { nom: string } }[];
}
interface ReceptionsPacksResponse {
  success: boolean; data: ReceptionPack[];
  stats: { planifiees: number; livrees: number; annulees: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}
interface SouscriptionActive {
  id: number; statut: string;
  montantTotal: number; montantVerse: number; montantRestant: number;
  montantDejaLivre: number;
  pack: { nom: string; type: string; produitCible: { id: number; nom: string; prixUnitaire: number } | null };
  client: { id: number; nom: string; prenom: string; telephone: string } | null;
}

// ============================================================================
// HELPERS
// ============================================================================

const statutStock = (stock: number, alerte: number): StatutStock => {
  if (stock === 0) return "RUPTURE";
  if (stock <= alerte) return "STOCK_FAIBLE";
  return "EN_STOCK";
};
const stockStyle = {
  EN_STOCK:    { bg: "bg-emerald-100", text: "text-emerald-700", dot: "bg-emerald-500", bar: "bg-emerald-500", label: "En stock" },
  STOCK_FAIBLE:{ bg: "bg-amber-100",   text: "text-amber-700",   dot: "bg-amber-500",   bar: "bg-amber-500",   label: "Stock faible" },
  RUPTURE:     { bg: "bg-red-100",     text: "text-red-700",     dot: "bg-red-500",     bar: "bg-red-500",     label: "Rupture" },
};

const livraisonStyle: Record<StatutLiv, { bg: string; text: string; label: string }> = {
  BROUILLON: { bg: "bg-amber-100",   text: "text-amber-700",   label: "Brouillon" },
  EN_COURS:  { bg: "bg-blue-100",    text: "text-blue-700",    label: "En cours"  },
  RECU:      { bg: "bg-teal-100",    text: "text-teal-700",    label: "Reçu"      },
  VALIDE:    { bg: "bg-emerald-100", text: "text-emerald-700", label: "Validé"    },
  ANNULE:    { bg: "bg-red-100",     text: "text-red-700",     label: "Annulé"    },
};
const livraisonTypeStyle: Record<TypeLiv, { bg: string; text: string; label: string; icon: React.ElementType }> = {
  FOURNISSEUR: { bg: "bg-sky-100",    text: "text-sky-700",    label: "Fournisseur", icon: ArrowUpCircle   },
  INTERNE:     { bg: "bg-violet-100", text: "text-violet-700", label: "Interne",     icon: ArrowRightLeft  },
};   

const roleLabels: Record<string, string> = {
  CAISSIER: "Caissier", COMPTABLE: "Comptable", MAGAZINIER: "Magasinier",
  AGENT_TERRAIN: "Agent terrain", COMMERCIAL: "Commercial",
  RESPONSABLE_VENTE_CREDIT: "Resp. vente crédit", CONTROLEUR_TERRAIN: "Contrôleur terrain",
};
const roleColors: Record<string, string> = {
  CAISSIER: "bg-sky-100 text-sky-700", COMPTABLE: "bg-violet-100 text-violet-700",
  MAGAZINIER: "bg-emerald-100 text-emerald-700", AGENT_TERRAIN: "bg-teal-100 text-teal-700",
  COMMERCIAL: "bg-orange-100 text-orange-700", RESPONSABLE_VENTE_CREDIT: "bg-pink-100 text-pink-700",
  CONTROLEUR_TERRAIN: "bg-indigo-100 text-indigo-700",
};

const mvtStyle = {
  ENTREE:     { bg: "bg-emerald-50",  text: "text-emerald-600", icon: ArrowUpCircle,    label: "Entrée"     },
  SORTIE:     { bg: "bg-red-50",      text: "text-red-600",     icon: ArrowDownCircle,  label: "Sortie"     },
  AJUSTEMENT: { bg: "bg-amber-50",    text: "text-amber-600",   icon: ArrowRightLeft,   label: "Ajustement" },
};

const venteStatutStyle: Record<string, { bg: string; text: string; label: string }> = {
  BROUILLON:     { bg: "bg-slate-100",   text: "text-slate-600",   label: "Brouillon"     },
  CONFIRMEE:     { bg: "bg-emerald-100", text: "text-emerald-700", label: "Confirmée"     },
  SORTIE_VALIDEE:{ bg: "bg-violet-100",  text: "text-violet-700",  label: "Stock sorti"   },
  LIVREE:        { bg: "bg-blue-100",    text: "text-blue-700",    label: "Livrée"        },
  ANNULEE:       { bg: "bg-red-100",     text: "text-red-700",     label: "Annulée"       },
};

const modePaiementLabels: Record<string, string> = {
  ESPECES: "Espèces", WAVE: "Wave", ORANGE_MONEY: "Orange Money",
  MTN_MONEY: "MTN Money", CARTE: "Carte", VIREMENT: "Virement", CREDIT: "Crédit",
};

function KpiCard({ label, value, sub, icon: Icon, color, bg }: {
  label: string; value: string; sub?: string; icon: React.ElementType; color: string; bg: string;
}) {
  const h = getStatCardHue(color, bg);
  return (
    <div className={`group relative overflow-hidden ${h.solid} rounded-2xl p-5 shadow-sm border transition-all duration-300 hover:shadow-[0_14px_32px_-10px_rgba(15,23,42,0.18)] hover:-translate-y-1 animate-[fadeInUp_0.5s_ease-out_both]`}>
      <div className={`bg-white/20 text-white [&_svg]:text-white p-2.5 rounded-xl w-fit mb-3 group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300`}>
        <Icon className="text-white w-5 h-5" />
      </div>
      <p className={`text-xs font-semibold mb-1 text-white/85`}>{label}</p>
      <p className={`text-2xl font-bold leading-tight tabular-nums transition-transform duration-300 group-hover:scale-105 origin-left text-white`}>{value}</p>
      {sub && <p className="text-xs text-white/70 mt-1">{sub}</p>}
    </div>
  );
}

function MiniBarChart({ data }: { data: { heure: number; count: number; montant: number }[] }) {
  const max = Math.max(...data.map((d) => d.montant), 1);
  const visible = data.filter((d) => d.heure >= 6 && d.heure <= 21);
  return (
    <div className="flex items-end gap-1 h-20">
      {visible.map((d) => (
        <div key={d.heure} className="flex-1 flex flex-col items-center gap-0.5">
          <div className="relative group w-full flex items-end justify-center" style={{ height: "60px" }}>
            {d.count > 0 && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 bg-slate-800 text-white text-[10px] rounded px-1.5 py-0.5 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-10 pointer-events-none">
                {d.count}v · {formatCurrency(d.montant)}
              </div>
            )}
            <div
              className={`w-full rounded-t transition-all duration-500 ${d.count > 0 ? "bg-indigo-500" : "bg-slate-100"}`}
              style={{ height: `${Math.max((d.montant / max) * 100, d.count > 0 ? 10 : 3)}%` }}
            />
          </div>
          <span className="text-[9px] text-slate-400">{d.heure}h</span>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function ResponsablePDVPage() {
  return (
    <Suspense fallback={null}>
      <ResponsablePDVPageInner />
    </Suspense>
  );
}

function ResponsablePDVPageInner() {
  const t = useT();
  const { isAllowed, allowedPages } = usePageAccess();
  const searchParams = useSearchParams();

  const TAB_KEYS: TabKey[] = ["synthese", "ventes", "stock", "approvisionnement", "reappro", "livraisons", "caisse", "clients", "equipe", "ventes-terrain", "rapports"];
  const tabFromUrl = searchParams.get("tab") as TabKey | null;
  const [activeTab,   setActiveTab]   = useState<TabKey>(
    tabFromUrl && TAB_KEYS.includes(tabFromUrl) ? tabFromUrl : "synthese"
  );
  const [stockSub,    setStockSub]    = useState<StockSub>("inventaire");
  const [factureVenteId,     setFactureVenteId]     = useState<number | null>(null);
  const [factureReceptionId, setFactureReceptionId] = useState<number | null>(null);
  const [showProForma,       setShowProForma]       = useState(false);
  const [equipeSub,   setEquipeSub]   = useState<"membres" | "performances" | "presences">("membres");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Filtres
  const [searchProduit,  setSearchProduit]  = useState("");
  const [dSearchProduit, setDSearchProduit] = useState("");
  const [searchMvt,      setSearchMvt]      = useState("");
  const [dSearchMvt,     setDSearchMvt]     = useState("");
  const [searchLiv,      setSearchLiv]      = useState("");
  const [dSearchLiv,     setDSearchLiv]     = useState("");
  const [searchEquipe,   setSearchEquipe]   = useState("");
  const [dSearchEquipe,  setDSearchEquipe]  = useState("");

  const [filtreProduit,  setFiltreProduit]  = useState("");
  const [filtreTypeMvt,  setFiltreTypeMvt]  = useState("");
  const [filtreStatutLiv,setFiltreStatutLiv]= useState("");

  // Pagination
  const [prodPage,    setProdPage]    = useState(1);
  const [mvtPage,     setMvtPage]     = useState(1);
  const [livPage,     setLivPage]     = useState(1);
  const [cloturePage] = useState(1);

  // Filtres livraisons packs + clients
  const [searchRecPacks,       setSearchRecPacks]       = useState("");
  const [dSearchRecPacks,      setDSearchRecPacks]      = useState("");
  const [filtreRecPackStatut,  setFiltreRecPackStatut]  = useState("");
  const [recPackPage,          setRecPackPage]          = useState(1);
  const [searchClients,        setSearchClients]        = useState("");
  const [dSearchClients,       setDSearchClients]       = useState("");
  const [clientPage,           setClientPage]           = useState(1);

  // ── Onglet Ventes ──────────────────────────────────────────────────────────
  const [searchVentes,         setSearchVentes]         = useState("");
  const [dSearchVentes,        setDSearchVentes]        = useState("");
  const [filtreStatutVentes,   setFiltreStatutVentes]   = useState("");
  const [filtreModePaiement,   setFiltreModePaiement]   = useState("");
  const [filtreVendeurId,      setFiltreVendeurId]      = useState("");
  const [filtreVenteDateDebut, setFiltreVenteDateDebut] = useState("");
  const [filtreVenteDateFin,   setFiltreVenteDateFin]   = useState("");
  const [ventesPage,           setVentesPage]           = useState(1);
  const [selectedVente,        setSelectedVente]        = useState<VenteRPV | null>(null);
  const [modalAnnulVente,      setModalAnnulVente]      = useState(false);
  const [justifAnnulVente,     setJustifAnnulVente]     = useState("");

  // ── Onglet Caisse PDV ──────────────────────────────────────────────────────
  const [modalOuvrirCaisse,    setModalOuvrirCaisse]    = useState(false);
  const [fondsCaisseOuverture, setFondsCaisseOuverture] = useState("0");
  const [modalDepense,         setModalDepense]         = useState(false);
  const [depenseMontant,       setDepenseMontant]       = useState("");
  const [depenseMotif,         setDepenseMotif]         = useState("");
  const [depenseBeneficiaire,  setDepenseBeneficiaire]  = useState<MembreBeneficiaire | null>(null);
  const [depenseCategorie,     setDepenseCategorie]     = useState("");

  // Modals
  const [modalProduit,    setModalProduit]    = useState<"create" | "edit" | null>(null);
  const [modalMvt,        setModalMvt]        = useState(false);
  const [modalLivraison,  setModalLivraison]  = useState<"create" | "detail" | null>(null);
  const [selectedProduit, setSelectedProduit] = useState<Produit | null>(null);
  const [selectedLiv,     setSelectedLiv]     = useState<Livraison | null>(null);

  // Modals livraisons packs
  const [modalAnnulPack,    setModalAnnulPack]    = useState(false);
  const [modalDetailPack,   setModalDetailPack]   = useState(false);
  const [selectedRecPack,   setSelectedRecPack]   = useState<ReceptionPack | null>(null);
  const [justifAnnul,       setJustifAnnul]       = useState("");
  // Modal planification livraison pack
  const [planifTarget,      setPlanifTarget]      = useState<SouscriptionActive | null>(null);
  const [planifDate,        setPlanifDate]        = useState("");
  const [planifNotes,       setPlanifNotes]       = useState("");
  const [planifLivreurNom,  setPlanifLivreurNom]  = useState("");
  const [planifLignes,      setPlanifLignes]      = useState<{ produitId: string; quantite: string; prixUnitaire: string }[]>([{ produitId: "", quantite: "1", prixUnitaire: "" }]);

  // Modal réapprovisionnement
  const [modalReappro,    setModalReappro]    = useState(false);
  const [rProId,          setRProId]          = useState("");
  const [rQte,            setRQte]            = useState("");
  const [rPartie,         setRPartie]         = useState("");
  const [rDate,           setRDate]           = useState("");
  const [rNotes,          setRNotes]          = useState("");

  // Modal anomalie
  const [modalAnomalie,   setModalAnomalie]   = useState(false);
  const [anoProId,        setAnoProId]        = useState("");
  const [anoType,         setAnoType]         = useState<"MANQUANT"|"SURPLUS"|"DEFECTUEUX">("DEFECTUEUX");
  const [anoQte,          setAnoQte]          = useState("");
  const [anoDesc,         setAnoDesc]         = useState("");

  // Modal client
  const [modalClient,     setModalClient]     = useState<"create"|"edit"|null>(null);
  const [selectedClient,  setSelectedClient]  = useState<ClientPDV | null>(null);
  const [fCliNom,         setFCliNom]         = useState("");
  const [fCliPrenom,      setFCliPrenom]      = useState("");
  const [fCliTel,         setFCliTel]         = useState("");
  const [fCliAdresse,     setFCliAdresse]     = useState("");

  // Forms
  const [fNom, setFNom] = useState(""); const [fPrix, setFPrix] = useState("");
  const [fDesc, setFDesc] = useState(""); const [fAlerte, setFAlerte] = useState("0");
  const [mvtProdId, setMvtProdId] = useState(""); const [mvtType, setMvtType] = useState<"ENTREE"|"SORTIE"|"AJUSTEMENT">("ENTREE");
  const [mvtQte, setMvtQte] = useState(""); const [mvtMotif, setMvtMotif] = useState("");
  const [livType, setLivType] = useState<TypeLiv>("FOURNISSEUR");
  const [livPartie, setLivPartie] = useState(""); const [livDate, setLivDate] = useState("");
  const [livNotes, setLivNotes] = useState("");
  const [livLignes, setLivLignes] = useState<{ produitId: string; quantitePrevue: string }[]>([{ produitId: "", quantitePrevue: "" }]);

  // Debounces
  useEffect(() => { const t = setTimeout(() => setDSearchProduit(searchProduit),   350); return () => clearTimeout(t); }, [searchProduit]);
  useEffect(() => { const t = setTimeout(() => setDSearchMvt(searchMvt),           350); return () => clearTimeout(t); }, [searchMvt]);
  useEffect(() => { const t = setTimeout(() => setDSearchLiv(searchLiv),           350); return () => clearTimeout(t); }, [searchLiv]);
  useEffect(() => { const t = setTimeout(() => setDSearchEquipe(searchEquipe),     350); return () => clearTimeout(t); }, [searchEquipe]);
  useEffect(() => { const t = setTimeout(() => setDSearchRecPacks(searchRecPacks), 350); return () => clearTimeout(t); }, [searchRecPacks]);
  useEffect(() => { const t = setTimeout(() => setDSearchClients(searchClients),   350); return () => clearTimeout(t); }, [searchClients]);
  useEffect(() => { const t = setTimeout(() => setDSearchVentes(searchVentes),     350); return () => clearTimeout(t); }, [searchVentes]);

  // ── API URLs ────────────────────────────────────────────────────────────
  const prodParams = useMemo(() => {
    const p = new URLSearchParams({ page: String(prodPage), limit: "12" });
    if (dSearchProduit) p.set("search", dSearchProduit);
    if (filtreProduit)  p.set("statut", filtreProduit);
    return p.toString();
  }, [prodPage, dSearchProduit, filtreProduit]);

  const mvtParams = useMemo(() => {
    const p = new URLSearchParams({ page: String(mvtPage), limit: "15" });
    if (dSearchMvt) p.set("search", dSearchMvt);
    if (filtreTypeMvt) p.set("type", filtreTypeMvt);
    return p.toString();
  }, [mvtPage, dSearchMvt, filtreTypeMvt]);

  const livParams = useMemo(() => {
    const p = new URLSearchParams({ page: String(livPage), limit: "10" });
    if (dSearchLiv)      p.set("search", dSearchLiv);
    if (filtreStatutLiv) p.set("statut", filtreStatutLiv);
    return p.toString();
  }, [livPage, dSearchLiv, filtreStatutLiv]);

  const clotureParams = useMemo(() =>
    new URLSearchParams({ page: String(cloturePage), limit: "8" }).toString(),
    [cloturePage]
  );

  const recPackParams = useMemo(() => {
    const p = new URLSearchParams({ page: String(recPackPage), limit: "15" });
    if (dSearchRecPacks)    p.set("search", dSearchRecPacks);
    if (filtreRecPackStatut) p.set("statut", filtreRecPackStatut);
    return p.toString();
  }, [recPackPage, dSearchRecPacks, filtreRecPackStatut]);

  const clientParams = useMemo(() => {
    const p = new URLSearchParams({ page: String(clientPage), limit: "15" });
    if (dSearchClients) p.set("search", dSearchClients);
    return p.toString();
  }, [clientPage, dSearchClients]);

  const ventesParams = useMemo(() => {
    const p = new URLSearchParams({ page: String(ventesPage), limit: "15" });
    if (dSearchVentes)        p.set("search",       dSearchVentes);
    if (filtreStatutVentes)   p.set("statut",       filtreStatutVentes);
    if (filtreModePaiement)   p.set("modePaiement", filtreModePaiement);
    if (filtreVendeurId)      p.set("vendeurId",    filtreVendeurId);
    if (filtreVenteDateDebut) p.set("dateDebut",    filtreVenteDateDebut);
    if (filtreVenteDateFin)   p.set("dateFin",      filtreVenteDateFin);
    return p.toString();
  }, [ventesPage, dSearchVentes, filtreStatutVentes, filtreModePaiement, filtreVendeurId, filtreVenteDateDebut, filtreVenteDateFin]);
          
  // ── Fetches ─────────────────────────────────────────────────────────────
  const { data: dashRes,       refetch: refetchDash      } = useApi<DashboardResponse>("/api/rpv/dashboard");
  const { data: produitsRes,   refetch: refetchProduits  } = useApi<ProduitsResponse>(`/api/rpv/produits?${prodParams}`);
  const { data: mvtRes,        refetch: refetchMvt       } = useApi<MouvementsResponse>(`/api/rpv/mouvements?${mvtParams}`);
  const { data: livRes,        refetch: refetchLiv       } = useApi<LivraisonsResponse>(`/api/rpv/livraisons?${livParams}`);
  const { refetch: refetchVentes    } = useApi<VentesResponse>("/api/rpv/ventes?aujourdHui=true&limit=20");
  const { refetch: refetchCloture   } = useApi<ClotureResponse>(`/api/caissier/cloture?${clotureParams}`);
  const { data: equipeRes,     refetch: refetchEquipe    } = useApi<EquipeResponse>(
    `/api/rpv/equipe?${dSearchEquipe ? `search=${dSearchEquipe}` : ""}`
  );
  const { data: recPacksRes,   refetch: refetchRecPacks  } = useApi<ReceptionsPacksResponse>(`/api/rpv/receptions-packs?${recPackParams}`);
  const { data: souscActives, loading: souscActivesLoading, refetch: refetchSouscActives } =
    useApi<{ success: boolean; data: SouscriptionActive[] }>(
      activeTab === "livraisons" ? "/api/rpv/souscriptions-actives" : null
    );
  const { data: clientsRes,    refetch: refetchClients   } = useApi<ClientsResponse>(`/api/rpv/clients?${clientParams}`);
  const { data: ventesRPVRes,  refetch: refetchVentesRPV } = useApi<VentesRPVResponse>(`/api/rpv/ventes?${ventesParams}`);
  const { data: caissePDVRes,  refetch: refetchCaissePDV } = useApi<CaissePDVResponse>("/api/rpv/caisse-pdv");

  // Ventes terrain (demandes agents)
  interface VenteTerrainRPV {
    id: number; reference: string; statut: string;
    montantTotal: string; modePaiement: string; notes: string | null;
    clientNom: string | null; clientTelephone: string | null;
    client: { id: number; nom: string; prenom: string; telephone: string } | null;
    vendeur: { id: number; nom: string; prenom: string };
    lignes: { id: number; quantite: number; prixUnitaire: string; produit: { id: number; nom: string } }[];
    createdAt: string;
  }
  interface VentesTerrainRPVResponse { data: VenteTerrainRPV[]; totalEnAttente: number; }
  const { data: ventesTerrainRes, refetch: refetchVentesT } =
    useApi<VentesTerrainRPVResponse>("/api/rpv/ventes-terrain");
  const ventesTerrainEnAttente = ventesTerrainRes?.data.filter(v => v.statut === "BROUILLON") ?? [];
  const ventesTerrainConfirmees = ventesTerrainRes?.data.filter(v => v.statut === "CONFIRMEE") ?? [];

  const actionVenteIdRef = React.useRef<number | null>(null);
  const [motifRefus, setMotifRefus] = React.useState("");
  const [processingVenteId, setProcessingVenteId] = React.useState<number | null>(null);

  const { mutate: doActionVente } = useMutation<unknown, { action: string; motifRefus?: string }>(
    () => actionVenteIdRef.current ? `/api/rpv/ventes-terrain/${actionVenteIdRef.current}` : "",
    "PATCH",
    { successMessage: "" }
  );

  const handleActionVente = async (id: number, action: "CONFIRMER" | "ANNULER") => {
    actionVenteIdRef.current = id;
    setProcessingVenteId(id);
    const r = await doActionVente({ action, motifRefus: motifRefus || undefined });
    if (r) { refetchVentesT(); setMotifRefus(""); }
    setProcessingVenteId(null);
    actionVenteIdRef.current = null;
  };

  // ── Mutations ────────────────────────────────────────────────────────────
  const { mutate: createProduit, loading: creatingProd } =
    useMutation<Produit, object>("/api/rpv/produits", "POST", { successMessage: "Produit créé ✓" });
  const { mutate: updateProduit, loading: updatingProd } =
    useMutation<Produit, object>(
      selectedProduit ? `/api/rpv/produits/${selectedProduit.id}` : "/api/rpv/produits",
      "PUT",
      { successMessage: "Produit modifié ✓" }
    );
  const { mutate: deleteProduit, loading: deletingProd } =
    useMutation<{ success: boolean }, object>(
      selectedProduit ? `/api/rpv/produits/${selectedProduit.id}` : "/api/rpv/produits",
      "DELETE",
      { successMessage: "Produit supprimé ✓" }
    );
  const { mutate: createMvt, loading: creatingMvt } =
    useMutation<object, object>("/api/rpv/mouvements", "POST", { successMessage: "Mouvement enregistré ✓" });
  const { mutate: createLiv, loading: creatingLiv } =
    useMutation<Livraison, object>("/api/rpv/livraisons", "POST", { successMessage: "Livraison planifiée ✓" });
  const annulerLivIdRef = React.useRef<number | null>(null);
  const { mutate: patchLiv, loading: patchLivLoading } =
    useMutation<Livraison, object>(
      () => annulerLivIdRef.current ? `/api/rpv/livraisons/${annulerLivIdRef.current}` : "/api/rpv/livraisons",
      "PATCH",
      { successMessage: "Livraison mise à jour ✓" }
    );
  const { mutate: annulerRecPack, loading: annulantRecPack } =
    useMutation<object, object>(
      selectedRecPack ? `/api/rpv/receptions-packs/${selectedRecPack.id}` : "/api/rpv/receptions-packs/0",
      "PATCH",
      { successMessage: "Livraison annulée ✓" }
    );
  const { mutate: createReappro, loading: creatingReappro } =
    useMutation<Livraison, object>("/api/rpv/livraisons", "POST", { successMessage: "Demande de réapprovisionnement créée ✓" });
  const { mutate: planifierLivPack, loading: planifiantLiv } =
    useMutation<object, object>("/api/rpv/receptions-packs", "POST", { successMessage: "Livraison planifiée ✓" });
  const { mutate: createAnomalie, loading: creatingAnomalie } =
    useMutation<object, object>("/api/rpv/anomalies", "POST", { successMessage: "Anomalie signalée ✓" });
  const { mutate: createClient, loading: creatingClient } =
    useMutation<ClientPDV, object>("/api/rpv/clients", "POST", { successMessage: "Client créé ✓" });
  const { mutate: updateClient, loading: updatingClient } =
    useMutation<ClientPDV, object>(
      selectedClient ? `/api/rpv/clients/${selectedClient.id}` : "/api/rpv/clients",
      "PUT",
      { successMessage: "Client modifié ✓" }
    );

  // Mutations Ventes & Caisse PDV
  const annulerVenteIdRef = React.useRef<number | null>(null);
  const { mutate: doAnnulerVente, loading: annulantVente } =
    useMutation<unknown, { action: string; motif: string }>(
      () => annulerVenteIdRef.current ? `/api/rpv/ventes/${annulerVenteIdRef.current}` : "",
      "PATCH",
      { successMessage: "Vente annulée ✓" }
    );
  const { mutate: doOuvrirCaisse, loading: ouvreCaisse } =
    useMutation<unknown, object>("/api/rpv/caisse-pdv", "POST", { successMessage: "Caisse ouverte ✓" });
  const { mutate: doFermerCaisse, loading: fermeCaisse } =
    useMutation<unknown, object>("/api/rpv/caisse-pdv", "PATCH", { successMessage: "Caisse fermée ✓" });
  const { mutate: doDepense, loading: enregistreDepense } =
    useMutation<unknown, object>("/api/rpv/caisse-pdv", "PATCH", { successMessage: "Dépense enregistrée ✓" });

  // ── Derived data ─────────────────────────────────────────────────────────
  const dash     = dashRes?.data;
  const produits = produitsRes?.data ?? [];
  const mvts     = mvtRes?.data ?? [];
  const livs     = livRes?.data ?? [];
  const equipe   = equipeRes?.data ?? [];
  const recPacks = recPacksRes?.data ?? [];
  const clients  = clientsRes?.data ?? [];

  const ventesRPV      = ventesRPVRes?.data ?? [];
  const caissePDV      = caissePDVRes?.data ?? null;
  const caissePDVHistorique = caissePDVRes?.historique ?? [];

  // Vendeurs dispo dans les ventes (pour filtre)
  const vendeursDispos = useMemo(() => {
    const map = new Map<number, string>();
    ventesRPV.forEach(v => map.set(v.vendeur.id, `${v.vendeur.prenom} ${v.vendeur.nom}`));
    return Array.from(map.entries()).map(([id, nom]) => ({ id, nom }));
  }, [ventesRPV]);

  const refetchAll = useCallback(() => {
    refetchDash(); refetchProduits(); refetchMvt();
    refetchLiv(); refetchVentes(); refetchCloture(); refetchEquipe();
    refetchRecPacks(); refetchClients(); refetchVentesRPV(); refetchCaissePDV();
  }, [refetchDash, refetchProduits, refetchMvt, refetchLiv, refetchVentes,
      refetchCloture, refetchEquipe, refetchRecPacks, refetchClients, refetchVentesRPV, refetchCaissePDV]);

  // ── Handlers produit ─────────────────────────────────────────────────────
  const openCreateProduit = () => {
    setFNom(""); setFPrix(""); setFDesc(""); setFAlerte("0");
    setModalProduit("create");
  };
  const openEditProduit = (p: Produit) => {
    setSelectedProduit(p);
    setFNom(p.nom); setFPrix(String(p.prixUnitaire)); setFDesc(p.description ?? "");
    setFAlerte(String(p.alerteStock));
    setModalProduit("edit");
  };
  const handleSaveProduit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalProduit === "create") {
      const r = await createProduit({ nom: fNom, prixUnitaire: Number(fPrix), description: fDesc || null, alerteStock: Number(fAlerte) });
      if (r) { setModalProduit(null); refetchProduits(); refetchDash(); }
    } else {
      const r = await updateProduit({ nom: fNom, prixUnitaire: Number(fPrix), description: fDesc || null, alerteStock: Number(fAlerte) });
      if (r) { setModalProduit(null); refetchProduits(); refetchDash(); }
    }
  };
  const handleDeleteProduit = async (p: Produit) => {
    if (!confirm(`Supprimer "${p.nom}" ? Cette action est irréversible.`)) return;
    setSelectedProduit(p);
    const r = await deleteProduit({});
    if (r) { refetchProduits(); refetchDash(); }
  };

  // ── Handlers mouvement ────────────────────────────────────────────────────
  const openMvt = (p?: Produit) => {
    setMvtProdId(p ? String(p.id) : ""); setMvtType("ENTREE"); setMvtQte(""); setMvtMotif("");
    setModalMvt(true);
  };
  const handleSaveMvt = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await createMvt({ produitId: Number(mvtProdId), type: mvtType, quantite: Number(mvtQte), motif: mvtMotif || null });
    if (r) { setModalMvt(false); refetchProduits(); refetchMvt(); refetchDash(); }
  };

  // ── Helper export CSV ─────────────────────────────────────────────────────
  // `columnTypes` (optionnel, aligné sur les colonnes) active les formats natifs
  // (monétaire / nombre / date). Le nom .csv hérité est converti en .xlsx.
  const exportCsv = (
    rows: (string | number | Date | null)[][],
    filename: string,
    columnTypes?: (XlsxColumnType | undefined)[],
  ) => {
    void exportRowsToXlsx(rows, filename.replace(/\.csv$/i, "") + ".xlsx", { columnTypes });
  };

  // ── Handlers livraisons packs ─────────────────────────────────────────────
  const openAnnulPack = (r: ReceptionPack) => { setSelectedRecPack(r); setJustifAnnul(""); setModalAnnulPack(true); };

  const closePlanifModal = () => {
    setPlanifTarget(null);
    setPlanifDate(""); setPlanifNotes(""); setPlanifLivreurNom("");
    setPlanifLignes([{ produitId: "", quantite: "1", prixUnitaire: "" }]);
  };

  const handlePlanifierLivPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planifTarget || !planifDate) return;
    const lignesValides = planifLignes.filter((l) => l.produitId && Number(l.quantite) > 0);
    if (!lignesValides.length) return;
    const r = await planifierLivPack({
      souscriptionId:     planifTarget.id,
      datePrevisionnelle: new Date(planifDate).toISOString(),
      notes:              planifNotes || null,
      livreurNom:         planifLivreurNom || null,
      lignes:             lignesValides.map((l) => ({
        produitId:    Number(l.produitId),
        quantite:     Number(l.quantite),
        prixUnitaire: l.prixUnitaire ? Number(l.prixUnitaire) : undefined,
      })),
    });
    if (r) {
      closePlanifModal();
      refetchRecPacks(); refetchSouscActives(); refetchDash();
    }
  };
  const openDetailPack = (r: ReceptionPack) => { setSelectedRecPack(r); setModalDetailPack(true); };

  const handleAnnulerRecPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!justifAnnul.trim() || justifAnnul.trim().length < 5) return;
    const r = await annulerRecPack({ action: "annuler", justification: justifAnnul.trim() });
    if (r) { setModalAnnulPack(false); refetchRecPacks(); refetchDash(); }
  };

  const handleExportRecPacks = () => {
    const rows: (string | number | Date | null)[][] = [
      ["ID", "Pack", "Client", "Statut", "Lignes", "Date prévisionnelle", "Date livraison"],
      ...recPacks.map((r) => {
        const person = r.souscription.user ?? r.souscription.client;
        return [
          r.id,
          r.souscription.pack.nom,
          person ? `${person.prenom} ${person.nom}` : "—",
          r.statut,
          r.lignes.map((l) => `${l.produit.nom}×${l.quantite}`).join(" | "),
          new Date(r.datePrevisionnelle),
          r.dateLivraison ? new Date(r.dateLivraison) : null,
        ];
      }),
    ];
    exportCsv(rows, `livraisons-clients-${new Date().toISOString().slice(0,10)}.csv`,
      ["number", undefined, undefined, undefined, undefined, "date", "date"]);
  };

  // ── Handlers réapprovisionnement ─────────────────────────────────────────
  const openReappro = () => { setRProId(""); setRQte(""); setRPartie(""); setRDate(""); setRNotes(""); setModalReappro(true); };
  const handleSaveReappro = async (e: React.FormEvent) => {
    e.preventDefault();
    const lignes = [{ produitId: Number(rProId), quantitePrevue: Number(rQte) }];
    const r = await createReappro({
      type: "RECEPTION",
      fournisseurNom: rPartie || "À définir",
      datePrevisionnelle: new Date(rDate).toISOString(),
      notes: `[RÉAPPROVISIONNEMENT] ${rNotes || ""}`.trim(),
      lignes,
    });
    if (r) { setModalReappro(false); refetchLiv(); refetchDash(); }
  };

  // ── Handlers anomalie ─────────────────────────────────────────────────────
  const openAnomalie = (p?: Produit) => {
    setAnoProId(p ? String(p.id) : ""); setAnoType("DEFECTUEUX"); setAnoQte(""); setAnoDesc("");
    setModalAnomalie(true);
  };
  const handleSaveAnomalie = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await createAnomalie({ produitId: Number(anoProId), type: anoType, quantite: Number(anoQte), description: anoDesc });
    if (r) { setModalAnomalie(false); }
  };

  // ── Handlers clients ─────────────────────────────────────────────────────
  const openCreateClient = () => {
    setFCliNom(""); setFCliPrenom(""); setFCliTel(""); setFCliAdresse("");
    setSelectedClient(null); setModalClient("create");
  };
  const openEditClient = (c: ClientPDV) => {
    setSelectedClient(c);
    setFCliNom(c.nom); setFCliPrenom(c.prenom); setFCliTel(c.telephone); setFCliAdresse(c.adresse ?? "");
    setModalClient("edit");
  };
  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalClient === "create") {
      const r = await createClient({ nom: fCliNom, prenom: fCliPrenom, telephone: fCliTel, adresse: fCliAdresse || null });
      if (r) { setModalClient(null); refetchClients(); }
    } else {
      const r = await updateClient({ nom: fCliNom, prenom: fCliPrenom, telephone: fCliTel, adresse: fCliAdresse || null });
      if (r) { setModalClient(null); refetchClients(); }
    }
  };

  // ── Handlers Ventes RPV ──────────────────────────────────────────────────
  const openAnnulVente = (v: VenteRPV) => {
    setSelectedVente(v); setJustifAnnulVente(""); setModalAnnulVente(true);
  };
  const handleAnnulerVente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!justifAnnulVente.trim() || justifAnnulVente.trim().length < 5) return;
    if (!selectedVente) return;
    annulerVenteIdRef.current = selectedVente.id;
    const r = await doAnnulerVente({ action: "ANNULER", motif: justifAnnulVente.trim() });
    if (r) { setModalAnnulVente(false); setSelectedVente(null); refetchVentesRPV(); refetchDash(); }
    annulerVenteIdRef.current = null;
  };

  const handleExportVentes = () => {
    const rows: (string | number | Date | null)[][] = [
      ["Ref", "Vendeur", "Client", "Mode paiement", "Montant", "Statut", "Date"],
      ...ventesRPV.map(v => [
        v.reference,
        `${v.vendeur.prenom} ${v.vendeur.nom}`,
        v.client ? `${v.client.prenom} ${v.client.nom}` : v.clientNom ?? "—",
        v.modePaiement,
        Number(v.montantTotal),
        v.statut,
        new Date(v.createdAt),
      ]),
    ];
    exportCsv(rows, `ventes-pdv-${new Date().toISOString().slice(0,10)}.csv`,
      [undefined, undefined, undefined, undefined, "currency", undefined, "date"]);
  };

  // ── Handlers Caisse PDV ──────────────────────────────────────────────────
  const handleOuvrirCaisse = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await doOuvrirCaisse({ fondsCaisse: Number(fondsCaisseOuverture) || 0 });
    if (r) { setModalOuvrirCaisse(false); setFondsCaisseOuverture("0"); refetchCaissePDV(); }
  };
  const handleFermerCaisse = async () => {
    if (!confirm("Confirmer la fermeture de la caisse PDV ?")) return;
    const r = await doFermerCaisse({ action: "FERMER" });
    if (r) { refetchCaissePDV(); refetchDash(); }
  };
  const handleEnregistrerDepense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depenseMontant || !depenseMotif.trim()) return;
    const avecMembre = ["SALAIRE", "AVANCE", "CARBURANT"].includes(depenseCategorie) && depenseBeneficiaire;
    const r = await doDepense({
      type: "DECAISSEMENT", montant: Number(depenseMontant), motif: depenseMotif.trim(), categorie: depenseCategorie || null,
      ...(avecMembre ? { beneficiaireId: avecMembre.id } : {}),
    });
    if (r) { setModalDepense(false); setDepenseMontant(""); setDepenseMotif(""); setDepenseCategorie(""); setDepenseBeneficiaire(null); refetchCaissePDV(); }
  };

  const handleExportClients = () => {
    const rows: (string | number | Date | null)[][] = [
      ["ID", "Nom", "Prénom", "Téléphone", "Adresse", "Souscriptions", "État"],
      ...clients.map((c) => [
        c.id, c.nom, c.prenom, c.telephone, c.adresse ?? "", c._count.souscriptionsPacks, c.etat,
      ]),
    ];
    exportCsv(rows, `clients-${new Date().toISOString().slice(0,10)}.csv`,
      ["number", undefined, undefined, undefined, undefined, "number", undefined]);
  };

  // ── Handlers livraison ────────────────────────────────────────────────────
  const openCreateLiv = () => {
    setLivType("FOURNISSEUR"); setLivPartie(""); setLivDate(""); setLivNotes("");
    setLivLignes([{ produitId: "", quantitePrevue: "" }]);
    setModalLivraison("create");
  };
  const openDetailLiv = (l: Livraison) => { setSelectedLiv(l); setModalLivraison("detail"); };

  const handleSaveLiv = async (e: React.FormEvent) => {
    e.preventDefault();
    const lignesData = livLignes.filter((l) => l.produitId && l.quantitePrevue).map((l) => ({
      produitId: Number(l.produitId), quantitePrevue: Number(l.quantitePrevue),
    }));
    const data: Record<string, unknown> = {
      type: livType, datePrevisionnelle: new Date(livDate).toISOString(),
      notes: livNotes || null,
      lignes: lignesData.map((l) => ({ produitId: l.produitId, quantiteAttendue: l.quantitePrevue })),
    };
    if (livType === "FOURNISSEUR") data.fournisseurNom = livPartie || null;
    else                           data.origineNom     = livPartie || null;
    const r = await createLiv(data);
    if (r) { setModalLivraison(null); refetchLiv(); refetchDash(); }
  };

  const handleAnnulerLiv = async (l: Livraison) => {
    if (!confirm(`Annuler la livraison ${l.reference} ?`)) return;
    annulerLivIdRef.current = l.id;
    const r = await patchLiv({ action: "annuler" });
    annulerLivIdRef.current = null;
    if (r) { refetchLiv(); refetchDash(); }
  };

  // ============================================================================
  // RENDER
  // ============================================================================

  const allTabs: { key: TabKey; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: "synthese",           label: "Synthèse",           icon: BarChart3    },
    { key: "ventes",             label: "Ventes",             icon: ShoppingCart, badge: ventesRPVRes?.stats.total },
    { key: "stock",              label: "Stock & Produits",   icon: Package      },
    { key: "livraisons",         label: "Livraisons",         icon: ShoppingBag  },
    { key: "approvisionnement",  label: "Approvisionnement",  icon: Truck        },
    { key: "reappro",            label: "Réappro (demandes)", icon: Inbox        },
    { key: "ventes-terrain",     label: "Ventes Terrain",     icon: Activity,
      badge: ventesTerrainEnAttente.length },
    { key: "caisse",             label: "Caisse PDV",         icon: Banknote     },
    { key: "clients",            label: "Clients",            icon: UserCircle   },
    { key: "equipe",             label: "Équipe",             icon: Users        },
    { key: "rapports",           label: "Rapports",           icon: Download     },
  ];
  const tabs = allTabs.filter((t) => isAllowed(t.key));

  // Réinitialise l'onglet actif si inaccessible après chargement des droits
  useEffect(() => {
    if (allowedPages && !allowedPages.includes(activeTab)) {
      const first = allTabs.find((t) => allowedPages.includes(t.key));
      if (first) setActiveTab(first.key);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedPages]);

  return (
    <div className="min-h-screen bg-[#dbe7f5] font-['DM_Sans',sans-serif] lg:flex">

      {/* ── Modals Facture ── */}
      {factureVenteId !== null && (
        <FactureModal venteDirecteId={factureVenteId} onClose={() => setFactureVenteId(null)} />
      )}
      {factureReceptionId !== null && (
        <FactureModal receptionPackId={factureReceptionId} onClose={() => setFactureReceptionId(null)} />
      )}
      {showProForma && (
        <FactureModal proFormaMode searchClientsUrl="/api/rpv/clients" searchProduitsUrl="/api/rpv/produits" onClose={() => setShowProForma(false)} />
      )}

      {/* ── Modal Annuler Vente ── */}
      {modalAnnulVente && selectedVente && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-red-50 p-2.5 rounded-xl"><XCircle className="text-red-600 w-5 h-5" /></div>
                <div>
                  <h2 className="font-bold text-slate-800">Annuler une vente</h2>
                  <p className="text-xs text-slate-400 font-mono">{selectedVente.reference}</p>
                </div>
              </div>
              <button onClick={() => setModalAnnulVente(false)} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleAnnulerVente} className="p-5 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
                <strong>Attention :</strong> l&apos;annulation est définitive. Le stock sera recrédité automatiquement.
                Le motif est horodaté et archivé dans l&apos;audit log.
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Vendeur</span>
                  <span className="font-medium">{selectedVente.vendeur.prenom} {selectedVente.vendeur.nom}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Montant</span>
                  <span className="font-bold text-emerald-600">{formatCurrency(Number(selectedVente.montantTotal))}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Statut actuel</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${venteStatutStyle[selectedVente.statut]?.bg} ${venteStatutStyle[selectedVente.statut]?.text}`}>
                    {venteStatutStyle[selectedVente.statut]?.label ?? selectedVente.statut}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Motif d&apos;annulation <span className="text-red-500">*</span></label>
                <textarea required value={justifAnnulVente} onChange={(e) => setJustifAnnulVente(e.target.value)}
                  rows={3} minLength={5} placeholder="Expliquez pourquoi vous annulez cette vente..."
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-400 bg-slate-50 resize-none" />
                <p className="text-xs text-slate-400 mt-1">{justifAnnulVente.length} / 5 min</p>
              </div>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalAnnulVente(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50">Fermer</button>
                <button type="submit" disabled={annulantVente || justifAnnulVente.trim().length < 5}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {annulantVente ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Annulation...</> : <><XCircle size={15} />Confirmer l&apos;annulation</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Ouvrir Caisse PDV ── */}
      {modalOuvrirCaisse && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-emerald-50 p-2.5 rounded-xl"><Banknote className="text-emerald-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">Ouvrir la caisse PDV</h2>
              </div>
              <button onClick={() => setModalOuvrirCaisse(false)} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleOuvrirCaisse} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Fonds de caisse initial (FCFA)</label>
                <input type="number" min="0" value={fondsCaisseOuverture} onChange={(e) => setFondsCaisseOuverture(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50" />
              </div>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalOuvrirCaisse(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={ouvreCaisse}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {ouvreCaisse ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Ouverture...</> : <><CheckCircle size={15} />Ouvrir la caisse</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Dépense / Décaissement ── */}
      {modalDepense && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-red-50 p-2.5 rounded-xl"><ArrowDownCircle className="text-red-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">Enregistrer une dépense</h2>
              </div>
              <button onClick={() => setModalDepense(false)} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleEnregistrerDepense} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Montant (FCFA) *</label>
                <input required type="number" min="1" value={depenseMontant} onChange={(e) => setDepenseMontant(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-400 bg-slate-50" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Motif *</label>
                <input required value={depenseMotif} onChange={(e) => setDepenseMotif(e.target.value)}
                  placeholder="Ex : Achat fournitures, Frais de livraison..."
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-400 bg-slate-50" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Catégorie</label>
                <select value={depenseCategorie} onChange={(e) => setDepenseCategorie(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-400 bg-slate-50">
                  <option value="">— Optionnel —</option>
                  <option value="SALAIRE">Salaire</option>
                  <option value="AVANCE">Avance</option>
                  <option value="FOURNISSEUR">Fournisseur</option>
                  <option value="CARBURANT">Carburant</option>
                  <option value="AUTRE">Autre</option>
                </select>
              </div>
              {["SALAIRE", "AVANCE", "CARBURANT"].includes(depenseCategorie) && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Membre bénéficiaire <span className="text-slate-400 font-normal">(facultatif — repris sur la fiche)</span>
                  </label>
                  <BeneficiairePicker value={depenseBeneficiaire} onChange={setDepenseBeneficiaire} />
                </div>
              )}
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalDepense(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={enregistreDepense}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {enregistreDepense ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Enregistrement...</> : <><ArrowDownCircle size={15} />Enregistrer</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Produit (créer / modifier) ── */}
      {modalProduit && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-indigo-50 p-2.5 rounded-xl"><Package className="text-indigo-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">{modalProduit === "create" ? "Nouveau produit" : `Modifier — ${selectedProduit?.nom}`}</h2>
              </div>
              <button onClick={() => setModalProduit(null)} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveProduit} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nom du produit *</label>
                  <input required value={fNom} onChange={(e) => setFNom(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50"
                    placeholder="Ex : Riz 5kg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Prix unitaire (FCFA) *</label>
                  <input required type="number" min="1" value={fPrix} onChange={(e) => setFPrix(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Seuil alerte stock</label>
                  <input type="number" min="0" value={fAlerte} onChange={(e) => setFAlerte(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                </div>
                <div className={modalProduit === "create" ? "" : "col-span-2"}>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
                  <input value={fDesc} onChange={(e) => setFDesc(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50"
                    placeholder="Optionnel" />
                </div>
              </div>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalProduit(null)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={creatingProd || updatingProd}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {(creatingProd || updatingProd)
                    ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Enregistrement...</>
                    : <><CheckCircle size={15} />{modalProduit === "create" ? "Créer" : "Enregistrer"}</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Mouvement de stock ── */}
      {modalMvt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-emerald-50 p-2.5 rounded-xl"><ArrowRightLeft className="text-emerald-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">Mouvement de stock</h2>
              </div>
              <button onClick={() => setModalMvt(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveMvt} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Produit *</label>
                <select required value={mvtProdId} onChange={(e) => setMvtProdId(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50">
                  <option value="">— Sélectionner —</option>
                  {produits.map((p) => {
                    const dispo = (p.totalStock ?? p.stock ?? 0) - (p.quantiteReservee ?? 0);
                    const parts: string[] = [`dispo : ${dispo}`];
                    if ((p.quantiteReservee ?? 0)   > 0) parts.push(`rés. : ${p.quantiteReservee}`);
                    if ((p.quantiteEnTransit ?? 0)  > 0) parts.push(`transit : ${p.quantiteEnTransit}`);
                    if ((p.quantiteEndommagee ?? 0) > 0) parts.push(`endom. : ${p.quantiteEndommagee}`);
                    return <option key={p.id} value={p.id}>{p.nom} · {parts.join(' · ')}</option>;
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Type de mouvement *</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["ENTREE", "SORTIE", "AJUSTEMENT"] as const).map((t) => (
                    <button key={t} type="button" onClick={() => setMvtType(t)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition-all ${mvtType === t ? "bg-indigo-600 text-white border-indigo-600" : "border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600"}`}>
                      {t === "ENTREE" ? "Entrée" : t === "SORTIE" ? "Sortie" : "Ajustement"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Quantité *</label>
                <input required type="number" step="0.25" min={mvtType === "AJUSTEMENT" ? undefined : "1"} value={mvtQte} onChange={(e) => setMvtQte(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50"
                  placeholder={mvtType === "AJUSTEMENT" ? "Négatif pour réduire" : "Ex : 10"} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Motif</label>
                <input value={mvtMotif} onChange={(e) => setMvtMotif(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50"
                  placeholder="Optionnel" />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setModalMvt(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={creatingMvt} className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingMvt ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Enregistrement...</> : <><CheckCircle size={15} />Valider</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Nouvelle Livraison ── */}
      {modalLivraison === "create" && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl my-4">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-sky-50 p-2.5 rounded-xl"><Truck className="text-sky-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">Planifier une réception fournisseur</h2>
              </div>
              <button onClick={() => setModalLivraison(null)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveLiv} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Type *</label>
                <div className="grid grid-cols-2 gap-2">
                  {(["FOURNISSEUR", "INTERNE"] as TypeLiv[]).map((t) => {
                    const s = livraisonTypeStyle[t];
                    return (
                      <button key={t} type="button" onClick={() => setLivType(t)}
                        className={`flex items-center gap-2 py-2.5 px-3 rounded-xl border text-sm font-semibold transition-all ${livType === t ? "bg-indigo-600 text-white border-indigo-600" : "border-slate-200 text-slate-600 hover:border-indigo-300"}`}>
                        <s.icon size={15} />{s.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {livType === "FOURNISSEUR" ? "Nom du fournisseur" : "Origine (PDV source)"}
                  </label>
                  <input value={livPartie} onChange={(e) => setLivPartie(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50"
                    placeholder="Nom ou société" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date prévisionnelle *</label>
                  <input required type="date" value={livDate} onChange={(e) => setLivDate(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <input value={livNotes} onChange={(e) => setLivNotes(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50"
                  placeholder="Instructions, adresse, etc." />
              </div>
              {/* Lignes produits */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-slate-600">Lignes produits *</label>
                  <button type="button" onClick={() => setLivLignes([...livLignes, { produitId: "", quantitePrevue: "" }])}
                    className="text-xs text-indigo-600 hover:text-indigo-700 font-semibold flex items-center gap-1">
                    <Plus size={13} /> Ajouter
                  </button>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {livLignes.map((lg, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <select value={lg.produitId}
                        onChange={(e) => setLivLignes(livLignes.map((x, j) => j === i ? { ...x, produitId: e.target.value } : x))}
                        className="flex-1 px-2 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50">
                        <option value="">— Produit —</option>
                        {produits.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
                      </select>
                      <input type="number" step="0.25" min="0.25" placeholder="Qté"
                        value={lg.quantitePrevue}
                        onChange={(e) => setLivLignes(livLignes.map((x, j) => j === i ? { ...x, quantitePrevue: e.target.value } : x))}
                        className="w-20 px-2 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                      {livLignes.length > 1 && (
                        <button type="button" onClick={() => setLivLignes(livLignes.filter((_, j) => j !== i))}
                          className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg">
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalLivraison(null)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={creatingLiv} className="flex-1 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingLiv ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Planification...</> : <><Truck size={15} />Planifier</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Détail Livraison ── */}
      {modalLivraison === "detail" && selectedLiv && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl my-4">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-slate-100 p-2.5 rounded-xl"><FileText className="text-slate-600 w-5 h-5" /></div>
                <div>
                  <p className="font-bold text-slate-800">{selectedLiv.reference}</p>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${livraisonStyle[selectedLiv.statut].bg} ${livraisonStyle[selectedLiv.statut].text}`}>
                    {livraisonStyle[selectedLiv.statut].label}
                  </span>
                </div>
              </div>
              <button onClick={() => setModalLivraison(null)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-500 mb-0.5">Type</p>
                  <p className="font-semibold text-slate-800">{livraisonTypeStyle[selectedLiv.type].label}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-500 mb-0.5">{selectedLiv.type === "FOURNISSEUR" ? "Fournisseur" : "Origine"}</p>
                  <p className="font-semibold text-slate-800">{selectedLiv.fournisseurNom ?? selectedLiv.destinataireNom ?? "—"}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-500 mb-0.5">Date prévue</p>
                  <p className="font-semibold text-slate-800">{formatDate(selectedLiv.datePrevisionnelle)}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-500 mb-0.5">Date réception</p>
                  <p className="font-semibold text-slate-800">
                    {selectedLiv.dateLivraison ? formatDate(selectedLiv.dateLivraison) : <span className="text-slate-400 text-sm italic">Non encore reçu</span>}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-500 mb-0.5">Planifié par</p>
                  <p className="font-semibold text-slate-800">{selectedLiv.planifiePar}</p>
                </div>
              </div>
              {selectedLiv.notes && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm">
                  <p className="text-xs font-semibold text-amber-700 mb-0.5">Notes</p>
                  <p className="text-amber-800">{selectedLiv.notes}</p>
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">{selectedLiv.lignes.length} ligne(s) de produits</p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedLiv.lignes.map((lg) => (
                    <div key={lg.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-4 py-2.5">
                      <p className="font-medium text-slate-800 text-sm">{lg.produit.nom}</p>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-slate-500">Prévu: <span className="font-semibold text-slate-700">{lg.quantitePrevue}</span></span>
                        {lg.quantiteRecue !== null && (
                          <span className="text-emerald-600 font-semibold">Reçu: {lg.quantiteRecue}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                {["BROUILLON", "EN_COURS"].includes(selectedLiv.statut) && (
                  <button onClick={() => { setModalLivraison(null); handleAnnulerLiv(selectedLiv); }}
                    className="py-2.5 px-4 border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-sm font-medium flex items-center gap-1.5">
                    <XCircle size={15} />Annuler la réception
                  </button>
                )}
                {!["BROUILLON", "EN_COURS"].includes(selectedLiv.statut) && (
                  <p className="text-xs text-slate-400 italic">La progression (EN_COURS → RECU → VALIDE) est gérée par la Logistique et le Magasinier.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}


      {/* ── Modal Annulation livraison pack (justification obligatoire) ── */}
      {modalAnnulPack && selectedRecPack && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-red-50 p-2.5 rounded-xl"><XCircle className="text-red-600 w-5 h-5" /></div>
                <div>
                  <h2 className="font-bold text-slate-800">Annuler la livraison</h2>
                  <p className="text-xs text-slate-500">{selectedRecPack.souscription.pack.nom}</p>
                </div>
              </div>
              <button onClick={() => setModalAnnulPack(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleAnnulerRecPack} className="p-5 space-y-4">
              <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700 flex gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                Cette action est irréversible et sera horodatée dans les logs.
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Justification obligatoire *</label>
                <textarea required minLength={5} value={justifAnnul} onChange={(e) => setJustifAnnul(e.target.value)} rows={3}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-500 bg-slate-50 resize-none"
                  placeholder="Ex : Client absent, produit indisponible, erreur de commande…" />
                <p className="text-xs text-slate-400 mt-1">{justifAnnul.length}/5 caractères minimum</p>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setModalAnnulPack(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={annulantRecPack || justifAnnul.trim().length < 5}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                  {annulantRecPack ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Annulation…</> : <><XCircle size={15} />Confirmer</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Planifier livraison pack ── */}
      {planifTarget && (() => {
        // Filtre sur le stock réellement disponible (hors réservations)
        const produitsStock = produits.filter((p) => ((p.totalStock ?? p.stock ?? 0) - (p.quantiteReservee ?? 0)) > 0);
        const totalLivraison = planifLignes.reduce((sum, l) => {
          const prix = Number(l.prixUnitaire) || produits.find((x) => x.id === Number(l.produitId))?.prixUnitaire || 0;
          return sum + prix * Number(l.quantite || 0);
        }, 0);
        const montantDejaLivre = planifTarget.montantDejaLivre;
        const montantTotalPack = planifTarget.montantTotal;
        const capaciteRestante = montantTotalPack - montantDejaLivre;
        const montantApresLiv  = montantDejaLivre + totalLivraison;
        const depasseBudget    = totalLivraison > 0 && montantApresLiv > montantTotalPack;
        const pctDejaLivre     = montantTotalPack > 0 ? Math.min(100, Math.round((montantDejaLivre / montantTotalPack) * 100)) : 0;
        const pctNouvelleLiv   = montantTotalPack > 0 ? Math.min(100 - pctDejaLivre, Math.round((totalLivraison / montantTotalPack) * 100)) : 0;
        const clientNom        = planifTarget.client ? `${planifTarget.client.prenom} ${planifTarget.client.nom}` : "—";
        const clientTel        = planifTarget.client?.telephone ?? null;

        return (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[120] flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl my-4">

              {/* En-tête */}
              <div className="flex items-center justify-between p-5 border-b border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="bg-orange-100 p-2.5 rounded-xl"><Truck className="text-orange-600 w-5 h-5" /></div>
                  <div>
                    <h2 className="font-bold text-slate-800">Planifier une livraison</h2>
                    <p className="text-xs text-slate-400">Le magasinier confirmera la sortie stock</p>
                  </div>
                </div>
                <button onClick={closePlanifModal} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
              </div>

              <form onSubmit={handlePlanifierLivPack} className="p-5 space-y-5">

                {/* Carte client + souscription */}
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">{clientNom}</p>
                      {clientTel && <p className="text-xs text-slate-500 mt-0.5">{clientTel}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-semibold px-2 py-1 rounded-full bg-orange-100 text-orange-700">
                        {planifTarget.pack.nom}
                      </span>
                      <p className={`text-xs font-medium mt-1 ${
                        planifTarget.statut === "COMPLETE" ? "text-green-600" :
                        planifTarget.statut === "ACTIF"    ? "text-blue-600"  : "text-gray-500"
                      }`}>{planifTarget.statut}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs pt-1 border-t border-orange-100">
                    <div>
                      <p className="text-orange-500 font-medium">Total pack</p>
                      <p className="font-bold text-orange-800">{montantTotalPack.toLocaleString("fr-FR")} FCFA</p>
                    </div>
                    <div>
                      <p className="text-orange-500 font-medium">Versé</p>
                      <p className="font-bold text-orange-800">{planifTarget.montantVerse.toLocaleString("fr-FR")} FCFA</p>
                    </div>
                    <div>
                      <p className="text-orange-500 font-medium">Restant dû</p>
                      <p className="font-bold text-orange-800">{planifTarget.montantRestant.toLocaleString("fr-FR")} FCFA</p>
                    </div>
                  </div>
                  {/* Jauge budget livraison */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-orange-600 font-semibold">Budget livraison</span>
                      <span className={`font-bold ${depasseBudget ? "text-red-600" : "text-orange-700"}`}>
                        Capacité restante : {capaciteRestante.toLocaleString("fr-FR")} FCFA
                      </span>
                    </div>
                    <div className="w-full bg-orange-100 rounded-full h-2.5 overflow-hidden">
                      <div className="h-full flex">
                        {pctDejaLivre > 0 && <div className="bg-emerald-500 h-full" style={{ width: `${pctDejaLivre}%` }} />}
                        {pctNouvelleLiv > 0 && (
                          <div className={`h-full ${depasseBudget ? "bg-red-500" : "bg-orange-400"}`} style={{ width: `${pctNouvelleLiv}%` }} />
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {montantDejaLivre > 0
                        ? <><span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1 align-middle" />Déjà livré : <strong>{montantDejaLivre.toLocaleString("fr-FR")} FCFA</strong></>
                        : "Première livraison"}
                    </p>
                  </div>
                </div>

                {/* Produits à livrer */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-semibold text-slate-700">Produits à livrer *</label>
                    <button type="button"
                      onClick={() => setPlanifLignes((l) => [...l, { produitId: "", quantite: "1", prixUnitaire: "" }])}
                      className="text-xs text-orange-600 hover:text-orange-700 font-semibold flex items-center gap-1">
                      <Plus size={12} /> Ajouter un produit
                    </button>
                  </div>
                  {produitsStock.length === 0 && (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      Aucun produit en stock sur votre PDV. Effectuez un réapprovisionnement avant de planifier une livraison.
                    </p>
                  )}
                  <div className="space-y-2">
                    {planifLignes.map((ligne, idx) => {
                      const produitSelec = produitsStock.find((p) => p.id === Number(ligne.produitId));
                      const prixVente = Number(ligne.prixUnitaire) || produitSelec?.prixUnitaire || 0;
                      const sousTotal = prixVente * Number(ligne.quantite || 0);
                      const prixAchat = produitSelec?.prixAchat != null ? Number(produitSelec.prixAchat) : null;
                      const marge     = prixAchat != null && prixVente > 0 ? (prixVente - prixAchat) * Number(ligne.quantite || 0) : null;
                      return (
                        <div key={idx} className="border border-slate-200 rounded-xl p-3 space-y-2 bg-slate-50">
                          {/* Ligne 1 : sélecteur produit + quantité */}
                          <div className="flex items-center gap-2">
                            <select value={ligne.produitId}
                              onChange={(e) => {
                                const p = produitsStock.find((x) => x.id === Number(e.target.value));
                                setPlanifLignes((ls) => ls.map((l, i) => i === idx
                                  ? { ...l, produitId: e.target.value, prixUnitaire: p ? String(p.prixUnitaire) : "" }
                                  : l));
                              }}
                              className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-white">
                              <option value="">— Choisir un produit —</option>
                              {produitsStock.map((p) => {
                                const dispoReel = Math.max(0, (p.totalStock ?? p.stock ?? 0) - (p.quantiteReservee ?? 0));
                                const parts: string[] = [`dispo : ${dispoReel}`];
                                if ((p.quantiteReservee ?? 0)   > 0) parts.push(`rés. : ${p.quantiteReservee}`);
                                if ((p.quantiteEnTransit ?? 0)  > 0) parts.push(`transit : ${p.quantiteEnTransit}`);
                                if ((p.quantiteEndommagee ?? 0) > 0) parts.push(`endom. : ${p.quantiteEndommagee}`);
                                return <option key={p.id} value={p.id}>{p.nom} ({parts.join(' · ')})</option>;
                              })}
                            </select>
                            <input type="number" step="0.25" min="0.25"
                              max={produitSelec ? Math.max(0, (produitSelec.totalStock ?? produitSelec.stock ?? 0) - (produitSelec.quantiteReservee ?? 0)) : undefined}
                              value={ligne.quantite}
                              onChange={(e) => setPlanifLignes((ls) => ls.map((l, i) => i === idx ? { ...l, quantite: e.target.value } : l))}
                              className="w-20 px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-white text-center"
                              placeholder="Qté" />
                            {planifLignes.length > 1 && (
                              <button type="button" onClick={() => setPlanifLignes((ls) => ls.filter((_, i) => i !== idx))}
                                className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"><X size={13} /></button>
                            )}
                          </div>
                          {/* Ligne 2 : prix de vente + sous-total + marge */}
                          {produitSelec && (
                            <div className="flex items-end gap-3">
                              <div className="flex-1">
                                <label className="text-[11px] text-slate-500 mb-0.5 block">Prix de vente au client (FCFA)</label>
                                <input type="number" min="0" step="1" value={ligne.prixUnitaire}
                                  onChange={(e) => setPlanifLignes((ls) => ls.map((l, i) => i === idx ? { ...l, prixUnitaire: e.target.value } : l))}
                                  className="w-full px-3 py-2 border-2 border-orange-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500 bg-white"
                                  placeholder={String(produitSelec.prixUnitaire)} />
                                {prixAchat != null && (
                                  <p className="text-[10px] text-slate-400 mt-0.5">Prix achat : {prixAchat.toLocaleString("fr-FR")} FCFA/u.</p>
                                )}
                              </div>
                              <div className="text-right shrink-0 pb-1">
                                <p className="text-[11px] text-slate-400">Sous-total</p>
                                <p className="font-bold text-orange-700 text-sm">{sousTotal.toLocaleString("fr-FR")} FCFA</p>
                                {marge != null && (
                                  <p className={`text-[11px] font-semibold ${marge >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                                    Marge : {marge >= 0 ? "+" : ""}{marge.toLocaleString("fr-FR")} FCFA
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Récapitulatif total + alerte */}
                  {totalLivraison > 0 && (
                    <div className={`mt-3 rounded-xl px-4 py-3 border ${depasseBudget ? "bg-red-50 border-red-300" : "bg-slate-50 border-slate-200"}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-600">Total cette livraison</span>
                        <span className={`text-base font-bold ${depasseBudget ? "text-red-600" : "text-orange-700"}`}>
                          {totalLivraison.toLocaleString("fr-FR")} FCFA
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-1 border-t border-dashed border-slate-200 pt-1.5">
                        <span className="text-xs text-slate-500">Cumul (déjà livré + cette livraison)</span>
                        <span className={`text-xs font-bold ${depasseBudget ? "text-red-600" : "text-emerald-600"}`}>
                          {montantApresLiv.toLocaleString("fr-FR")} / {montantTotalPack.toLocaleString("fr-FR")} FCFA
                        </span>
                      </div>
                      {depasseBudget && (
                        <div className="mt-2 flex items-start gap-2 bg-red-100 rounded-lg px-3 py-2">
                          <AlertTriangle size={14} className="text-red-600 mt-0.5 shrink-0" />
                          <p className="text-xs text-red-700 font-medium">
                            Dépassement de {(montantApresLiv - montantTotalPack).toLocaleString("fr-FR")} FCFA. Réduisez les quantités ou les prix.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Date prévisionnelle + Livreur */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Date prévisionnelle *</label>
                    <input required type="date" value={planifDate}
                      onChange={(e) => setPlanifDate(e.target.value)}
                      min={new Date().toISOString().slice(0, 10)}
                      className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-slate-50" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du livreur (optionnel)</label>
                    <input type="text" value={planifLivreurNom}
                      onChange={(e) => setPlanifLivreurNom(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-slate-50"
                      placeholder="Nom du livreur…" />
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes pour le magasinier (optionnel)</label>
                  <textarea rows={2} value={planifNotes} onChange={(e) => setPlanifNotes(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-slate-50 resize-none"
                    placeholder="Instructions de livraison, adresse, horaire…" />
                </div>

                <div className="flex gap-3 pt-1">
                  <button type="button" onClick={closePlanifModal}
                    className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50">
                    {t('btn_cancel')}
                  </button>
                  <button type="submit"
                    disabled={planifiantLiv || planifLignes.every((l) => !l.produitId) || depasseBudget}
                    className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors">
                    {planifiantLiv ? "Planification…" : "Planifier la livraison"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ── Modal Détail livraison pack ── */}
      {modalDetailPack && selectedRecPack && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl my-4">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-sky-50 p-2.5 rounded-xl"><ShoppingBag className="text-sky-600 w-5 h-5" /></div>
                <div>
                  <p className="font-bold text-slate-800">{selectedRecPack.souscription.pack.nom}</p>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${selectedRecPack.statut === "LIVREE" ? "bg-emerald-100 text-emerald-700" : selectedRecPack.statut === "ANNULEE" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                    {selectedRecPack.statut === "LIVREE" ? "Livrée" : selectedRecPack.statut === "ANNULEE" ? "Annulée" : "Planifiée"}
                  </span>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => window.print()} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg" title="Imprimer"><Printer size={16} /></button>
                <button onClick={() => setModalDetailPack(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
              </div>
            </div>
            <div className="p-5 space-y-4">
              {(() => { const p = selectedRecPack.souscription.user ?? selectedRecPack.souscription.client; return p ? (
                <div className="bg-slate-50 rounded-xl p-3 flex items-center gap-3">
                  <div className="w-9 h-9 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 font-bold text-xs">{p.prenom[0]}{p.nom[0]}</div>
                  <div><p className="font-semibold text-slate-800">{p.prenom} {p.nom}</p><p className="text-xs text-slate-400">{p.telephone}</p></div>
                </div>
              ) : null; })()}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-50 rounded-xl p-3"><p className="text-xs text-slate-500 mb-0.5">Date prévue</p><p className="font-semibold">{formatDate(selectedRecPack.datePrevisionnelle)}</p></div>
                <div className="bg-slate-50 rounded-xl p-3"><p className="text-xs text-slate-500 mb-0.5">Date livraison</p><p className="font-semibold">{selectedRecPack.dateLivraison ? formatDate(selectedRecPack.dateLivraison) : "—"}</p></div>
                {selectedRecPack.livreurNom && <div className="bg-slate-50 rounded-xl p-3 col-span-2"><p className="text-xs text-slate-500 mb-0.5">Livreur</p><p className="font-semibold">{selectedRecPack.livreurNom}</p></div>}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">{selectedRecPack.lignes.length} produit(s)</p>
                <div className="space-y-2">
                  {selectedRecPack.lignes.map((l) => (
                    <div key={l.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-4 py-2.5">
                      <p className="font-medium text-slate-800 text-sm">{l.produit.nom}</p>
                      <div className="flex gap-3 text-sm">
                        <span className="text-slate-500">Qté : <span className="font-bold text-slate-700">{l.quantite}</span></span>
                        <span className="text-slate-500">{formatCurrency(Number(l.prixUnitaire))}/u</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {selectedRecPack.notes && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
                  <p className="font-semibold mb-1">Notes</p>{selectedRecPack.notes}
                </div>
              )}
              {selectedRecPack.statut === "PLANIFIEE" && (
                <button onClick={() => { setModalDetailPack(false); openAnnulPack(selectedRecPack); }}
                  className="w-full py-2.5 border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl text-sm font-medium flex items-center justify-center gap-2">
                  <XCircle size={15} />Annuler cette livraison
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Réapprovisionnement ── */}
      {modalReappro && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-violet-50 p-2.5 rounded-xl"><RefreshCw className="text-violet-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">Demande de réapprovisionnement</h2>
              </div>
              <button onClick={() => setModalReappro(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveReappro} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Produit *</label>
                <select required value={rProId} onChange={(e) => setRProId(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-slate-50">
                  <option value="">— Sélectionner un produit —</option>
                  {produits.map((p) => <option key={p.id} value={p.id}>{p.nom} (stock : {p.stock})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Quantité souhaitée *</label>
                  <input required type="number" step="0.25" min="0.25" value={rQte} onChange={(e) => setRQte(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-slate-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date souhaitée *</label>
                  <input required type="date" value={rDate} onChange={(e) => setRDate(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-slate-50" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Fournisseur préféré</label>
                <input value={rPartie} onChange={(e) => setRPartie(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-slate-50"
                  placeholder="Nom ou société (optionnel)" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <input value={rNotes} onChange={(e) => setRNotes(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-slate-50"
                  placeholder="Raison, urgence, etc." />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setModalReappro(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={creatingReappro} className="flex-1 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingReappro ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Envoi…</> : <><RefreshCw size={15} />Envoyer</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Signaler anomalie ── */}
      {modalAnomalie && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-orange-50 p-2.5 rounded-xl"><Wrench className="text-orange-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">Signaler un produit</h2>
              </div>
              <button onClick={() => setModalAnomalie(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveAnomalie} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Produit *</label>
                <select required value={anoProId} onChange={(e) => setAnoProId(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-slate-50">
                  <option value="">— Sélectionner —</option>
                  {produits.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Type d&apos;anomalie *</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["DEFECTUEUX","MANQUANT","SURPLUS"] as const).map((t) => (
                    <button key={t} type="button" onClick={() => setAnoType(t)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition-all ${anoType === t ? "bg-orange-600 text-white border-orange-600" : "border-slate-200 text-slate-600 hover:border-orange-300"}`}>
                      {t === "DEFECTUEUX" ? "Endommagé" : t === "MANQUANT" ? "Manquant" : "Surplus"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Quantité concernée *</label>
                <input required type="number" step="0.25" min="0.25" value={anoQte} onChange={(e) => setAnoQte(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-slate-50" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Description *</label>
                <textarea required rows={3} value={anoDesc} onChange={(e) => setAnoDesc(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-slate-50 resize-none"
                  placeholder="Décrivez l'anomalie constatée…" />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setModalAnomalie(false)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={creatingAnomalie} className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingAnomalie ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Envoi…</> : <><Wrench size={15} />Signaler</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal Client (créer / modifier) ── */}
      {modalClient && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-indigo-50 p-2.5 rounded-xl"><UserCircle className="text-indigo-600 w-5 h-5" /></div>
                <h2 className="font-bold text-slate-800">{modalClient === "create" ? "Nouveau client" : `Modifier — ${selectedClient?.prenom} ${selectedClient?.nom}`}</h2>
              </div>
              <button onClick={() => setModalClient(null)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveClient} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Prénom *</label>
                  <input required value={fCliPrenom} onChange={(e) => setFCliPrenom(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nom *</label>
                  <input required value={fCliNom} onChange={(e) => setFCliNom(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Téléphone *</label>
                  <input required value={fCliTel} onChange={(e) => setFCliTel(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50"
                    placeholder="+225 07 00 00 00 00" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Adresse</label>
                  <input value={fCliAdresse} onChange={(e) => setFCliAdresse(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50"
                    placeholder="Optionnel" />
                </div>
              </div>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalClient(null)} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm hover:bg-slate-50">{t('btn_cancel')}</button>
                <button type="submit" disabled={creatingClient || updatingClient}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                  {(creatingClient || updatingClient) ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Enregistrement…</> : <><CheckCircle size={15} />{modalClient === "create" ? "Créer" : "Enregistrer"}</>}
                </button>
              </div>
            </form>
          </div>
        </div>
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
            <div className="w-8 h-8 bg-white/15 rounded-lg flex items-center justify-center shadow-inner flex-shrink-0">
              <MapPin className="w-4 h-4 text-white" />
            </div>
            <h1 className="text-base font-bold truncate">
              {t("role_rpv_title")}
            </h1>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white/70 hover:text-white flex-shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {tabs.map(({ key, label, icon: Icon, badge }) => (
            <button
              key={key}
              onClick={() => { setActiveTab(key); setSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                activeTab === key
                  ? "bg-white/15 text-white shadow-inner"
                  : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon size={17} />
              <span className="flex-1 text-left">{label}</span>
              {badge !== undefined && badge > 0 && (
                <span className="text-xs font-bold px-1.5 py-0.5 rounded-full bg-white/20 text-white">{badge}</span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      {/* Colonne principale */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="topbar-couleur shadow-sm border-b border-slate-200 sticky top-0 z-30">
          <div className="px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16 gap-2 flex-wrap py-2">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 text-slate-500 hover:text-slate-700"
              >
                <Menu size={22} />
              </button>
              <div className="flex items-center gap-2 flex-wrap justify-end ml-auto">
                <button onClick={refetchAll} className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg" title="Actualiser">
                  <RefreshCw size={18} />
                </button>
                <Link href="/dashboard/user/responsablesPointDeVente/centre-commandement"
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-indigo-200 text-indigo-700 rounded-xl text-sm font-medium hover:bg-indigo-50 transition-colors">
                  <LayoutGrid size={15} />Centre de commandement
                </Link>
                <Link href="/dashboard/user/responsablesPointDeVente/bordereaux-remise"
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-orange-200 text-orange-700 rounded-xl text-sm font-medium hover:bg-orange-50 transition-colors">
                  <Stamp size={15} />Bordereaux à viser
                </Link>
                <Link href="/dashboard/user/responsablesPointDeVente/bons-sortie"
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-indigo-200 text-indigo-700 rounded-xl text-sm font-medium hover:bg-indigo-50 transition-colors">
                  <PackageMinus size={15} />Bons de sortie
                </Link>
                <Link href="/dashboard/user/responsablesPointDeVente/credits"
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-blue-200 text-blue-700 rounded-xl text-sm font-medium hover:bg-blue-50 transition-colors">
                  <CreditCard size={15} />Crédits clients
                </Link>
                {activeTab === "stock" && stockSub === "inventaire" && (
                  <>
                    <button onClick={() => openAnomalie()} className="flex items-center gap-1.5 px-3 py-2 bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 rounded-xl text-sm font-medium transition-colors">
                      <Wrench size={15} />Signaler
                    </button>
                    <button onClick={openReappro} className="flex items-center gap-1.5 px-3 py-2 bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100 rounded-xl text-sm font-medium transition-colors">
                      <RefreshCw size={15} />Réappro
                    </button>
                    <button onClick={() => openMvt()} className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-xl text-sm font-medium transition-colors">
                      <ArrowRightLeft size={15} />Mouvement
                    </button>
                    <button onClick={openCreateProduit} className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors">
                      <Plus size={15} />Nouveau produit
                    </button>
                  </>
                )}
                {activeTab === "approvisionnement" && (
                  <button onClick={openCreateLiv} className="flex items-center gap-1.5 px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors">
                    <Plus size={15} />Planifier réception
                  </button>
                )}
                {activeTab === "livraisons" && (
                  <button onClick={handleExportRecPacks} className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-xl text-sm font-medium transition-colors">
                    <Download size={15} />Exporter CSV
                  </button>
                )}
                {activeTab === "clients" && (
                  <>
                    <button onClick={handleExportClients} className="flex items-center gap-1.5 px-3 py-2 bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-sm font-medium transition-colors">
                      <Download size={15} />Exporter
                    </button>
                    <button onClick={openCreateClient} className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors">
                      <UserPlus size={15} />Nouveau client
                    </button>
                  </>
                )}
                <UserPdvBadge />
                <MessagesLink />
                <CongesNavButton />
                <NotificationBell href="/dashboard/user/notifications" />
                <AccountMenuButton settingsHref="/dashboard/user/parametres" catalogueHref="/dashboard/user/catalogue" inline />
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1600px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        {/* Alertes stock urgentes (uniquement sur l'onglet par défaut, déjà reprises dans son contenu) */}
        {activeTab === "synthese" && (dash?.stock.alertesProduits.filter((p) => p.stock === 0) ?? []).length > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <Archive className="text-red-500 w-5 h-5 shrink-0" />
            <p className="text-red-700 text-sm font-medium">
              <strong>{dash!.stock.alertesProduits.filter((p) => p.stock === 0).length} produit(s) en rupture</strong>
              {" "}— {dash!.stock.alertesProduits.filter((p) => p.stock === 0).map((p) => p.nom).join(", ")}
            </p>
          </div>
        )}

        {/* =====================================================================
            TAB : SYNTHÈSE
        ===================================================================== */}
        {activeTab === "synthese" && (
          <div className="space-y-5">
            {/* KPIs — ligne 1 */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="CA du jour"          value={formatCurrency(dash?.ventes.montant ?? 0)}                icon={ShoppingCart} color="text-sky-500"     bg="bg-sky-50"    sub={`${dash?.ventes.total ?? 0} versements`} />
              <KpiCard label="CA semaine (7j)"     value={formatCurrency(dash?.ventes.semaine?.montant ?? 0)}       icon={TrendingUp}   color="text-emerald-500" bg="bg-emerald-50" sub={`${dash?.ventes.semaine?.total ?? 0} versements`} />
              <KpiCard label="CA mois en cours"    value={formatCurrency(dash?.ventes.mois?.montant ?? 0)}          icon={CalendarDays} color="text-violet-500"  bg="bg-violet-50"  sub={`${dash?.ventes.mois?.total ?? 0} versements`} />
              <KpiCard label="Valeur stock"         value={formatCurrency(dash?.stock.valeurStock ?? 0)}             icon={Boxes}        color="text-indigo-500"  bg="bg-indigo-50" sub={`${dash?.stock.total ?? 0} produits`} />
            </div>
            {/* KPIs — ligne 2 */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="Approvisionnements"   value={String((dash?.livraisons.brouillon ?? 0) + (dash?.livraisons.enCours ?? 0))} icon={Truck}         color="text-sky-500"    bg="bg-sky-50"    sub="réceptions en cours" />
              <KpiCard label="Alertes stock"        value={String((dash?.stock.enRupture ?? 0) + (dash?.stock.stockFaible ?? 0))}       icon={AlertTriangle} color="text-amber-500"  bg="bg-amber-50"  sub={`${dash?.stock.enRupture ?? 0} rupture · ${dash?.stock.stockFaible ?? 0} faible`} />
              <KpiCard label="Caisses ouvertes"     value={String(dash?.sessionsCaisses?.length ?? 0)}                                  icon={Lock}          color="text-teal-500"   bg="bg-teal-50"   sub={dash?.sessionsCaisses?.length ? "session(s) active(s)" : "aucune session active"} />
              <KpiCard label="Produits livrés (30j)" value={String((dash?.topProduitsLivres ?? []).reduce((s,p) => s + p.quantite, 0))} icon={Star}          color="text-orange-500" bg="bg-orange-50" sub={`${(dash?.topProduitsLivres ?? []).length} produit(s) concerné(s)`} />
            </div>

            {/* 3 colonnes principales */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Ventes du jour + graphique */}
              <div className="lg:col-span-2 space-y-5">
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2"><BarChart3 size={18} className="text-indigo-600" />Ventes par heure</h3>
                    <button onClick={() => setActiveTab("caisse")} className="text-xs text-indigo-600 hover:text-indigo-700 font-medium">Supervision →</button>
                  </div>
                  <MiniBarChart data={dash?.ventes.evolution ?? []} />
                </div>
                {/* Dernières ventes */}
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                  <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><Clock size={17} className="text-slate-500" />Dernières ventes</h3>
                  <div className="space-y-2">
                    {(dash?.ventes.recentes ?? []).map((v) => (
                      <div key={`${v.type}-${v.id}`} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${v.type === "VERSEMENT" ? "bg-violet-50" : "bg-sky-50"}`}>
                            {v.type === "VERSEMENT" ? <CreditCard size={13} className="text-violet-600" /> : <ShoppingCart size={13} className="text-sky-600" />}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{v.produitNom}</p>
                            <p className="text-xs text-slate-400">{v.clientNom} · {v.heure} · <span className={v.type === "VERSEMENT" ? "text-violet-500" : "text-sky-500"}>{v.type === "VERSEMENT" ? "Versement pack" : "Vente directe"}</span></p>
                          </div>
                        </div>
                        <span className="text-sm font-bold text-emerald-600">{formatCurrency(v.montant)}</span>
                      </div>
                    ))}
                    {!dash?.ventes.recentes.length && <p className="text-center py-6 text-slate-400 text-sm">Aucune vente aujourd&apos;hui</p>}
                  </div>
                </div>
              </div>

              {/* Colonne droite */}
              <div className="space-y-5">
                {/* Alertes produits */}
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                  <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><AlertTriangle size={17} className="text-amber-500" />Alertes stock</h3>
                  <div className="space-y-2">
                    {(dash?.stock.alertesProduits ?? []).slice(0, 6).map((p) => {
                      const s = p.stock === 0 ? "RUPTURE" : "STOCK_FAIBLE";
                      return (
                        <div key={p.id} className="flex items-center justify-between py-1.5">
                          <p className="text-sm font-medium text-slate-700 truncate flex-1">{p.nom}</p>
                          <span className={`ml-2 text-xs font-semibold px-2 py-0.5 rounded-full ${stockStyle[s as StatutStock].bg} ${stockStyle[s as StatutStock].text}`}>{p.stock}</span>
                        </div>
                      );
                    })}
                    {!(dash?.stock.alertesProduits ?? []).length && <p className="text-center py-4 text-slate-400 text-sm">Aucune alerte</p>}
                  </div>
                  <button onClick={() => { setActiveTab("stock"); setFiltreProduit("RUPTURE"); }} className="mt-3 w-full py-2 text-xs font-medium text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors">
                    Voir le stock complet →
                  </button>
                </div>

                {/* Livraisons prochaines */}
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                  <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><Truck size={17} className="text-sky-500" />Approvisionnements actifs</h3>
                  <div className="space-y-2">
                    {(dash?.livraisons.prochaines ?? []).map((l) => {
                      const ts = livraisonTypeStyle[l.type as TypeLiv] ?? { bg: "bg-slate-100", text: "text-slate-600", label: l.type, icon: Package };
                      const ss = livraisonStyle[l.statut as StatutLiv] ?? { bg: "bg-slate-100", text: "text-slate-600", label: l.statut };
                      const TsIcon = ts.icon;
                      return (
                        <div key={l.id} className="bg-slate-50 rounded-xl px-3 py-2.5">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-mono text-slate-500">{l.reference}</span>
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${ss.bg} ${ss.text}`}>{ss.label}</span>
                          </div>
                          <p className="text-sm font-medium text-slate-700 flex items-center gap-1.5"><TsIcon size={13} className={ts.text} />{l.partieNom}</p>
                          <p className="text-xs text-slate-400 mt-0.5">{formatDate(l.datePrevisionnelle)} · {l.nbLignes} produit(s)</p>
                        </div>
                      );
                    })}
                    {!(dash?.livraisons.prochaines ?? []).length && <p className="text-center py-4 text-slate-400 text-sm">Aucun approvisionnement actif</p>}
                  </div>
                  <button onClick={() => setActiveTab("approvisionnement")} className="mt-3 w-full py-2 text-xs font-medium text-sky-600 hover:text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-xl transition-colors">
                    Gérer l&apos;approvisionnement →
                  </button>
                </div>

                {/* Derniers mouvements */}
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                  <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><ArrowRightLeft size={17} className="text-slate-500" />Mouvements récents</h3>
                  <div className="space-y-2">
                    {(dash?.mouvementsRecents ?? []).map((m) => {
                      const ms = mvtStyle[m.type as keyof typeof mvtStyle];
                      return (
                        <div key={m.id} className="flex items-center gap-2.5">
                          <div className={`p-1.5 rounded-lg ${ms.bg}`}><ms.icon size={13} className={ms.text} /></div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-slate-700 truncate">{m.produitNom}</p>
                            <p className="text-xs text-slate-400">{ms.label} ×{m.quantite}</p>
                          </div>
                          <span className="text-xs text-slate-400 shrink-0">{new Date(m.dateMouvement).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Top produits livrés + Statut caisses + Activités */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Top produits livrés */}
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><Star size={17} className="text-orange-500" />Top produits livrés (30j)</h3>
                <div className="space-y-2">
                  {(dash?.topProduitsLivres ?? []).map((p, i) => (
                    <div key={p.produitId} className="flex items-center gap-3">
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${i === 0 ? "bg-amber-400 text-white" : i === 1 ? "bg-slate-300 text-slate-700" : "bg-orange-200 text-orange-700"}`}>{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-700 truncate">{p.nom}</p>
                        <p className="text-xs text-slate-400">{p.nbLivraisons} livraison(s)</p>
                      </div>
                      <span className="text-sm font-bold text-orange-600">{p.quantite} u.</span>
                    </div>
                  ))}
                  {!(dash?.topProduitsLivres ?? []).length && <p className="text-center py-4 text-slate-400 text-sm">Aucune livraison ce mois</p>}
                </div>
                <button onClick={() => setActiveTab("livraisons")} className="mt-3 w-full py-2 text-xs font-medium text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 rounded-xl transition-colors">
                  Voir toutes les livraisons →
                </button>
              </div>

              {/* Statut des caisses */}
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><Lock size={17} className="text-teal-500" />Statut des caisses</h3>
                {(dash?.sessionsCaisses ?? []).length > 0 ? (
                  <div className="space-y-2">
                    {(dash?.sessionsCaisses ?? []).map((s) => (
                      <div key={s.id} className="flex items-center justify-between bg-teal-50 border border-teal-100 rounded-xl px-3 py-2.5">
                        <div>
                          <p className="text-sm font-semibold text-slate-800">{s.caissierNom}</p>
                          <p className="text-xs text-slate-400">{new Date(s.dateOuverture).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</p>
                        </div>
                        <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${s.statut === "OUVERTE" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                          {s.statut === "OUVERTE" ? "Ouverte" : "Suspendue"}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-6 text-slate-400">
                    <Lock size={28} className="mb-2 opacity-30" />
                    <p className="text-sm">Aucune caisse ouverte</p>
                  </div>
                )}
                <button onClick={() => setActiveTab("caisse")} className="mt-3 w-full py-2 text-xs font-medium text-teal-600 hover:text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors">
                  Supervision caisse →
                </button>
              </div>

              {/* Activités récentes */}
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
                <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><Activity size={17} className="text-indigo-500" />Activités récentes</h3>
                <div className="space-y-2">
                  {(dash?.activitesRecentes ?? []).slice(0, 6).map((a) => (
                    <div key={a.id} className="flex items-start gap-2.5">
                      <div className="w-6 h-6 bg-indigo-50 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                        <Activity size={11} className="text-indigo-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-700 truncate">{a.action.split("|")[0].trim()}</p>
                        <p className="text-xs text-slate-400">{a.userNom} · {new Date(a.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}</p>
                      </div>
                    </div>
                  ))}
                  {!(dash?.activitesRecentes ?? []).length && <p className="text-center py-4 text-slate-400 text-sm">Aucune activité récente</p>}
                </div>
              </div>
            </div>

            {/* Stats équipe */}
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
              <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2"><Users size={18} className="text-slate-600" />Composition de l&apos;équipe</h3>
              <div className="flex flex-wrap gap-3">
                {Object.entries(dash?.equipe ?? {}).filter(([, v]) => v > 0).map(([role, count]) => (
                  <div key={role} className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold ${roleColors[role] ?? "bg-slate-100 text-slate-700"}`}>
                    <span>{count}</span>
                    <span>{roleLabels[role] ?? role}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB : STOCK & PRODUITS
        ===================================================================== */}
        {activeTab === "stock" && (
          <div className="space-y-4">
            {/* Sub-tabs */}
            <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
              {(["inventaire", "journal"] as StockSub[]).map((s) => (
                <button key={s} onClick={() => setStockSub(s)}
                  className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all capitalize ${stockSub === s ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                  {s === "inventaire" ? "Inventaire" : "Journal mouvements"}
                </button>
              ))}
            </div>

            {/* ── Inventaire ── */}
            {stockSub === "inventaire" && (
              <>
                {/* Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: "Total produits",  value: String(produitsRes?.stats.totalProduits ?? 0),               color: "text-indigo-600" },
                    { label: "En stock",         value: String((produitsRes?.stats.totalProduits ?? 0) - (produitsRes?.stats.enRupture ?? 0) - (produitsRes?.stats.stockFaible ?? 0)), color: "text-emerald-600" },
                    { label: "Stock faible",     value: String(produitsRes?.stats.stockFaible ?? 0),                 color: "text-amber-600" },
                    { label: "Valeur totale",    value: formatCurrency(produitsRes?.stats.valeurTotale ?? 0),         color: "text-violet-600" },
                  ].map((s) => (
                    <div key={s.label} className="bg-white rounded-xl p-4 shadow-sm border border-slate-200/60">
                      <p className="text-xs text-slate-500">{s.label}</p>
                      <p className={`text-xl font-bold ${s.color} mt-1`}>{s.value}</p>
                    </div>
                  ))}
                </div>

                {/* Filtres */}
                <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/60 flex flex-wrap gap-3 items-center">
                  <div className="flex-1 min-w-[180px] relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input type="text" placeholder="Rechercher un produit..." value={searchProduit}
                      onChange={(e) => { setSearchProduit(e.target.value); setProdPage(1); }}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                  </div>
                  <div className="flex gap-2">
                    {["", "EN_STOCK", "STOCK_FAIBLE", "RUPTURE"].map((f) => (
                      <button key={f} onClick={() => { setFiltreProduit(f); setProdPage(1); }}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${filtreProduit === f ? "bg-indigo-600 text-white border-indigo-600" : "border-slate-200 text-slate-600 hover:border-indigo-300"}`}>
                        {f === "" ? "Tous" : f === "EN_STOCK" ? "En stock" : f === "STOCK_FAIBLE" ? "Faible" : "Rupture"}
                      </button>
                    ))}
                  </div>
                  <Filter size={15} className="text-slate-400" />
                </div>

                {/* Table produits */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          {["Produit", "Stock", "Niveau", "Prix unit.", "Valeur", "Statut", ""].map((h) => (
                            <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {produits.map((p) => {
                          const s  = statutStock(p.stock, p.alerteStock);
                          const st = stockStyle[s];
                          const pct = p.alerteStock > 0 ? Math.min((p.stock / (p.alerteStock * 2)) * 100, 100) : (p.stock > 0 ? 100 : 0);
                          return (
                            <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-5 py-3.5">
                                <p className="font-semibold text-slate-800">{p.nom}</p>
                                {p.description && <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[200px]">{p.description}</p>}
                              </td>
                              <td className="px-5 py-3.5">
                                <p className={`font-bold text-lg ${s === "RUPTURE" ? "text-red-600" : "text-emerald-700"}`}>{p.totalStock ?? p.stock}</p>
                                <div className="mt-0.5 space-y-0.5">
                                  {(p.quantiteReservee ?? 0) > 0 && <p className="text-xs text-amber-600">+{p.quantiteReservee} rés.</p>}
                                  {(p.quantiteEnTransit ?? 0) > 0 && <p className="text-xs text-sky-600">+{p.quantiteEnTransit} transit</p>}
                                  {(p.quantiteEndommagee ?? 0) > 0 && <p className="text-xs text-red-500">{p.quantiteEndommagee} endom.</p>}
                                  {p.stockTheorique !== undefined && <p className="text-xs text-slate-400">Théo. : {p.stockTheorique}</p>}
                                </div>
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="w-24">
                                  <div className="flex justify-between text-[10px] text-slate-400 mb-1"><span>0</span><span>Seuil:{p.alerteStock}</span></div>
                                  <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                    <div className={`h-full ${st.bar} rounded-full`} style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3.5 text-sm font-semibold text-slate-700">{formatCurrency(p.prixUnitaire)}</td>
                              <td className="px-5 py-3.5 font-bold text-slate-800">
                                {formatCurrency((p.totalStock ?? p.stock) * (p.prixAchat ?? p.prixUnitaire))}
                              </td>
                              <td className="px-5 py-3.5">
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${st.bg} ${st.text}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />{st.label}
                                </span>
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-1">
                                  <button onClick={() => openMvt(p)} title="Mouvement" className="p-1.5 text-emerald-500 hover:bg-emerald-50 rounded-lg transition-colors"><ArrowRightLeft size={14} /></button>
                                  <button onClick={() => openEditProduit(p)} title="Modifier" className="p-1.5 text-indigo-500 hover:bg-indigo-50 rounded-lg transition-colors"><Pencil size={14} /></button>
                                  <button onClick={() => handleDeleteProduit(p)} disabled={deletingProd} title="Supprimer" className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"><Trash2 size={14} /></button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {produits.length === 0 && (
                          <tr><td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {/* Pagination */}
                  {produitsRes?.meta && produitsRes.meta.totalPages > 1 && (
                    <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                      <p className="text-sm text-slate-400">Page {produitsRes.meta.page}/{produitsRes.meta.totalPages} ({produitsRes.meta.total})</p>
                      <div className="flex items-center gap-2">
                        <button onClick={() => setProdPage((p) => Math.max(1, p - 1))} disabled={prodPage <= 1} className="p-1.5 border border-slate-200 rounded-lg text-slate-500 hover:bg-slate-50 disabled:opacity-40"><ChevronLeft size={15} /></button>
                        <span className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-sm">{prodPage}</span>
                        <button onClick={() => setProdPage((p) => Math.min(produitsRes.meta.totalPages, p + 1))} disabled={prodPage >= produitsRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg text-slate-500 hover:bg-slate-50 disabled:opacity-40"><ChevronRight size={15} /></button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ── Journal Mouvements ── */}
            {stockSub === "journal" && (
              <>
                {/* Stats 30j */}
                <div className="grid grid-cols-3 gap-4">
                  {[
                    { label: "Entrées (30j)",     val: mvtRes?.stats.entrees30j,      color: "text-emerald-600", bg: "bg-emerald-50", icon: ArrowUpCircle   },
                    { label: "Sorties (30j)",      val: mvtRes?.stats.sorties30j,      color: "text-red-600",     bg: "bg-red-50",     icon: ArrowDownCircle},
                    { label: "Ajustements (30j)",  val: mvtRes?.stats.ajustements30j,  color: "text-amber-600",   bg: "bg-amber-50",   icon: ArrowRightLeft },
                  ].map(({ label, val, color, bg, icon: Icon }) => (
                    <div key={label} className="bg-white rounded-xl p-4 shadow-sm border border-slate-200/60 flex items-center gap-3">
                      <div className={`${bg} p-2.5 rounded-xl`}><Icon className={`${color} w-5 h-5`} /></div>
                      <div>
                        <p className="text-xs text-slate-500">{label}</p>
                        <p className={`text-xl font-bold ${color}`}>{val?.count ?? 0} op. · {val?.quantite ?? 0} u.</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Filtres mouvements */}
                <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/60 flex flex-wrap gap-3">
                  <div className="flex-1 min-w-[180px] relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input type="text" placeholder="Produit, motif, référence..." value={searchMvt}
                      onChange={(e) => { setSearchMvt(e.target.value); setMvtPage(1); }}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                  </div>
                  <div className="flex gap-2">
                    {["", "ENTREE", "SORTIE", "AJUSTEMENT"].map((f) => (
                      <button key={f} onClick={() => { setFiltreTypeMvt(f); setMvtPage(1); }}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${filtreTypeMvt === f ? "bg-indigo-600 text-white border-indigo-600" : "border-slate-200 text-slate-600 hover:border-indigo-300"}`}>
                        {f === "" ? "Tous" : f === "ENTREE" ? "Entrées" : f === "SORTIE" ? "Sorties" : "Ajustements"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Table mouvements */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          {["Référence", "Produit", "Type", "Qté", "Motif", "Date"].map((h) => (
                            <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {mvts.map((m) => {
                          const ms = mvtStyle[m.type];
                          return (
                            <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-5 py-3.5 font-mono text-xs text-slate-400">{m.reference.slice(0, 16)}…</td>
                              <td className="px-5 py-3.5 font-semibold text-slate-800">{m.produit.nom}</td>
                              <td className="px-5 py-3.5">
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${ms.bg} ${ms.text}`}>
                                  <ms.icon size={12} />{ms.label}
                                </span>
                              </td>
                              <td className="px-5 py-3.5"><span className="bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full text-xs font-bold">{m.quantite}</span></td>
                              <td className="px-5 py-3.5 text-sm text-slate-500 max-w-[180px] truncate">{m.motif ?? "—"}</td>
                              <td className="px-5 py-3.5 text-xs text-slate-500">{formatDateTime(m.dateMouvement)}</td>
                            </tr>
                          );
                        })}
                        {mvts.length === 0 && <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  {mvtRes?.meta && mvtRes.meta.totalPages > 1 && (
                    <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                      <p className="text-sm text-slate-400">Page {mvtRes.meta.page}/{mvtRes.meta.totalPages}</p>
                      <div className="flex gap-2 items-center">
                        <button onClick={() => setMvtPage((p) => Math.max(1, p - 1))} disabled={mvtPage <= 1} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronLeft size={15} /></button>
                        <span className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-sm">{mvtPage}</span>
                        <button onClick={() => setMvtPage((p) => Math.min(mvtRes.meta.totalPages, p + 1))} disabled={mvtPage >= mvtRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronRight size={15} /></button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* =====================================================================
            TAB : APPROVISIONNEMENT (réceptions / expéditions fournisseurs)
        ===================================================================== */}
        {activeTab === "approvisionnement" && (
          <div className="space-y-4">
            {/* Header + bouton Nouveau */}
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-800">Approvisionnements</h2>
              <button onClick={openCreateLiv} className="flex items-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-sm font-semibold transition-colors">
                <Plus size={16} /> Planifier une réception
              </button>
            </div>
            {/* Stats badges */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {[
                { label: "Brouillon", value: livRes?.stats.brouillon ?? 0, color: "text-amber-700",   bg: "bg-amber-50",   border: "border-amber-200"   },
                { label: "En cours",  value: livRes?.stats.enCours   ?? 0, color: "text-blue-700",    bg: "bg-blue-50",    border: "border-blue-200"    },
                { label: "Reçu",      value: livRes?.stats.recu      ?? 0, color: "text-teal-700",    bg: "bg-teal-50",    border: "border-teal-200"    },
                { label: "Validé",    value: livRes?.stats.valide    ?? 0, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
                { label: "Annulé",    value: livRes?.stats.annule    ?? 0, color: "text-red-700",     bg: "bg-red-50",     border: "border-red-200"     },
              ].map((s) => (
                <div key={s.label} className={`${s.bg} border ${s.border} rounded-xl p-4 text-center`}>
                  <p className="text-xs font-medium text-slate-500 mb-1">{s.label}</p>
                  <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                </div>
              ))}
            </div>

            {/* Filtres */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/60 flex flex-wrap gap-3">
              <div className="flex-1 min-w-[180px] relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input type="text" placeholder="Référence, fournisseur..." value={searchLiv}
                  onChange={(e) => { setSearchLiv(e.target.value); setLivPage(1); }}
                  className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50" />
              </div>
              <div className="flex gap-2">
                {(["", "BROUILLON", "EN_COURS", "RECU", "VALIDE", "ANNULE"] as const).map((f) => (
                  <button key={f} onClick={() => { setFiltreStatutLiv(f); setLivPage(1); }}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${filtreStatutLiv === f ? "bg-sky-600 text-white border-sky-600" : "border-slate-200 text-slate-600 hover:border-sky-300"}`}>
                    {f === "" ? "Toutes" : livraisonStyle[f]?.label ?? f}
                  </button>
                ))}
              </div>
            </div>

            {/* Table livraisons */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      {["Référence", "Type", "Statut", "Fournisseur / Destin.", "Date prév.", "Date réception", "Lignes", "Planifié par", ""].map((h) => (
                        <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {livs.map((l) => {
                      const ts = livraisonTypeStyle[l.type as TypeLiv] ?? { bg: "bg-slate-100", text: "text-slate-600", label: l.type, icon: Package };
                      const ss = livraisonStyle[l.statut as StatutLiv] ?? { bg: "bg-slate-100", text: "text-slate-600", label: l.statut };
                      const TsIcon = ts.icon;
                      return (
                        <tr key={l.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-500">{l.reference}</td>
                          <td className="px-5 py-3.5">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${ts.bg} ${ts.text}`}>
                              <TsIcon size={11} />{ts.label}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${ss.bg} ${ss.text}`}>{ss.label}</span>
                          </td>
                          <td className="px-5 py-3.5 text-sm text-slate-700">{l.fournisseurNom ?? l.destinataireNom ?? "—"}</td>
                          <td className="px-5 py-3.5 text-sm text-slate-600">{formatDate(l.datePrevisionnelle)}</td>
                          <td className="px-5 py-3.5 text-sm">
                            {l.dateLivraison
                              ? <span className="text-emerald-700 font-medium">{formatDate(l.dateLivraison)}</span>
                              : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="px-5 py-3.5"><span className="bg-slate-100 text-slate-600 text-xs font-bold px-2.5 py-1 rounded-full">{l.lignes.length}</span></td>
                          <td className="px-5 py-3.5 text-sm text-slate-500">{l.planifiePar}</td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-1">
                              <button onClick={() => openDetailLiv(l)} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg" title="Détail"><Eye size={14} /></button>
                              {["BROUILLON", "EN_COURS"].includes(l.statut) && (
                                <button onClick={() => handleAnnulerLiv(l)} disabled={patchLivLoading && annulerLivIdRef.current === l.id} className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40" title="Annuler"><XCircle size={14} /></button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {livs.length === 0 && <tr><td colSpan={9} className="px-5 py-12 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>}
                  </tbody>
                </table>
              </div>
              {livRes?.meta && livRes.meta.totalPages > 1 && (
                <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                  <p className="text-sm text-slate-400">Page {livRes.meta.page}/{livRes.meta.totalPages} ({livRes.meta.total})</p>
                  <div className="flex gap-2 items-center">
                    <button onClick={() => setLivPage((p) => Math.max(1, p - 1))} disabled={livPage <= 1} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronLeft size={15} /></button>
                    <span className="px-3 py-1 bg-sky-600 text-white rounded-lg text-sm">{livPage}</span>
                    <button onClick={() => setLivPage((p) => Math.min(livRes.meta.totalPages, p + 1))} disabled={livPage >= livRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronRight size={15} /></button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB : LIVRAISONS (produits livrés aux clients après souscription)
        ===================================================================== */}
        {activeTab === "livraisons" && (
          <div className="space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-800">Livraisons clients (packs)</h2>
            </div>

            {/* Souscriptions éligibles à une livraison */}
            <div className="bg-white rounded-2xl shadow-sm border border-orange-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-orange-200 bg-orange-50 flex items-center gap-2">
                <Package size={18} className="text-orange-600" />
                <h3 className="font-bold text-slate-800">Souscriptions éligibles à livraison</h3>
                {souscActivesLoading && <span className="ml-auto text-xs text-slate-400">Chargement…</span>}
              </div>
              {!souscActivesLoading && (!souscActives || souscActives.data.length === 0) ? (
                <div className="p-8 text-center">
                  <ShoppingBag className="w-10 h-10 text-orange-200 mx-auto mb-3" />
                  <p className="text-slate-500 text-sm font-medium">Aucune souscription éligible</p>
                  <p className="text-slate-400 text-xs mt-1">
                    Les souscriptions complètes ou actives (selon le type de pack) sans livraison déjà planifiée apparaîtront ici.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {(souscActives?.data ?? []).map((s) => {
                    const clientNom = s.client ? `${s.client.prenom} ${s.client.nom}` : "—";
                    const capaciteRestante = s.montantTotal - s.montantDejaLivre;
                    const pctLivre = s.montantTotal > 0 ? Math.min(100, Math.round((s.montantDejaLivre / s.montantTotal) * 100)) : 0;
                    const PACK_TYPE_LABELS: Record<string, string> = {
                      ALIMENTAIRE: "Alimentaire", REVENDEUR: "Revendeur", FAMILIAL: "Familial",
                      URGENCE: "Urgence", EPARGNE_PRODUIT: "Épargne-Produit", FIDELITE: "Fidélité",
                    };
                    return (
                      <div key={s.id} className="p-5 flex items-center justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                              {PACK_TYPE_LABELS[s.pack.type] ?? s.pack.type}
                            </span>
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                              s.statut === "COMPLETE" ? "bg-green-100 text-green-700" :
                              s.statut === "ACTIF"    ? "bg-blue-100 text-blue-700"  :
                              "bg-gray-100 text-gray-700"
                            }`}>{s.statut}</span>
                          </div>
                          <p className="font-semibold text-slate-800">{s.pack.nom}</p>
                          <p className="text-sm text-slate-500 mt-0.5">
                            Client : <span className="font-medium">{clientNom}</span>
                            {s.client?.telephone && <span className="text-slate-400 ml-2">· {s.client.telephone}</span>}
                          </p>
                          <div className="mt-2 space-y-1">
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span>Budget pack : <strong>{s.montantTotal.toLocaleString("fr-FR")} FCFA</strong></span>
                              <span className="text-orange-600 font-semibold">Restant : {capaciteRestante.toLocaleString("fr-FR")} FCFA</span>
                            </div>
                            {pctLivre > 0 && (
                              <div className="w-full bg-orange-100 rounded-full h-1.5 overflow-hidden">
                                <div className="bg-emerald-500 h-full" style={{ width: `${pctLivre}%` }} />
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setPlanifTarget(s);
                            setPlanifDate(new Date().toISOString().slice(0, 10));
                            setPlanifLignes([{ produitId: "", quantite: "1", prixUnitaire: "" }]);
                            setPlanifNotes("");
                            setPlanifLivreurNom("");
                          }}
                          className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-xl hover:bg-orange-700 text-sm font-semibold transition-all shadow-md shadow-orange-200 shrink-0"
                        >
                          <Truck size={14} /> Planifier
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {/* Stats badges */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Planifiées", value: recPacksRes?.stats.planifiees ?? 0, color: "text-amber-700",   bg: "bg-amber-50",   border: "border-amber-200"   },
                { label: "Livrées",    value: recPacksRes?.stats.livrees    ?? 0, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
                { label: "Annulées",   value: recPacksRes?.stats.annulees   ?? 0, color: "text-red-700",     bg: "bg-red-50",     border: "border-red-200"     },
              ].map((s) => (
                <div key={s.label} className={`${s.bg} border ${s.border} rounded-xl p-4 text-center`}>
                  <p className="text-xs font-medium text-slate-500 mb-1">{s.label}</p>
                  <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                </div>
              ))}
            </div>

            {/* Filtres */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/60 flex flex-wrap gap-3">
              <div className="flex-1 min-w-[180px] relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input type="text" placeholder="Pack, client, membre…" value={searchRecPacks}
                  onChange={(e) => { setSearchRecPacks(e.target.value); setRecPackPage(1); }}
                  className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 bg-slate-50" />
              </div>
              <div className="flex gap-2">
                {["", "PLANIFIEE", "LIVREE", "ANNULEE"].map((f) => (
                  <button key={f} onClick={() => { setFiltreRecPackStatut(f); setRecPackPage(1); }}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${filtreRecPackStatut === f ? "bg-orange-600 text-white border-orange-600" : "border-slate-200 text-slate-600 hover:border-orange-300"}`}>
                    {f === "" ? "Toutes" : f === "PLANIFIEE" ? "Planifiées" : f === "LIVREE" ? "Livrées" : "Annulées"}
                  </button>
                ))}
              </div>
            </div>

            {/* Table livraisons clients */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      {["#", "Pack", "Client / Membre", "Produits", "Date prév.", "Date livraison", "Statut", ""].map((h) => (
                        <th key={h} className="px-4 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recPacks.map((r) => {
                      const person = r.souscription.user ?? r.souscription.client;
                      const statutStyle = r.statut === "LIVREE"
                        ? "bg-emerald-100 text-emerald-700"
                        : r.statut === "ANNULEE"
                        ? "bg-red-100 text-red-700"
                        : "bg-amber-100 text-amber-700";
                      return (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 text-xs text-slate-400 font-mono">#{r.id}</td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-800 text-sm">{r.souscription.pack.nom}</p>
                            <p className="text-xs text-slate-400">{r.souscription.pack.type}</p>
                          </td>
                          <td className="px-4 py-3">
                            {person ? (
                              <div>
                                <p className="font-medium text-slate-700 text-sm">{person.prenom} {person.nom}</p>
                                <p className="text-xs text-slate-400">{person.telephone}</p>
                              </div>
                            ) : <span className="text-slate-400">—</span>}
                          </td>
                          <td className="px-4 py-3">
                            <div className="space-y-0.5">
                              {r.lignes.slice(0, 2).map((l) => (
                                <p key={l.id} className="text-xs text-slate-600">{l.produit.nom} ×{l.quantite}</p>
                              ))}
                              {r.lignes.length > 2 && <p className="text-xs text-slate-400">+{r.lignes.length - 2} autre(s)</p>}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-sm text-slate-600">{formatDate(r.datePrevisionnelle)}</td>
                          <td className="px-4 py-3 text-sm text-slate-600">
                            {r.dateLivraison ? formatDate(r.dateLivraison) : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${statutStyle}`}>
                              {r.statut === "LIVREE" ? "Livrée" : r.statut === "ANNULEE" ? "Annulée" : "Planifiée"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              <button onClick={() => openDetailPack(r)} title="Détail / Imprimer" className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"><Eye size={14} /></button>
                              {r.statut === "PLANIFIEE" && (
                                <button onClick={() => openAnnulPack(r)} title="Annuler" className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"><XCircle size={14} /></button>
                              )}
                              {r.statut === "LIVREE" && (
                                <button onClick={() => setFactureReceptionId(r.id)} title="Générer facture" className="p-1.5 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"><Receipt size={14} /></button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {recPacks.length === 0 && (
                      <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {recPacksRes?.meta && recPacksRes.meta.totalPages > 1 && (
                <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                  <p className="text-sm text-slate-400">Page {recPacksRes.meta.page}/{recPacksRes.meta.totalPages} ({recPacksRes.meta.total})</p>
                  <div className="flex gap-2 items-center">
                    <button onClick={() => setRecPackPage((p) => Math.max(1, p - 1))} disabled={recPackPage <= 1} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronLeft size={15} /></button>
                    <span className="px-3 py-1 bg-orange-600 text-white rounded-lg text-sm">{recPackPage}</span>
                    <button onClick={() => setRecPackPage((p) => Math.min(recPacksRes.meta.totalPages, p + 1))} disabled={recPackPage >= recPacksRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronRight size={15} /></button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB : CAISSE PDV
        ===================================================================== */}
        {activeTab === "caisse" && (
          <div className="space-y-5">
            {/* Statut de la caisse */}
            <div className={`rounded-2xl p-5 border-2 flex items-center justify-between gap-4 ${caissePDV ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
              <div className="flex items-center gap-4">
                <div className={`p-3 rounded-xl ${caissePDV ? "bg-emerald-100" : "bg-amber-100"}`}>
                  <Banknote className={caissePDV ? "text-emerald-600 w-6 h-6" : "text-amber-600 w-6 h-6"} />
                </div>
                <div>
                  <p className="font-bold text-slate-800 text-lg">{caissePDV ? "Caisse ouverte" : "Caisse fermée"}</p>
                  {caissePDV ? (
                    <>
                      <p className="text-sm text-slate-600">Solde actuel : <strong className="text-emerald-700">{formatCurrency(Number(caissePDV.fondsCaisse))}</strong></p>
                      <p className="text-xs text-slate-400">Ouverte le {formatDateTime(caissePDV.dateOuverture)}</p>
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">Aucune caisse PDV active — ouvrez-en une pour enregistrer des opérations</p>
                  )}
                </div>
              </div>
              <div className="flex gap-3 shrink-0">
                {!caissePDV ? (
                  <button onClick={() => setModalOuvrirCaisse(true)}
                    className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold shadow-md shadow-emerald-200 transition-colors">
                    <CheckCircle size={16} />Ouvrir la caisse
                  </button>
                ) : (
                  <>
                    <button onClick={() => setModalDepense(true)}
                      className="flex items-center gap-2 px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-sm font-semibold transition-colors">
                      <ArrowDownCircle size={16} />Dépense
                    </button>
                    <button onClick={handleFermerCaisse} disabled={fermeCaisse}
                      className="flex items-center gap-2 px-4 py-2.5 bg-slate-700 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50">
                      {fermeCaisse ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Lock size={16} />}
                      Fermer la caisse
                    </button>
                  </>
                )}
              </div>
            </div>

            {caissePDV && (
              <>
                {/* Stats du jour */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <KpiCard label="Ventes aujourd'hui" value={String(caissePDVRes?.stats?.ventesAujourdHui ?? 0)} icon={ShoppingCart} color="text-sky-500" bg="bg-sky-50" />
                  <KpiCard label="Encaissé aujourd'hui" value={formatCurrency(caissePDVRes?.stats?.montantAujourdHui ?? 0)} icon={TrendingUp} color="text-emerald-500" bg="bg-emerald-50" />
                  <KpiCard label="Solde caisse" value={formatCurrency(Number(caissePDV.fondsCaisse))} icon={Banknote} color="text-indigo-500" bg="bg-indigo-50" />
                </div>

                {/* Opérations récentes */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2"><Activity size={17} className="text-indigo-500" />Opérations de la caisse</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          {["Type", "Montant", "Motif", "Catégorie", "Opérateur", "Heure"].map((h) => (
                            <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {caissePDV.operations.map((op) => (
                          <tr key={op.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${op.type === "ENCAISSEMENT" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                                {op.type === "ENCAISSEMENT" ? <ArrowUpCircle size={10} /> : <ArrowDownCircle size={10} />}
                                {op.type === "ENCAISSEMENT" ? "Encaissement" : "Décaissement"}
                              </span>
                            </td>
                            <td className={`px-4 py-3 font-bold text-sm ${op.type === "ENCAISSEMENT" ? "text-emerald-600" : "text-red-600"}`}>
                              {op.type === "ENCAISSEMENT" ? "+" : "−"}{formatCurrency(Number(op.montant))}
                            </td>
                            <td className="px-4 py-3 text-sm text-slate-700 max-w-[200px] truncate">{op.motif}</td>
                            <td className="px-4 py-3 text-xs text-slate-500">{op.categorie ?? "—"}</td>
                            <td className="px-4 py-3 text-sm text-slate-500">{op.operateurNom}</td>
                            <td className="px-4 py-3 text-xs text-slate-400">{new Date(op.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</td>
                          </tr>
                        ))}
                        {caissePDV.operations.length === 0 && (
                          <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {/* Historique des caisses fermées */}
            {caissePDVHistorique.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100">
                  <h3 className="font-bold text-slate-800 flex items-center gap-2"><Clock size={17} className="text-amber-500" />Caisses précédentes</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        {["Point de vente", "Statut", "Fonds", "Ouverture", "Fermeture"].map((h) => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {caissePDVHistorique.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-700 text-sm">{c.pointDeVente.nom}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${c.statut === "OUVERTE" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                              {c.statut === "OUVERTE" ? "Ouverte" : "Fermée"}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-bold text-emerald-600 text-sm">{formatCurrency(Number(c.fondsCaisse))}</td>
                          <td className="px-4 py-3 text-sm text-slate-500">{formatDateTime(c.dateOuverture)}</td>
                          <td className="px-4 py-3 text-sm text-slate-500">{c.dateFermeture ? formatDateTime(c.dateFermeture) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Supervision sessions caissiers (depuis le dashboard) */}
            {(dash?.sessionsCaisses?.length ?? 0) > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100">
                  <h3 className="font-bold text-slate-800 flex items-center gap-2"><Users size={17} className="text-sky-500" />Sessions caissiers</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        {["Caissier", "Statut", "Fonds initial", "Ouverture"].map((h) => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dash!.sessionsCaisses.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-700 text-sm">{s.caissierNom}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${s.statut === "OUVERTE" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                              {s.statut === "OUVERTE" ? "Ouverte" : "Fermée"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm text-slate-600">{formatCurrency(s.fondsCaisse)}</td>
                          <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(s.dateOuverture)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =====================================================================
            TAB : VENTES (consolidées PDV)
        ===================================================================== */}
        {activeTab === "ventes" && (
          <div className="space-y-4">
            {/* KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <KpiCard label="Total ventes"   value={String(ventesRPVRes?.stats.total ?? 0)}                         icon={ShoppingCart} color="text-indigo-500"  bg="bg-indigo-50"  />
              <KpiCard label="CA confirmé"    value={formatCurrency(ventesRPVRes?.stats.montantTotal ?? 0)}           icon={TrendingUp}   color="text-emerald-500" bg="bg-emerald-50" />
              <KpiCard label="Page en cours"  value={String(ventesRPV.length)}                                        icon={FileText}     color="text-sky-500"     bg="bg-sky-50"     />
              <KpiCard label="Filtres actifs" value={[filtreStatutVentes,filtreModePaiement,filtreVendeurId].filter(Boolean).length > 0 ? "Oui" : "Aucun"}
                icon={Filter} color="text-violet-500" bg="bg-violet-50" />
            </div>

            {/* Filtres */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/60 space-y-3">
              <div className="flex flex-wrap gap-3">
                <div className="flex-1 min-w-[200px] relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                  <input type="text" placeholder="Référence, client, téléphone..." value={searchVentes}
                    onChange={(e) => { setSearchVentes(e.target.value); setVentesPage(1); }}
                    className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                </div>
                <input type="date" value={filtreVenteDateDebut} onChange={(e) => { setFiltreVenteDateDebut(e.target.value); setVentesPage(1); }}
                  className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                <input type="date" value={filtreVenteDateFin} onChange={(e) => { setFiltreVenteDateFin(e.target.value); setVentesPage(1); }}
                  className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                <button onClick={handleExportVentes} className="flex items-center gap-2 px-4 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-600 hover:bg-slate-50">
                  <Download size={14} />CSV
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {/* Statut */}
                {["", "CONFIRMEE", "BROUILLON", "SORTIE_VALIDEE", "LIVREE", "ANNULEE"].map((s) => (
                  <button key={s} onClick={() => { setFiltreStatutVentes(s); setVentesPage(1); }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${filtreStatutVentes === s ? "bg-indigo-600 text-white border-indigo-600" : "border-slate-200 text-slate-600 hover:border-indigo-300"}`}>
                    {s === "" ? "Tous statuts" : venteStatutStyle[s]?.label ?? s}
                  </button>
                ))}
                {/* Mode paiement */}
                <select value={filtreModePaiement} onChange={(e) => { setFiltreModePaiement(e.target.value); setVentesPage(1); }}
                  className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white">
                  <option value="">Tout mode paiement</option>
                  {Object.entries(modePaiementLabels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {/* Vendeur */}
                <select value={filtreVendeurId} onChange={(e) => { setFiltreVendeurId(e.target.value); setVentesPage(1); }}
                  className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white">
                  <option value="">Tous vendeurs</option>
                  {vendeursDispos.map(v => <option key={v.id} value={v.id}>{v.nom}</option>)}
                </select>
                {(filtreStatutVentes || filtreModePaiement || filtreVendeurId || filtreVenteDateDebut || filtreVenteDateFin) && (
                  <button onClick={() => { setFiltreStatutVentes(""); setFiltreModePaiement(""); setFiltreVendeurId(""); setFiltreVenteDateDebut(""); setFiltreVenteDateFin(""); setSearchVentes(""); setVentesPage(1); }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-red-200 text-red-600 hover:bg-red-50 flex items-center gap-1">
                    <X size={11} />Réinitialiser
                  </button>
                )}
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      {["Référence", "Vendeur", "Client", "Produits", "Mode", "Montant", "Statut", "Date", ""].map((h) => (
                        <th key={h} className="px-4 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ventesRPV.map((v) => {
                      const ss = venteStatutStyle[v.statut] ?? { bg: "bg-slate-100", text: "text-slate-600", label: v.statut };
                      const clientNom = v.client ? `${v.client.prenom} ${v.client.nom}` : v.clientNom ?? "—";
                      return (
                        <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 font-mono text-xs text-slate-500">{v.reference}</td>
                          <td className="px-4 py-3 text-sm font-medium text-slate-700">{v.vendeur.prenom} {v.vendeur.nom}</td>
                          <td className="px-4 py-3 text-sm text-slate-600">{clientNom}</td>
                          <td className="px-4 py-3">
                            <div className="space-y-0.5">
                              {v.lignes.slice(0, 2).map((l) => (
                                <p key={l.id} className="text-xs text-slate-600">{l.produit.nom} ×{l.quantite}</p>
                              ))}
                              {v.lignes.length > 2 && <p className="text-xs text-slate-400">+{v.lignes.length - 2}</p>}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-medium">
                              {modePaiementLabels[v.modePaiement] ?? v.modePaiement}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-bold text-emerald-600 text-sm">{formatCurrency(Number(v.montantTotal))}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${ss.bg} ${ss.text}`}>{ss.label}</span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(v.createdAt)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              {v.statut !== "BROUILLON" && v.statut !== "ANNULEE" && (
                                <button onClick={() => setFactureVenteId(v.id)} title="Imprimer la facture" className="p-1.5 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg">
                                  <Receipt size={14} />
                                </button>
                              )}
                              {["CONFIRMEE", "BROUILLON"].includes(v.statut) && (
                                <button onClick={() => openAnnulVente(v)} title="Annuler" className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg">
                                  <XCircle size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {ventesRPV.length === 0 && <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>}
                  </tbody>
                </table>
              </div>
              {ventesRPVRes?.meta && ventesRPVRes.meta.totalPages > 1 && (
                <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                  <p className="text-sm text-slate-400">Page {ventesRPVRes.meta.page}/{ventesRPVRes.meta.totalPages} ({ventesRPVRes.meta.total} ventes)</p>
                  <div className="flex gap-2 items-center">
                    <button onClick={() => setVentesPage((p) => Math.max(1, p - 1))} disabled={ventesPage <= 1} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronLeft size={15} /></button>
                    <span className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-sm">{ventesPage}</span>
                    <button onClick={() => setVentesPage((p) => Math.min(ventesRPVRes.meta.totalPages, p + 1))} disabled={ventesPage >= ventesRPVRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronRight size={15} /></button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB : VENTES TERRAIN
        ===================================================================== */}
        {activeTab === "ventes-terrain" && (
          <div className="space-y-5">

            {/* Header avec Pro-forma */}
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-700">Ventes terrain</h2>
              <button
                onClick={() => setShowProForma(true)}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-white border border-slate-200 rounded-xl shadow-sm hover:bg-slate-50 transition-colors text-slate-700"
              >
                <FileText size={15} />
                Pro-forma
              </button>
            </div>

            {/* Demandes en attente */}
            <div className="bg-white rounded-2xl shadow-sm border border-amber-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-amber-200 bg-amber-50 flex items-center gap-2">
                <ShoppingCart size={18} className="text-amber-600" />
                <h3 className="font-bold text-slate-800">Demandes à confirmer</h3>
                {ventesTerrainEnAttente.length > 0 && (
                  <span className="bg-amber-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">{ventesTerrainEnAttente.length}</span>
                )}
              </div>
              {ventesTerrainEnAttente.length === 0 ? (
                <div className="p-10 text-center">
                  <ShoppingCart className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500">Aucune demande en attente de votre confirmation.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {ventesTerrainEnAttente.map(v => {
                    const clientNom = v.client
                      ? `${v.client.prenom} ${v.client.nom}`
                      : v.clientNom ?? "Client non précisé";
                    const tel = v.client?.telephone ?? v.clientTelephone;
                    const isPending = processingVenteId === v.id;
                    return (
                      <div key={v.id} className="p-5">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="font-mono text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{v.reference}</span>
                              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">En attente</span>
                            </div>
                            <p className="font-semibold text-slate-800">{clientNom}</p>
                            {tel && <p className="text-xs text-slate-500">Tél : {tel}</p>}
                            <p className="text-xs text-slate-500 mt-0.5">
                              Agent : {v.vendeur.prenom} {v.vendeur.nom} — {Number(v.montantTotal).toLocaleString("fr-FR")} FCFA ({v.modePaiement})
                            </p>
                            <div className="flex flex-wrap gap-1.5 mt-1.5">
                              {v.lignes.map(l => (
                                <span key={l.id} className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg">
                                  {l.produit.nom} × {l.quantite}
                                </span>
                              ))}
                            </div>
                            {v.notes && <p className="text-xs text-slate-500 mt-1 italic">{v.notes}</p>}
                          </div>
                          <div className="flex flex-col gap-2 shrink-0">
                            <button
                              onClick={() => handleActionVente(v.id, "CONFIRMER")}
                              disabled={isPending}
                              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 text-sm font-medium shadow-md shadow-emerald-200 disabled:opacity-60">
                              {isPending ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <CheckCircle size={14} />}
                              Confirmer
                            </button>
                            <button
                              onClick={() => handleActionVente(v.id, "ANNULER")}
                              disabled={isPending}
                              className="flex items-center gap-1.5 px-4 py-2 border border-red-200 text-red-600 rounded-xl hover:bg-red-50 text-sm font-medium disabled:opacity-60">
                              <XCircle size={14} /> Refuser
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Ventes CONFIRMEE — en attente de livraison magasinier */}
            {ventesTerrainConfirmees.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-blue-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-blue-200 bg-blue-50 flex items-center gap-2">
                  <Clock size={18} className="text-blue-600" />
                  <h3 className="font-bold text-slate-800">En cours de livraison</h3>
                  <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-0.5 rounded-full">{ventesTerrainConfirmees.length}</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {ventesTerrainConfirmees.map(v => {
                    const clientNom = v.client ? `${v.client.prenom} ${v.client.nom}` : v.clientNom ?? "—";
                    return (
                      <div key={v.id} className="px-5 py-3 flex items-center gap-3">
                        <Clock size={15} className="text-blue-500 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="font-mono text-xs text-slate-500 mr-2">{v.reference}</span>
                          <span className="text-sm font-medium text-slate-800">{clientNom}</span>
                          <span className="text-xs text-slate-500 ml-2">— Agent {v.vendeur.prenom} {v.vendeur.nom}</span>
                        </div>
                        <span className="text-xs font-bold text-blue-700">{Number(v.montantTotal).toLocaleString("fr-FR")} FCFA</span>
                        <button
                          onClick={() => setFactureVenteId(v.id)}
                          className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                          title="Générer facture"
                        >
                          <Receipt size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* =====================================================================
            TAB : ÉQUIPE
        ===================================================================== */}
        {activeTab === "equipe" && (
          <div className="space-y-5">

            {/* KPIs par rôle */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {Object.entries(equipeRes?.stats.parRole ?? {}).map(([role, s], idxTuile) => (
                <div key={role} className={`rounded-xl p-4 shadow-sm border text-center ${teinteCarte(idxTuile)}`}>
                  <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold mb-2 ${roleColors[role] ?? "bg-white/20 text-white/80"}`}>{roleLabels[role] ?? role}</span>
                  <p className="text-2xl font-bold text-white">{s.total}</p>
                  <p className="text-xs text-white/80">{s.actifs} actif(s)</p>
                </div>
              ))}
            </div>

            {/* Sous-onglets */}
            <div className="flex gap-2 bg-white rounded-2xl p-1.5 shadow-sm border border-slate-200/60 w-fit">
              {([
                { key: "membres",       label: "Liste membres",    icon: Users      },
                { key: "performances",  label: "Performances",     icon: TrendingUp },
                { key: "presences",     label: "Présences / RH",   icon: CalendarDays },
              ] as { key: "membres"|"performances"|"presences"; label: string; icon: React.ElementType }[]).map((sub) => (
                <button key={sub.key} onClick={() => setEquipeSub(sub.key)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                    equipeSub === sub.key
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}>
                  <sub.icon size={15} />{sub.label}
                </button>
              ))}
            </div>

            {/* ── Sous-onglet : Liste des membres ── */}
            {equipeSub === "membres" && (
              <>
                <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/60 flex gap-3">
                  <div className="flex-1 relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input type="text" placeholder="Rechercher un membre..." value={searchEquipe}
                      onChange={(e) => setSearchEquipe(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
                  </div>
                </div>

                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          {["Membre", "Rôle", "Contact", "Depuis", "État", ""].map((h) => (
                            <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {equipe.map((g) => (
                          <tr key={g.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white font-semibold text-xs shadow-sm bg-gradient-to-br ${
                                  g.role === "AGENT_TERRAIN" ? "from-teal-500 to-emerald-600"
                                  : g.role === "CAISSIER" ? "from-sky-500 to-blue-600"
                                  : g.role === "COMPTABLE" ? "from-violet-500 to-purple-600"
                                  : "from-indigo-500 to-purple-500"}`}>
                                  {g.member.prenom?.[0]}{g.member.nom?.[0]}
                                </div>
                                <div>
                                  <p className="font-semibold text-slate-800">{g.member.prenom} {g.member.nom}</p>
                                  <p className="text-xs text-slate-400">{g.member.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${roleColors[g.role] ?? "bg-slate-100 text-slate-700"}`}>
                                {roleLabels[g.role] ?? g.role}
                              </span>
                            </td>
                            <td className="px-5 py-4 text-sm text-slate-600">{g.member.telephone ?? "—"}</td>
                            <td className="px-5 py-4 text-xs text-slate-400">{formatDate(g.member.dateAdhesion)}</td>
                            <td className="px-5 py-4">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${g.actif && g.member.etat === "ACTIF" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                                {g.actif && g.member.etat === "ACTIF"
                                  ? <><CheckCircle size={11} />Actif</>
                                  : <><XCircle size={11} />Inactif</>}
                              </span>
                            </td>
                            <td className="px-5 py-4">
                              {g.performance && (
                                <button onClick={() => setEquipeSub("performances")} title="Voir performances"
                                  className="p-1.5 text-emerald-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors inline-flex" >
                                  <TrendingUp size={14} />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {equipe.length === 0 && <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-5 py-3.5 border-t border-slate-100 text-sm text-slate-400">
                    {equipeRes?.stats.total ?? 0} membre(s) · {equipeRes?.stats.actifs ?? 0} actif(s)
                  </div>
                </div>
              </>
            )}

            {/* ── Sous-onglet : Performances ── */}
            {equipeSub === "performances" && (
              <div className="space-y-4">
                <div className="bg-indigo-50 border border-indigo-100 rounded-xl px-4 py-3 text-xs text-indigo-700 flex items-center gap-2">
                  <Info size={14} />
                  Performances sur les <strong>30 derniers jours</strong> — ventes directes confirmées, scoped à ce point de vente.
                </div>

                {/* Classement vendeurs */}
                {equipe
                  .filter(g => g.performance !== null && ["CAISSIER","AGENT_TERRAIN","COMMERCIAL","RESPONSABLE_VENTE_CREDIT"].includes(g.role))
                  .sort((a, b) => (b.performance?.montantTotal ?? 0) - (a.performance?.montantTotal ?? 0))
                  .map((g, idx) => {
                    const p = g.performance!;
                    const maxCA = Math.max(...equipe.filter(x => x.performance).map(x => x.performance!.montantTotal), 1);
                    const pct = Math.min(100, Math.round((p.montantTotal / maxCA) * 100));
                    const tauxAnnul = p.nbVentes + p.nbAnnulees > 0
                      ? Math.round((p.nbAnnulees / (p.nbVentes + p.nbAnnulees)) * 100)
                      : 0;
                    return (
                      <div key={g.id} className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-5">
                        <div className="flex items-start gap-4">
                          {/* Rang */}
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                            idx === 0 ? "bg-amber-100 text-amber-700"
                            : idx === 1 ? "bg-slate-100 text-slate-600"
                            : idx === 2 ? "bg-orange-100 text-orange-700"
                            : "bg-slate-50 text-slate-400"}`}>
                            {idx + 1}
                          </div>

                          {/* Avatar + infos */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold text-sm">
                                  {g.member.prenom?.[0]}{g.member.nom?.[0]}
                                </div>
                                <div>
                                  <p className="font-bold text-slate-800">{g.member.prenom} {g.member.nom}</p>
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${roleColors[g.role] ?? "bg-slate-100 text-slate-700"}`}>
                                    {roleLabels[g.role] ?? g.role}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right">
                                <p className="text-xl font-bold text-emerald-600">{formatCurrency(p.montantTotal)}</p>
                                <p className="text-xs text-slate-400">CA 30 derniers jours</p>
                              </div>
                            </div>

                            {/* Barre de progression CA */}
                            <div className="mb-4">
                              <div className="flex justify-between text-xs text-slate-400 mb-1">
                                <span>Part du meilleur CA</span>
                                <span>{pct}%</span>
                              </div>
                              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className={`h-full rounded-full transition-all duration-700 ${idx === 0 ? "bg-amber-400" : "bg-indigo-400"}`}
                                  style={{ width: `${pct}%` }} />
                              </div>
                            </div>

                            {/* Métriques */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <div className="shadow-sm border bg-indigo-700 border-indigo-800 rounded-xl p-3 text-center">
                                <p className="text-xs text-white/80 mb-0.5">Ventes</p>
                                <p className="text-lg font-bold text-white">{p.nbVentes}</p>
                              </div>
                              <div className="shadow-sm border bg-indigo-700 border-indigo-800 rounded-xl p-3 text-center">
                                <p className="text-xs text-white/80 mb-0.5">Panier moyen</p>
                                <p className="text-lg font-bold text-white">{formatCurrency(p.panierMoyen)}</p>
                              </div>
                              <div className="shadow-sm border bg-sky-700 border-sky-800 rounded-xl p-3 text-center">
                                <p className="text-xs text-white/80 mb-0.5">Clients distincts</p>
                                <p className="text-lg font-bold text-white">{p.nbClientsDistincts}</p>
                              </div>
                              <div className={`shadow-sm border rounded-xl p-3 text-center ${getStatCardHue(tauxAnnul > 20 ? "bg-red-50" : "bg-slate-50").solid}`}>
                                <p className="text-xs text-white/80 mb-0.5">Taux annulation</p>
                                <p className={`text-lg font-bold ${tauxAnnul > 20 ? "text-white" : "text-white"}`}>{tauxAnnul}%</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                {equipe.filter(g => g.performance !== null && ["CAISSIER","AGENT_TERRAIN","COMMERCIAL","RESPONSABLE_VENTE_CREDIT"].includes(g.role)).length === 0 && (
                  <div className="bg-white rounded-2xl p-10 text-center shadow-sm border border-slate-200/60">
                    <TrendingUp className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                    <p className="text-slate-500">Aucune vente enregistrée sur les 30 derniers jours.</p>
                  </div>
                )}

                {/* Membres sans données ventes (non-vendeurs) */}
                {equipe.filter(g => !["CAISSIER","AGENT_TERRAIN","COMMERCIAL","RESPONSABLE_VENTE_CREDIT"].includes(g.role)).length > 0 && (
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100">
                      <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2"><Users size={15} className="text-slate-400" />Autres membres (non-vendeurs)</h3>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {equipe.filter(g => !["CAISSIER","AGENT_TERRAIN","COMMERCIAL","RESPONSABLE_VENTE_CREDIT"].includes(g.role)).map(g => (
                        <div key={g.id} className="px-5 py-3 flex items-center gap-3">
                          <div className="w-8 h-8 bg-slate-100 rounded-full flex items-center justify-center text-slate-600 font-semibold text-xs">
                            {g.member.prenom?.[0]}{g.member.nom?.[0]}
                          </div>
                          <p className="flex-1 font-medium text-slate-700 text-sm">{g.member.prenom} {g.member.nom}</p>
                          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${roleColors[g.role] ?? "bg-slate-100 text-slate-700"}`}>
                            {roleLabels[g.role] ?? g.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Sous-onglet : Présences / RH ── */}
            {equipeSub === "presences" && (
              <div className="space-y-4">
                {/* Bannière module non activé */}
                <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-6 flex gap-4">
                  <div className="bg-amber-100 p-3 rounded-xl shrink-0">
                    <CalendarDays className="text-amber-600 w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 mb-1">Module RH — Présences & Horaires</h3>
                    <p className="text-sm text-slate-600 mb-3">
                      Ce module permettrait de suivre les pointages, horaires et absences de votre équipe.
                      Il n&apos;est pas encore activé sur cette instance.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        "Pointage d'arrivée / départ",
                        "Planning hebdomadaire",
                        "Gestion des absences",
                        "Heures supplémentaires",
                        "Rapport de présence mensuel",
                      ].map(item => (
                        <span key={item} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-200 rounded-lg text-xs text-slate-600">
                          <div className="w-1.5 h-1.5 bg-amber-400 rounded-full" />{item}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Récap présence simulé — membres actifs */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2">
                      <Users size={17} className="text-indigo-500" />Membres actifs — aperçu
                    </h3>
                    <span className="text-xs bg-amber-100 text-amber-700 px-3 py-1 rounded-full font-semibold">Module non activé</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          {["Membre", "Rôle", "Statut", "Pointage", "Présence du jour"].map((h) => (
                            <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {equipe.filter(g => g.actif && g.member.etat === "ACTIF").map(g => (
                          <tr key={g.id} className="hover:bg-slate-50">
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center text-white font-semibold text-xs">
                                  {g.member.prenom?.[0]}{g.member.nom?.[0]}
                                </div>
                                <p className="font-medium text-slate-800 text-sm">{g.member.prenom} {g.member.nom}</p>
                              </div>
                            </td>
                            <td className="px-5 py-3.5">
                              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${roleColors[g.role] ?? "bg-slate-100 text-slate-700"}`}>
                                {roleLabels[g.role] ?? g.role}
                              </span>
                            </td>
                            <td className="px-5 py-3.5">
                              <span className="bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1 w-fit">
                                <CheckCircle size={10} />Actif
                              </span>
                            </td>
                            <td className="px-5 py-3.5">
                              <span className="text-xs text-slate-300 italic">— non disponible</span>
                            </td>
                            <td className="px-5 py-3.5">
                              <span className="text-xs text-slate-300 italic">— non disponible</span>
                            </td>
                          </tr>
                        ))}
                        {equipe.filter(g => g.actif && g.member.etat === "ACTIF").length === 0 && (
                          <tr><td colSpan={5} className="px-5 py-8 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {/* =====================================================================
            TAB : CLIENTS
        ===================================================================== */}
        {activeTab === "clients" && (
          <div className="space-y-4">
            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div className="bg-indigo-700 border-indigo-800 rounded-xl p-4 shadow-sm border">
                <p className="text-xs text-white/80">Total clients</p>
                <p className="text-2xl font-bold text-white mt-1">{clientsRes?.meta.total ?? 0}</p>
              </div>
              <div className="bg-emerald-700 border-emerald-800 rounded-xl p-4 shadow-sm border">
                <p className="text-xs text-white/80">Cette page</p>
                <p className="text-2xl font-bold text-white mt-1">{clients.length}</p>
              </div>
              <div className="bg-amber-600 border-amber-700 rounded-xl p-4 shadow-sm border flex items-center gap-3">
                <div className="bg-white/20 p-2.5 rounded-xl"><UserCircle className="text-white/80 w-5 h-5" /></div>
                <div>
                  <p className="text-xs text-white/80">Fichier client</p>
                  <p className="text-sm font-semibold text-white/80">Point de vente</p>
                </div>
              </div>
            </div>

            {/* Filtres */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/60">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input type="text" placeholder="Rechercher par nom, prénom, téléphone…" value={searchClients}
                  onChange={(e) => { setSearchClients(e.target.value); setClientPage(1); }}
                  className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50" />
              </div>
            </div>

            {/* Table clients */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      {["Client", "Téléphone", "Adresse", "Souscriptions", "État", "Depuis", ""].map((h) => (
                        <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {clients.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-full flex items-center justify-center text-white font-semibold text-xs shadow-sm">
                              {c.prenom?.[0]}{c.nom?.[0]}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-800">{c.prenom} {c.nom}</p>
                              <ClientSegmentTags segment={c.segment} tags={c.tags} />
                              <p className="text-xs text-slate-400">#{c.id}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-600">{c.telephone}</td>
                        <td className="px-5 py-4 text-sm text-slate-500 max-w-[150px] truncate">{c.adresse ?? "—"}</td>
                        <td className="px-5 py-4">
                          <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2.5 py-1 rounded-full">{c._count.souscriptionsPacks}</span>
                        </td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${c.etat === "ACTIF" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                            {c.etat === "ACTIF" ? <><CheckCircle size={10} />Actif</> : <><XCircle size={10} />Inactif</>}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-400">{formatDate(c.createdAt)}</td>
                        <td className="px-5 py-4">
                          <button onClick={() => openEditClient(c)} title="Modifier" className="p-1.5 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors">
                            <Pencil size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {clients.length === 0 && (
                      <tr><td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-sm">{t('text_no_result')}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {clientsRes?.meta && clientsRes.meta.totalPages > 1 && (
                <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                  <p className="text-sm text-slate-400">Page {clientsRes.meta.page}/{clientsRes.meta.totalPages} ({clientsRes.meta.total} clients)</p>
                  <div className="flex gap-2 items-center">
                    <button onClick={() => setClientPage((p) => Math.max(1, p - 1))} disabled={clientPage <= 1} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronLeft size={15} /></button>
                    <span className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-sm">{clientPage}</span>
                    <button onClick={() => setClientPage((p) => Math.min(clientsRes.meta.totalPages, p + 1))} disabled={clientPage >= clientsRes.meta.totalPages} className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-40"><ChevronRight size={15} /></button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB : RÉAPPRO (demandes remontées vers l'appro central — CDC §3/§4)
        ===================================================================== */}
        {activeTab === "reappro" && (
          <div className="space-y-8">
            <MesDemandesReappro />
            <div className="border-t border-slate-200 pt-6">
              <DemandesTransfert />
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB : RAPPORTS
        ===================================================================== */}
        {activeTab === "rapports" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">

              {/* Rapport Ventes */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="bg-indigo-50 p-3 rounded-xl"><ShoppingCart className="text-indigo-600 w-6 h-6" /></div>
                  <div>
                    <h3 className="font-bold text-slate-800">Rapport Ventes</h3>
                    <p className="text-xs text-slate-400">Export CSV des ventes du PDV</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600">
                  Inclut : référence, vendeur, client, produits, mode de paiement, montant, statut, date.
                </p>
                <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
                  <p><strong>{ventesRPVRes?.stats.total ?? "—"}</strong> ventes disponibles</p>
                  <p>CA confirmé : <strong>{formatCurrency(ventesRPVRes?.stats.montantTotal ?? 0)}</strong></p>
                </div>
                <button onClick={handleExportVentes}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-colors">
                  <Download size={15} />Exporter les ventes (CSV)
                </button>
              </div>

              {/* Rapport Stock */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="bg-emerald-50 p-3 rounded-xl"><Package className="text-emerald-600 w-6 h-6" /></div>
                  <div>
                    <h3 className="font-bold text-slate-800">Rapport Stock</h3>
                    <p className="text-xs text-slate-400">Export CSV de l&apos;inventaire PDV</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600">
                  Inclut : produit, stock actuel, seuil alerte, statut (en stock / faible / rupture).
                </p>
                <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
                  <p><strong>{produitsRes?.stats.totalProduits ?? "—"}</strong> produits suivis</p>
                  <p>En rupture : <strong>{produitsRes?.stats.enRupture ?? 0}</strong></p>
                </div>
                <button onClick={() => {
                  const rows: (string | number | Date | null)[][] = [
                    ["Produit", "Stock actuel", "Seuil alerte", "Statut", "Valeur"],
                    ...produits.map(p => [
                      p.nom,
                      p.stock,
                      p.alerteStock,
                      p.stock === 0 ? "Rupture" : p.stock <= p.alerteStock ? "Stock faible" : "En stock",
                      p.stock * (p.prixAchat ?? p.prixUnitaire),
                    ]),
                  ];
                  exportCsv(rows, `stock-pdv-${new Date().toISOString().slice(0,10)}.csv`,
                    [undefined, "number", "number", undefined, "currency"]);
                }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-colors">
                  <Download size={15} />Exporter le stock (CSV)
                </button>
              </div>

              {/* Rapport Mouvements Stock */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="bg-sky-50 p-3 rounded-xl"><ArrowRightLeft className="text-sky-600 w-6 h-6" /></div>
                  <div>
                    <h3 className="font-bold text-slate-800">Journal Mouvements</h3>
                    <p className="text-xs text-slate-400">Export CSV des mouvements de stock</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600">
                  Inclut : type (entrée/sortie/ajustement), produit, quantité, motif, date.
                </p>
                <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
                  <p>Entrées 30j : <strong>{mvtRes?.stats.entrees30j.count ?? 0}</strong> ({mvtRes?.stats.entrees30j.quantite ?? 0} unités)</p>
                  <p>Sorties 30j : <strong>{mvtRes?.stats.sorties30j.count ?? 0}</strong> ({mvtRes?.stats.sorties30j.quantite ?? 0} unités)</p>
                </div>
                <button onClick={() => {
                  const rows: (string | number | Date | null)[][] = [
                    ["Type", "Produit", "Quantité", "Motif", "Référence", "Date"],
                    ...mvts.map(m => [
                      m.type, m.produit.nom, m.quantite, m.motif ?? "", m.reference,
                      new Date(m.dateMouvement),
                    ]),
                  ];
                  exportCsv(rows, `mouvements-stock-${new Date().toISOString().slice(0,10)}.csv`,
                    [undefined, undefined, "number", undefined, undefined, "date"]);
                }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-sm font-semibold transition-colors">
                  <Download size={15} />Exporter les mouvements (CSV)
                </button>
              </div>

              {/* Rapport Livraisons clients */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="bg-orange-50 p-3 rounded-xl"><Truck className="text-orange-600 w-6 h-6" /></div>
                  <div>
                    <h3 className="font-bold text-slate-800">Rapport Livraisons</h3>
                    <p className="text-xs text-slate-400">Export CSV livraisons clients (packs)</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600">
                  Inclut : pack, client, produits, date prévisionnelle, date livraison, statut.
                </p>
                <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
                  <p>Planifiées : <strong>{recPacksRes?.stats.planifiees ?? 0}</strong></p>
                  <p>Livrées : <strong>{recPacksRes?.stats.livrees ?? 0}</strong></p>
                </div>
                <button onClick={handleExportRecPacks}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-sm font-semibold transition-colors">
                  <Download size={15} />Exporter les livraisons (CSV)
                </button>
              </div>

              {/* Rapport Équipe */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="bg-violet-50 p-3 rounded-xl"><Users className="text-violet-600 w-6 h-6" /></div>
                  <div>
                    <h3 className="font-bold text-slate-800">Rapport Équipe</h3>
                    <p className="text-xs text-slate-400">Export CSV des membres du PDV</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600">
                  Inclut : nom, prénom, rôle, email, téléphone, état, statut d&apos;affectation.
                </p>
                <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
                  <p>Total : <strong>{equipeRes?.stats.total ?? 0}</strong> membres</p>
                  <p>Actifs : <strong>{equipeRes?.stats.actifs ?? 0}</strong></p>
                </div>
                <button onClick={() => {
                  const rows = [
                    ["Prénom", "Nom", "Rôle", "Email", "Téléphone", "État"],
                    ...equipe.map(g => [
                      g.member.prenom, g.member.nom,
                      roleLabels[g.role] ?? g.role,
                      g.member.email, g.member.telephone ?? "",
                      g.actif && g.member.etat === "ACTIF" ? "Actif" : "Inactif",
                    ]),
                  ];
                  exportCsv(rows, `equipe-pdv-${new Date().toISOString().slice(0,10)}.csv`);
                }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition-colors">
                  <Download size={15} />Exporter l&apos;équipe (CSV)
                </button>
              </div>

              {/* Rapport Clients */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="bg-pink-50 p-3 rounded-xl"><UserCircle className="text-pink-600 w-6 h-6" /></div>
                  <div>
                    <h3 className="font-bold text-slate-800">Rapport Clients</h3>
                    <p className="text-xs text-slate-400">Export CSV du fichier client</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600">
                  Inclut : nom, prénom, téléphone, adresse, nombre de souscriptions, état.
                </p>
                <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3">
                  <p>Total clients : <strong>{clientsRes?.meta.total ?? 0}</strong></p>
                </div>
                <button onClick={handleExportClients}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-pink-600 hover:bg-pink-700 text-white rounded-xl text-sm font-semibold transition-colors">
                  <Download size={15} />Exporter les clients (CSV)
                </button>
              </div>
            </div>
          </div>
        )}

      </main>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Onglet RÉAPPRO — le RPV exprime un besoin d'approvisionnement pour son PDV,
// remonté au Responsable Approvisionnement Central (CommandeInterne).
// ═══════════════════════════════════════════════════════════════════════════

interface DemandeLigneAPI {
  produitId: number; quantiteDemandee: number; quantiteValidee: number | null;
  produit: { id: number; nom: string; reference: string | null; unite: string | null };
}
interface DemandeAPI {
  id: number; reference: string; statut: string; notes: string | null; createdAt: string;
  lignes: DemandeLigneAPI[];
}
interface ProduitPicker { id: number; nom: string; reference?: string | null; unite?: string | null }

const REAPPRO_STATUT_CFG: Record<string, { label: string; badge: string }> = {
  EN_VALIDATION_AGENCE: { label: "En attente chef d'agence", badge: "bg-orange-100 text-orange-700" },
  SOUMISE:  { label: "Soumise",  badge: "bg-amber-100 text-amber-700" },
  EN_COURS: { label: "En cours", badge: "bg-blue-100 text-blue-700" },
  COMPLETE: { label: "Traitée",  badge: "bg-emerald-100 text-emerald-700" },
  ANNULE:   { label: "Rejetée",  badge: "bg-red-100 text-red-600" },
};

function MesDemandesReappro() {
  const { data, loading, refetch } = useApi<{ data: DemandeAPI[] }>("/api/magasinier/commandes-internes?limit=30");
  const demandes = data?.data ?? [];
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-800">Mes demandes de réapprovisionnement</h2>
          <p className="text-sm text-slate-500 mt-0.5">Exprimez un besoin produit pour votre PDV — remonté au Responsable Approvisionnement Central.</p>
        </div>
        <button onClick={() => setShowForm(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-sm font-semibold transition-colors">
          <Send size={15} /> Nouvelle demande
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin" /></div>
      ) : demandes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/60 flex flex-col items-center justify-center py-16 text-slate-400">
          <Inbox className="w-10 h-10 mb-2 opacity-30" />
          <p className="text-sm">Aucune demande envoyée</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 divide-y divide-slate-100">
          {demandes.map((d) => {
            const cfg = REAPPRO_STATUT_CFG[d.statut] ?? REAPPRO_STATUT_CFG.SOUMISE;
            return (
              <div key={d.id} className="p-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs text-slate-500">{d.reference}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.badge}`}>{cfg.label}</span>
                  <span className="text-xs text-slate-400 ml-auto">{formatDate(d.createdAt)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {d.lignes.map((l) => (
                    <span key={l.produitId} className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-lg">
                      {l.produit.nom} × {d.statut === "SOUMISE" ? l.quantiteDemandee : (l.quantiteValidee ?? l.quantiteDemandee)} {l.produit.unite ?? ""}
                    </span>
                  ))}
                </div>
                {d.notes && <p className="text-xs text-slate-400 mt-1.5 italic">{d.notes}</p>}
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <NouvelleDemandeReapproModal
          onClose={() => setShowForm(false)}
          onCreated={() => { setShowForm(false); refetch(); }}
        />
      )}
    </div>
  );
}

function NouvelleDemandeReapproModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [search, setSearch] = useState("");
  const [lignes, setLignes] = useState<{ produitId: number; nom: string; quantite: string }[]>([]);
  const [notes, setNotes] = useState("");

  const { data: produitsData } = useApi<{ data: ProduitPicker[] }>(
    search.length >= 2 ? `/api/rpv/produits?search=${encodeURIComponent(search)}&limit=10` : null
  );
  const { mutate, loading: saving } = useMutation<DemandeAPI, { notes?: string; lignes: { produitId: number; quantiteDemandee: number }[] }>(
    "/api/magasinier/commandes-internes", "POST",
    { successMessage: "Demande envoyée au Responsable Approvisionnement", invalidate: "/api/magasinier/commandes-internes" }
  );

  const addProduit = (p: ProduitPicker) => {
    if (lignes.some((l) => l.produitId === p.id)) return;
    setLignes((prev) => [...prev, { produitId: p.id, nom: p.nom, quantite: "1" }]);
    setSearch("");
  };
  const removeProduit = (produitId: number) => setLignes((prev) => prev.filter((l) => l.produitId !== produitId));
  const setQuantite = (produitId: number, quantite: string) =>
    setLignes((prev) => prev.map((l) => (l.produitId === produitId ? { ...l, quantite } : l)));

  const handleSubmit = async () => {
    if (lignes.length === 0) { toast.error("Ajoutez au moins un produit"); return; }
    if (lignes.some((l) => !l.quantite || Number(l.quantite) <= 0)) { toast.error("Quantité invalide"); return; }
    const result = await mutate({
      notes: notes || undefined,
      lignes: lignes.map((l) => ({ produitId: l.produitId, quantiteDemandee: Number(l.quantite) })),
    });
    if (result) onCreated();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-900">Nouvelle demande de réapprovisionnement</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <div className="overflow-y-auto flex-1 p-6 space-y-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Ajouter un produit</span>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit…"
                className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
              {produitsData?.data && produitsData.data.length > 0 && (
                <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                  {produitsData.data.map((p) => (
                    <button key={p.id} onClick={() => addProduit(p)} type="button"
                      className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50">
                      {p.nom} {p.reference && <span className="text-xs text-slate-400 font-mono">{p.reference}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </label>

          {lignes.length > 0 && (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              {lignes.map((l) => (
                <div key={l.produitId} className="flex items-center gap-2 px-3 py-2">
                  <span className="flex-1 text-sm text-slate-700">{l.nom}</span>
                  <input type="number" step="0.25" min="0.25" value={l.quantite} onChange={(e) => setQuantite(l.produitId, e.target.value)}
                    className="w-20 px-2 py-1 border border-slate-200 rounded text-center text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
                  <button onClick={() => removeProduit(l.produitId)} className="p-1 text-slate-400 hover:text-red-500"><X className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          )}

          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Notes (optionnel)</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm resize-y focus:outline-none focus:ring-2 focus:ring-sky-500" />
          </label>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
          <button onClick={handleSubmit} disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-sky-600 text-white text-sm font-medium rounded-lg hover:bg-sky-700 disabled:opacity-50">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Envoyer
          </button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Demande de transfert entre agences (CDC §13 étape 1 — "une agence peut
// demander un transfert"). Aucune origine choisie ici : l'appro central décide
// quelle agence source fournit, à la validation.
// ═══════════════════════════════════════════════════════════════════════════

interface LigneTransfertAPI {
  id: number; produitId: number; quantite: number;
  produit: { id: number; nom: string; unite: string | null };
}
interface TransfertDemandeAPI {
  id: number; reference: string; statut: string; notes: string | null; createdAt: string;
  origine: { id: number; nom: string } | null;
  lignes: LigneTransfertAPI[];
}

const TRANSFERT_STATUT_CFG: Record<string, { label: string; badge: string }> = {
  DEMANDE:  { label: "En attente de validation", badge: "bg-amber-100 text-amber-700" },
  EN_COURS: { label: "En préparation",           badge: "bg-blue-100 text-blue-700" },
  EXPEDIE:  { label: "En transport",             badge: "bg-indigo-100 text-indigo-700" },
  RECU:     { label: "Reçu",                     badge: "bg-emerald-100 text-emerald-700" },
  ANNULE:   { label: "Rejeté / annulé",          badge: "bg-red-100 text-red-600" },
};

function DemandesTransfert() {
  const { data, loading, refetch } = useApi<{ data: TransfertDemandeAPI[] }>("/api/rpv/transferts");
  const demandes = data?.data ?? [];
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-800">Demander un transfert entre agences</h2>
          <p className="text-sm text-slate-500 mt-0.5">Besoin urgent ? Demandez du stock à une autre agence — l&apos;appro central choisit la source et valide.</p>
        </div>
        <button onClick={() => setShowForm(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-colors">
          <ArrowRightLeft size={15} /> Nouvelle demande
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400"><RefreshCw className="w-5 h-5 animate-spin" /></div>
      ) : demandes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/60 flex flex-col items-center justify-center py-16 text-slate-400">
          <ArrowRightLeft className="w-10 h-10 mb-2 opacity-30" />
          <p className="text-sm">Aucune demande de transfert</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 divide-y divide-slate-100">
          {demandes.map((d) => {
            const cfg = TRANSFERT_STATUT_CFG[d.statut] ?? TRANSFERT_STATUT_CFG.DEMANDE;
            return (
              <div key={d.id} className="p-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs text-slate-500">{d.reference}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.badge}`}>{cfg.label}</span>
                  {d.origine && <span className="text-xs text-slate-500">depuis {d.origine.nom}</span>}
                  <span className="text-xs text-slate-400 ml-auto">{formatDate(d.createdAt)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {d.lignes.map((l) => (
                    <span key={l.id} className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-lg">
                      {l.produit.nom} × {l.quantite} {l.produit.unite ?? ""}
                    </span>
                  ))}
                </div>
                {d.notes && <p className="text-xs text-slate-400 mt-1.5 italic">{d.notes}</p>}
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <NouvelleDemandeTransfertModal
          onClose={() => setShowForm(false)}
          onCreated={() => { setShowForm(false); refetch(); }}
        />
      )}
    </div>
  );
}

function NouvelleDemandeTransfertModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [search, setSearch] = useState("");
  const [lignes, setLignes] = useState<{ produitId: number; nom: string; quantite: string }[]>([]);
  const [notes, setNotes] = useState("");

  const { data: produitsData } = useApi<{ data: ProduitPicker[] }>(
    search.length >= 2 ? `/api/rpv/produits?search=${encodeURIComponent(search)}&limit=10` : null
  );
  const { mutate, loading: saving } = useMutation<TransfertDemandeAPI, { notes?: string; lignes: { produitId: number; quantite: number }[] }>(
    "/api/rpv/transferts", "POST",
    { successMessage: "Demande de transfert envoyée à l'appro central" }
  );

  const addProduit = (p: ProduitPicker) => {
    if (lignes.some((l) => l.produitId === p.id)) return;
    setLignes((prev) => [...prev, { produitId: p.id, nom: p.nom, quantite: "1" }]);
    setSearch("");
  };
  const removeProduit = (produitId: number) => setLignes((prev) => prev.filter((l) => l.produitId !== produitId));
  const setQuantite = (produitId: number, quantite: string) =>
    setLignes((prev) => prev.map((l) => (l.produitId === produitId ? { ...l, quantite } : l)));

  const handleSubmit = async () => {
    if (lignes.length === 0) { toast.error("Ajoutez au moins un produit"); return; }
    if (lignes.some((l) => !l.quantite || Number(l.quantite) <= 0)) { toast.error("Quantité invalide"); return; }
    const result = await mutate({
      notes: notes || undefined,
      lignes: lignes.map((l) => ({ produitId: l.produitId, quantite: Number(l.quantite) })),
    });
    if (result) onCreated();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-900">Nouvelle demande de transfert</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <div className="overflow-y-auto flex-1 p-6 space-y-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Ajouter un produit</span>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit…"
                className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              {produitsData?.data && produitsData.data.length > 0 && (
                <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                  {produitsData.data.map((p) => (
                    <button key={p.id} onClick={() => addProduit(p)} type="button"
                      className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50">
                      {p.nom} {p.reference && <span className="text-xs text-slate-400 font-mono">{p.reference}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </label>

          {lignes.length > 0 && (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              {lignes.map((l) => (
                <div key={l.produitId} className="flex items-center gap-2 px-3 py-2">
                  <span className="flex-1 text-sm text-slate-700">{l.nom}</span>
                  <input type="number" step="0.25" min="0.25" value={l.quantite} onChange={(e) => setQuantite(l.produitId, e.target.value)}
                    className="w-20 px-2 py-1 border border-slate-200 rounded text-center text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  <button onClick={() => removeProduit(l.produitId)} className="p-1 text-slate-400 hover:text-red-500"><X className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          )}

          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Notes (optionnel)</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm resize-y focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </label>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
          <button onClick={handleSubmit} disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Envoyer
          </button>
        </div>
      </div>
    </div>
  );
}
