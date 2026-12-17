import { NextResponse } from "next/server";
import { afriflowAutorise, pointsDeVenteAfriflow } from "@/lib/afriflow";

/**
 * GET /api/integrations/afriflow/points-de-vente
 * Points de vente actifs ({ code, nom, type }), pour rattacher une activité récurrente d'AfriFlow
 * à un point de vente. Sécurité : Authorization: Bearer <AFRIFLOW_ERP_SECRET>.
 */
export async function GET(req: Request) {
  if (!afriflowAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ pointsDeVente: await pointsDeVenteAfriflow() });
  } catch (error) {
    console.error("GET /api/integrations/afriflow/points-de-vente", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
