// Theme bootstrap — runs before first paint to avoid a flash of the wrong theme.
// Loaded as an external file (not inline) because the production CSP forbids
// inline scripts, and rightly so. Same-origin scripts are allowed by `script-src 'self'`.
try {
  var t = localStorage.getItem("recon.theme");
  // Both classes are explicit: Tailwind `dark:` variants key off `.dark`, and
  // the CSS variables flip on `.light`. Default (no stored value) is dark.
  document.documentElement.classList.add(t === "dark" ? "dark" : "light");
} catch (e) {
  document.documentElement.classList.add("dark");
}

// Landing-page motion gating: entrance animations hide elements only when JS
// is confirmed running, so non-JS visitors always see the final state. Set
// before first paint; the CSS initial-hidden rules all key off `.js`.
try {
  document.documentElement.classList.add("js");
} catch (e) {
  /* no-op */
}
