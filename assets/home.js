for (const link of document.querySelectorAll('[data-dialog]')) {
  link.addEventListener('click', (event) => {
    const dialog = document.getElementById(link.dataset.dialog);
    if (!dialog || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.showModal();
  });
}

document.querySelector('#community-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const email = document.querySelector('#community-email').value.trim();
  const message = '¡Hola! Quiero solicitar mi suscripción a las novedades de El Bello Cubano. Mi correo es ' + email + '.';
  const contact = new URL('https://wa.me/51964912979');
  contact.searchParams.set('text', message);
  window.location.assign(contact.href);
});

// Reproduce el sondeo y la animación de nuevos seguidores de la página principal,
// conservando la tipografía, la posición y los colores de esta página.
(() => {
  const format = new Intl.NumberFormat('en-US');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const validFor = 30 * 24 * 60 * 60 * 1000;
  const refreshInterval = 5 * 60 * 1000;
  const increaseDuration = 2500;
  const networks = [
    { name: 'Facebook', url: '/api/facebook', field: 'count', account: 'elbellocubano' },
    { name: 'Instagram', url: '/api/instagram', field: 'count', account: 'elbellocubano' },
    { name: 'TikTok', url: '/api/tiktok', field: 'tiktok', account: 'elbellocubano7' },
    { name: 'YouTube', url: '/api/youtube', field: 'count', account: 'UCVvsVVbc0W8KIL1kRkIqWxQ' }
  ];
  const valid = (value) => Number.isSafeInteger(value) && value >= 0;
  const parseDisplayed = (node) => {
    const value = Number(node.textContent.replaceAll(',', ''));
    return valid(value) ? value : null;
  };
  const sources = networks.map((network) => {
    const node = document.querySelector('[data-network="' + network.name + '"]');
    const initial = node ? parseDisplayed(node) : null;
    return {
      ...network, node, value: initial, shown: initial, visible: false,
      motion: null, busy: false, checked: 0, updated: null,
      state: 'unavailable', lastAttempt: 0
    };
  }).filter((source) => source.node);
  const totalNode = document.querySelector('#followers-total');
  let totalShown = totalNode ? parseDisplayed(totalNode) : null;
  let totalMotion = null;
  let openingReadsFinished = false;

  function animate(node, from, to, duration) {
    const motion = {
      frame: 0,
      cancel() {
        if (this.frame) cancelAnimationFrame(this.frame);
        this.frame = 0;
      }
    };
    if (reducedMotion.matches || document.hidden || from === to) {
      node.textContent = format.format(to);
      return motion;
    }
    const started = performance.now();
    const start = from === null ? 0 : from;
    function step(now) {
      const fraction = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - fraction, 3);
      node.textContent = format.format(Math.round(start + (to - start) * eased));
      if (fraction < 1) motion.frame = requestAnimationFrame(step);
      else motion.frame = 0;
    }
    motion.frame = requestAnimationFrame(step);
    return motion;
  }

  function label(source) {
    const noun = source.name === 'YouTube' ? 'suscriptores' : 'seguidores';
    const age = source.state === 'stale' && source.checked
      ? new Date(source.checked).toLocaleDateString('es-PE')
      : '';
    const old = source.state === 'stale'
      ? ' (última cifra comprobada' + (age ? ' el ' + age : '') + '; puede haber cambiado)'
      : '';
    source.node.title = valid(source.value)
      ? format.format(source.value) + ' ' + noun + ' · ' + source.name + old
      : 'Sin lectura verificable por ahora';
    source.node.dataset.state = source.state;
  }

  function display(source) {
    if (!valid(source.value) || !source.visible || source.shown === source.value) return;
    source.motion?.cancel();
    const from = source.shown;
    source.shown = source.value;
    const duration = openingReadsFinished && from !== null && source.value > from
      ? increaseDuration
      : 850;
    source.motion = animate(source.node, from, source.value, duration);
  }

  function save(source) {
    try {
      localStorage.setItem('ebc-verified-v2:' + source.name + ':' + source.account,
        JSON.stringify({ value: source.value, checked: source.checked, updated: source.updated }));
    } catch {}
  }

  function restore(source) {
    try {
      const item = JSON.parse(localStorage.getItem('ebc-verified-v2:' + source.name + ':' + source.account));
      if (!item || !valid(item.value) || !Number.isFinite(item.checked)
        || item.checked > Date.now() + 60000 || Date.now() - item.checked > validFor) return;
      source.value = item.value;
      source.checked = item.checked;
      source.updated = item.updated || null;
      source.state = 'stale';
      label(source);
    } catch {}
  }

  function updateTotal() {
    if (!totalNode) return;
    const known = sources.filter((source) => valid(source.value));
    if (!known.length) return;
    const sum = known.reduce((value, source) => value + source.value, 0);
    if (!Number.isSafeInteger(sum) || totalShown === sum) return;
    totalMotion?.cancel();
    const old = totalShown;
    totalShown = sum;
    const duration = openingReadsFinished && old !== null && sum > old ? increaseDuration : 850;
    totalMotion = animate(totalNode, old, sum, duration);
    totalNode.value = sum;
  }

  async function update(source, force) {
    if (source.busy || document.hidden) return;
    const now = Date.now();
    if (!force && source.lastAttempt && now - source.lastAttempt < refreshInterval - 200) return;
    source.lastAttempt = now;
    source.busy = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(source.url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error('Error HTTP ' + response.status);
      const data = await response.json();
      const value = data[source.field];
      if (data.consulta_ok !== true || data.cuenta !== source.account
        || data.estimated === true || !valid(value)) throw new Error('Respuesta no verificable');
      const stamp = Date.parse(data.updated_at);
      const incomingStale = data.source_stale === true;
      const checked = incomingStale
        ? (Number.isFinite(stamp) && stamp <= Date.now() + 60000 ? stamp : null)
        : Date.now();
      if (incomingStale && checked === null) {
        if (!valid(source.value)) throw new Error('La cifra antigua no tiene fecha');
        source.state = 'stale';
      } else if (incomingStale && Date.now() - checked > validFor) {
        if (!valid(source.value)) throw new Error('La cifra verificada venció');
        source.state = 'stale';
      } else {
        source.value = value;
        source.updated = data.updated_at || null;
        source.checked = checked;
        source.state = incomingStale ? 'stale' : 'ready';
        if (source.checked && Date.now() - source.checked <= validFor) save(source);
      }
      label(source);
      display(source);
    } catch {
      if (valid(source.value)) {
        source.state = 'stale';
        label(source);
        display(source);
      }
    } finally {
      clearTimeout(timeout);
      source.busy = false;
      updateTotal();
    }
  }

  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const source = sources.find((item) => item.node === entry.target);
        if (source && entry.isIntersecting) {
          source.visible = true;
          display(source);
          observer.unobserve(entry.target);
        }
      }
    }, { threshold: 0.05 })
    : null;

  for (const source of sources) {
    restore(source);
    label(source);
    if (observer) observer.observe(source.node);
    else source.visible = true;
  }
  updateTotal();

  const firstReads = sources.map((source) => update(source, true));
  Promise.allSettled(firstReads).then(() => { openingReadsFinished = true; });

  setInterval(() => sources.forEach((source) => update(source, false)), refreshInterval);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sources.forEach((source) => update(source, true));
  });
  window.addEventListener('online', () => sources.forEach((source) => update(source, true)));
})();

