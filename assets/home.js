const homeLink = document.querySelector('.main-nav a[href="#inicio"]');
const servicesLink = document.querySelector('.main-nav a[href="#servicios"]');
const services = document.querySelector('#servicios');
const stories = document.querySelector('#historias');
const header = document.querySelector('.site-header');

function updateHeader() {
  header.classList.toggle('is-scrolled', window.scrollY > 8);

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

async function refreshFollowers() {
  try {
    const response = await fetch('/api/social-snapshot');
    if (!response.ok) return;

    const snapshot = await response.json();
    const counters = [...document.querySelectorAll('[data-network]')];
    const values = counters.map((counter) => snapshot.counts?.[counter.dataset.network]?.value);
    if (!snapshot.consulta_ok || !values.every((value) => Number.isSafeInteger(value) && value >= 0)) return;

    const format = new Intl.NumberFormat('en-US');
    counters.forEach((counter, index) => {
      counter.textContent = format.format(values[index]);
    });
    const total = document.querySelector('#followers-total');
    total.value = values.reduce((sum, value) => sum + value, 0);
    total.textContent = format.format(total.value);
  } catch {
    // The last complete reading remains visible when the endpoint is unavailable.
  }
}

refreshFollowers();
