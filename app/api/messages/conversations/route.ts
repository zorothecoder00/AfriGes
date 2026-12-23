import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth";
import { notify } from "@/lib/notifications";
import { getOrCreateConversation, estAutoriseMessagerie } from "@/lib/messagerie";
import { urlsPhotos } from "@/lib/photoProfil";

/**
 * Messagerie instantanée — réservée aux gestionnaires (Admin/Super-admin ou profil
 * Gestionnaire actif) ; les utilisateurs simples n'y ont pas accès.
 * GET  — liste des conversations de l'utilisateur connecté, triées par dernier message,
 *        avec l'autre participant, l'aperçu du dernier message et le nombre de non-lus.
 * POST — démarre une conversation avec un destinataire (ou réutilise l'existante) et
 *        y envoie le premier message.
 */
export async function GET() {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ message: "Accès refusé" }, { status: 401 });
  const userId = Number(session.user.id);
  if (!(await estAutoriseMessagerie(prisma, userId))) {
    return NextResponse.json({ message: "Messagerie réservée aux gestionnaires" }, { status: 403 });
  }

  const conversations = await prisma.conversation.findMany({
    where: { OR: [{ utilisateurAId: userId }, { utilisateurBId: userId }] },
    orderBy: { dernierMessageAt: "desc" },
    include: {
      utilisateurA: { select: { id: true, nom: true, prenom: true, email: true, role: true, gestionnaire: { select: { role: true, actif: true } } } },
      utilisateurB: { select: { id: true, nom: true, prenom: true, email: true, role: true, gestionnaire: { select: { role: true, actif: true } } } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { contenu: true, createdAt: true, expediteurId: true, pieceJointeNom: true, supprime: true } },
    },
  });

  // Photos et non-lus de toutes les conversations en une requête chacun
  // (liste rafraîchie toutes les 15 s : pas de comptage par conversation).
  const [photos, compteurs] = await Promise.all([
    urlsPhotos(conversations.map((c) => (c.utilisateurAId === userId ? c.utilisateurBId : c.utilisateurAId))),
    prisma.messageChat.groupBy({
      by: ["conversationId"],
      where: { conversationId: { in: conversations.map((c) => c.id) }, expediteurId: { not: userId }, lu: false },
      _count: { _all: true },
    }),
  ]);
  const nonLusPar = new Map(compteurs.map((g) => [g.conversationId, g._count._all]));

  const data = conversations.map((c) => {
    const autre = c.utilisateurAId === userId ? c.utilisateurB : c.utilisateurA;
    return {
      id: c.id,
      autreParticipant: {
        id: autre.id, nom: autre.nom, prenom: autre.prenom, email: autre.email, photo: photos.get(autre.id) ?? null,
        role: autre.role, gestionnaireRole: autre.gestionnaire?.actif ? autre.gestionnaire.role : null,
      },
      dernierMessage: c.messages[0]
        ? {
            contenu: c.messages[0].contenu, createdAt: c.messages[0].createdAt, expediteurId: c.messages[0].expediteurId,
            pieceJointeNom: c.messages[0].pieceJointeNom, supprime: c.messages[0].supprime,
          }
        : null,
      dernierMessageAt: c.dernierMessageAt,
      nonLus: nonLusPar.get(c.id) ?? 0,
    };
  });

  return NextResponse.json({ data });
}

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ message: "Accès refusé" }, { status: 401 });
  const userId = Number(session.user.id);
  if (!(await estAutoriseMessagerie(prisma, userId))) {
    return NextResponse.json({ message: "Messagerie réservée aux gestionnaires" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const destinataireId = Number(body?.destinataireId);
  const contenu = typeof body?.contenu === "string" ? body.contenu.trim() : "";
  const pieceJointe = body?.pieceJointe as { url?: string; nom?: string; type?: string; taille?: number } | undefined;
  if (!destinataireId) return NextResponse.json({ message: "Destinataire requis" }, { status: 400 });
  if (destinataireId === userId) return NextResponse.json({ message: "Impossible de s'envoyer un message à soi-même" }, { status: 400 });
  if (!contenu && !pieceJointe?.url) return NextResponse.json({ message: "Message vide" }, { status: 400 });

  const destinataire = await prisma.user.findUnique({ where: { id: destinataireId }, select: { id: true, nom: true, prenom: true, role: true } });
  if (!destinataire) return NextResponse.json({ message: "Destinataire introuvable" }, { status: 404 });
  if (!(await estAutoriseMessagerie(prisma, destinataireId))) {
    return NextResponse.json({ message: "Ce destinataire n'est pas éligible à la messagerie" }, { status: 403 });
  }

  const result = await prisma.$transaction(async (tx) => {
    const conversation = await getOrCreateConversation(tx, userId, destinataireId);
    const message = await tx.messageChat.create({
      data: {
        conversationId: conversation.id, expediteurId: userId, contenu,
        ...(pieceJointe?.url ? {
          pieceJointeUrl: pieceJointe.url, pieceJointeNom: pieceJointe.nom, pieceJointeType: pieceJointe.type, pieceJointeTaille: pieceJointe.taille,
        } : {}),
      },
    });
    await tx.conversation.update({ where: { id: conversation.id }, data: { dernierMessageAt: message.createdAt } });

    const routeDestinataire = ["ADMIN", "SUPER_ADMIN"].includes(destinataire.role ?? "")
      ? "/dashboard/admin/messages" : "/dashboard/gestionnaire/messages";
    const apercu = contenu || (pieceJointe?.nom ? `📎 ${pieceJointe.nom}` : "Pièce jointe");
    await notify(tx, [destinataireId], {
      titre: `${session.user.prenom ?? session.user.name ?? ""} vous a envoyé un message`,
      message: apercu.length > 120 ? `${apercu.slice(0, 120)}…` : apercu,
      actionUrl: `${routeDestinataire}?c=${conversation.id}`,
    });

    return { conversationId: conversation.id, message };
  });

  return NextResponse.json({ data: result });
}
