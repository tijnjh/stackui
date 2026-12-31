import { PanelLeft, PanelTop } from "lucide";
import { h, uniqueId } from "./dom.ts";
import { PlatformKey } from "./platform.ts";
import { effect, environment } from "./reactive.ts";
import { Symbol, createIcon, createSymbol } from "./symbols.ts";

const initialWidth = 144;
const minimumWidth = 144;
const minimumDetail = 350;
const maximumWidth = 400;

/** Keep the same links, badges and panes while switching between a tab bar and a source list. */
export function adaptSidebar(split: HTMLElement, bar: HTMLElement, main: HTMLElement): void {
  const platform = environment(PlatformKey);
  const tabs = [...bar.querySelectorAll<HTMLElement>(".sui-tab")];
  const toggle = h("button", "sui-sidebar-toggle", { type: "button" }, createIcon(PanelLeft));
  bar.id = uniqueId();
  toggle.setAttribute("aria-controls", bar.id);
  toggle.setAttribute("aria-keyshortcuts", "Meta+Alt+s Control+Alt+s");
  const divider = h("div", "sui-splitter", {
    role: "separator",
    tabindex: 0,
    "aria-orientation": "vertical",
    "aria-label": "Sidebar width",
    "aria-controls": bar.id,
    "aria-valuemin": minimumWidth,
  });

  // Preserve the user's preferred width, even if a smaller window temporarily constrains it.
  let preferred = initialWidth;
  let collapsed: boolean | undefined;
  let ipadSidebar: boolean | undefined;
  let width = preferred;
  let maximum = maximumWidth;
  const layout = () => {
    const available = split.clientWidth || window.innerWidth;
    if (platform() === "ipad") {
      const canSplit = available >= 680;
      // like an iPad, a wide landscape window starts with the sidebar
      const open = canSplit && (ipadSidebar ?? (available >= 1024 && available > window.innerHeight));
      split.classList.toggle("sui-sidebar-open", open);
      bar.ariaLabel = open ? "Sidebar" : "Tabs";
      toggle.hidden = !canSplit;
      toggle.title = open ? "Show tab bar" : "Show sidebar";
      toggle.setAttribute("aria-label", toggle.title);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.replaceChildren(createIcon(open ? PanelTop : PanelLeft));
      return;
    }
    maximum = Math.max(minimumWidth, Math.min(maximumWidth, available - minimumDetail));
    width = Math.max(minimumWidth, Math.min(preferred, maximum));
    const compact = available < minimumWidth + minimumDetail || (collapsed ?? available < 720);
    split.classList.toggle("sui-compact", compact);
    split.style.setProperty("--sui-sidebar-width", width + "px");
    divider.hidden = compact;
    divider.setAttribute("aria-valuemax", String(maximum));
    divider.setAttribute("aria-valuenow", String(width));
    toggle.title = compact ? "Expand sidebar" : "Collapse sidebar";
    toggle.setAttribute("aria-label", toggle.title);
    toggle.setAttribute("aria-expanded", String(!compact));
    toggle.disabled = available < minimumWidth + minimumDetail;
  };
  toggle.addEventListener("click", () => {
    if (platform() === "ipad") ipadSidebar = !split.classList.contains("sui-sidebar-open");
    else collapsed = !split.classList.contains("sui-compact");
    layout();
  });
  const resize = (next: number) => {
    preferred = Math.round(Math.max(minimumWidth, Math.min(next, maximum)));
    layout();
  };
  const direction = () => getComputedStyle(split).direction === "rtl" ? -1 : 1;
  divider.addEventListener("keydown", event => {
    if (event.key === "Home") resize(minimumWidth);
    else if (event.key === "End") resize(maximum);
    else if (event.key === "ArrowLeft") resize(width - 10 * direction());
    else if (event.key === "ArrowRight") resize(width + 10 * direction());
    else return;
    event.preventDefault();
  });
  divider.addEventListener("dblclick", () => resize(initialWidth));
  divider.addEventListener("pointerdown", down => {
    if (down.button !== 0 || !down.isPrimary) return;
    divider.setPointerCapture(down.pointerId);
    const start = width;
    const sign = direction();
    const drag = (event: PointerEvent) => resize(start + sign * (event.clientX - down.clientX));
    divider.addEventListener("pointermove", drag);
    divider.addEventListener("lostpointercapture", () => divider.removeEventListener("pointermove", drag), { once: true });
  });

  effect(() => {
    const idiom = platform();
    if (idiom === "mobile") return;
    bar.setAttribute("aria-label", idiom === "desktop" ? "Sidebar" : "Tabs");
    main.setAttribute("role", "region");
    main.setAttribute("aria-label", "Detail");
    tabs.forEach((tab, i) => {
      tab.title = tab.lastElementChild!.textContent ?? "";
      if (i < 9) tab.setAttribute("aria-keyshortcuts", `Meta+${i + 1} Control+${i + 1}`);
    });
    const focused = document.activeElement;
    if (idiom === "desktop") {
      toggle.replaceChildren(createIcon(PanelLeft));
      toggle.hidden = false;
      split.prepend(toggle, bar, divider);
    } else if (idiom === "ipad") {
      toggle.disabled = false;
      bar.prepend(toggle);
      split.prepend(bar);
    } else {
      split.style.setProperty("--sui-tab-count", String(tabs.length));
    }
    if (focused instanceof HTMLElement && bar.contains(focused)) focused.focus({ preventScroll: true });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(entries => {
      if (idiom !== "duo" && entries.some(entry => entry.target === split)) layout();
      if (idiom !== "desktop") {
        // a badge can hang over the side of the bar, so only the direction of the tabs counts
        const isVertical = getComputedStyle(bar).flexDirection === "column";
        bar.classList.toggle("sui-tabs-scroll", isVertical ? bar.scrollHeight > bar.clientHeight + 1 : bar.scrollWidth > bar.clientWidth + 1);
      }
    }) : null;
    if (idiom !== "duo") layout();
    if (idiom !== "duo") observer?.observe(split);
    if (idiom !== "desktop") observer?.observe(bar);
    return () => {
      observer?.disconnect();
      const focused = document.activeElement;
      toggle.remove();
      divider.remove();
      if (idiom !== "duo") split.append(bar);
      split.classList.remove("sui-sidebar-open", "sui-compact");
      bar.classList.remove("sui-tabs-scroll");
      split.style.removeProperty("--sui-tab-count");
      if (focused instanceof HTMLElement && bar.contains(focused)) focused.focus({ preventScroll: true });
      bar.removeAttribute("aria-label");
      main.removeAttribute("role");
      main.removeAttribute("aria-label");
      for (const tab of tabs) {
        tab.removeAttribute("title");
        tab.removeAttribute("aria-keyshortcuts");
      }
    };
  });
}

