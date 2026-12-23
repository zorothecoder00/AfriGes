"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { toast } from "sonner";
import {
  BarChart3, CheckCircle, Power, ArrowUpCircle, CreditCard, ArrowDownCircle, ArrowLeftRight,
  Banknote, Clock, Receipt, FileText, Lock,
} from "lucide-react";
import { type MembreBeneficiaire } from "@/components/BeneficiairePicker";
import { useApi, useMutation } from "@/hooks/useApi";
import { usePermissions } from "@/hooks/usePermissions";
import { formatCurrency } from "@/lib/format";
import { useT } from "@/contexts/AppSettingsContext";
import { usePageAccess } from "@/hooks/usePageAccess";
import { useCollapsedMonths } from "@/components/MonthGroupHeaderRow";
import { type BordereauCredit, type BordereauClient } from "@/components/BordereauRemboursement";
import type {
  AConfirmerResponse, ClotureCaisse, ClotureData, DashboardResponse, FacturesResponse,
  HistoEncItem, HistoEncResponse, OperationCaisse, PacksResponse, ReceptionPackLivree, RecuData,
  RecuOperationData, RecuVenteDirecteData, SessionCaisse, SouscriptionItem, TabKey,
  TransfertCaisse, VentesDirectesResponse, VersementsResponse,
} from "./types";

/**
 * Donnée propre à un ou plusieurs onglets : demandée seulement quand l'un d'eux est
 * ouvert, puis rafraîchie à chaque retour. `pret` évite d'afficher « aucun résultat »
 * ou un zéro avant la première réponse.
 */
function useApiOnglet<T>(url: string | null, actif: boolean) {
  const res = useApi<T>(actif ? url : null);
  return { ...res, pret: !actif || res.data !== null || res.error !== null };
}

