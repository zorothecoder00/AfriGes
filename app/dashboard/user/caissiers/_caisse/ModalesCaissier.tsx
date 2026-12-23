"use client";

import { Pencil, X, AlertCircle, Loader2, Trash2, Banknote, CheckCircle, AlertTriangle } from "lucide-react";
import FactureModal from "@/components/FactureModal";
import FicheDecaissementModal from "@/components/FicheDecaissementModal";
import { formatCurrency, formatDate } from "@/lib/format";
import { CreditRappelInfo } from "@/components/CreditRappelInfo";
import { ClientSearchSelect } from "@/components/ClientSearchSelect";
import BordereauRemboursement from "@/components/BordereauRemboursement";
import Portal from "@/components/ui/Portal";
import { ModalNouvelleSouscriptionPack } from "./ModalNouvelleSouscription";
import { TicketDecaissement, TicketRecu, TicketVenteDirecte } from "./Tickets";
import { modePaiementLabel } from "./affichage";
import type { Caissier } from "./useCaissier";

/** Fenêtres modales de la caisse, communes à plusieurs onglets. */
export default function ModalesCaissier({
  recuModal, recuData, setRecuModal, recuOpModal, recuOpData, setRecuOpModal, venteRecuModal,
  venteRecuData, setVenteRecuModal, factureVenteId, setFactureVenteId, factureReceptionId,
  setFactureReceptionId, factureCreditId, setFactureCreditId, ficheOp, setFicheOp,
  refetchOperations, showNouvelleSouscription, packsRes, setShowNouvelleSouscription, refetchPacks,
  refetchDashboard, refetchHistoEnc, bordereauData, setBordereauData, dureeCredit, setDureeCredit,
  dureeError, dureeForm, setDureeForm, ajouterJours, ecartJours, saveDuree, dureeLoading,
  paiementsCredit, setPaiementsCredit, paiementsLoading, paiementsList, openEditRemb,
  paiementToHistoItem, handleSupprimerRemboursement, suppressionRembId, editRemb, setEditRemb,
  editRembForm, setEditRembForm, collecteurs, saveEditRemb, editRembSaving, rembCreditId,
  setRembCreditId, rembCredit, rembDate, setRembDate, rembJour, setRembJour, rembNbJours,
  rembAgent, setRembAgent, rembMontant, setRembMontant, rembNotes, setRembNotes,
  handleRembourserCredit, rembLoading, showProForma, setShowProForma, versementModal,
  selectedSouscription, setVersementModal, erreurVersement, handleCollecterVersement,
  versementMontant, setVersementMontant, versementNotes, setVersementNotes, versementDate,
  setVersementDate, collectant, editDateModal, editDateVersementId, setEditDateModal,
  handleSaveEditDate, editMontantMax, editMontantValue, setEditMontantValue, editDateValue,
  setEditDateValue, editNotesValue, setEditNotesValue, t, modifiantDate,
}: Caissier) {
  return (
    <>
      {/* ── Modals ── */}
      {recuModal      && recuData      && <TicketRecu          data={recuData}      onClose={() => setRecuModal(false)} />}
      {recuOpModal    && recuOpData    && <TicketDecaissement  data={recuOpData}    onClose={() => setRecuOpModal(false)} />}
      {venteRecuModal && venteRecuData && <TicketVenteDirecte  data={venteRecuData} onClose={() => setVenteRecuModal(false)} />}
      {factureVenteId     && <FactureModal venteDirecteId={factureVenteId}       onClose={() => setFactureVenteId(null)} />}
      {factureReceptionId && <FactureModal receptionPackId={factureReceptionId} onClose={() => setFactureReceptionId(null)} />}
      {factureCreditId    && <FactureModal creditClientId={factureCreditId}      onClose={() => setFactureCreditId(null)} />}
      {ficheOp && (
        <FicheDecaissementModal
          operationInitiale={{
            source: "CAISSE", id: ficheOp.id, reference: ficheOp.reference, montant: ficheOp.montant, motif: ficheOp.motif,
            categorie: ficheOp.categorie, mode: ficheOp.mode, date: ficheOp.createdAt, operateurNom: ficheOp.operateurNom, pointDeVente: null,
            beneficiaire: ficheOp.beneficiaire ? { id: ficheOp.beneficiaire.id, nom: ficheOp.beneficiaire.nom, prenom: ficheOp.beneficiaire.prenom, telephone: ficheOp.beneficiaire.telephone ?? null } : null,
          }}
          onClose={() => setFicheOp(null)}
          onDone={() => { setFicheOp(null); refetchOperations(); }}
        />
      )}
      {showNouvelleSouscription && (
        <ModalNouvelleSouscriptionPack
          packs={packsRes?.packs ?? []}
          onClose={() => setShowNouvelleSouscription(false)}
          onSuccess={() => { refetchPacks(); refetchDashboard(); refetchHistoEnc(); }}
        />
      )}

      {bordereauData && (
        <BordereauRemboursement
          credit={bordereauData.credit}
          client={bordereauData.client}
          onClose={() => setBordereauData(null)}
        />
      )}

      {/* ── Modal : modifier la durée / date du crédit ─────────────────────────── */}
      {dureeCredit && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[200]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-lg shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-amber-600" /> Modifier le crédit
              </h3>
              <button onClick={() => setDureeCredit(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {dureeError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />{dureeError}
                </div>
              )}
              <CreditRappelInfo
                reference={dureeCredit.reference}
                clientNom={dureeCredit.clientNom}
                dateDebut={dureeCredit.dateDebut}
                montantTotal={dureeCredit.montantTotal}
                montantRembourse={dureeCredit.montantRembourse}
                soldeRestant={dureeCredit.soldeRestant}
              />
              {dureeCredit.montantRembourse > 0 && (
                <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 text-xs text-orange-700 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  Ce crédit a déjà des remboursements ({formatCurrency(dureeCredit.montantRembourse)}) : l&apos;échéancier sera régénéré et le déjà-payé réimputé. Le montant total ne peut pas descendre sous ce déjà-payé.
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Client <span className="text-red-500">*</span></label>
                <ClientSearchSelect
                  apiBase="/api/caissier/clients"
                  clientId={dureeForm.clientId}
                  nom={dureeForm.clientNom}
                  onSelect={(c) => setDureeForm(f => ({ ...f, clientId: c.id, clientNom: c.nom }))}
                />
                {dureeForm.clientId !== dureeCredit.clientId && (
                  <p className="text-[11px] text-amber-700 mt-1">Le crédit, son solde dû et ses remboursements passeront sur ce client.</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant total (FCFA) <span className="text-red-500">*</span></label>
                <input type="number" min={0} step="1" value={dureeForm.montantTotal}
                  onChange={(e) => setDureeForm(f => ({ ...f, montantTotal: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                {Number(dureeForm.montantTotal) > 0 && Number(dureeForm.dureeJours) > 0 && (
                  <p className="text-[11px] text-gray-500 mt-1">
                    ≈ {formatCurrency(Math.ceil(Number(dureeForm.montantTotal) / Number(dureeForm.dureeJours)))} / jour · reste à payer {formatCurrency(Math.max(0, Number(dureeForm.montantTotal) - dureeCredit.montantRembourse))}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de début <span className="text-red-500">*</span></label>
                  <input type="date" value={dureeForm.dateDebut}
                    onChange={(e) => setDureeForm(f => ({ ...f, dateDebut: e.target.value, dateEcheanceFin: ajouterJours(e.target.value, Number(f.dureeJours)) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Durée (jours)</label>
                  <input type="number" min={1} value={dureeForm.dureeJours} disabled={!!dureeCredit.formule}
                    onChange={(e) => setDureeForm(f => ({ ...f, dureeJours: e.target.value, dateEcheanceFin: ajouterJours(f.dateDebut, Number(e.target.value)) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Échéance finale</label>
                  <input type="date" value={dureeForm.dateEcheanceFin} min={ajouterJours(dureeForm.dateDebut, 1)} disabled={!!dureeCredit.formule}
                    onChange={(e) => setDureeForm(f => ({ ...f, dateEcheanceFin: e.target.value, dureeJours: String(ecartJours(f.dateDebut, e.target.value)) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60" />
                </div>
              </div>
              {dureeCredit.formule && (
                <p className="text-[11px] text-gray-500">Formule {dureeCredit.formule === "QUINZAINE" ? "Quinzaine" : "Trentaine"} : la durée est fixée par la formule ; seule la date de début déplace l&apos;échéance.</p>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Garantie</label>
                <input type="text" value={dureeForm.garantie}
                  onChange={(e) => setDureeForm(f => ({ ...f, garantie: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observations</label>
                <textarea rows={2} value={dureeForm.observations}
                  onChange={(e) => setDureeForm(f => ({ ...f, observations: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-5 py-4 sticky bottom-0 bg-white flex-wrap border-t border-gray-100">
              <button onClick={() => setDureeCredit(null)} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Annuler</button>
              <button onClick={saveDuree} disabled={dureeLoading}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-amber-600 hover:bg-amber-700 rounded-lg font-medium disabled:opacity-50">
                {dureeLoading ? <><Loader2 className="w-4 h-4 animate-spin" />Traitement…</> : "Enregistrer"}
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}

      {/* ── Modal paiements d'un crédit (corriger / supprimer un remboursement) ── */}
      {paiementsCredit && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[150]" onClick={() => setPaiementsCredit(null)}>
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-xl modal-panel flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div>
                <h3 className="font-bold text-gray-900">Paiements — {paiementsCredit.reference}</h3>
                <p className="text-xs text-gray-500">{paiementsCredit.clientNom}</p>
              </div>
              <button onClick={() => setPaiementsCredit(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="overflow-y-auto">
              {paiementsLoading ? (
                <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
              ) : paiementsList.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">Aucun remboursement enregistré</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>{["Date", "Montant", "Jour", "Mode", "Statut", ""].map((h) => (
                        <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                      ))}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paiementsList.map((p) => {
                        const modifiable = p.statut !== "REJETE";
                        return (
                          <tr key={p.id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 text-xs text-slate-600">{formatDate(p.dateRemboursement)}</td>
                            <td className="px-4 py-2.5 font-bold text-emerald-600">{formatCurrency(Number(p.montant))}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-500">{p.numeroJour ?? "—"}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-500">{p.modePaiement ? modePaiementLabel(p.modePaiement) : "—"}</td>
                            <td className="px-4 py-2.5 text-xs">
                              <span className={`px-2 py-0.5 rounded-full font-medium ${p.statut === "CONFIRME" ? "bg-emerald-100 text-emerald-700" : p.statut === "REJETE" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                                {p.statut === "CONFIRME" ? "Confirmé" : p.statut === "REJETE" ? "Rejeté" : "En attente"}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              {modifiable && (
                                <div className="flex items-center gap-1">
                                  <button onClick={() => openEditRemb(paiementToHistoItem(p))} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg" title="Corriger le remboursement"><Pencil size={14} /></button>
                                  <button
                                    onClick={() => handleSupprimerRemboursement(paiementToHistoItem(p))}
                                    disabled={suppressionRembId === p.id}
                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                                    title="Supprimer ce remboursement"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
        </Portal>
      )}

      {/* ── Modal correction d'un remboursement crédit (historique ou paiements d'un crédit) ── */}
      {editRemb && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[200]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2"><Pencil size={18} className="text-amber-600" /> Corriger le remboursement</h3>
              <button onClick={() => setEditRemb(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
                {editRemb.client} · {editRemb.libelle} · <span className="font-semibold text-gray-700">{formatCurrency(editRemb.montant)}</span>
                <span className="block text-[11px] text-amber-600 mt-0.5">Corriger le montant recalcule automatiquement le crédit (échéancier, solde) et le recouvrement RIA.</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant encaissé (FCFA)</label>
                <input type="number" min={1} value={editRembForm.montant} onChange={(e) => setEditRembForm((f) => ({ ...f, montant: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de collecte</label>
                  <input type="date" value={editRembForm.dateCollecte} onChange={(e) => setEditRembForm((f) => ({ ...f, dateCollecte: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">N° de jour</label>
                  <input type="number" min={1} value={editRembForm.numeroJour} onChange={(e) => setEditRembForm((f) => ({ ...f, numeroJour: e.target.value }))}
                    placeholder="—" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Agent collecteur</label>
                <select value={editRembForm.agentCollecteurId} onChange={(e) => setEditRembForm((f) => ({ ...f, agentCollecteurId: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500">
                  <option value="">— Inchangé / aucun —</option>
                  {collecteurs.map((c) => <option key={c.id} value={c.id}>{c.prenom} {c.nom}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observation</label>
                <textarea rows={2} value={editRembForm.observation} onChange={(e) => setEditRembForm((f) => ({ ...f, observation: e.target.value }))}
                  placeholder="Commentaire…" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-5 py-4 sticky bottom-0 bg-white flex-wrap border-t border-gray-100">
              <button onClick={() => setEditRemb(null)} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Annuler</button>
              <button onClick={saveEditRemb} disabled={editRembSaving}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-amber-600 hover:bg-amber-700 rounded-lg font-medium disabled:opacity-50">
                {editRembSaving ? <><Loader2 className="w-4 h-4 animate-spin" />Enregistrement…</> : <>Enregistrer</>}
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}

      {/* ── Modal remboursement crédit au comptoir ── */}
      {rembCreditId !== null && (
        <Portal>
        <div className="modal-overlay bg-black/50 z-[200]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-sm shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Banknote className="w-5 h-5 text-emerald-600" />
                Remboursement au comptoir
              </h3>
              <button onClick={() => setRembCreditId(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {rembCredit && (
                <CreditRappelInfo
                  reference={rembCredit.reference}
                  clientNom={rembCredit.clientNom}
                  dateDebut={rembCredit.dateDebut}
                  montantTotal={rembCredit.montantTotal}
                  montantRembourse={rembCredit.montantRembourse}
                  soldeRestant={rembCredit.soldeRestant}
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Date de collecte</label>
                  <input type="date" value={rembDate} onChange={(e) => setRembDate(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">N° de jour</label>
                  <select value={rembJour} onChange={(e) => setRembJour(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="">—</option>
                    {Array.from({ length: rembNbJours }, (_, i) => i + 1).map((j) => (
                      <option key={j} value={j}>Jour {j}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Agent collecteur</label>
                <select value={rembAgent} onChange={(e) => setRembAgent(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  <option value="">— Moi-même —</option>
                  {collecteurs.map((a) => (
                    <option key={a.id} value={a.id}>{a.prenom} {a.nom}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Montant attendu</label>
                <input type="text" readOnly
                  value={rembCredit?.montantJournalier ? formatCurrency(rembCredit.montantJournalier) : "—"}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-100 text-gray-500" />
                <p className="text-[11px] text-gray-400 mt-1">Montant journalier indicatif — l&apos;échéance exacte du jour est recalculée à l&apos;enregistrement.</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Montant encaissé (FCFA) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number" min="1" value={rembMontant}
                  onChange={(e) => setRembMontant(e.target.value)}
                  placeholder="Ex : 5 000"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observation (optionnel)</label>
                <textarea rows={2} value={rembNotes} onChange={(e) => setRembNotes(e.target.value)}
                  placeholder="Commentaire…"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-5 py-4 sticky bottom-0 bg-white flex-wrap border-t border-gray-100">
              <button onClick={() => setRembCreditId(null)}
                className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Annuler
              </button>
              <button onClick={handleRembourserCredit}
                disabled={rembLoading || !rembMontant || Number(rembMontant) <= 0}
                className="flex items-center gap-2 px-5 py-2 text-sm text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg font-medium disabled:opacity-50">
                {rembLoading
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Traitement…</>
                  : <>Confirmer</>}
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}
      {showProForma       && <FactureModal proFormaMode searchClientsUrl="/api/caissier/clients" searchProduitsUrl="/api/caissier/produits" onClose={() => setShowProForma(false)} />}

      {/* Modal Versement */}
      {versementModal && selectedSouscription && (
        <Portal>
        <div className="modal-overlay bg-black/60 z-[300]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-emerald-50 p-3 rounded-xl"><Banknote className="text-emerald-600 w-6 h-6" /></div>
                <div>
                  <h2 className="text-xl font-bold text-slate-800">Encaisser un versement</h2>
                  <p className="text-sm text-slate-500">
                    {selectedSouscription?.client
                      ? `${selectedSouscription?.client.prenom} ${selectedSouscription?.client.nom}`
                      : selectedSouscription?.user
                      ? `${selectedSouscription?.user.prenom} ${selectedSouscription?.user.nom}`
                      : "—"}
                    {" · "}
                    {selectedSouscription?.pack.nom}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setVersementModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>

            {erreurVersement && (
              <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2">
                <AlertCircle className="text-red-500 w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-red-700 text-sm">{erreurVersement}</p>
              </div>
            )}

            <form onSubmit={handleCollecterVersement} className="p-6 space-y-4">
              {/* Résumé souscription */}
              <div className="bg-slate-50 rounded-xl p-4 space-y-2 border border-slate-200">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Montant total</span>
                  <span className="font-semibold">{formatCurrency(Number(selectedSouscription?.montantTotal))}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Déjà versé</span>
                  <span className="font-semibold text-emerald-600">{formatCurrency(Number(selectedSouscription?.montantVerse))}</span>
                </div>
                <div className="flex justify-between text-sm font-bold">
                  <span className="text-slate-600">Reste à payer</span>
                  <span className="text-amber-600">{formatCurrency(Number(selectedSouscription?.montantRestant))}</span>
                </div>
                {selectedSouscription?.echeances.length > 0 && (() => {
                  const enRetard = selectedSouscription?.echeances.filter((e) => e.statut === "EN_RETARD");
                  const prochaine = selectedSouscription?.echeances[0];
                  if (enRetard.length > 1) {
                    const totalRetard = enRetard.reduce((s, e) => s + Number(e.montant), 0);
                    return (
                      <div className="pt-1 border-t border-red-200 bg-red-50 rounded-lg px-2 py-1.5 mt-1">
                        <p className="text-xs text-red-600 font-semibold">
                          ⚠ {enRetard.length} échéances en retard — Total dû : {formatCurrency(totalRetard)}
                        </p>
                      </div>
                    );
                  }
                  return (
                    <div className="pt-1 border-t border-slate-200">
                      <p className="text-xs text-slate-500">
                        Prochaine échéance ({prochaine.statut === "EN_RETARD" ? (
                          <span className="text-red-500 font-medium">EN RETARD</span>
                        ) : (
                          <span>le {formatDate(prochaine.datePrevue)}</span>
                        )}) : {formatCurrency(Number(prochaine.montant))}
                      </p>
                    </div>
                  );
                })()}
              </div>

              {/* Montant */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Montant versé (FCFA)</label>
                <input
                  type="number"
                  min="1"
                  max={Number(selectedSouscription?.montantRestant)}
                  step="1"
                  value={versementMontant}
                  onChange={(e) => setVersementMontant(e.target.value)}
                  required
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                  placeholder="Ex : 5000"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Notes (optionnel)</label>
                <input
                  type="text"
                  value={versementNotes}
                  onChange={(e) => setVersementNotes(e.target.value)}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                  placeholder="Ex : paiement espèces"
                />
              </div>

              {/* Date de collecte */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Date de collecte
                </label>
                <input
                  type="date"
                  value={versementDate}
                  onChange={(e) => setVersementDate(e.target.value)}
                  max={new Date().toISOString().slice(0, 10)}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 text-sm"
                />
                {versementDate && versementDate !== new Date().toISOString().slice(0, 10) && (
                  <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                    <AlertCircle size={12} />
                    Collecte antérieure enregistrée au {new Date(versementDate).toLocaleDateString("fr-FR")}
                  </p>
                )}
              </div>

              {/* Récapitulatif */}
              {versementMontant && Number(versementMontant) > 0 && (
                <div className="rounded-xl p-4 border bg-emerald-50 border-emerald-200 flex justify-between items-center">
                  <span className="text-sm font-medium text-slate-700">Montant à encaisser</span>
                  <span className="text-2xl font-bold text-emerald-700">{formatCurrency(Number(versementMontant))}</span>
                </div>
              )}

              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 px-6 pb-6 pt-3 bg-white border-t border-slate-100">
              <button
                type="submit"
                disabled={collectant}
                className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl hover:from-emerald-700 hover:to-teal-700 transition-all font-semibold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {collectant ? (
                  <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Enregistrement...</>
                ) : (
                  <><CheckCircle size={18} />Valider le versement</>
                )}
              </button>
              </div>
            </form>
          </div>
        </div>
        </Portal>
      )}

      {/* Modal Modifier un versement (date + montant) */}
      {editDateModal && (
        <Portal>
        <div className="modal-overlay bg-black/60 z-[300]">
          <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain w-full max-w-sm shadow-xl">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="bg-amber-50 p-3 rounded-xl"><Pencil className="text-amber-600 w-5 h-5" /></div>
                <div>
                  <h2 className="text-lg font-bold text-slate-800">Corriger le versement</h2>
                  <p className="text-xs text-slate-500">Versement #{editDateVersementId}</p>
                </div>
              </div>
              <button
                onClick={() => setEditDateModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEditDate} className="p-6 space-y-4">
              {/* Montant */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Montant versé (FCFA)
                </label>
                <input
                  type="number"
                  min="1"
                  max={editMontantMax > 0 ? editMontantMax : undefined}
                  step="1"
                  value={editMontantValue}
                  onChange={(e) => setEditMontantValue(e.target.value)}
                  required
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm"
                />
                {editMontantMax > 0 && (
                  <p className="text-xs text-slate-400 mt-1">Max : {formatCurrency(editMontantMax)}</p>
                )}
              </div>

              {/* Date */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Date de paiement
                </label>
                <input
                  type="date"
                  value={editDateValue}
                  onChange={(e) => setEditDateValue(e.target.value)}
                  max={new Date().toISOString().slice(0, 10)}
                  required
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm"
                />
                {editDateValue && editDateValue !== new Date().toISOString().slice(0, 10) && (
                  <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                    <AlertTriangle size={12} />
                    Collecte antérieure au {new Date(editDateValue).toLocaleDateString("fr-FR")}
                  </p>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Note (facultatif)
                </label>
                <textarea
                  value={editNotesValue}
                  onChange={(e) => setEditNotesValue(e.target.value)}
                  rows={2}
                  placeholder="Correction, remarque…"
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 bg-slate-50 text-sm resize-none"
                />
              </div>

              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 px-6 pb-6 pt-3 bg-white border-t border-slate-100 flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditDateModal(false)}
                  className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  {t('btn_cancel')}
                </button>
                <button
                  type="submit"
                  disabled={modifiantDate}
                  className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {modifiantDate ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <><CheckCircle size={16} />Enregistrer</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
        </Portal>
      )}
    </>
  );
}
