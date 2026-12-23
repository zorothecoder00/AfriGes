import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pollingVisible } from "@/lib/pollingVisible";

describe("pollingVisible", () => {
  let doc: EventTarget & { hidden: boolean };
  const masquer = (hidden: boolean) => { doc.hidden = hidden; doc.dispatchEvent(new Event("visibilitychange")); };

  beforeEach(() => {
    vi.useFakeTimers();
    doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal("document", doc);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("s'exécute à intervalle régulier, puis s'arrête", () => {
    const action = vi.fn();
    const arreter = pollingVisible(action, 1000);
    vi.advanceTimersByTime(3000);
    expect(action).toHaveBeenCalledTimes(3);
    arreter();
    masquer(true); masquer(false);
    vi.advanceTimersByTime(5000);
    expect(action).toHaveBeenCalledTimes(3);
  });

  it("se suspend onglet masqué et rattrape une seule fois au retour", () => {
    const action = vi.fn();
    const arreter = pollingVisible(action, 1000);
    masquer(true);
    vi.advanceTimersByTime(10_000);
    expect(action).not.toHaveBeenCalled();
    masquer(false);
    expect(action).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(action).toHaveBeenCalledTimes(2);
    arreter();
  });

  it("ne relance rien après un masquage bref", () => {
    const action = vi.fn();
    const arreter = pollingVisible(action, 1000);
    masquer(true); vi.advanceTimersByTime(200); masquer(false);
    expect(action).not.toHaveBeenCalled();
    arreter();
  });
});
