"use client";

// Clôture annuelle — partagée par les espaces Administrateur, Caissier et Comptable :
// ouverture d'un exercice, clôture (contrôles puis confirmation), consultation des données
// figées. Seul un administrateur masque ou réaffiche une année clôturée.
import { useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle, Download, Eye, EyeOff, FileText, Lock, PlusCircle } from "lucide-react";
import { useApi, useMutation } from "@/hooks/useApi";
import { formatCurrency, formatDateShort } from "@/lib/format";
import { exportMultiSheetXlsx, type XlsxColumn } from "@/lib/exportXlsx";
import type { LignePhoto, PhotoExercice } from "@/lib/comptabilite/photoExerciceTypes";
import Modal from "@/components/ui/Modal";
import KpiCard from "@/components/ui/KpiCard";

export interface ExerciceCloture {
  id: number; annee: number; statut: string; dateFin: string; dateCloture: string | null;
  masque: boolean; cloturePar: { nom: string; prenom: string } | null;
}
interface PreCloture {
  items: { cle: string; label: string; ok: boolean; bloquant: boolean; detail: string }[];
  peutCloturer: boolean; resultatNetPrevisionnel: number; nbNonValidees: number;
}

const STATUTS: Record<string, { label: string; style: string }> = {
  PREPARATION: { label: "En préparation", style: "bg-slate-100 text-slate-600" },
  OUVERT:      { label: "Ouvert",         style: "bg-emerald-50 text-emerald-700" },
  EN_CLOTURE:  { label: "En clôture",     style: "bg-amber-50 text-amber-700" },
  CLOTURE:     { label: "Clôturé",        style: "bg-red-50 text-red-600" },
  ARCHIVE:     { label: "Archivé",        style: "bg-slate-100 text-slate-500" },
};
const TOUT = /./; // la clôture et le masquage changent tous les écrans : on vide tout le cache
const BTN = "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40";
const BTN_CLAIR = `${BTN} border border-slate-200 text-slate-600 hover:bg-slate-50`;
const estClos = (e: ExerciceCloture) => e.statut === "CLOTURE" || e.statut === "ARCHIVE";

