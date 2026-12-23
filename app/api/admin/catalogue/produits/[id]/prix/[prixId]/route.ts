import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/authAdmin";
import { auditLog } from "@/lib/notifications";
import { synchroniserPrixBase } from "@/lib/tarification";

type Ctx = { params: Promise<{ id: string; prixId: string }> };

/**
 * PATCH  /api/admin/catalogue/produits/[id]/prix/[prixId] — montant / dates / actif — admin.
 *          Changer le montant d'une ligne automatique la rend manuelle : le prochain
 *          recalcul ne l'écrase plus.
 * DELETE — supprime une ligne de prix — admin.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ message: "Accès refusé" }, { status: 403 });

  const { id, prixId } = await params;
  const produitId = Number(id);
  const ligneId = Number(prixId);
  if (!produitId || !ligneId) return NextResponse.json({ message: "Requête invalide" }, { status: 400 });

  const ligne = await prisma.prixProduit.findFirst({
    where: { id: ligneId, produitId }, select: { id: true, type: true, portee: true, montant: true, auto: true, actif: true, pointDeVenteId: true, ville: true, region: true },
  });
  if (!ligne) return NextResponse.json({ message: "Ligne de prix introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const data: Prisma.PrixProduitUpdateInput = {};
  if (body?.montant != null) {
    const m = Number(body.montant);
    if (isNaN(m) || m < 0) return NextResponse.json({ message: "Montant invalide" }, { status: 400 });
    data.montant = new Prisma.Decimal(m);
    if (ligne.auto && m !== Number(ligne.montant)) data.auto = false;
  }
  if (typeof body?.actif === "boolean") data.actif = body.actif;
  if (body?.dateDebut !== undefined) data.dateDebut = body.dateDebut ? new Date(body.dateDebut) : null;
  if (body?.dateFin !== undefined) data.dateFin = body.dateFin ? new Date(body.dateFin) : null;
  if (Object.keys(data).length === 0) return NextResponse.json({ message: "Aucune modification" }, { status: 400 });

  // La ligne devient-elle un prix manuel actif ? Il ne doit pas y en avoir déjà un autre.
  const manuelActif = !(data.auto ?? ligne.auto) && (data.actif ?? ligne.actif);
  if (manuelActif && (ligne.auto || !ligne.actif)) {
    const doublon = await prisma.prixProduit.findFirst({
      where: {
        id: { not: ligneId }, produitId, type: ligne.type, portee: ligne.portee,
        pointDeVenteId: ligne.pointDeVenteId, ville: ligne.ville, region: ligne.region, actif: true, auto: false,
      },
      select: { id: true },
    });
    if (doublon) return NextResponse.json({ message: "Un prix manuel actif existe déjà pour cette combinaison (type + portée)" }, { status: 409 });
  }

  const userId = Number(session.user.id);
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.prixProduit.update({
      where: { id: ligneId }, data,
      select: { id: true, type: true, montant: true, portee: true, actif: true, auto: true },
    });
    // Miroir legacy pour le prix global DÉTAIL/ACHAT (cohérence ventes/crédits existants).
    if (data.montant != null && ligne.portee === "GLOBAL") {
      if (ligne.type === "DETAIL") await tx.produit.update({ where: { id: produitId }, data: { prixUnitaire: new Prisma.Decimal(Number(body.montant)) } });
      if (ligne.type === "ACHAT")  await tx.produit.update({ where: { id: produitId }, data: { prixAchat: new Prisma.Decimal(Number(body.montant)) } });
    }
    // Activation / dates : la ligne de détail appliquée a pu changer.
    if (data.montant == null && ligne.portee === "GLOBAL" && ligne.type === "DETAIL") await synchroniserPrixBase(tx, produitId);
    await auditLog(tx, userId, "PRIX_PRODUIT_MODIFIE", "Produit", produitId);
    return u;
  });

  return NextResponse.json({ data: { ...updated, montant: Number(updated.montant) } });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ message: "Accès refusé" }, { status: 403 });

  const { id, prixId } = await params;
  const produitId = Number(id);
  const ligneId = Number(prixId);
  if (!produitId || !ligneId) return NextResponse.json({ message: "Requête invalide" }, { status: 400 });

  const ligne = await prisma.prixProduit.findFirst({ where: { id: ligneId, produitId }, select: { id: true, type: true, portee: true } });
  if (!ligne) return NextResponse.json({ message: "Ligne de prix introuvable" }, { status: 404 });

  await prisma.$transaction(async (tx) => {
    await tx.prixProduit.delete({ where: { id: ligneId } });
    if (ligne.portee === "GLOBAL" && ligne.type === "DETAIL") await synchroniserPrixBase(tx, produitId);
    await auditLog(tx, Number(session.user.id), "PRIX_PRODUIT_SUPPRIME", "Produit", produitId);
  });
  return NextResponse.json({ data: { id: ligneId } });
}
