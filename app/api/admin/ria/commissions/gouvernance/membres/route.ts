import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRIASession } from "@/lib/authRIA";
import { creerCompteMembreCommission, CompteMembreError } from "@/lib/commissionMembreCompte";
import { TypeCommissionRIA, RoleMembreCommissionRIA } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const session = await getRIASession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const typeCommission = searchParams.get("typeCommission") as TypeCommissionRIA | null;

    const membres = await prisma.membreCommissionRIA.findMany({
      where: {
        ...(typeCommission ? { typeCommission } : {}),
        actif: true,
      },
      include: {
        user: { select: { id: true, nom: true, prenom: true, email: true } },
      },
      orderBy: [{ typeCommission: "asc" }, { role: "asc" }],
    });

    return NextResponse.json({ membres });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRIASession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const body = await req.json();
    const { typeCommission, userId, role, notes, nouveauCompte } = body;

    if (!typeCommission) {
      return NextResponse.json({ error: "typeCommission requis" }, { status: 400 });
    }
    const roleMembre = (role as RoleMembreCommissionRIA) ?? "RAPPORTEUR_2";

    // ── Cas A : créer un compte membre (identifiant + mot de passe) puis le siège ──
    // Pour les utilisateurs strictement membres de commission (Président / Rapporteurs)
    // qui n'ont pas encore de compte.
    if (!userId && nouveauCompte) {
      try {
        const { membre, motDePasseTemporaire } = await creerCompteMembreCommission({
          typeCommission, role: roleMembre, notes, compte: nouveauCompte,
        });
        return NextResponse.json(
          { ...membre, compteCree: { email: membre.user.email, motDePasseTemporaire } },
          { status: 201 }
        );
      } catch (err) {
        if (err instanceof CompteMembreError) {
          return NextResponse.json({ error: err.message }, { status: err.status });
        }
        throw err;
      }
    }

    // ── Cas B : ajouter / réactiver un utilisateur existant ────────────────────────
    if (!userId) {
      return NextResponse.json({ error: "userId ou nouveauCompte requis" }, { status: 400 });
    }

    const membre = await prisma.membreCommissionRIA.upsert({
      where: { typeCommission_userId: { typeCommission, userId: Number(userId) } },
      create: {
        typeCommission,
        userId: Number(userId),
        role: roleMembre,
        notes,
        actif: true,
      },
      update: {
        role: roleMembre,
        notes,
        actif: true,
        dateSortie: null,
      },
      include: {
        user: { select: { id: true, nom: true, prenom: true, email: true } },
      },
    });

    return NextResponse.json(membre, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
