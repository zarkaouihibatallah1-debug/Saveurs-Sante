/* Saveurs & Santé — transitions fluides (GSAP + ScrollTrigger + Lenis)
   Amélioration progressive : sans les librairies, le site reste entièrement fonctionnel. */
(function () {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';
  if (!hasGSAP || reduce) {
    window.SS_MOTION = {
      go: (url) => { window.location.href = url; },
      refresh: () => {},
      reveal: () => {},
      scrollTo: (el) => { if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' }); }
    };
    return;
  }

  const gsap = window.gsap;
  const hasST = typeof window.ScrollTrigger !== 'undefined';
  const hasEase = typeof window.CustomEase !== 'undefined';
  const hasLenis = typeof window.Lenis !== 'undefined';

  document.documentElement.classList.add('motion-ready');
  if (hasST) gsap.registerPlugin(window.ScrollTrigger);
  if (hasEase) {
    gsap.registerPlugin(window.CustomEase);
    window.CustomEase.create('ssEase', 'M0,0 C0.22,1 0.36,1 1,1');
  }
  const EASE = hasEase ? 'ssEase' : 'power3.out';
  const OUT = 'power2.in';

  /* 4. Défilement fluide — Lenis synchronisé avec GSAP / ScrollTrigger */
  let lenis = null;
  if (hasLenis) {
    lenis = new window.Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.35
    });
    if (hasST) {
      lenis.on('scroll', window.ScrollTrigger.update);
      gsap.ticker.add((time) => lenis.raf(time * 1000));
      gsap.ticker.lagSmoothing(1000, 16);
    } else {
      (function raf(time) { lenis.raf(time); requestAnimationFrame(raf); })(0);
    }
  }

  /* 1. Apparition au défilement (fade-up léger + stagger) */
  const animated = new WeakSet();

  function showItems(items) {
    const list = Array.from(items).filter((el) => !animated.has(el));
    if (!list.length) return false;
    list.forEach((el) => animated.add(el));
    gsap.fromTo(
      list,
      { opacity: 0, y: (i, el) => (el.dataset.reveal === 'fade' ? 0 : 14) },
      {
        opacity: 1,
        y: 0,
        duration: 0.6,
        stagger: 0.07,
        ease: EASE,
        overwrite: 'auto',
        clearProps: 'transform,willChange',
        onComplete: () => {
          gsap.set(list, { opacity: 1 });
          if (hasST) window.ScrollTrigger.refresh();
        }
      }
    );
    return true;
  }

  function inView(el) {
    const r = el.getBoundingClientRect();
    return r.top < window.innerHeight * 1.05 && r.bottom > -40;
  }

  function reveal(root) {
    const scope = root || document;
    const groups = new Map();
    scope.querySelectorAll('[data-reveal]').forEach((el) => {
      if (animated.has(el) || el.closest('.hidden')) return;
      const parent = el.closest('[data-stagger]') || el.parentElement || document.body;
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent).push(el);
    });

    groups.forEach((items, parent) => {
      if (inView(parent)) {
        showItems(items);
      } else if (hasST) {
        window.ScrollTrigger.create({
          trigger: parent,
          start: 'top 90%',
          once: true,
          onEnter: () => showItems(items)
        });
      } else {
        gsap.set(items, { opacity: 1, y: 0 });
        items.forEach((el) => animated.add(el));
      }
    });
  }

  /* Éléments générés dynamiquement (cartes, sommaire, étapes, options) */
  const dynamicSelectors = [
    '#resultsGrid', '#tocRoot', '#rIngredients', '#rSteps',
    '#favList', '#seenList', '#commentList',
    '#ingredientOptions', '#occasionOptions', '#paysOptions',
    '#stepShell', '#recipeContent', '#authView', '#profileView'
  ];
  const dynamicChild = '[data-reveal], .recipe-card, .country-block, .type-block, .recipe-name-link, .option-card, .mini-list li, .ing-list li, .steps-list li';

  let scanQueued = false;
  function scanDynamic() {
    let didAnimate = false;
    for (const sel of dynamicSelectors) {
      const root = document.querySelector(sel);
      if (!root || root.classList.contains('hidden') || getComputedStyle(root).display === 'none') continue;
      const items = Array.from(root.querySelectorAll(dynamicChild))
        .filter((el) => !animated.has(el) && el.getBoundingClientRect().width > 0 && inView(el));
      if (items.length) didAnimate = showItems(items.slice(0, 40)) || didAnimate;
    }
    if (didAnimate && hasST) window.ScrollTrigger.refresh();
  }
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    setTimeout(() => { scanQueued = false; scanDynamic(); }, 120);
  }
  if (typeof window.MutationObserver !== 'undefined') {
    new window.MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
  }

  /* Sécurité : aucun texte visible ne reste décalé ou masqué (onglet en arrière-plan, retour, etc.) */
  function settleVisible() {
    document.querySelectorAll('[data-reveal]').forEach((el) => {
      if (el.closest('.hidden')) return;
      if (inView(el) && parseFloat(getComputedStyle(el).opacity) < 0.05) {
        gsap.killTweensOf(el);
        gsap.set(el, { opacity: 1, y: 0 });
        animated.add(el);
      }
    });
    if (hasST) window.ScrollTrigger.refresh();
  }
  setTimeout(settleVisible, 1200);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) setTimeout(settleVisible, 120);
  });

  /* 3. Transitions de pages fluides (fondu seul : aucun décalage des éléments fixes) */
  let leaving = false;
  function go(url) {
    if (leaving) return;
    leaving = true;
    if (lenis) lenis.stop();
    gsap.to(document.body, { opacity: 0, duration: 0.28, ease: OUT });
    setTimeout(() => { window.location.href = url; }, 320);
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank' || a.hasAttribute('download')) return;
    const href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(href)) return;
    let u;
    try { u = new URL(href, window.location.href); } catch (_) { return; }
    if (u.origin !== window.location.origin || !/\.html?$/i.test(u.pathname)) return;
    if (u.pathname === window.location.pathname && u.search === window.location.search) return;
    e.preventDefault();
    go(u.href);
  });

  /* Entrée de page : fondu doux, sans transformer body/main (fond et textes immobiles) */
  gsap.fromTo(document.body, { opacity: 0 }, {
    opacity: 1, duration: 0.45, ease: 'power2.out', clearProps: 'opacity'
  });
  reveal(document);
  window.addEventListener('load', () => { reveal(document); scheduleScan(); });
  window.addEventListener('resize', () => { if (hasST) window.ScrollTrigger.refresh(); });

  /* Défilement compatible Lenis : utilisé lors des changements d'étape du wizard. */
  function scrollTo(el){
    if(!el) return;
    if(lenis){
      lenis.scrollTo(el, { offset: -12, duration: 0.55 });
    } else {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }

  window.SS_MOTION = { go, reveal, refresh: scheduleScan, scrollTo };
})();
