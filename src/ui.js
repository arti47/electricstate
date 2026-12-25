// Themed modal, toast, confirm and prompt. No native alert/confirm/prompt anywhere.
import { $, el } from "./core.js";
import { Settings } from "./settings.js";
import { icon } from "./icons.js";
import { sound } from "./sound.js";
import { trace } from "./trace.js";

let openModals = 0;

export function showToast(message, kind = "", action = null) {
  trace("app said", message);
  const t = el("div", { class: "toast" + (kind ? ` is-${kind}` : "") + (action ? " has-action" : ""), role: "status" },
    el("span", { class: "toast-icon" }, icon(kind === "danger" ? "hazard" : "info", { size: 18 })),
    el("span", {}, message));
  // A destructive action that can be undone says so where it happened, instead of asking
  // "are you sure?" first. The toast stays longer when there is something to press.
  if (action) {
    t.append(el("button", {
      class: "toast-action",
      onclick: () => { t.remove(); action.run(); }
    }, action.label));
  }
  // At the top, under the header: at the bottom it sat on the very button to press next.
  const host = $("#toasts");
  host.style.top = window.matchMedia("(min-width: 1100px)").matches ? ""
    : `${Math.max(0, document.querySelector(".topbar")?.getBoundingClientRect().bottom || 0) + 8}px`;
  host.append(t);
  setTimeout(() => t.remove(), action ? 7000 : 4000);
  return t;
}

/**
 * A short vibration where the device has one. A tick for a stepper, a roll's rattle, a
 * heavy buzz for something lost. Silent everywhere else, and never an error.
 */
const BUZZ = { tick: 8, roll: [12, 40, 12, 40, 18], loss: [60, 50, 90], success: [18, 30, 30] };
export function haptic(kind = "tick") {
  // A buzz before the player has touched the page is refused by the browser, loudly — and a
  // milestone can now land on a page that has only just opened. Only buzz after a touch.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate?.(BUZZ[kind] ?? kind); } catch { /* unsupported */ }
  sound(kind);
}

export function modal({ title, body, actions = [], dismissible = true, tone = "" }) {
  trace("dialog", title || "(untitled)");
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const backdrop = el("div", { class: "modal-backdrop" });
    const box = el("div", { class: "modal" + (tone ? ` tone-${tone}` : ""), role: "dialog", "aria-modal": "true", "aria-label": title || "Dialog" });

    // A warning wears its mark; everything else gets the quiet amber stripe.
    if (title) box.append(el("h2", { class: "modal-title" }, tone === "danger" ? icon("hazard", { size: 22 }) : null, title));
    if (body) box.append(body instanceof Node ? body : el("div", {}, body));

    const close = (value) => {
      backdrop.remove();
      openModals = Math.max(0, openModals - 1);
      if (!openModals) document.body.style.removeProperty("overflow");
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(value);
    };
    // A caller that closes the dialog from inside its own body has to go through this,
    // or the open-modal count drifts up and `overflow: hidden` never comes off the body —
    // which reads as "the app will not scroll" long after the dialog has gone.
    backdrop.__close = close;

    if (actions.length) {
      const row = el("div", { class: "btn-row", style: "margin-top:16px" });
      for (const a of actions) {
        row.append(el("button", {
          class: "btn " + (a.class || ""),
          // Test tags for the play bots: invisible, change nothing.
          "data-bot": "dialog-action", "data-bot-label": a.label, "data-bot-primary": /btn-primary/.test(a.class || "") ? "1" : null,
          onclick: () => close(a.value)
        }, a.label));
      }
      box.append(row);
    }

    backdrop.append(box);
    if (dismissible) dragToDismiss(box, () => close(undefined));
    // A double-tap on the button that opened this lands its second tap on the backdrop: for
    // the first moment the backdrop ignores taps, so the dialog does not close as it opens.
    const openedAt = performance.now();
    backdrop.addEventListener("mousedown", (e) => { if (dismissible && e.target === backdrop && performance.now() - openedAt > 450) close(undefined); });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && dismissible) { e.stopPropagation(); close(undefined); }
      if (e.key !== "Tab") return;
      const focusables = box.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    $("#modalRoot").append(backdrop);
    openModals++;
    document.body.style.overflow = "hidden";
    // A text field gets the cursor. Otherwise the dialog itself takes focus, not its first
    // button: on a phone that drew a focus ring round whatever happened to come first, which
    // read as "this one is already chosen".
    const field = box.querySelector("input:not([type=checkbox]):not([type=radio]), textarea");
    if (field) field.focus();
    else { box.tabIndex = -1; box.focus({ preventScroll: true }); }
  });
}