const servicesMenu = document.querySelector('.services-menu');
if (servicesMenu) {
  servicesMenu.addEventListener('click', (event) => {
    if (event.target.closest('.services-menu-list a')) servicesMenu.open = false;
  });
  document.addEventListener('click', (event) => {
    if (!servicesMenu.contains(event.target)) servicesMenu.open = false;
  });
  servicesMenu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && servicesMenu.open) {
      servicesMenu.open = false;
      servicesMenu.querySelector('summary').focus();
    }
  });
}

/* Servicios del inicio: desplazamiento continuo y control táctil. */
(() => {
  const carousel = document.querySelector('.home-carousel');
  if (!carousel) return;
  const viewport = carousel.querySelector('.services-viewport');
  const track = carousel.querySelector('.services-track');
  if (!viewport || !track || track.children.length <= 3) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let offset = 0, previousTime = null, step = 0, touch = null, suppressClickUntil = 0;
  let partialVisible = false;
  function updateCards() {
    const visible = offset > 0.25 ? 4 : 3;
    partialVisible = visible === 4;
    Array.from(track.children).forEach((card, index) => { card.inert = index >= visible; });
  }
  function measure() {
    const oldStep = step;
    step = track.firstElementChild.getBoundingClientRect().width + (parseFloat(getComputedStyle(track).columnGap) || 0);
    if (oldStep > 0 && step > 0) offset = offset / oldStep * step;
    track.style.transform = 'translateX(-' + offset + 'px)';
  }
  function shiftBy(distance) {
    if (!(step > 0)) return;
    offset += distance;
    let reordered = false;
    while (offset >= step) {
      offset -= step;
      track.append(track.firstElementChild);
      reordered = true;
    }
    while (offset < 0) {
      track.prepend(track.lastElementChild);
      offset += step;
      reordered = true;
    }
    track.style.transform = 'translateX(-' + offset + 'px)';
    if (reordered || partialVisible !== (offset > 0.25)) updateCards();
  }
  function animate(time) {
    if (previousTime === null) previousTime = time;
    const elapsed = Math.min(Math.max((time - previousTime) / 1000, 0), 0.05);
    previousTime = time;
    if (!reduced.matches && !document.hidden && !touch && !track.contains(document.activeElement)) {
      shiftBy(step * elapsed / 7.5);
    }
    requestAnimationFrame(animate);
  }
  viewport.addEventListener('keydown', event => {
    if (event.target !== viewport) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); shiftBy(-step); }
    if (event.key === 'ArrowRight') { event.preventDefault(); shiftBy(step); }
  });
  viewport.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { touch = null; return; }
    const point = event.touches[0];
    touch = { startX: point.clientX, startY: point.clientY, lastX: point.clientX, horizontal: false };
  }, { passive: true });
  viewport.addEventListener('touchmove', event => {
    if (!touch || event.touches.length !== 1) { touch = null; return; }
    const point = event.touches[0], dx = point.clientX - touch.startX, dy = point.clientY - touch.startY;
    if (!touch.horizontal) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { touch = null; return; }
      if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
      touch.horizontal = true;
    }
    shiftBy(touch.lastX - point.clientX);
    touch.lastX = point.clientX;
  }, { passive: true });
  viewport.addEventListener('touchcancel', () => { touch = null; }, { passive: true });
  viewport.addEventListener('touchend', () => {
    if (touch && touch.horizontal) suppressClickUntil = Date.now() + 500;
    touch = null;
  }, { passive: true });
  viewport.addEventListener('click', event => {
    if (Date.now() < suppressClickUntil) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  window.addEventListener('resize', measure);
  carousel.classList.add('is-enhanced');
  track.style.transition = 'none';
  measure(); updateCards();
  requestAnimationFrame(animate);
})();
