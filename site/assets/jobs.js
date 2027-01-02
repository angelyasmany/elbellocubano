(() => {
  const list = document.querySelector('#jobs-list');
  const status = document.querySelector('#jobs-status');
  const endpoint = 'https://elbellocubano.com/api/enlaces?action=jobs-public';

  function showEmpty(message) {
    status.textContent = message;
    list.replaceChildren();
  }

  function render(items) {
    list.replaceChildren();
    if (!items.length) {
      showEmpty('Pronto publicaremos nuevas oportunidades de trabajo.');
      return;
    }
    status.textContent = items.length + ' oportunidad' + (items.length === 1 ? '' : 'es') + ' disponible' + (items.length === 1 ? '' : 's') + '.';
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'job-public-card';
      const photo = document.createElement('img');
      photo.src = item.photoUrl;
      photo.alt = 'Imagen del trabajo: ' + item.title;
      photo.loading = 'lazy';
      photo.decoding = 'async';
      const copy = document.createElement('div');
      copy.className = 'job-public-copy';
      const title = document.createElement('h2');
      title.textContent = item.title;
      const description = document.createElement('p');
      description.textContent = item.description;
      copy.append(title, description);
      card.append(photo, copy);
      list.append(card);
    }
  }

  status.textContent = 'Cargando oportunidades…';
  fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then((response) => {
      if (response.status === 404) return { items: [] };
      if (!response.ok) throw new Error('No pudimos cargar las oportunidades.');
      return response.json();
    })
    .then((data) => render(Array.isArray(data.items) ? data.items : []))
    .catch(() => showEmpty('No se pudieron cargar las oportunidades. Inténtalo más tarde.'));
})();