/**
 * On a phone a dialog is a sheet from the bottom; pull it down from its top edge to let
 * it go. Only a drag that starts while the sheet is scrolled to the top counts, so
 * scrolling a long list inside it never closes it by accident.
 */
function dragToDismiss(box, done) {
  let startY = null, dy = 0;
  box.addEventListener("touchstart", (e) => {
    if (box.scrollTop > 0 || e.touches.length !== 1) return;
    if (e.target.closest("input, select, textarea")) return;
    startY = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  box.addEventListener("touchmove", (e) => {
    if (startY == null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    if (dy > 4) { box.classList.add("is-dragging"); box.style.transform = `translateY(${dy}px)`; }
  }, { passive: true });
  box.addEventListener("touchend", () => {
    if (startY == null) return;
    box.classList.remove("is-dragging");
    box.style.removeProperty("transform");
    startY = null;
    if (dy > 90) done();
  });
}

/**
 * Close the dialog on top from inside its own body, resolving its promise. Never remove a
 * `.modal-backdrop` by hand: see the note in `close` above.
 */
export function dismissModal(value) {
  const stack = document.querySelectorAll("#modalRoot .modal-backdrop");
  const top = stack[stack.length - 1];
  if (!top) return false;
  if (typeof top.__close === "function") top.__close(value);
  else { top.remove(); document.body.style.removeProperty("overflow"); }
  return true;
}

/** Nothing open means nothing may be holding the page still. The router calls this. */
export function releaseScrollLock() {
  if (!document.querySelector("#modalRoot .modal-backdrop")) {
    openModals = 0;
    document.body.style.removeProperty("overflow");
  }
}

/**
 * A collapsed "what this does" note. Every panel gets one so a first-time player can
 * find out what a surface is for without leaving it.
 */
export function explain(text, label = "What this does") {
  const box = el("details", { class: "explain" });
  const shut = () => { box.open = false; box.classList.remove("is-intro"); };
  box.append(
    el("summary", { "aria-label": label, title: label },
      icon("info", { size: 22 }), el("span", { class: "explain-label" }, label)),
    // Only shown when this is the screen's own note, opened as a sheet: tap outside to close.
    el("div", { class: "explain-scrim", onclick: shut }),
    el("div", { class: "explain-body" },
      el("div", { class: "explain-head" }, label,
        el("button", { class: "icon-btn explain-close", "aria-label": "Close", onclick: shut }, icon("close"))),
      typeof text === "string" ? el("p", {}, text) : text));
  // Closing a first-visit note turns it back into the ⓘ.
  box.addEventListener("toggle", () => { if (!box.open) box.classList.remove("is-intro"); });
  return box;
}

/**
 * A ⋯ button that opens a short list of actions as a sheet. Destructive actions live
 * here instead of as full-width red blocks in the middle of a screen. Each item is
 * `{ label, run, danger }`; `run` is called after the sheet has closed.
 */
export function moreMenu(items, label = "More actions", { text = "" } = {}) {
  // A bare ⋯ floating on its own reads as decoration; `text` puts a word beside it. Keep the
  // word inside the label, so "tap Actions" finds "Traveler actions" by voice.
  return el("button", {
    class: "icon-btn more-btn" + (text ? " has-text" : ""), "aria-label": label, title: label,
    onclick: async () => {
      const list = el("ul", { class: "menu-list" });
      items.filter(Boolean).forEach((item, i) => list.append(el("li", {},
        el("button", { class: item.danger ? "is-danger" : "", onclick: () => dismissModal(i) }, item.label))));
      const picked = await modal({ title: label, body: list });
      if (typeof picked === "number") await items.filter(Boolean)[picked].run();
    }
  }, icon("more", { size: 22 }), text ? el("span", { class: "more-text" }, text) : null);
}

// ------------------------------------------------------------------- dice
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/**
 * One die face. `gear` draws it as a gear die, `rolling` tumbles it in (index staggers
 * the tumble), `kept` marks a die a push left on the table. Anything that is not 1–6 is
 * some other die (D66, D100) and renders as a plain number chip.
 */
export function dieFace(value, { gear = false, rolling = false, index = 0, kept = false, mini = false } = {}) {
  if (!PIPS[value]) return el("span", { class: "die-num" }, String(value));
  const cls = ["die", gear && "is-gear", value === 6 && "is-six", value === 1 && "is-one",
    rolling && "is-rolling", kept && "is-kept", mini && "is-mini"].filter(Boolean).join(" ");
  const node = el("span", { class: cls, role: "img",
    "aria-label": `${gear ? "gear " : ""}${value}${value === 6 ? ", success" : ""}`, style: `--i:${index}` });
  for (let i = 0; i < 9; i++) node.append(el("i", { class: PIPS[value].includes(i) ? "on" : "" }));
  return node;
}

/** A row of dice: base dice, a divider, gear dice. */
export function diceRow({ base = [], gear = [] }, { rolling = false, kept = null, mini = false } = {}) {
  const row = el("div", { class: "dice" + (mini ? " is-mini" : "") });
  let i = 0;
  const keptBase = kept?.base || [], keptGear = kept?.gear || [];
  base.forEach((d, k) => row.append(dieFace(d, { rolling: rolling && !keptBase[k], index: i++, kept: keptBase[k], mini })));
  if (gear.length && base.length) row.append(el("span", { class: "dice-sep", "aria-hidden": "true" }));
  gear.forEach((d, k) => row.append(dieFace(d, { gear: true, rolling: rolling && !keptGear[k], index: i++, kept: keptGear[k], mini })));
  return row;
}

/**
 * Content the table is not supposed to have read yet — a prepared Stop, a Countdown step
 * that has not fired. With "Hide GM content" on it arrives blurred and unblurs on a tap,
 * so one phone can be passed around a table without spoiling what is coming.
 */
export function spoiler(content, label = "Tap to reveal") {
  const node = content instanceof Node ? content : el("span", {}, String(content));
  if (!Settings.hideGmContent()) return node;
  const wrap = el("span", {
    class: "spoil", role: "button", tabindex: "0", title: label, "aria-label": label,
    onclick: () => wrap.classList.remove("spoil"),
    onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); wrap.classList.remove("spoil"); } }
  }, node);
  return wrap;
}

