import './scrollcraft.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const flat = matchMedia('(max-height: 560px) and (orientation: landscape)');
const clamp = (x) => Math.min(1, Math.max(0, x));

window.ScrollCraft.mount(document.body);

/* The survey: scrolling draws the map, ranks the files, then flags the risk. */
const survey = document.querySelector('[data-survey]');
const edges = [...survey.querySelectorAll('.edges path')];
const nodes = [...survey.querySelectorAll('.n')];
const notes = [...survey.querySelectorAll('.rank li, .finding')];
const hot = survey.querySelector('.n--hot');
const art = document.querySelector('[data-depth]');

function draw() {
  const still = reduce || flat.matches;
  const box = survey.getBoundingClientRect();
  const p = still ? 1 : clamp(-box.top / (box.height - innerHeight));
  nodes.forEach((n, i) => n.classList.toggle('on', p >= 0.02 + i * 0.055 || still));
  edges.forEach((e, i) => { e.style.strokeDashoffset = 1 - clamp((p - 0.06 - i * 0.055) / 0.1); });
  notes.forEach((n, i) => n.classList.toggle('on', p >= 0.48 + i * 0.13 || still));
  hot.classList.toggle('flag', p >= 0.84 || still);
  // the model drifts closer as you leave the hero
  if (!reduce) art.style.scale = 1 + clamp(scrollY / innerHeight) * 0.14;
}
let queued = false;
const queue = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
};
addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue);
draw();

/* the film plays while it is on screen */
const film = document.querySelector('.film video');
if (!reduce) {
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) film.pause();
    else film.play().catch(() => {});
  }, { threshold: 0.5 }).observe(film);
}
