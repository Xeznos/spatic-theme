// Optional enhancement for the native Sub2API shell. No auth or API access.
(() => {
  if (!document.startViewTransition) return;
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const enabled = () => !reduce.matches && !document.hidden;

  // Let Vue handle the same change inside the browser's snapshot boundary.
  let iris;
  document.addEventListener('change', event => {
    const input = event.target;
    if (!event.isTrusted || !enabled() || !input.matches('#customer-theme-picker input[name="customer-mode"]')) return;
    const box = input.getBoundingClientRect();
    const x = box.left + box.width/2, y = box.top + box.height/2;
    const radius = Math.hypot(Math.max(x, innerWidth-x), Math.max(y, innerHeight-y));
    iris?.skipTransition();
    root.style.setProperty('--origin', `${x}px ${y}px`);
    root.style.setProperty('--reach', `${Math.ceil(radius)}px`);
    root.classList.add('sp-iris');
    const transition = document.startViewTransition(() => input.dispatchEvent(new Event('change', {bubbles:true})));
    event.stopImmediatePropagation();
    iris = transition;
    transition.ready.catch(() => {});
    transition.finished.finally(() => { if (iris === transition) root.classList.remove('sp-iris'); });
  }, true);

  // Start after lazy imports and permission guards. Only wait for Vue to commit
  // the next DOM, never for a data request or for the animation to finish.
  function install() {
    const router = document.querySelector('#app')?.__vue_app__?.config.globalProperties.$router;
    if (!router?.beforeResolve || !router.afterEach) return false;
    let pending;
    function finish(to) {
      if (pending?.to !== to) return;
      const {done, timer} = pending;
      pending = undefined;
      clearTimeout(timer);
      queueMicrotask(done);
    }
    router.afterEach(finish);
    router.beforeResolve((to, from) => {
      if (!enabled() || !from.matched.length || to.path === from.path || pending || root.classList.contains('sp-iris')) return;
      return new Promise(resume => {
        const timer = setTimeout(() => { resume(); finish(to); }, 400);
        try {
          const transition = document.startViewTransition(() => new Promise(done => {
            if (pending?.to !== to) return done();
            pending.done = done;
            resume();
          }));
          pending = {to, timer, done:()=>{}};
          transition.ready.catch(() => {});
        } catch { clearTimeout(timer); resume(); }
      });
    });
    root.dataset.spaticMotion = 'ready';
    return true;
  }
  if (!install()) {
    const observer = new MutationObserver(() => { if (install()) observer.disconnect(); });
    observer.observe(document.body, {childList:true, subtree:true});
    setTimeout(() => observer.disconnect(), 12000);
  }
})();