export default function ClotureAnnuelle({ actionsExercice }: {
  /** Actions propres à un espace (ex. écarts de change côté comptable). */
  actionsExercice?: (ex: ExerciceCloture) => ReactNode;
}) {
  const anneeCourante = new Date().getFullYear();
  const { data, loading, error } = useApi<{ data: ExerciceCloture[]; estAdmin: boolean }>("/api/comptable/exercices");
  const exercices = data?.data ?? [];

  const [annee, setAnnee] = useState(String(anneeCourante));
  const [aCloturer, setACloturer] = useState<ExerciceCloture | null>(null);
  const [aConsulter, setAConsulter] = useState<ExerciceCloture | null>(null);
  const [aBasculer, setABasculer] = useState<ExerciceCloture | null>(null);

  const { mutate: ouvrir, loading: ouverture } = useMutation<unknown, { annee: number }>(
    "/api/comptable/exercices", "POST", { successMessage: "Exercice ouvert", invalidate: "/api/comptable/exercices" });
  const { mutate: basculer, loading: bascule } = useMutation<unknown, { masque: boolean }>(
    () => `/api/comptable/exercices/${aBasculer?.id}/visibilite`, "PATCH", { successMessage: "Affichage mis à jour", invalidate: TOUT });

  const courantOuvert = exercices.some((e) => e.annee === anneeCourante && e.statut === "OUVERT");

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60 text-sm text-slate-600 space-y-1.5">
        <p>
          Clôturer une année fige son bilan, son compte de résultat, ses gains et ses pertes, puis masque ses mouvements
          et ses crédits soldés des listes et des tableaux de bord. L&apos;exercice suivant s&apos;ouvre et ses compteurs repartent de zéro.
        </p>
        <p>
          Les crédits et packs en cours, le stock, les clients et les soldes de caisse et de banque sont repris dans le nouvel exercice.
          Rien n&apos;est supprimé : un administrateur peut réafficher l&apos;année à tout moment.
        </p>
      </div>

      {data && !courantOuvert && (
        <div className="flex items-center justify-between gap-3 flex-wrap p-4 rounded-2xl border border-amber-300 bg-amber-50">
          <p className="text-sm text-amber-900 flex items-start gap-2">
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            L&apos;exercice {anneeCourante} n&apos;est pas ouvert : les ventes et encaissements de {anneeCourante} ne génèrent aucune écriture comptable.
          </p>
          <button onClick={() => ouvrir({ annee: anneeCourante })} disabled={ouverture}
            className={`${BTN} bg-amber-600 text-white hover:bg-amber-700`}>
            <PlusCircle size={14} /> Ouvrir {anneeCourante}
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/60">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2"><Lock className="text-emerald-600" size={20} /> Exercices</h3>
          <div className="flex items-center gap-2">
            <input type="number" aria-label="Année à ouvrir" value={annee} onChange={(e) => setAnnee(e.target.value)}
              className="w-24 px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            <button onClick={() => ouvrir({ annee: Number(annee) })} disabled={ouverture}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50">
              <PlusCircle size={15} /> Ouvrir l&apos;exercice
            </button>
          </div>
        </div>

        {loading && !data && <p className="text-center text-slate-400 text-sm py-6">Chargement…</p>}
        {error && <p className="text-center text-red-600 text-sm py-6">{error}</p>}
        {data && exercices.length === 0 && (
          <p className="text-center text-slate-400 text-sm py-6">Aucun exercice. Ouvrez l&apos;année à clôturer pour commencer.</p>
        )}

        <div className="space-y-2">
          {exercices.map((ex) => {
            const clos = estClos(ex);
            const statut = STATUTS[ex.statut] ?? STATUTS.PREPARATION;
            return (
              <div key={ex.id} className="flex items-center justify-between gap-3 flex-wrap p-3 border border-slate-100 rounded-xl">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-800">{ex.annee}</span>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${statut.style}`}>{statut.label}</span>
                  {clos && (
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${ex.masque ? "bg-slate-800 text-white" : "bg-blue-50 text-blue-700"}`}>
                      {ex.masque ? "Masqué" : "Affiché"}
                    </span>
                  )}
                  {ex.dateCloture && (
                    <span className="text-xs text-slate-500">
                      Clôturé le {formatDateShort(ex.dateCloture)}{ex.cloturePar && ` par ${ex.cloturePar.prenom} ${ex.cloturePar.nom}`}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {actionsExercice?.(ex)}
                  {!clos && (
                    <button onClick={() => setACloturer(ex)} className={`${BTN} bg-red-600 text-white hover:bg-red-700`}>
                      <Lock size={13} /> Clôturer l&apos;année
                    </button>
                  )}
                  {clos && (data?.estAdmin || !ex.masque) && (
                    <button onClick={() => setAConsulter(ex)} className={BTN_CLAIR}><FileText size={13} /> Voir les données</button>
                  )}
                  {clos && data?.estAdmin && (
                    <button onClick={() => setABasculer(ex)} className={BTN_CLAIR}>
                      {ex.masque ? <><Eye size={13} /> Réafficher</> : <><EyeOff size={13} /> Masquer</>}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {aCloturer && <ModaleCloture key={aCloturer.id} exercice={aCloturer} onClose={() => setACloturer(null)} />}
      {aConsulter && <ModaleDonnees exercice={aConsulter} onClose={() => setAConsulter(null)} />}

      <Modal open={!!aBasculer} onClose={() => setABasculer(null)} size="sm"
        title={aBasculer?.masque ? `Réafficher ${aBasculer.annee} ?` : `Masquer ${aBasculer?.annee} ?`}>
        {aBasculer && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              {aBasculer.masque
                ? `Les mouvements de ${aBasculer.annee} et des années clôturées suivantes réapparaîtront dans les listes et tableaux de bord de tous les utilisateurs, selon leurs droits.`
                : `Les mouvements de ${aBasculer.annee} et des années précédentes disparaîtront des listes et tableaux de bord. Vous garderez accès aux données figées ici.`}
            </p>
            <div className="flex gap-3">
              <button onClick={() => setABasculer(null)} className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50">Annuler</button>
              <button disabled={bascule}
                onClick={async () => { if (await basculer({ masque: !aBasculer.masque })) setABasculer(null); }}
                className="flex-1 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40">
                {aBasculer.masque ? "Réafficher" : "Masquer"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function ModaleCloture({ exercice, onClose }: { exercice: ExerciceCloture; onClose: () => void }) {
  const [saisie, setSaisie] = useState("");
  const [accepte, setAccepte] = useState(false);
  const { data, loading, error } = useApi<{ data: PreCloture }>(`/api/comptable/exercices/${exercice.id}/pre-cloture`);
  const { mutate, loading: envoi } = useMutation<unknown, { confirmation: number; accepterNonValidees: boolean }>(
    `/api/comptable/exercices/${exercice.id}/cloturer`, "POST",
    { successMessage: `Exercice ${exercice.annee} clôturé`, invalidate: TOUT });
  const etat = data?.data;
  const pret = !!etat?.peutCloturer && saisie.trim() === String(exercice.annee) && (etat.nbNonValidees === 0 || accepte);

  return (
    <Modal open onClose={onClose} title={`Clôturer l'année ${exercice.annee}`}>
      {loading && !etat && <p className="text-sm text-slate-500 py-6 text-center">Vérifications en cours…</p>}
      {error && !etat && <p className="text-sm text-red-600 py-6 text-center">{error}</p>}
      {etat && (
        <div className="space-y-4">
          <div className="space-y-2">
            {[...etat.items].sort((a, b) => Number(a.ok) - Number(b.ok) || Number(b.bloquant) - Number(a.bloquant)).map((item) => (
              <div key={item.cle} className={`flex items-start gap-3 p-2.5 rounded-xl border ${
                item.ok ? "border-emerald-200 bg-emerald-50/30" : item.bloquant ? "border-red-200 bg-red-50/40" : "border-amber-200 bg-amber-50/30"}`}>
                {item.ok
                  ? <CheckCircle size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                  : <AlertCircle size={16} className={`shrink-0 mt-0.5 ${item.bloquant ? "text-red-500" : "text-amber-500"}`} />}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">
                    {item.label} {!item.ok && item.bloquant && <span className="text-xs text-red-600 font-semibold">(bloquant)</span>}
                  </p>
                  <p className="text-xs text-slate-500 [overflow-wrap:anywhere]">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl">
            <span className="text-sm text-slate-600">Résultat de l&apos;année (écritures validées)</span>
            <span className={`font-bold ${etat.resultatNetPrevisionnel >= 0 ? "text-emerald-600" : "text-red-600"}`}>{formatCurrency(etat.resultatNetPrevisionnel)}</span>
          </div>

          {etat.peutCloturer ? (
            <>
              {etat.nbNonValidees > 0 && (
                <label className="flex items-start gap-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} className="mt-0.5" />
                  <span>
                    J&apos;ai compris : {etat.nbNonValidees} écriture(s) non validée(s) resteront définitivement hors du résultat et du bilan.
                    Pour les inclure, faites-les valider en comptabilité avant de clôturer.
                  </span>
                </label>
              )}
              <label className="block text-sm text-slate-700">
                La clôture est définitive et concerne tous les points de vente. Saisissez <strong>{exercice.annee}</strong> pour confirmer :
                <input value={saisie} onChange={(e) => setSaisie(e.target.value)} inputMode="numeric"
                  className="mt-1.5 w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-500" />
              </label>
            </>
          ) : (
            <p className="text-sm text-red-600">Les points bloquants ci-dessus doivent être réglés avant de clôturer.</p>
          )}

          <div className="flex gap-3">
            <button onClick={onClose} className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50">Annuler</button>
            <button disabled={!pret || envoi}
              onClick={async () => { if (await mutate({ confirmation: exercice.annee, accepterNonValidees: accepte })) onClose(); }}
              className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-40 flex items-center justify-center gap-2">
              <Lock size={15} /> {envoi ? "Clôture en cours…" : `Clôturer ${exercice.annee}`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

const COLONNES: XlsxColumn<Record<string, unknown>>[] = [
  { label: "Compte", key: "compteNumero", width: 12 },
  { label: "Libellé", key: "libelle", width: 40 },
  { label: "Montant", key: "montant", type: "currency" },
];

function lignesActivite(p: PhotoExercice): { libelle: string; nombre: number | null; montant: number | null }[] {
  const a = p.activite, r = p.reports;
  return [
    { libelle: "Ventes directes", nombre: a.ventes.nombre, montant: a.ventes.montant },
    { libelle: "Ventes directes : encaissé", nombre: null, montant: a.ventes.encaisse },
    { libelle: "Versements packs", ...a.versementsPacks },
    { libelle: "Remboursements de crédits", ...a.remboursementsCredits },
    { libelle: "Crédits accordés", ...a.creditsAccordes },
    { libelle: "Décaissements de caisse", ...a.decaissementsCaisse },
    { libelle: "Entrées en stock (prix d'achat actuel)", nombre: null, montant: a.entreesStock },
    { libelle: "Pertes de stock : perte, casse, vol", nombre: null, montant: a.pertesStock },
    { libelle: "Nouvelles souscriptions", nombre: a.nouvellesSouscriptions, montant: null },
    { libelle: "Nouveaux clients", nombre: a.nouveauxClients, montant: null },
    { libelle: "Repris : crédits en cours", ...r.creditsEnCours },
    { libelle: "Repris : packs en cours", ...r.packsEnCours },
    { libelle: "Repris : valeur du stock", nombre: null, montant: r.valeurStock },
  ];
}

function ModaleDonnees({ exercice, onClose }: { exercice: ExerciceCloture; onClose: () => void }) {
  const { data, loading, error } = useApi<{ data: PhotoExercice; figee: boolean }>(`/api/comptable/exercices/${exercice.id}/donnees`);
  const p = data?.data;

  async function exporter() {
    if (!p) return;
    const feuille = (sheetName: string, rows: LignePhoto[]) => ({
      sheetName, kind: "object" as const, rows: rows as unknown as Record<string, unknown>[], columns: COLONNES, title: `${sheetName} ${p.annee}`,
    });
    await exportMultiSheetXlsx([
      feuille("Gains", p.compteResultat.produits),
      feuille("Pertes et charges", p.compteResultat.charges),
      feuille("Bilan actif", p.bilan.actif),
      feuille("Bilan passif", p.bilan.passif),
      {
        sheetName: "Activité", kind: "object", rows: lignesActivite(p), title: `Activité ${p.annee}`,
        columns: [{ label: "Indicateur", key: "libelle", width: 42 }, { label: "Nombre", key: "nombre", type: "number" }, { label: "Montant", key: "montant", type: "currency" }],
      },
    ], `exercice-${p.annee}.xlsx`);
  }

  return (
    <Modal open onClose={onClose} size="lg" title={`Exercice ${exercice.annee}`}>
      {loading && !p && <p className="text-sm text-slate-500 py-6 text-center">Chargement…</p>}
      {error && !p && <p className="text-sm text-red-600 py-6 text-center">{error}</p>}
      {p && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs text-slate-500">
              {data.figee ? `Données figées le ${formatDateShort(p.genereeLe)}.` : "Exercice clôturé avant l'archivage des données : chiffres recalculés, stock et restes dus à ce jour."}
            </p>
            <button onClick={exporter} className={BTN_CLAIR}><Download size={13} /> Excel</button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiCard label="Gains (produits)" value={p.compteResultat.totalProduits} format={formatCurrency} accent="success" icon={<CheckCircle size={18} />} />
            <KpiCard label="Pertes et charges" value={p.compteResultat.totalCharges} format={formatCurrency} accent="error" icon={<AlertCircle size={18} />} />
            <KpiCard label="Résultat net" value={p.compteResultat.resultatNet} format={formatCurrency} accent={p.compteResultat.resultatNet >= 0 ? "primary" : "warning"} icon={<FileText size={18} />} />
          </div>

          <section>
            <h4 className="font-semibold text-slate-800 mb-2">Tableau de bord de l&apos;année</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  {lignesActivite(p).map((l) => (
                    <tr key={l.libelle}>
                      <td className="py-1.5 pr-3 text-slate-600">{l.libelle}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500">{l.nombre ?? ""}</td>
                      <td className="py-1.5 pl-3 text-right font-semibold text-slate-800 whitespace-nowrap">{l.montant === null ? "" : formatCurrency(l.montant)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h4 className="font-semibold text-slate-800 mb-2">Compte de résultat</h4>
            <div className="grid sm:grid-cols-2 gap-4">
              <Colonne titre="Produits" lignes={p.compteResultat.produits} total={p.compteResultat.totalProduits} />
              <Colonne titre="Charges" lignes={p.compteResultat.charges} total={p.compteResultat.totalCharges} />
            </div>
          </section>

          <section>
            <h4 className="font-semibold text-slate-800 mb-2">Bilan au 31/12/{p.annee}</h4>
            <div className="grid sm:grid-cols-2 gap-4">
              <Colonne titre="Actif" lignes={p.bilan.actif} total={p.bilan.totalActif} />
              <Colonne titre="Passif" lignes={p.bilan.passif} total={p.bilan.totalPassif} />
            </div>
          </section>

          {p.resultatParPointDeVente.length > 0 && (
            <section>
              <h4 className="font-semibold text-slate-800 mb-2">Résultat par point de vente</h4>
              <Colonne titre="Point de vente" total={p.resultatParPointDeVente.reduce((s, v) => s + v.resultat, 0)}
                lignes={p.resultatParPointDeVente.map((v) => ({ compteNumero: "", libelle: v.nom, montant: v.resultat }))} />
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

function Colonne({ titre, lignes, total }: { titre: string; lignes: LignePhoto[]; total: number }) {
  return (
    <div className="border border-slate-200 rounded-xl p-3 text-sm min-w-0">
      <p className="text-xs font-semibold text-slate-500 uppercase mb-1.5">{titre}</p>
      {lignes.length === 0 && <p className="text-xs text-slate-400">Aucune écriture validée</p>}
      {lignes.map((l) => (
        <div key={`${l.compteNumero}-${l.libelle}`} className="flex justify-between gap-3 py-0.5">
          <span className="text-slate-600 text-xs min-w-0 [overflow-wrap:anywhere]">{l.compteNumero !== "RP" && l.compteNumero} {l.compteNumero === "RP" ? "Résultat de l'année" : l.libelle}</span>
          <span className={`whitespace-nowrap ${l.montant < 0 ? "text-red-600" : "text-slate-800"}`}>{formatCurrency(l.montant)}</span>
        </div>
      ))}
      <div className="flex justify-between gap-3 mt-2 pt-2 border-t border-slate-200 font-bold text-slate-800">
        <span>Total</span><span className="whitespace-nowrap">{formatCurrency(total)}</span>
      </div>
    </div>
  );
}
