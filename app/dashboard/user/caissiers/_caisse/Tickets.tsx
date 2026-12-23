"use client";

import { useCallback } from "react";
import { Receipt, X, Printer, ShoppingBag } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import Portal from "@/components/ui/Portal";
import type { RecuData, RecuOperationData, RecuVenteDirecteData } from "./types";

export function TicketRecu({ data, onClose }: { data: RecuData["data"]; onClose: () => void }) {
  const handlePrint = useCallback(() => {
    const win = window.open("", "_blank", "width=400,height=650");
    if (!win) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Reçu ${data.recu.numero}</title>
    <style>
      body{font-family:monospace;font-size:12px;max-width:300px;margin:0 auto;padding:16px}
      .center{text-align:center} .bold{font-weight:bold} .big{font-size:18px}
      .line{border-top:1px dashed #333;margin:8px 0}
      .row{display:flex;justify-content:space-between;margin:3px 0}
      .total{font-size:16px;font-weight:bold}
    </style></head><body>
    <div class="center bold big">${data.entreprise.nom}</div>
    ${data.entreprise.adresse ? `<div class="center">${data.entreprise.adresse}</div>` : ""}
    ${data.entreprise.telephone ? `<div class="center">Tél: ${data.entreprise.telephone}</div>` : ""}
    <div class="line"></div>
    <div class="center bold">REÇU DE VERSEMENT</div>
    <div class="center">${data.recu.numero}</div>
    <div class="center">${new Date(data.recu.date).toLocaleString("fr-FR")}</div>
    <div class="center">Caissier: ${data.recu.caissier}</div>
    <div class="line"></div>
    <div class="row"><span>Client :</span><span class="bold">${data.client.nom}</span></div>
    ${data.client.telephone ? `<div class="row"><span>Tél :</span><span>${data.client.telephone}</span></div>` : ""}
    <div class="line"></div>
    <div class="row"><span>Pack :</span><span class="bold">${data.souscription?.packNom}</span></div>
    <div class="row"><span>Type versement :</span><span>${data.versement.typeLabel}</span></div>
    <div class="line"></div>
    <div class="row total"><span>MONTANT VERSÉ</span><span>${data.versement.montant.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="line"></div>
    <div class="row"><span>Total du pack :</span><span>${data.souscription?.montantTotal.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="row"><span>Total versé :</span><span>${data.souscription?.montantVerse.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="row bold"><span>Reste à verser :</span><span>${data.souscription?.montantRestant.toLocaleString("fr-FR")} FCFA</span></div>
    ${data.versement.notes ? `<div class="line"></div><div class="row"><span>Note :</span><span>${data.versement.notes}</span></div>` : ""}
    <div class="line"></div>
    <div class="center">Merci de votre confiance !</div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }, [data]);

  return (
    <Portal>
    <div className="modal-overlay bg-black/60 z-[300]">
      <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain shadow-xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="bg-emerald-50 p-2.5 rounded-xl"><Receipt className="text-emerald-600 w-5 h-5" /></div>
            <div>
              <p className="font-bold text-slate-800">Reçu de versement</p>
              <p className="text-xs text-slate-500">{data.recu.numero}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 font-mono text-sm space-y-1">
          <p className="text-center font-bold text-base">{data.entreprise.nom}</p>
          {data.entreprise.adresse && <p className="text-center text-xs text-slate-500">{data.entreprise.adresse}</p>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="text-center">
            <p className="font-bold">REÇU DE VERSEMENT</p>
            <p className="text-xs text-slate-500">{new Date(data.recu.date).toLocaleString("fr-FR")}</p>
            <p className="text-xs text-slate-500">Caissier : {data.recu.caissier}</p>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Client</span><span className="font-semibold">{data.client.nom}</span></div>
          {data.client.telephone && <div className="flex justify-between text-xs"><span className="text-slate-500">Tél</span><span>{data.client.telephone}</span></div>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Pack</span><span className="font-semibold">{data.souscription?.packNom}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Type</span><span>{data.versement.typeLabel}</span></div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between font-bold text-base">
            <span>MONTANT VERSÉ</span>
            <span className="text-emerald-600">{formatCurrency(data.versement.montant)}</span>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Total pack</span><span>{formatCurrency(data.souscription?.montantTotal)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Total versé</span><span>{formatCurrency(data.souscription?.montantVerse)}</span></div>
          <div className="flex justify-between text-xs font-bold"><span className="text-slate-500">Reste à payer</span><span className={data.souscription?.montantRestant > 0 ? "text-amber-600" : "text-emerald-600"}>{formatCurrency(data.souscription?.montantRestant)}</span></div>
          {data.versement.notes && (
            <>
              <div className="border-t border-dashed border-slate-300 my-3" />
              <p className="text-xs text-slate-500">Note : {data.versement.notes}</p>
            </>
          )}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <p className="text-center text-xs text-slate-400">Merci de votre confiance !</p>
        </div>
        <div className="sticky bottom-0 bg-white p-5 pt-3 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
            Fermer
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 text-white rounded-xl text-sm font-semibold hover:from-sky-700 hover:to-indigo-700 transition-all flex items-center justify-center gap-2"
          >
            <Printer size={16} />
            Imprimer
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

export function TicketDecaissement({ data, onClose }: { data: RecuOperationData["data"]; onClose: () => void }) {
  const isDecaissement = data.operation.type === "DECAISSEMENT";
  const titre = isDecaissement ? "REÇU DE DÉCAISSEMENT" : "REÇU D'ENCAISSEMENT";

  const handlePrint = useCallback(() => {
    const win = window.open("", "_blank", "width=400,height=600");
    if (!win) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Reçu ${data.recu.numero}</title>
    <style>
      body{font-family:monospace;font-size:12px;max-width:300px;margin:0 auto;padding:16px}
      .center{text-align:center} .bold{font-weight:bold} .big{font-size:18px}
      .line{border-top:1px dashed #333;margin:8px 0}
      .row{display:flex;justify-content:space-between;margin:3px 0}
      .total{font-size:16px;font-weight:bold}
    </style></head><body>
    <div class="center bold big">${data.entreprise.nom}</div>
    ${data.entreprise.adresse ? `<div class="center">${data.entreprise.adresse}</div>` : ""}
    ${data.entreprise.telephone ? `<div class="center">Tél: ${data.entreprise.telephone}</div>` : ""}
    <div class="line"></div>
    <div class="center bold">${titre}</div>
    <div class="center">${data.recu.numero}</div>
    <div class="center">${new Date(data.recu.date).toLocaleString("fr-FR")}</div>
    <div class="center">Caissier: ${data.recu.caissier}</div>
    <div class="line"></div>
    <div class="row"><span>Catégorie :</span><span class="bold">${data.operation.categorieLabel}</span></div>
    <div class="row"><span>Motif :</span><span>${data.operation.motif}</span></div>
    <div class="line"></div>
    <div class="row total"><span>MONTANT</span><span>${data.operation.montant.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="line"></div>
    <div class="center">Document officiel de caisse</div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }, [data, titre]);

  return (
    <Portal>
    <div className="modal-overlay bg-black/60 z-[300]">
      <div className="bg-white rounded-2xl modal-panel overflow-y-auto overscroll-contain shadow-xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="bg-red-50 p-2.5 rounded-xl"><Receipt className="text-red-600 w-5 h-5" /></div>
            <div>
              <p className="font-bold text-slate-800">{isDecaissement ? "Reçu de décaissement" : "Reçu d'encaissement"}</p>
              <p className="text-xs text-slate-500">{data.recu.numero}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 font-mono text-sm space-y-1">
          <p className="text-center font-bold text-base">{data.entreprise.nom}</p>
          {data.entreprise.adresse && <p className="text-center text-xs text-slate-500">{data.entreprise.adresse}</p>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="text-center">
            <p className="font-bold">{titre}</p>
            <p className="text-xs text-slate-500">{new Date(data.recu.date).toLocaleString("fr-FR")}</p>
            <p className="text-xs text-slate-500">Caissier : {data.recu.caissier}</p>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Catégorie</span><span className="font-semibold">{data.operation.categorieLabel}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Motif</span><span className="text-right max-w-[160px] truncate">{data.operation.motif}</span></div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between font-bold text-base">
            <span>MONTANT</span>
            <span className="text-red-600">{formatCurrency(data.operation.montant)}</span>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <p className="text-center text-xs text-slate-400">Document officiel de caisse</p>
        </div>
        <div className="sticky bottom-0 bg-white p-5 pt-3 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
            Fermer
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 py-2.5 bg-gradient-to-r from-red-600 to-rose-600 text-white rounded-xl text-sm font-semibold hover:from-red-700 hover:to-rose-700 transition-all flex items-center justify-center gap-2"
          >
            <Printer size={16} />
            Imprimer
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

export function TicketVenteDirecte({ data, onClose }: { data: RecuVenteDirecteData["data"]; onClose: () => void }) {
  const handlePrint = useCallback(() => {
    const win = window.open("", "_blank", "width=400,height=700");
    if (!win) return;
    const lignesHtml = data.lignes.map((l) =>
      `<tr>
        <td>${l.produitNom}</td>
        <td style="text-align:center">${l.quantite} ${l.unite}</td>
        <td style="text-align:right">${l.prixUnitaire.toLocaleString("fr-FR")}</td>
        <td style="text-align:right">${l.montant.toLocaleString("fr-FR")}</td>
      </tr>`
    ).join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <title>Reçu ${data.recu.numero}</title>
    <style>
      body{font-family:monospace;font-size:12px;max-width:300px;margin:0 auto;padding:16px}
      .center{text-align:center} .bold{font-weight:bold} .big{font-size:18px}
      .line{border-top:1px dashed #333;margin:8px 0}
      .row{display:flex;justify-content:space-between;margin:3px 0}
      .total{font-size:16px;font-weight:bold}
      table{width:100%;border-collapse:collapse;font-size:11px}
      th{border-bottom:1px solid #333;text-align:left;padding:2px}
      td{padding:2px}
    </style></head><body>
    <div class="center bold big">${data.entreprise.nom}</div>
    ${data.entreprise.adresse ? `<div class="center">${data.entreprise.adresse}</div>` : ""}
    ${data.entreprise.telephone ? `<div class="center">Tél: ${data.entreprise.telephone}</div>` : ""}
    <div class="line"></div>
    <div class="center bold">REÇU DE VENTE DIRECTE</div>
    <div class="center">${data.recu.numero}</div>
    <div class="center">${new Date(data.recu.date).toLocaleString("fr-FR")}</div>
    <div class="center">Caissier: ${data.recu.caissier}</div>
    <div class="line"></div>
    <div class="row"><span>Client :</span><span class="bold">${data.client.nom}</span></div>
    ${data.client.telephone ? `<div class="row"><span>Tél :</span><span>${data.client.telephone}</span></div>` : ""}
    <div class="line"></div>
    <table>
      <thead><tr><th>Article</th><th>Qté</th><th style="text-align:right">P.U</th><th style="text-align:right">Total</th></tr></thead>
      <tbody>${lignesHtml}</tbody>
    </table>
    <div class="line"></div>
    <div class="row"><span>Sous-total :</span><span>${data.vente.montantTotal.toLocaleString("fr-FR")} FCFA</span></div>
    <div class="row total"><span>MONTANT PAYÉ</span><span>${data.vente.montantPaye.toLocaleString("fr-FR")} FCFA</span></div>
    ${data.vente.monnaieRendue > 0 ? `<div class="row"><span>Monnaie rendue :</span><span>${data.vente.monnaieRendue.toLocaleString("fr-FR")} FCFA</span></div>` : ""}
    <div class="line"></div>
    <div class="center">Merci de votre confiance !</div>
    </body></html>`;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  }, [data]);

  return (
    <Portal>
    <div className="modal-overlay bg-black/60 z-[300]">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm modal-panel overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-50 p-2.5 rounded-xl"><ShoppingBag className="text-indigo-600 w-5 h-5" /></div>
            <div>
              <p className="font-bold text-slate-800">Reçu de vente directe</p>
              <p className="text-xs text-slate-500">{data.recu.numero}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 font-mono text-sm space-y-1">
          <p className="text-center font-bold text-base">{data.entreprise.nom}</p>
          {data.entreprise.adresse && <p className="text-center text-xs text-slate-500">{data.entreprise.adresse}</p>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="text-center">
            <p className="font-bold">REÇU DE VENTE DIRECTE</p>
            <p className="text-xs text-slate-500">{new Date(data.recu.date).toLocaleString("fr-FR")}</p>
            <p className="text-xs text-slate-500">Caissier : {data.recu.caissier}</p>
          </div>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Client</span><span className="font-semibold">{data.client.nom}</span></div>
          {data.client.telephone && <div className="flex justify-between text-xs"><span className="text-slate-500">Tél</span><span>{data.client.telephone}</span></div>}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="text-left pb-1">Article</th>
                <th className="text-center pb-1">Qté</th>
                <th className="text-right pb-1">P.U</th>
                <th className="text-right pb-1">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.lignes.map((l, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-1">{l.produitNom}</td>
                  <td className="py-1 text-center">{l.quantite} {l.unite}</td>
                  <td className="py-1 text-right">{l.prixUnitaire.toLocaleString("fr-FR")}</td>
                  <td className="py-1 text-right font-semibold">{l.montant.toLocaleString("fr-FR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-dashed border-slate-300 my-3" />
          <div className="flex justify-between text-xs"><span className="text-slate-500">Sous-total</span><span>{formatCurrency(data.vente.montantTotal)}</span></div>
          <div className="flex justify-between font-bold text-base">
            <span>MONTANT PAYÉ</span>
            <span className="text-indigo-600">{formatCurrency(data.vente.montantPaye)}</span>
          </div>
          {data.vente.monnaieRendue > 0 && (
            <div className="flex justify-between text-xs"><span className="text-slate-500">Monnaie rendue</span><span>{formatCurrency(data.vente.monnaieRendue)}</span></div>
          )}
          {data.vente.notes && (
            <>
              <div className="border-t border-dashed border-slate-300 my-3" />
              <p className="text-xs text-slate-500">Note : {data.vente.notes}</p>
            </>
          )}
          <div className="border-t border-dashed border-slate-300 my-3" />
          <p className="text-center text-xs text-slate-400">Merci de votre confiance !</p>
        </div>
        <div className="sticky bottom-0 bg-white p-5 pt-3 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
            Fermer
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-xl text-sm font-semibold hover:from-indigo-700 hover:to-violet-700 transition-all flex items-center justify-center gap-2"
          >
            <Printer size={16} />
            Imprimer
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}