function moveFocus(event: KeyboardEvent, elements: HTMLElement[], vertical: boolean): void {
  const index = elements.indexOf(event.target as HTMLElement);
  if (index < 0) return;
  let next: number;
  if (event.key === (vertical ? "ArrowUp" : "ArrowLeft")) next = index - 1;
  else if (event.key === (vertical ? "ArrowDown" : "ArrowRight")) next = index + 1;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = elements.length - 1;
  else return;
  event.preventDefault();
  elements[Math.max(0, Math.min(elements.length - 1, next))]!.focus();
}

type MenuItem = [title: string, icon: Symbol, action: () => void];

/** Context commands for app destinations. Leave text editing and external links to the browser. */
function contextMenu(event: MouseEvent | KeyboardEvent, app: HTMLElement): HTMLElement | undefined {
  const source = (event.target as Element).closest<HTMLElement>(".sui-link, .sui-tab");
  if (!source || !app.contains(source) || !HTMLElement.prototype.showPopover || source.closest("dialog")) return;
  event.preventDefault();
  const menu = h("div", "sui-context-menu", { role: "menu", popover: "auto", "aria-label": "Destination" });
  const items: MenuItem[] = [["Open", Symbol.ArrowRight, () => source.click()]];
  if (source instanceof HTMLAnchorElement) {
    items.push(["Open in New Tab", Symbol.Link, () => window.open(source.href, "_blank", "noopener")]);
    if (navigator.clipboard) {
      items.push(["Copy Link", Symbol.Copy, () => {
        void navigator.clipboard.writeText(source.href).catch(() => window.prompt("Copy Link", source.href));
      }]);
    }
  }
  const toggle = source.closest(".sui-tab-bar")?.parentElement?.querySelector<HTMLButtonElement>(".sui-sidebar-toggle");
  if (toggle && !toggle.disabled) items.push([toggle.title, Symbol.List, () => toggle.click()]);
  const buttons = items.map(([name, icon, action]) => {
    const button = h("button", "", { type: "button", role: "menuitem", tabindex: -1 }, createSymbol(icon), name);
    button.addEventListener("click", () => {
      menu.hidePopover();
      source.focus({ preventScroll: true });
      action();
    });
    button.addEventListener("pointermove", () => button.focus());
    menu.append(button);
    return button;
  });
  menu.addEventListener("keydown", key => {
    if (key.key === "Escape" || key.key === "Tab") {
      key.preventDefault();
      menu.hidePopover();
      source.focus({ preventScroll: true });
    } else moveFocus(key, buttons, true);
  });
  menu.addEventListener("toggle", e => {
    if (e.newState === "closed") menu.remove();
  });
  app.append(menu);
  menu.showPopover();
  const rect = source.getBoundingClientRect();
  const mouse = event instanceof MouseEvent && (event.clientX || event.clientY);
  menu.style.left = Math.max(4, Math.min(mouse ? event.clientX : rect.x, innerWidth - menu.offsetWidth - 4)) + "px";
  menu.style.top = Math.max(4, Math.min(mouse ? event.clientY : rect.bottom, innerHeight - menu.offsetHeight - 4)) + "px";
  buttons[0]?.focus({ preventScroll: true });
  return menu;
}