/** État, appels API et actions de la page caisse, partagés par les onglets et les modales. */
export function useCaissier() {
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
  const { data: dashboardRes,  error: dashboardErreur, refetch: refetchDashboard  } = useApi<DashboardResponse>("/api/caissier/dashboard");
  const { data: versementsRes, refetch: refetchVersements, pret: versementsPret } = useApiOnglet<VersementsResponse>(`/api/caissier/versements?${versementsParams}`, activeTab === "recus");
  const { data: clotureRes,    refetch: refetchCloture     } = useApi<ClotureData>(`/api/caissier/cloture?${clotureParams}`);
  const { data: packsRes,      refetch: refetchPacks, pret: packsPret } = useApiOnglet<PacksResponse>(`/api/caissier/packs?${encaissementParams}`, activeTab === "packs");
  const { data: livPacksRes, pret: livPacksPret } = useApiOnglet<{ data: ReceptionPackLivree[] }>("/api/caissier/livraisons-packs", activeTab === "packs");

  // L'URL des opérations dépend de la session : on attend de la connaître.
  const dashboardConnu = dashboardRes !== null || dashboardErreur !== null;
  const sessionActiveId = dashboardRes?.data?.sessionActive?.id;
  const operationsUrl = useMemo(
    () => !dashboardConnu ? null : sessionActiveId
      ? `/api/caissier/operations?limit=500&sessionId=${sessionActiveId}`
      : `/api/caissier/operations?limit=500&aujourdHui=true`,
    [dashboardConnu, sessionActiveId]
  );
  const { data: operationsRes, refetch: refetchOperations, pret: operationsPret } = useApiOnglet<{
    success: boolean;
    data: OperationCaisse[];
    totalsJour: { encaissements: number; decaissements: number };
    meta: { total: number; page: number; limit: number; totalPages: number };
  }>(operationsUrl, ["encaissement_caisse", "decaissement", "historique", "recus"].includes(activeTab));

  // Historique unifié de TOUS les encaissements (remb. crédit, versements packs,
  // ventes directes, opérations de caisse manuelles), filtrable par période.
  const histoEncUrl = useMemo(() => {
    const p = new URLSearchParams({ page: String(versementsPage), limit: "30" });
    if (searchQuery) p.set("search", searchQuery);
    if (filtreAujourdHui) p.set("aujourdHui", "true");
    else { if (dateDebut) p.set("from", dateDebut); if (dateFin) p.set("to", dateFin); }
    return `/api/caissier/historique-encaissements?${p.toString()}`;
  }, [versementsPage, searchQuery, filtreAujourdHui, dateDebut, dateFin]);
  const { data: histoEncRes, loading: histoEncLoading, refetch: refetchHistoEnc, pret: histoEncPret } = useApiOnglet<HistoEncResponse>(histoEncUrl, activeTab === "historique");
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

  const { data: transfertsRes, refetch: refetchTransferts, pret: transfertsPret } = useApiOnglet<{
    success: boolean;
    data: TransfertCaisse[];
    totalJour: number;
    meta: { total: number; page: number; limit: number; totalPages: number };
  }>("/api/caissier/transferts?limit=50", activeTab === "transferts");

  const { data: ventesDirRes, refetch: refetchVentesDir, pret: ventesDirPret } = useApiOnglet<VentesDirectesResponse>(`/api/caissier/ventes?${ventesDirParams}`, activeTab === "recus");
  const { data: aConfirmerRes, refetch: refetchAConfirmer, pret: aConfirmerPret } = useApiOnglet<AConfirmerResponse>("/api/caissier/a-confirmer?limit=50", activeTab === "a_confirmer");
  // Bordereaux de remise de fonds (agents terrain) en attente de billetage — juste le compteur ici,
  // le traitement se fait sur sa propre page dédiée (formulaire de comptage contradictoire).
  const { data: bordereauxRes, pret: bordereauxPret } = useApiOnglet<{ stats: Record<string, number> }>("/api/tresorerie/bordereaux-remise", activeTab === "a_confirmer");
  const nbBordereauxAConfirmer = (bordereauxRes?.stats?.SOUMIS ?? 0) + (bordereauxRes?.stats?.ECART_SIGNALE ?? 0);

  const facturesParams = useMemo(
    () => new URLSearchParams({ page: String(facturesPage), limit: "20" }).toString(),
    [facturesPage]
  );
  const { data: facturesRes, refetch: refetchFactures, pret: facturesPret } = useApiOnglet<FacturesResponse>(`/api/factures?${facturesParams}`, activeTab === "factures");

  // Debounce recherche ventes-crédit
  useEffect(() => {
    const t = setTimeout(() => setVcSearchDebounced(vcSearch), 350);
    return () => clearTimeout(t);
  }, [vcSearch]);

  const vcParams = useMemo(
    () => new URLSearchParams({ page: String(vcPage), limit: "20", ...(vcSearchDebounced ? { search: vcSearchDebounced } : {}) }).toString(),
    [vcPage, vcSearchDebounced]
  );
  const { data: creditsRes, refetch: refetchCredits, pret: creditsPret } = useApiOnglet<{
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
  }>(`/api/caissier/credits?${vcParams}`, activeTab === "credits_clients");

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

  // Agents proposés dans les modales de remboursement (onglets Crédits clients et Historique).
  const { data: collecteursRes } = useApiOnglet<{ data: { id: number; nom: string; prenom: string }[] }>("/api/caissier/collecteurs", ["credits_clients", "historique"].includes(activeTab));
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

  const ongletPret = versementsPret && packsPret && livPacksPret && operationsPret && histoEncPret && transfertsPret
    && ventesDirPret && aConfirmerPret && bordereauxPret && facturesPret && creditsPret;

  return {
    sidebarOpen, setSidebarOpen, tabs, setActiveTab, activeTab, refetchAll, isAllowed, recuModal,
    recuData, setRecuModal, recuOpModal, recuOpData, setRecuOpModal, venteRecuModal, venteRecuData,
    setVenteRecuModal, factureVenteId, setFactureVenteId, factureReceptionId,
    setFactureReceptionId, factureCreditId, setFactureCreditId, ficheOp, setFicheOp,
    refetchOperations, showNouvelleSouscription, packsRes, setShowNouvelleSouscription,
    refetchPacks, refetchDashboard, refetchHistoEnc, bordereauData, setBordereauData, dureeCredit,
    setDureeCredit, dureeError, dureeForm, setDureeForm, ajouterJours, ecartJours, saveDuree,
    dureeLoading, paiementsCredit, setPaiementsCredit, paiementsLoading, paiementsList,
    openEditRemb, paiementToHistoItem, handleSupprimerRemboursement, suppressionRembId, editRemb,
    setEditRemb, editRembForm, setEditRembForm, collecteurs, saveEditRemb, editRembSaving,
    rembCreditId, setRembCreditId, rembCredit, rembDate, setRembDate, rembJour, setRembJour,
    rembNbJours, rembAgent, setRembAgent, rembMontant, setRembMontant, rembNotes, setRembNotes,
    handleRembourserCredit, rembLoading, showProForma, setShowProForma, versementModal,
    selectedSouscription, setVersementModal, erreurVersement, handleCollecterVersement,
    versementMontant, setVersementMontant, versementNotes, setVersementNotes, versementDate,
    setVersementDate, collectant, editDateModal, editDateVersementId, setEditDateModal,
    handleSaveEditDate, editMontantMax, editMontantValue, setEditMontantValue, editDateValue,
    setEditDateValue, editNotesValue, setEditNotesValue, t, modifiantDate, dashboard,
    sessionActive, handleOuvrirSession, sessionFondsCaisse, setSessionFondsCaisse, sessionNotes,
    setSessionNotes, ouvrantSession, versementsPacks, encaissementsAutres, decaissementsTotal,
    transfertsTotal, handleChangerStatut, changingStatut, operationsRes, operations, setOpMode,
    opMode, handleEncaisser, opMontant, setOpMontant, opMotif, setOpMotif, creantOp,
    setDecCategorie, decCategorie, handleDecaisser, decBeneficiaire, setDecBeneficiaire,
    decMontant, setDecMontant, decMotif, setDecMotif, handleVoirRecuOp, transfertsRes,
    handleTransferer, trfOrigine, setTrfOrigine, trfDestination, setTrfDestination, trfMontant,
    setTrfMontant, trfMotif, setTrfMotif, creantTrf, transferts, handlePrintBonTransfert,
    souscriptions, encaissementSearch, setEncaissementSearch, encaissementTousStatuts,
    setEncaissementTousStatuts, openVersementModal, handleAnnulerSouscription, annulationSouscId,
    suppressionSouscId, handleSupprimerSouscription, livPacksRes, histoPeriodeLabel, searchQuery,
    setSearchQuery, setVersementsPage, setFiltreAujourdHui, filtreAujourdHui, dateDebut,
    setDateDebut, dateFin, setDateFin, histoEncStats, histoEncLoading, histoEncRes, histoMonths,
    handleVoirRecu, openEditPack, handleSupprimerVersement, suppressionVersId, handleVoirRecuVente,
    openCreditEdit, creditEditLoadingId, versementsPage, versements, ventesDir, debouncedSearch,
    facturesRes, refetchFactures, setFacturesPage, facturesPage, vcSearch, setVcSearch, setVcPage,
    creditsRes, refetchCredits, credMonths, setRembCredit, openPaiements, openBordereau,
    bordereauLoadingId, canAnnulerCredit, handleAnnulerCreditCaissier, annulationCreditId, vcPage,
    jourEnCours, fondsCaisseInitial, soldeTheorique, soldeReel, setSoldeReel, ecartCaisse,
    notesClotureInput, setNotesCloture, handlePrintRapport, handleCloturerCaisse, cloturant,
    clotureHisto, setCloturePage, cloturePage, confirmTarget, confirmAction, setConfirmTarget,
    setConfirmNotes, confirmNotes, confirmLoading, setConfirmLoading, refetchAConfirmer,
    refetchVersements, nbBordereauxAConfirmer, aConfirmerRes, setConfirmAction, ongletPret,
  };
}

export type Caissier = ReturnType<typeof useCaissier>;
