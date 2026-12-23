import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

const auth = vi.hoisted(() => ({ userId: 0 }));
vi.mock("@/lib/auth", () => ({
  getAuthSession: async () => ({ user: { id: String(auth.userId), role: "ADMIN", nom: "Test", prenom: "Prix", email: "x@test.local" } }),
}));
import { resolveurGrillesPrix, resoudrePrix } from "@/lib/tarification";
import { resoudrePrixBatch } from "@/lib/tarificationBatch";
import { tariferLigne } from "@/lib/venteTarification";
import { prixRevendeur, resolveurPrixRevendeur } from "@/lib/revendeur";
import { POST as recalculer } from "@/app/api/admin/catalogue/produits/[id]/prix-auto/route";
import { POST as ajouterPrix } from "@/app/api/admin/catalogue/produits/[id]/prix/route";
import { DELETE as supprimerPrix, PATCH as modifierPrix } from "@/app/api/admin/catalogue/produits/[id]/prix/[prixId]/route";
import { PATCH as validerDemande } from "@/app/api/admin/catalogue/demandes-prix/[demandeId]/route";

const TAG = `manuel${Date.now()}`;
const ids: number[] = [];
let pdv = 0;

type Ligne = { montant: number; auto: boolean; portee?: "GLOBAL" | "AGENCE"; actif?: boolean };
/** Crée un produit (prix de base 1) avec ses lignes DETAIL, dans l'ordre donné. */
async function produit(lignes: Ligne[], prixAchat?: number) {
  const p = await prisma.produit.create({ data: { nom: `${TAG} ${ids.length}`, prixUnitaire: 1, prixAchat } });
  ids.push(p.id);
  for (const l of lignes) {
    await prisma.prixProduit.create({ data: { produitId: p.id, type: "DETAIL", pointDeVenteId: l.portee === "AGENCE" ? pdv : null, ...l } });
  }
  return p.id;
}
/** Prix de détail vu par toutes les résolutions : elles doivent être d'accord. */
async function partout(id: number) {
  const p = { id, prixUnitaire: 1, categorieId: null, familleId: null, marqueId: null };
  const ctx = { pointDeVenteId: pdv };
  return [
    await resoudrePrix(id, "DETAIL", ctx),
    (await resolveurGrillesPrix([id]))(id, ctx).DETAIL,
    (await resoudrePrixBatch([id], ["DETAIL"], ctx)).get(id)?.DETAIL,
    (await tariferLigne(p, 1, { ...ctx, appliquerPromotions: false })).prixUnitaire,
    await prixRevendeur(p, pdv),
    (await resolveurPrixRevendeur([id], pdv))(p),
  ];
}
const tous = (n: number) => Array(6).fill(n);
const prixBase = async (id: number) => Number((await prisma.produit.findUniqueOrThrow({ where: { id } })).prixUnitaire);
const appliquerAuto = async (id: number) => (await recalculer(
  new Request("http://localhost/x?apply=1", { method: "POST", body: "{}" }), { params: Promise.resolve({ id: String(id) }) },
)).json();

const ajouter = (id: number, montant: number) => ajouterPrix(
  new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ type: "DETAIL", montant, portee: "GLOBAL" }) }),
  { params: Promise.resolve({ id: String(id) }) },
);
const ligne = (id: number, auto: boolean) => prisma.prixProduit.findFirstOrThrow({ where: { produitId: id, auto }, orderBy: { id: "asc" } });
const ctxLigne = (id: number, prixId: number) => ({ params: Promise.resolve({ id: String(id), prixId: String(prixId) }) });
const modifier = (id: number, prixId: number, body: object) =>
  modifierPrix(new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) }), ctxLigne(id, prixId));

