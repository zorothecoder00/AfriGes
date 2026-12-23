import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth";
import { estAutoriseMessagerie } from "@/lib/messagerie";
import { empreintePhoto } from "@/lib/photoProfil";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/photos/[id] — photo de profil d'un utilisateur (image binaire).
 * Accès : sa propre photo, ou celle d'un contact de la messagerie (même
 * périmètre que /api/messages/utilisateurs, qui exposait déjà ces photos).
 */
export async function GET(req: Request, { params }: Ctx) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });

  const userId = Number(session.user.id);
  if (id !== userId) {
    const [appelant, cible] = await Promise.all([
      estAutoriseMessagerie(prisma, userId),
      estAutoriseMessagerie(prisma, id),
    ]);
    // Un contact désactivé reste visible dans les conversations déjà ouvertes avec lui.
    const autorise = appelant && (cible || !!(await prisma.conversation.findFirst({
      where: { OR: [{ utilisateurAId: userId, utilisateurBId: id }, { utilisateurAId: id, utilisateurBId: userId }] },
      select: { id: true },
    })));
    if (!autorise) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const user = await prisma.user.findUnique({ where: { id }, select: { photo: true } });
  const image = user?.photo?.match(/^data:(image\/[\w.+-]+);base64,([\s\S]+)$/);
  if (!user?.photo || !image) return NextResponse.json({ error: "Aucune photo" }, { status: 404 });

  const aJour = new URL(req.url).searchParams.get("v") === empreintePhoto(user.photo);
  return new NextResponse(new Uint8Array(Buffer.from(image[2], "base64")), {
    headers: {
      "Content-Type": image[1],
      "Cache-Control": aJour ? "private, max-age=31536000, immutable" : "private, no-store",
      // Un SVG ouvert directement ne doit pas pouvoir exécuter de script.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
