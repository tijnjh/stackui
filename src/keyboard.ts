/**
 * Safari does not make the page smaller for the keyboard. It moves the whole page up, with the navigation bar.
 * In an app the bar stays, and only the content moves. So this moves the page back, and scrolls the content instead.
 */
export function followKeyboard(app: HTMLElement): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};

  const root = document.documentElement;
  let previousShift = 0;

  const update = () => {
    // the page can also be smaller because the user zooms in
    const isZoomed = viewport.scale > 1.01;
    const covered = app.offsetHeight - viewport.height;
    // the bars of a browser are smaller than a keyboard
    const keyboard = !isZoomed && covered > 120 ? covered : 0;

    const field = document.activeElement;
    // the styles keep a search field above the keyboard
    const isSearch = field?.closest(".sui-search") != null;
    const scroller = isSearch ? null : field?.closest(".sui-scroll:not(.sui-scroll-x)");
    const isInDialog = field?.closest(".sui-dialog") != null;
    // content that cannot scroll has to move with the page
    const staysInPlace = !isZoomed && (keyboard === 0 || scroller != null || isSearch || isInDialog);
    const shift = staysInPlace ? viewport.pageTop : 0;

    root.style.setProperty("--sui-keyboard", `${keyboard}px`);
    root.style.setProperty("--sui-page-shift", `${shift}px`);
    root.style.setProperty("--sui-dialog-shift", `${staysInPlace ? viewport.offsetTop : 0}px`);
    // the field stays where Safari has put it
    if (keyboard > 0 && scroller && shift > previousShift) scroller.scrollTop += shift - previousShift;
    previousShift = shift;
  };

  const events = [
    [viewport, "resize"],
    [viewport, "scroll"],
    [window, "scroll"],
  ] as const;
  for (const [target, type] of events) target.addEventListener(type, update);
  return () => {
    for (const [target, type] of events) target.removeEventListener(type, update);
    for (const name of ["--sui-keyboard", "--sui-page-shift", "--sui-dialog-shift"]) root.style.removeProperty(name);
  };
}
