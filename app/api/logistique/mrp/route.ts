import { NextResponse } from "next/server";
import { getSession } from "../fournisseurs/route";
import { calculerBesoinsReappro, MOIS_HISTORIQUE } from "@/lib/mrpBesoins";

/**
 * GET /api/logistique/mrp
 * Planification des besoins (CDC §6) : Besoin = Prévision ventes + Stock sécurité
 * − Stock disponible − Commandes en cours, calculé par (produit × PDV) à partir
 * du stock déjà paramétré (StockSite), de l'historique réel des sorties clients
 * (MouvementStock), de la demande ferme non couverte — souscriptions déjà
 * confirmées (LigneSouscriptionProduit) ET lignes de crédits clients déjà
 * validés non encore livrées (LigneCreditClient) — et des commandes déjà
 * engagées (BonCommande + réceptions fournisseur en cours).
 *
 * Query: pointDeVenteId? (sinon agrégé tous PDV), horizonMois? (défaut 1),
 *        search?, seuilPositifSeulement? (défaut true — ne montre que besoinNet > 0)
 */
export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const pointDeVenteId = searchParams.get("pointDeVenteId") ? Number(searchParams.get("pointDeVenteId")) : null;
    const horizonMois = Math.max(1, Number(searchParams.get("horizonMois") || 1));
    const search = (searchParams.get("search") || "").trim();
    const seuilPositifSeulement = searchParams.get("seuilPositifSeulement") !== "false";

    const resultat = await calculerBesoinsReappro({ pointDeVenteId, horizonMois, search, seuilPositifSeulement });
    return NextResponse.json({ ...resultat, parametres: { horizonMois, moisHistorique: MOIS_HISTORIQUE } });
  } catch (error) {
    console.error("GET /logistique/mrp:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
