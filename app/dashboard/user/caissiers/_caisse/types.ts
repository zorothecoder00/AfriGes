// ============================================================================
// TYPES
// ============================================================================

export interface EcheanceRetard {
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

export interface SessionCaisse {
  id: number; caissierNom: string; caissierId: number;
  fondsCaisse: number; statut: "OUVERTE" | "SUSPENDUE" | "FERMEE";
  dateOuverture: string; dateFermeture: string | null;
  notes: string | null; createdAt: string; updatedAt: string;
}

export interface OperationCaisse {
  id: number; sessionId: number;
  type: "ENCAISSEMENT" | "DECAISSEMENT";
  mode: "ESPECES" | "VIREMENT" | "CHEQUE" | null;
  categorie: "SALAIRE" | "AVANCE" | "FOURNISSEUR" | "CARBURANT" | "AUTRE" | null;
  montant: number; motif: string; reference: string;
  operateurNom: string; createdAt: string;
  ficheDecaissement?: { id: number; reference: string; statut: string } | null;
  beneficiaire?: { id: number; nom: string; prenom: string; telephone?: string | null } | null;
}

export interface HistoEncItem {
  key: string;
  type: "REMBOURSEMENT_CREDIT" | "VERSEMENT_PACK" | "VENTE_DIRECTE" | "OPERATION_CAISSE";
  typeLabel: string; sourceId: number; client: string; libelle: string;
  reference: string; mode: string | null; montant: number; date: string;
  editable?: boolean; numeroJour?: number | null; observation?: string | null; agentCollecteurId?: number | null; montantMax?: number;
  creditId?: number | null;
}

export interface HistoEncResponse {
  data: HistoEncItem[];
  stats: { total: number; montantTotal: number; parType: { REMBOURSEMENT_CREDIT: number; VERSEMENT_PACK: number; VENTE_DIRECTE: number; OPERATION_CAISSE: number } };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface TransfertCaisse {
  id: number; sessionId: number;
  origine: string; destination: string;
  montant: number; motif: string | null;
  reference: string; operateurNom: string; createdAt: string;
}

export interface RemboursementCreditDashboardItem {
  id: number;
  creditId: number;
  creditReference: string;
  clientNom: string;
  montant: number;
  heure: string;
}

export interface DashboardData {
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

export interface VenteDirecteItem {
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

export interface VentesDirectesResponse {
  data: VenteDirecteItem[];
  stats: { total: number; montantTotal: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface RecuVenteDirecteData {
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

export interface DashboardResponse { success: boolean; data: DashboardData }

export interface Versement {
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

export interface VersementsResponse {
  success: boolean;
  data: Versement[];
  stats: { totalVentes: number; montantTotal: number; panierMoyen: number; quantiteTotale: number };
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface ClotureCaisse {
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

export interface FactureListItem {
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

export interface FacturesResponse {
  data: FactureListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface ClotureData {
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

export interface EcheanceItem {
  id: number; numero: number; montant: string; datePrevue: string; statut: string;
}

export interface VersementEnAttente {
  id: number; typeOperation: "VERSEMENT_PACK"; montant: number; date: string;
  collectePar: string; notes: string | null; pack: string; client: string; souscriptionId: number;
}

export interface RemboursementEnAttente {
  id: number; typeOperation: "REMBOURSEMENT_CREDIT"; montant: number; date: string;
  collectePar: string; agentCollecteur: string | null; numeroJour: number | null; montantAttendu: number | null;
  notes: string | null; creditReference: string; soldeRestant: number; client: string; creditId: number;
  /** Numéro du compte courant si ce remboursement est un paiement CC demandé par un agent — null sinon (espèces). */
  viaCC: string | null;
}

export interface VenteEnAttente {
  id: number; typeOperation: "VENTE_DIRECTE"; reference: string; montant: number; date: string;
  vendeurNom: string; vendeurId: number | null; client: string; notes: string | null;
  lignes: { produit: string; quantite: number; montant: number }[];
}

export interface AConfirmerResponse {
  data: { versements: VersementEnAttente[]; remboursements: RemboursementEnAttente[]; ventes: VenteEnAttente[] };
  meta: { totalVersements: number; totalRemboursements: number; totalVentes: number; total: number; page: number; limit: number };
}

export interface SouscriptionItem {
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

export interface PackItem {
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

export interface PacksResponse { souscriptions: SouscriptionItem[]; packs: PackItem[] }

export interface ClientOptionCaissier { id: number; nom: string; prenom: string; telephone: string | null }

export interface ReceptionPackLivree {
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

export interface RecuData {
  success: boolean;
  data: {
    recu: { numero: string; date: string; caissier: string };
    versement: { id: number; montant: number; type: string; typeLabel: string; notes: string | null };
    souscription: { packNom: string; packType: string; montantTotal: number; montantVerse: number; montantRestant: number; statut: string };
    client: { nom: string; telephone?: string };
    entreprise: { nom: string; adresse: string; telephone: string };
  };
}

export interface RecuOperationData {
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

export type TabKey = "synthese" | "session" | "encaissement_caisse" | "credits_clients" | "decaissement" | "transferts" | "packs" | "historique" | "recus" | "cloture" | "a_confirmer" | "factures";