/** Hardware keyboards work on tablets and folding phones too. Leave text editing to the browser. */
export function installCommands(app: HTMLElement): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  // Like a key window, only the foreground app shows the sidebar's accent.
  const activity = () => app.classList.toggle("sui-inactive", !document.hasFocus());
  const desktop = app.dataset.platform === "desktop";
  if (desktop) {
    activity();
    window.addEventListener("focus", activity, { signal });
    window.addEventListener("blur", activity, { signal });
  }
  let menu: HTMLElement | undefined;
  const open = (event: MouseEvent | KeyboardEvent) => {
    menu?.remove();
    menu = contextMenu(event, app);
  };
  if (desktop) app.addEventListener("contextmenu", open, { signal });
  document.addEventListener("keydown", event => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (event.defaultPrevented || event.isComposing || target.closest("dialog, [role=menu]")) return;
    if (!app.contains(target) && (target !== document.body || document.querySelector(".sui-app") !== app)) return;
    if (target.isContentEditable || target.closest("input, textarea, select")) return;
    if (desktop && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) return open(event);
    if (event.shiftKey) return;

    if (event.altKey && event.ctrlKey && event.getModifierState("AltGraph")) return;
    const split = target.closest(".sui-tab-view") ?? app.querySelector(".sui-tab-view");
    const tabs = [...(split?.querySelectorAll<HTMLElement>(":scope > .sui-tab-bar > .sui-tab") ?? [])];
    const command = event.metaKey || event.ctrlKey;
    if (!command && !event.altKey) {
      if (target.matches(".sui-tab")) return moveFocus(event, tabs, getComputedStyle(target.parentElement!).flexDirection === "column" || desktop);
      const toolbar = target.closest(".sui-bar");
      if (toolbar) return moveFocus(event, [...toolbar.querySelectorAll<HTMLElement>("button:enabled, a")],
        getComputedStyle(toolbar).getPropertyValue("--sui-vertical") === "1");
      const list = target.closest(".sui-list");
      if (list) moveFocus(event, [...list.querySelectorAll<HTMLElement>(".sui-link")], true);
      return;
    }

    let button: HTMLElement | null | undefined;
    if (command && !event.altKey && /^[1-9]$/.test(event.key)) button = tabs[Number(event.key) - 1];
    if (command && event.altKey && event.code === "KeyS") {
      button = split?.querySelector(":scope > .sui-sidebar-toggle, :scope > .sui-tab-bar > .sui-sidebar-toggle:not([hidden])");
    }
    const back = (command && event.key === "[") || (event.altKey && event.key === "ArrowLeft");
    const forward = (command && event.key === "]") || (event.altKey && event.key === "ArrowRight");
    if (!desktop && back) button = app.querySelector(".sui-bar:not(.sui-page-hidden) .sui-bar-leading .sui-back");
    if (desktop && (back || forward)) {
      button = app.querySelector(`.sui-bar:not(.sui-page-hidden) .sui-history-${back ? "back" : "forward"}:enabled`);
    }
    if (!button || button.matches(":disabled")) return;
    event.preventDefault();
    button.click();
  }, { signal });
  return () => {
    controller.abort();
    app.classList.remove("sui-inactive");
    menu?.remove();
  };
}