describe("à portée égale, le prix manuel prime sur l'automatique", () => {
  beforeAll(async () => {
    auth.userId = (await prisma.user.create({ data: { nom: "Test", prenom: "Prix", email: `${TAG}@test.local`, role: "ADMIN", etat: "ACTIF", passwordHash: await bcrypt.hash("secret-test", 4) } })).id;
    pdv = (await prisma.pointDeVente.create({ data: { nom: TAG, code: TAG } })).id;
  });
  afterAll(async () => {
    await prisma.demandeChangementPrix.deleteMany({ where: { produitId: { in: ids } } });
    await prisma.historiquePrixProduit.deleteMany({ where: { produitId: { in: ids } } });
    await prisma.produit.deleteMany({ where: { id: { in: ids } } });
    await prisma.pointDeVente.deleteMany({ where: { id: pdv } });
    await prisma.auditLog.deleteMany({ where: { userId: auth.userId } });
    await prisma.user.deleteMany({ where: { id: auth.userId } });
  });

  it("quel que soit l'ordre de création", async () => {
    expect(await partout(await produit([{ montant: 500, auto: false }, { montant: 700, auto: true }]))).toEqual(tous(500));
    expect(await partout(await produit([{ montant: 700, auto: true }, { montant: 500, auto: false }]))).toEqual(tous(500));
  });

  it("sans changer le reste : portée d'abord, auto si le manuel est inactif", async () => {
    expect(await partout(await produit([{ montant: 500, auto: false }, { montant: 900, auto: true, portee: "AGENCE" }]))).toEqual(tous(900));
    expect(await partout(await produit([{ montant: 500, auto: false, actif: false }, { montant: 700, auto: true }]))).toEqual(tous(700));
  });

  it("le recalcul automatique ne touche pas au prix de base si un prix manuel s'applique", async () => {
    const avecManuel = await produit([{ montant: 500, auto: false }], 300);
    await prisma.produit.update({ where: { id: avecManuel }, data: { prixUnitaire: 500 } });
    expect((await appliquerAuto(avecManuel)).data.prixManuelConserve).toBe(true);
    expect(await prixBase(avecManuel)).toBe(500);
    expect(await partout(avecManuel)).toEqual(tous(500));

    const sansManuel = await produit([], 300);
    const { data } = await appliquerAuto(sansManuel);
    expect(data.prixManuelConserve).toBe(false);
    expect(await prixBase(sansManuel)).toBe(data.calcul.prixVente);
    expect(await partout(sansManuel)).toEqual(tous(data.calcul.prixVente));
  });

  it("une demande de prix validée modifie le prix réellement appliqué", async () => {
    const id = await produit([{ montant: 700, auto: true }, { montant: 500, auto: false }]);
    const d = await prisma.demandeChangementPrix.create({ data: { produitId: id, champ: "VENTE", ancienPrix: 500, nouveauPrix: 650, motif: "test", demandeParId: auth.userId } });
    const res = await validerDemande(
      new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify({ action: "APPROUVER", password: "secret-test" }) }),
      { params: Promise.resolve({ demandeId: String(d.id) }) },
    );
    expect(res.status).toBe(200);
    expect(await partout(id)).toEqual(tous(650));
    expect(await prixBase(id)).toBe(650);
  });

  it("une demande validée sur un prix automatique survit au recalcul", async () => {
    const id = await produit([{ montant: 700, auto: true }], 300);
    const d = await prisma.demandeChangementPrix.create({ data: { produitId: id, champ: "VENTE", nouveauPrix: 650, motif: "test", demandeParId: auth.userId } });
    await validerDemande(
      new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify({ action: "APPROUVER", password: "secret-test" }) }),
      { params: Promise.resolve({ demandeId: String(d.id) }) },
    );
    await appliquerAuto(id);
    expect(await partout(id)).toEqual(tous(650));
    expect(await prixBase(id)).toBe(650);
  });

  it("un prix manuel s'ajoute à côté d'un prix automatique, mais pas d'un autre manuel", async () => {
    const id = await produit([{ montant: 700, auto: true }]);
    expect((await ajouter(id, 500)).status).toBe(201);
    expect(await partout(id)).toEqual(tous(500));
    expect(await prixBase(id)).toBe(500);
    expect((await ajouter(id, 400)).status).toBe(409);
  });

  it("retirer le prix manuel rend la main au prix automatique, prix de base compris", async () => {
    const id = await produit([{ montant: 700, auto: true }]);
    await ajouter(id, 500);
    const manuel = await ligne(id, false);
    expect((await modifier(id, manuel.id, { actif: false })).status).toBe(200);
    expect([await prixBase(id), ...(await partout(id))]).toEqual([700, ...tous(700)]);
    expect((await modifier(id, manuel.id, { actif: true })).status).toBe(200);
    expect([await prixBase(id), ...(await partout(id))]).toEqual([500, ...tous(500)]);
    expect((await supprimerPrix(new Request("http://localhost/x"), ctxLigne(id, manuel.id))).status).toBe(200);
    expect([await prixBase(id), ...(await partout(id))]).toEqual([700, ...tous(700)]);
  });

  it("corriger le montant d'une ligne automatique la rend manuelle", async () => {
    const id = await produit([{ montant: 700, auto: true }], 300);
    const auto = await ligne(id, true);
    await modifier(id, auto.id, { montant: 700 }); // montant inchangé : reste automatique
    expect((await ligne(id, true)).id).toBe(auto.id);
    expect((await (await modifier(id, auto.id, { montant: 620 })).json()).data.auto).toBe(false);
    await appliquerAuto(id);
    expect([await prixBase(id), ...(await partout(id))]).toEqual([620, ...tous(620)]);
    // La nouvelle ligne auto ne peut pas devenir un second prix manuel actif.
    expect((await modifier(id, (await ligne(id, true)).id, { montant: 610 })).status).toBe(409);
  });

  it("réactiver un ancien prix manuel est refusé si un autre est actif", async () => {
    const id = await produit([{ montant: 500, auto: false, actif: false }, { montant: 520, auto: false }]);
    expect((await modifier(id, (await ligne(id, false)).id, { actif: true })).status).toBe(409);
  });
});
