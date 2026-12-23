import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { JWT } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/authOptions";
import { empreintePhoto, urlPhoto, urlsPhotos } from "@/lib/photoProfil";

const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
let id: number;

type Args = Parameters<NonNullable<NonNullable<typeof authOptions.callbacks>["jwt"]>>[0];
async function jwt(token: Record<string, unknown>, trigger?: "update"): Promise<JWT> {
  return authOptions.callbacks!.jwt!({ token: { ...token }, trigger } as unknown as Args);
}
const jeton = (extra: Record<string, unknown> = {}) => ({ id: String(id), tokenVersion: 0, lastChecked: 0, ...extra });

describe("revalidation de session et photo par URL", () => {
  beforeAll(async () => {
    const u = await prisma.user.create({
      data: { nom: "Test", prenom: "Session", email: `session-${Date.now()}@test.local`, photo: PHOTO, etat: "ACTIF" },
    });
    id = u.id;
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (id) await prisma.user.delete({ where: { id } });
  });

  it("calcule la même empreinte en SQL et en JS", async () => {
    expect((await urlsPhotos([id])).get(id)).toBe(urlPhoto(id, PHOTO));
    expect(urlPhoto(id, PHOTO)).toBe(`/api/photos/${id}?v=${empreintePhoto(PHOTO)}`);
    expect(urlPhoto(id, "https://exemple.test/a.jpg")).toBe("https://exemple.test/a.jpg");
  });

  it("remplace la photo base64 d'un ancien jeton, même récemment vérifié", async () => {
    const t = await jwt(jeton({ photo: PHOTO, lastChecked: Date.now() }));
    expect(t.photo).toBe(urlPhoto(id, PHOTO));
    expect(t.error).toBeUndefined();
  });

  it("sert le cache pendant 60 s, puis relit la base", async () => {
    await jwt(jeton(), "update");
    await prisma.user.update({ where: { id }, data: { etat: "SUSPENDU" } });
    expect((await jwt(jeton())).error).toBeUndefined();

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    expect((await jwt(jeton())).error).toBe("SESSION_INVALID");
    vi.useRealTimers();
    await prisma.user.update({ where: { id }, data: { etat: "ACTIF" } });
  });

  it("session.update() relit immédiatement la base", async () => {
    await jwt(jeton(), "update");
    await prisma.user.update({ where: { id }, data: { nom: "Nouveau" } });
    expect((await jwt(jeton({ lastChecked: Date.now() }), "update")).nom).toBe("Nouveau");
  });

  it("accepte le nouveau jeton après changement de mot de passe et refuse l'ancien", async () => {
    await jwt(jeton(), "update"); // cache rempli avec tokenVersion 0
    await prisma.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
    expect((await jwt(jeton({ tokenVersion: 1 }))).error).toBeUndefined();
    expect((await jwt(jeton({ tokenVersion: 0 }))).error).toBe("SESSION_INVALID");
  });
});