export const confirmModal = (title, message, confirmLabel = "Confirm") =>
  modal({
    title, tone: "danger", body: el("p", { class: "muted" }, message),
    actions: [
      { label: confirmLabel, value: true, class: "btn-primary" },
      { label: "Cancel", value: false }
    ]
  }).then((v) => v === true);

export function promptModal(title, { label = "", value = "", placeholder = "" } = {}) {
  const input = el("input", { value, placeholder, "aria-label": label || title });
  const body = el("div", { class: "field" }, label ? el("label", {}, label) : null, input);
  return modal({
    title, body,
    actions: [{ label: "Save", value: "__ok", class: "btn-primary" }, { label: "Cancel", value: undefined }]
  }).then((v) => (v === "__ok" ? input.value.trim() : undefined));
}

/**
 * The controls a screen exists to press, pinned above the tab bar. Returns the spacer and
 * the bar together, so a caller cannot forget the spacer and have the bar cover its own
 * last card. Pass a lead element (a pool size, a shift name) to sit left of the buttons.
 */
export function actionBar({ lead = null, note = null, wide = null, children = [] } = {}) {
  // `note` is a sentence and `wide` a button that each need the whole width: sharing the row
  // with the other buttons pushed one of them off the edge of a phone.
  const bar = el("div", { class: "actionbar" + (note || wide ? " is-tall" : "") },
    note ? el("p", { class: "actionbar-note" }, note) : null,
    wide ? el("div", { class: "actionbar-inner is-wide" }, wide) : null,
    el("div", { class: "actionbar-inner" }, lead, ...children.filter(Boolean)));
  return [el("div", { class: "actionbar-spacer" }), bar];
}


/** For a screen that is only for one kind of moment: when to be here, and the way back. */
export function onlyIf(text) {
  return el("div", { class: "only-if" }, el("p", {}, text, " ", el("a", { class: "tap-link", href: "#/session" }, "Back to Play")));
}

// ------------------------------------------------------------------ related
/**
 * The screens a card is tied to, as a quiet row of chips under it: the vehicle card to
 * Driving and Time, the neurocaster to the Neuroscape. Labels are the screens' own names.
 */
export function related(links) {
  return el("div", { class: "related" }, ...links.filter(Boolean).map(([href, label, mark]) =>
    el("a", { class: "related-link", href }, mark ? icon(mark, { size: 14 }) : null, label, icon("chevron", { size: 12 }))));
}

