// Text cut short with an ellipsis slides slowly back and forth while its
// host is hovered or focused, so the whole of it can be read.
//
// Markup: a host element with .ne-marquee-host, holding one or more
// .ne-marquee boxes (single-line, overflow hidden) that each wrap their text
// in a .ne-marquee__inner span. marqueeText() builds a box's content.
// Boxes that fit aren't touched. With reduced motion nothing moves; give the
// host a title so the full text is still a hover away.

const SPEED_PX_PER_S = 40;
const MIN_TRAVEL_S = 1.2;
// The share of each pass spent moving; the rest is the pause at either end
// (matches the 15% / 85% stops in the ne-marquee keyframes).
const MOVING_SHARE = 0.7;
const RETURN_MS = 350;

const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

// Fills `box` with `text` in marquee markup.
export function marqueeText(box, text) {
  box.classList.add("ne-marquee");
  const inner = document.createElement("span");
  inner.className = "ne-marquee__inner";
  inner.textContent = text;
  box.replaceChildren(inner);
  return box;
}

// Same, as an HTML string (text must already be escaped).
export function marqueeHtml(escapedText, className = "") {
  return `<span class="${className} ne-marquee"><span class="ne-marquee__inner">${escapedText}</span></span>`;
}

function startBox(box) {
  const inner = box.querySelector(".ne-marquee__inner");
  if (!inner) return;
  box.classList.remove("is-returning");
  const overflow = box.scrollWidth - box.clientWidth;
  if (overflow <= 1) return;
  const travel = Math.max(MIN_TRAVEL_S, overflow / SPEED_PX_PER_S);
  box.style.setProperty("--ne-marquee-shift", `${-overflow}px`);
  box.style.setProperty("--ne-marquee-time", `${(travel / MOVING_SHARE).toFixed(2)}s`);
  inner.style.transform = "";
  box.classList.add("is-marquee");
}

// Eases the text back to the start from wherever it is, then restores the
// ellipsis.
function stopBox(box) {
  if (!box.classList.contains("is-marquee")) return;
  const inner = box.querySelector(".ne-marquee__inner");
  const current = inner ? getComputedStyle(inner).transform : "none";
  box.classList.add("is-returning");
  box.classList.remove("is-marquee");
  if (!inner || current === "none") {
    box.classList.remove("is-returning");
    return;
  }
  inner.style.transform = current;
  void inner.offsetWidth;
  inner.style.transform = "";
  setTimeout(() => {
    if (!box.classList.contains("is-marquee")) box.classList.remove("is-returning");
  }, RETURN_MS);
}

// Watches hover and focus inside `root`. Returns { refresh(host) }: call it
// after replacing a host's content so a running marquee picks up the new
// text.
export function wireMarquee(root) {
  let active = null;
  const boxes = (host) => host.querySelectorAll(".ne-marquee");

  const enter = (host) => {
    if (active === host) return;
    if (active) boxes(active).forEach(stopBox);
    active = host;
    if (!reducedMotion()) boxes(host).forEach(startBox);
  };
  const leave = (host) => {
    if (active !== host) return;
    boxes(host).forEach(stopBox);
    active = null;
  };
  const hostOf = (node) => (node instanceof Element ? node.closest(".ne-marquee-host") : null);

  root.addEventListener("pointerover", (e) => {
    const host = hostOf(e.target);
    if (host && !host.contains(e.relatedTarget)) enter(host);
  });
  root.addEventListener("pointerout", (e) => {
    const host = hostOf(e.target);
    if (host && !host.contains(e.relatedTarget)) leave(host);
  });
  root.addEventListener("focusin", (e) => {
    const host = hostOf(e.target);
    if (host) enter(host);
  });
  root.addEventListener("focusout", (e) => {
    const host = hostOf(e.target);
    if (host && !host.contains(e.relatedTarget)) leave(host);
  });

  return {
    refresh(host) {
      if (!host || active !== host || reducedMotion()) return;
      boxes(host).forEach(startBox);
    },
  };
}
