import { NextResponse } from "next/server";
import { afriflowAutorise, AucunBesoin, creerDemandeAchatAfriflow, DemandeurInconnu, PointDeVenteInconnu } from "@/lib/afriflow";

/**
 * POST /api/integrations/afriflow/demandes-achat
 * Body : { occurrence, libelleActivite, demandeurEmail, pdv? }
 * Crée la demande d'achat interne de réapprovisionnement proposée par le MRP, sur clic d'un
 * responsable dans une activité AfriFlow. Quantités recalculées ici (jamais reçues d'AfriFlow),
 * statut EN_VALIDATION, une seule demande par occurrence (un nouvel appel renvoie l'existante).
 * Le demandeur est le compte AfriGes de même e-mail que l'utilisateur AfriFlow.
 * Sécurité : Authorization: Bearer <AFRIFLOW_ERP_SECRET>.
 */
export async function POST(req: Request) {
  if (!afriflowAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: { occurrence?: unknown; libelleActivite?: unknown; demandeurEmail?: unknown; pdv?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON attendu" }, { status: 400 });
  }
  const occurrence = typeof body.occurrence === "string" ? body.occurrence.trim().slice(0, 100) : "";
  const demandeurEmail = typeof body.demandeurEmail === "string" ? body.demandeurEmail.trim() : "";
  const libelleActivite = typeof body.libelleActivite === "string" ? body.libelleActivite.trim().slice(0, 200) : "Réapprovisionnement";
  const pdv = typeof body.pdv === "string" && body.pdv.trim() ? body.pdv.trim() : null;
  if (!occurrence || !demandeurEmail) {
    return NextResponse.json({ error: "occurrence et demandeurEmail sont obligatoires" }, { status: 400 });
  }

  try {
    const result = await creerDemandeAchatAfriflow({ occurrence, libelleActivite, demandeurEmail, codePdv: pdv });
    return NextResponse.json(result, { status: result.creee ? 201 : 200 });
  } catch (error) {
    if (error instanceof DemandeurInconnu) {
      return NextResponse.json({ error: "Aucun compte AfriGes n'a votre adresse e-mail : la demande doit être faite par un utilisateur d'AfriGes." }, { status: 422 });
    }
    if (error instanceof PointDeVenteInconnu) {
      return NextResponse.json({ error: `Point de vente inconnu : ${pdv}` }, { status: 404 });
    }
    if (error instanceof AucunBesoin) {
      return NextResponse.json({ error: "Aucun besoin de réapprovisionnement à commander." }, { status: 422 });
    }
    console.error("POST /api/integrations/afriflow/demandes-achat", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