// ------------------------------------------------------------- select picker
/**
 * Every <select> wears a face — the chosen option, large, with a chevron — and opens as a
 * sheet of choices instead of the platform's list. The real select stays exactly where it
 * was, transparent over the face, so keyboard use, form semantics, screen readers and the
 * tests all keep talking to it.
 */
export function enhanceSelect(select) {
  if (select.dataset.picker || select.closest(".picker") || select.multiple) return;
  select.dataset.picker = "1";
  // The face takes the tap (a tap, not a touchstart, so scrolling past it never opens it);
  // the select underneath takes the keyboard and the screen reader.
  const face = el("button", { type: "button", class: "picker-face", tabindex: "-1", "aria-hidden": "true" });
  const wrap = el("span", { class: "picker" });
  select.replaceWith(wrap);
  wrap.append(select, face);
  const sync = () => {
    const opt = select.options[select.selectedIndex];
    face.replaceChildren(el("span", { class: "picker-text" }, opt ? opt.textContent : ""), icon("chevron", { size: 16 }));
    wrap.classList.toggle("is-empty", !opt || opt.value === "");
  };
  sync();
  select.addEventListener("change", sync);
  face.addEventListener("click", async () => {
    const list = el("ul", { class: "menu-list picker-list" });
    let group = null;
    [...select.options].forEach((o, i) => {
      if (o.parentElement.tagName === "OPTGROUP" && o.parentElement !== group) {
        group = o.parentElement;
        list.append(el("li", { class: "picker-group" }, group.label));
      }
      list.append(el("li", {}, el("button", {
        class: i === select.selectedIndex ? "is-here" : "", disabled: o.disabled,
        onclick: () => dismissModal(i)
      }, o.textContent)));
    });
    const label = select.getAttribute("aria-label") || select.closest(".field")?.querySelector("label")?.textContent || "Choose";
    const picked = await modal({ title: label, body: list });
    if (typeof picked === "number" && picked !== select.selectedIndex) {
      select.selectedIndex = picked;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    select.focus({ preventScroll: true });
  });
}

// ------------------------------------------------------------ number stepper
/** A number field with − and + either side, one bordered control like every stepper. */
export function enhanceNumber(input) {
  if (input.dataset.stepper || input.closest(".num-stepper")) return;
  input.dataset.stepper = "1";
  const wrap = el("span", { class: "stepper num-stepper" });
  input.replaceWith(wrap);
  const min = input.min !== "" ? Number(input.min) : -Infinity;
  const max = input.max !== "" ? Number(input.max) : Infinity;
  const label = input.getAttribute("aria-label") || "value";
  const step = (d) => {
    const v = Math.min(max, Math.max(min, (Number(input.value) || 0) + d));
    input.value = String(v);
    input.setAttribute("value", String(v));   // so the change is visible in the markup too
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    haptic();
  };
  wrap.append(
    el("button", { class: "stepper-btn", type: "button", "aria-label": `Lower ${label}`, onclick: () => step(-1) }, "−"),
    input,
    el("button", { class: "stepper-btn", type: "button", "aria-label": `Raise ${label}`, onclick: () => step(1) }, "+"));
}

// ---------------------------------------------------------------- odometer
/**
 * A number on mechanical drums, the way a dashboard counts: each digit a strip of 0–9 that
 * rolls to its place. `key` names the reading (a Traveler's Hope, the fuel) so the drums roll
 * from the value it showed last time to the new one; without a key they simply sit. The
 * digits on the drums are drawn by CSS, so the element's text is the plain value once — tests
 * and screen readers read "3/3", not a column of digits.
 */
const odoSeen = new Map();
export function odometer(value, key = null) {
  const text = String(value ?? "");
  const prev = key ? odoSeen.get(key) : null;
  if (key) odoSeen.set(key, text);
  const drums = el("span", { class: "odo-drums", "aria-hidden": "true" });
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!/\d/.test(c)) { drums.append(el("span", { class: "odo-sep", "data-c": c })); continue; }
    const to = Number(c);
    const from = prev && prev.length === text.length && /\d/.test(prev[i]) ? Number(prev[i]) : to;
    const strip = el("span", { class: "odo-strip", style: `--d:${from}` },
      ...Array.from({ length: 10 }, (_, n) => el("i", { "data-n": String(n) })));
    if (from !== to) requestAnimationFrame(() => requestAnimationFrame(() => strip.style.setProperty("--d", String(to))));
    drums.append(el("span", { class: "odo-d" + (from !== to ? " is-rolling" : "") }, strip));
  }
  return el("span", { class: "odo" }, el("span", { class: "sr-only" }, text), drums);
}
