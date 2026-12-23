/**
 * Rafraîchissement périodique suspendu tant que l'onglet est masqué.
 * Au retour sur l'onglet, `action` est relancée aussitôt si une échéance a été
 * manquée. Ne fait pas l'appel initial (à la charge de l'appelant).
 * Renvoie la fonction d'arrêt, à retourner depuis un `useEffect`.
 */
export function pollingVisible(action: () => void, intervalleMs: number): () => void {
  let id: ReturnType<typeof setInterval> | null = null;
  let dernier = Date.now();

  const executer = () => { dernier = Date.now(); action(); };
  const suspendre = () => { if (id !== null) { clearInterval(id); id = null; } };
  const reprendre = () => { if (id === null) id = setInterval(executer, intervalleMs); };
  const surVisibilite = () => {
    if (document.hidden) { suspendre(); return; }
    if (Date.now() - dernier >= intervalleMs) executer();
    reprendre();
  };

  if (!document.hidden) reprendre();
  document.addEventListener("visibilitychange", surVisibilite);
  return () => {
    suspendre();
    document.removeEventListener("visibilitychange", surVisibilite);
  };
}
