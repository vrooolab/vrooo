/**
 * Indikator pil geser untuk grup tombol `aria-pressed` (segmented controls).
 * Mendukung pembungkusan baris di layar sempit lewat `offsetLeft/Top/Width/Height`.
 */
export function attachSlidingPill(container: HTMLElement): void {
  if (container.classList.contains("segmented")) return;
  container.classList.add("segmented");

  const pill = document.createElement("span");
  pill.className = "pill-indicator";
  pill.setAttribute("aria-hidden", "true");
  container.prepend(pill);

  let primed = false;
  const sync = (instant = false): void => {
    const active = container.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (active === null || active.offsetWidth === 0 || active.offsetHeight === 0) {
      pill.style.opacity = "0";
      return;
    }
    if (instant || !primed) pill.style.transition = "none";
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.height = `${active.offsetHeight}px`;
    pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
    pill.style.opacity = "1";
    if (instant || !primed) {
      void pill.offsetWidth;
      pill.style.transition = "";
      primed = true;
    }
  };

  sync(true);
  new ResizeObserver(() => sync(true)).observe(container);
  new MutationObserver(() => sync(false)).observe(container, {
    attributes: true,
    attributeFilter: ["aria-pressed"],
    subtree: true,
  });
  document.fonts?.ready.then(() => sync(true));
}
