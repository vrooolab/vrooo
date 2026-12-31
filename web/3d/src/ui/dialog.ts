/**
 * Helper top-layer `<dialog>`: fallback klik backdrop untuk browser tanpa `closedby`
 * (Safari) serta fallback animasi keluar untuk browser tanpa `overlay` / `allow-discrete`.
 */

let supportsDisplayTransition: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) return false;
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.append(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return Boolean(window.CSS?.supports?.("overlay", "auto")) && canTransitionDisplay();
}

export async function closeDialog(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dialog.hasAttribute("data-closing")) return;
    dialog.removeAttribute("data-closing");
  }
  dialog.close();
}

function isOutsideDialog(e: PointerEvent, dialog: HTMLDialogElement): boolean {
  const r = dialog.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

export function attachDialog(dialog: HTMLDialogElement): void {
  dialog.addEventListener("close", () => {
    dialog.removeAttribute("data-closing");
    dialog.returnValue = "";
  });

  dialog.addEventListener("cancel", (e) => {
    if (supportsTopLayerExit()) return;
    e.preventDefault();
    void closeDialog(dialog);
  });

  dialog.addEventListener("submit", (e) => {
    if (supportsTopLayerExit()) return;
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || form.method !== "dialog") return;
    e.preventDefault();
    const submitter = (e as SubmitEvent).submitter;
    if (submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement) {
      dialog.returnValue = submitter.value;
    }
    void closeDialog(dialog);
  });

  if (!("closedBy" in HTMLDialogElement.prototype) && dialog.getAttribute("closedby") === "any") {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressedOutside = isOutsideDialog(e, dialog);
    });
    dialog.addEventListener("pointercancel", () => {
      pressedOutside = false;
    });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && isOutsideDialog(e, dialog)) void closeDialog(dialog);
      pressedOutside = false;
    });
  }
}
