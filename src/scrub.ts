import { isDesktop } from "./platform.ts";

/** How far a finger moves before a tap becomes a drag. */
const threshold = 6;

/**
 * Lets a finger slide across the items of a bar. The selection follows it, and the item below it is chosen
 * when the finger lifts. The bar shows the selection at `--sui-index`.
 */
export function makeScrubbable(bar: HTMLElement, items: HTMLElement[], select: (index: number) => void): void {
  // a link would start a drag of its address
  bar.addEventListener("dragstart", (event) => {
    if (!isDesktop(bar)) event.preventDefault();
  });

  bar.addEventListener("pointerdown", (down) => {
    if (isDesktop(bar)) return;
    if (down.button !== 0 || bar.querySelector(":disabled") || items.length < 2) return;
    const tabs = bar.classList.contains("sui-tab-bar");
    // A long list of destinations needs normal scrolling, including in an iPad sidebar.
    if (tabs && (bar.parentElement?.classList.contains("sui-sidebar-open") || bar.classList.contains("sui-tabs-scroll") ||
      (down.target as Element).closest(".sui-sidebar-toggle"))) return;
    const vertical = tabs && getComputedStyle(bar).flexDirection === "column";
    const variable = tabs && bar.closest(".sui-app")?.getAttribute("data-platform") === "ipad";
    const before = bar.style.getPropertyValue("--sui-index");
    let index: number | null = null;

    const onMove = (move: PointerEvent) => {
      if (index === null) {
        if (Math.abs(vertical ? move.clientY - down.clientY : move.clientX - down.clientX) < threshold) return;
        // from here the bar gets the events, so the item does not get a click
        bar.setPointerCapture(move.pointerId);
        bar.classList.add("sui-scrubbing");
      }
      const { left, width, top, height } = items[0]!.getBoundingClientRect();
      const offset = vertical ? (move.clientY - top) / height : (move.clientX - left) / width;
      const position = variable
        ? items.findIndex(item => move.clientX <= item.getBoundingClientRect().right)
        : Math.max(0, Math.min(offset - 0.5, items.length - 1));
      index = position === -1 ? items.length - 1 : Math.round(position);
      bar.style.setProperty("--sui-index", String(variable ? index : position));
      for (const [at, item] of items.entries()) item.classList.toggle("sui-scrubbed", at === index);
    };

    const onEnd = (event: PointerEvent) => {
      controller.abort();
      if (index === null) return;
      bar.classList.remove("sui-scrubbing");
      for (const item of items) item.classList.remove("sui-scrubbed");
      const isChosen = event.type === "pointerup" && String(index) !== before;
      bar.style.setProperty("--sui-index", isChosen ? String(index) : before);
      if (isChosen) select(index);
    };

    const controller = new AbortController();
    const { signal } = controller;
    window.addEventListener("pointermove", onMove, { signal });
    window.addEventListener("pointerup", onEnd, { signal });
    window.addEventListener("pointercancel", onEnd, { signal });
  });
}
