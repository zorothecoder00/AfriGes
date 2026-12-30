// Types purs de la photo d'exercice — importables côté client (aucun import Prisma).
export interface LignePhoto { compteNumero: string; libelle: string; montant: number }
interface Volume { nombre: number; montant: number }
interface Niveau { produits: number; charges: number; resultat: number }

export interface PhotoExercice {
  annee: number;
  genereeLe: string;
  bilan: { actif: LignePhoto[]; passif: LignePhoto[]; totalActif: number; totalPassif: number; equilibre: boolean };
  compteResultat: {
    produits: LignePhoto[]; charges: LignePhoto[]; totalProduits: number; totalCharges: number;
    exploitation: Niveau; financier: Niveau; hao: Niveau;
    resultatActivitesOrdinaires: number; impotsSurResultat: number; resultatNet: number;
  };
  resultatParPointDeVente: { pointDeVenteId: number | null; nom: string; produits: number; charges: number; resultat: number }[];
  activite: {
    ventes: Volume & { encaisse: number };
    versementsPacks: Volume;
    remboursementsCredits: Volume;
    creditsAccordes: Volume;
    decaissementsCaisse: Volume;
    nouvellesSouscriptions: number;
    nouveauxClients: number;
    entreesStock: number;
    pertesStock: number;
  };
  /** Ce qui passe au nouvel exercice, tel qu'au moment de la clôture. */
  reports: { creditsEnCours: Volume; packsEnCours: Volume; valeurStock: number };
}
