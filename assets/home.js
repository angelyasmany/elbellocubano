const homeLink = document.querySelector('.main-nav a[href="#inicio"]');
const servicesLink = document.querySelector('.main-nav a[href="#servicios"]');
const services = document.querySelector('#servicios');
const stories = document.querySelector('#historias');
const header = document.querySelector('.site-header');
const floatingWhatsApp = document.querySelector('.floating-whatsapp');

function updateHeader() {
  const scrolled = window.scrollY > 8;
  header.classList.toggle('is-scrolled', scrolled);
  floatingWhatsApp.hidden = !scrolled;

  const readingLine = header.offsetHeight + 40;
  const current = services.getBoundingClientRect().top > readingLine
    ? homeLink
    : stories.getBoundingClientRect().top > readingLine ? servicesLink : null;

  for (const link of [homeLink, servicesLink]) {
    if (link === current) {
      link.setAttribute('aria-current', 'location');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

window.addEventListener('scroll', updateHeader, { passive: true });
window.addEventListener('resize', updateHeader);
updateHeader();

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
  const message = `¡Hola! Quiero solicitar mi suscripción a las novedades de El Bello Cubano. Mi correo es ${email}.`;
  const contact = new URL(document.querySelector('.contact').href);
  contact.searchParams.set('text', message);
  window.location.assign(contact.href);
});

async function getFollowerTargets(counters) {
  try {
    const response = await fetch('/api/social-snapshot', { signal: AbortSignal.timeout(1500) });
    if (response.ok) {
      const snapshot = await response.json();
      const values = counters.map((counter) => snapshot.counts?.[counter.dataset.network]?.value);
      if (snapshot.consulta_ok && values.every((value) => Number.isSafeInteger(value) && value >= 0)) {
        return values;
      }
    }
  } catch {
    // Use the last complete reading built into the page when the feed is unavailable.
  }
  return counters.map((counter) => Number(counter.textContent.replaceAll(',', '')));
}

function showFollowers(counters, total, targets) {
  const format = new Intl.NumberFormat('en-US');

  function render(values) {
    counters.forEach((counter, index) => {
      counter.textContent = format.format(values[index]);
    });
    total.value = values.reduce((sum, value) => sum + value, 0);
    total.textContent = format.format(total.value);
  }

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    render(targets);
    return;
  }

  const duration = 850;
  const start = performance.now();

  function step(now) {
    const fraction = Math.min((now - start) / duration, 1);
    const progress = 1 - Math.pow(1 - fraction, 3);
    render(targets.map((target) => Math.floor(target * progress)));
    if (fraction < 1) requestAnimationFrame(step);
  }

  render(targets.map(() => 0));
  requestAnimationFrame(step);
}

const followers = document.querySelector('.followers');
const counters = [...followers.querySelectorAll('[data-network]')];
const total = followers.querySelector('#followers-total');
const followerTargets = getFollowerTargets(counters);
const followersObserver = new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;

  observer.disconnect();
  followerTargets.then((targets) => showFollowers(counters, total, targets));
}, { threshold: 0.25 });

followersObserver.observe(followers);
