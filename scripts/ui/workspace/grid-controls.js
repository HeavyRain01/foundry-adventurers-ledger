import { listboxCommand } from "../../input/native-controls.js";
import { paneLockKey, readGridLock, saveGridLock } from "./grid-lock-storage.js";

// The host reserves the natural header height. Its surface can follow the pane
// without moving records or changing the scroll range when the toggle is used.
export function registerGridControls() {
  if (!customElements.get("invoices-grid-controls"))
    customElements.define("invoices-grid-controls", GridControls);
}

const remounts = new WeakMap();

class GridControls extends HTMLElement {
  connectedCallback() {
    this.pane = this.closest("[data-manager-panel], .window-content");
    if (!this.pane) return;
    this.body = this.querySelector("[data-grid-body]");
    this.toggle = this.querySelector("[data-grid-toggle]");
    this.lock = this.querySelector("[data-grid-lock]");
    this.querySelector("[data-grid-title]").textContent = this.body.querySelector("h2").textContent;
    this.key = paneLockKey(this.pane);
    this.toggle.onclick = () => {
      this.toggleExpansion();
      if (this.locked) saveGridLock(this.key, true, !this.body.hidden);
    };
    this.lock.onclick = () => {
      this.setLocked(!this.locked);
      saveGridLock(this.key, this.locked, !this.body.hidden);
    };
    this.body.addEventListener("input", this.onInput);
    this.body.addEventListener("focusout", this.endEdit);
    this.body.addEventListener("keydown", this.onKey);
    this.pane.addEventListener("wheel", this.onWheel, { passive: true });
    this.pane.addEventListener("scroll", this.scroll, { passive: true });
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(this.pane);
    this.resize.observe(this);
    this.restore();
  }

  restore() {
    const saved = remounts.get(this.pane);

    remounts.delete(this.pane);

    const preference = readGridLock(this.key);

    this.setLocked(
      this.key ? ["expanded", "compact"].includes(preference) : (saved?.locked ?? false),
    );
    this.measure();
    if (this.locked && this.key) {
      if (preference === "compact" || this.pane.scrollTop > 0) this.dock(preference === "expanded");
    } else if (saved?.docked && (this.locked || this.pane.scrollTop > 0)) this.dock(saved.open);
  }

  disconnectedCallback() {
    if (this.pane && (this.docked || this.locked)) {
      const saved = { open: !this.body.hidden, locked: this.locked, docked: this.docked };
      const pane = this.pane;

      remounts.set(pane, saved);
      queueMicrotask(() => {
        if (!saved.locked && remounts.get(pane) === saved) remounts.delete(pane);
      });
    }
    this.resize?.disconnect();
    this.body?.removeEventListener("input", this.onInput);
    this.body?.removeEventListener("focusout", this.endEdit);
    this.body?.removeEventListener("keydown", this.onKey);
    this.pane?.removeEventListener("wheel", this.onWheel);
    this.pane?.removeEventListener("scroll", this.scroll);
  }

  setLocked(locked) {
    this.locked = locked;
    this.toggleAttribute("data-locked", locked);
    this.lock.setAttribute("aria-pressed", String(locked));
    this.lock.title = locked ? this.lock.dataset.unlockLabel : this.lock.getAttribute("aria-label");

    const icon = this.lock.firstElementChild;

    icon.classList.toggle("fa-lock", locked);
    icon.classList.toggle("fa-lock-open", !locked);
    this.turn = this.pane.scrollTop;
    if (!this.docked) this.expand(true);
    else if (!locked && this.pane.scrollTop === 0) this.undock();
  }

  toggleExpansion() {
    if (this.body.hidden && this.pane.scrollTop === 0) this.undock();
    else this.dock(this.body.hidden);
  }

  dock(open) {
    if (!this.docked) {
      this.style.setProperty("--grid-reserved-height", this.offsetHeight + "px");
      this.docked = true;
      this.dataset.docked = "";
    }
    this.expand(open);
  }

  expand(open) {
    const returnFocus = !open && this.body.contains(this.ownerDocument.activeElement);

    this.body.hidden = !open;
    this.toggle.setAttribute("aria-expanded", String(open));

    const label = open ? this.toggle.dataset.hideLabel : this.toggle.dataset.showLabel;

    this.toggle.setAttribute("aria-label", label);
    this.toggle.title = label;
    this.turn = this.pane.scrollTop;
    if (returnFocus) this.toggle.focus({ preventScroll: true });
  }

  undock() {
    if (!this.docked) return;

    const focused = this.toggle.matches(":focus");

    this.docked = false;
    this.expand(true);
    this.removeAttribute("data-docked");
    this.style.removeProperty("--grid-reserved-height");
    if (focused && !this.locked) this.lock.focus({ preventScroll: true });
  }

  measure() {
    if (!this.getClientRects().length) return;

    const pane = this.pane.getBoundingClientRect();
    const rect = this.getBoundingClientRect();

    this.style.setProperty("--grid-pane-padding", getComputedStyle(this.pane).paddingTop);
    this.style.setProperty("--grid-body-limit", Math.max(48, this.pane.clientHeight - 48) + "px");
    this.style.setProperty("--grid-leading", pane.left + this.pane.clientLeft - rect.left + "px");
    this.style.setProperty("--grid-width", this.pane.clientWidth + "px");
    if (!this.docked) {
      this.threshold = this.pane.scrollTop + rect.bottom - pane.top - this.pane.clientTop;
    }
    if (!this.docked) this.scroll();
  }

  scroll = () => {
    this.toggleAttribute("data-at-top", this.pane.scrollTop === 0);
    if (this.locked) {
      if (!this.docked && this.pane.scrollTop > 0 && this.offsetHeight) this.dock(true);

      return;
    }
    if (this.pane.scrollTop <= 0) return this.undock();
    if (!this.docked) {
      if (this.threshold === undefined || this.pane.scrollTop < this.threshold) return;
      this.dock(this.editingFilter());
    } else if (!this.body.hidden) this.collapseOnDescent();
  };

  onInput = (event) => {
    this.editingText = event.target.matches("input[type=search], input[type=text], textarea");
  };
  endEdit = () => {
    this.editingText = false;
  };
  onKey = (event) => {
    if (["accept", "close"].includes(listboxCommand(event))) this.endEdit();
  };
  onWheel = (event) => {
    if (!this.body.contains(event.target)) this.endEdit();
  };

  editingFilter() {
    return (
      this.editingText || Boolean(this.body.querySelector('select:open, [aria-expanded="true"]'))
    );
  }

  collapseOnDescent() {
    const position = this.pane.scrollTop;

    this.turn = Math.min(this.turn, position);
    if (position - this.turn >= 16 && !this.editingFilter()) this.expand(false);
  }
}
