(() => {
  const list = document.querySelector('#jobs-list');
  const status = document.querySelector('#jobs-status');
  const endpoint = 'https://elbellocubano.com/api/enlaces?action=jobs-public';
  function showEmpty(message) { status.textContent = message; list.replaceChildren(); }
  function render(items) {
    list.replaceChildren();
    if (!items.length) { showEmpty('Pronto publicaremos nuevas oportunidades de trabajo.'); return; }
    status.textContent = items.length + ' oportunidad' + (items.length === 1 ? '' : 'es') + ' disponible' + (items.length === 1 ? '' : 's') + '.';
    for (const item of items) {
      const card = document.createElement('article'); card.className = 'job-public-card';
      const media = document.createElement('div'); media.className = 'job-public-media';
      const gallery = document.createElement('div'); gallery.className = 'job-public-gallery'; gallery.setAttribute('aria-label', 'Imágenes del trabajo: ' + item.title);
      const photos = Array.isArray(item.photoUrls) && item.photoUrls.length ? item.photoUrls : [item.photoUrl];
      const validPhotos = photos.filter(Boolean);
      validPhotos.forEach((url, index) => {
        const slide = document.createElement('div'); slide.className = 'job-public-slide'; slide.setAttribute('aria-label', (index + 1) + ' de ' + validPhotos.length);
        const photo = document.createElement('img'); photo.src = url;
        photo.alt = (index === 0 ? 'Portada del trabajo: ' : 'Imagen del trabajo: ') + item.title;
        photo.loading = 'lazy'; photo.decoding = 'async';
        slide.append(photo); gallery.append(slide);
      });
      media.append(gallery);
      if (validPhotos.length > 1) {
        const controls = document.createElement('div'); controls.className = 'job-gallery-controls';
        const previous = document.createElement('button'); previous.type = 'button'; previous.className = 'job-gallery-arrow'; previous.textContent = '‹'; previous.setAttribute('aria-label', 'Imagen anterior');
        const count = document.createElement('span'); count.className = 'job-gallery-count'; count.setAttribute('aria-live', 'polite'); count.textContent = '1 / ' + validPhotos.length;
        const next = document.createElement('button'); next.type = 'button'; next.className = 'job-gallery-arrow'; next.textContent = '›'; next.setAttribute('aria-label', 'Imagen siguiente');
        const move = direction => gallery.scrollBy({left: direction * gallery.clientWidth, behavior: 'smooth'});
        previous.addEventListener('click', () => move(-1)); next.addEventListener('click', () => move(1));
        let scheduled = false;
        gallery.addEventListener('scroll', () => { if (scheduled) return; scheduled = true; requestAnimationFrame(() => { const index = Math.min(validPhotos.length - 1, Math.round(gallery.scrollLeft / gallery.clientWidth)); count.textContent = (index + 1) + ' / ' + validPhotos.length; scheduled = false; }); }, {passive:true});
        controls.append(previous, count, next); media.append(controls);
      }
      const copy = document.createElement('div'); copy.className = 'job-public-copy';
      const title = document.createElement('h2'); title.textContent = item.title;
      const description = document.createElement('p'); description.textContent = item.description;
      copy.append(title, description);
      const meta = document.createElement('div'); meta.className = 'job-public-meta';
      if (item.pay) { const pay = document.createElement('p'); pay.textContent = 'Pago: ' + item.pay; meta.append(pay); }
      if (item.city) { const city = document.createElement('p'); city.textContent = 'Ciudad: ' + item.city; meta.append(city); }
      if (meta.childElementCount) copy.append(meta);
      card.append(media, copy); list.append(card);
    }  }
  status.textContent = 'Cargando oportunidades…';
  fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(response => { if (response.status === 404) return { items: [] }; if (!response.ok) throw new Error(); return response.json(); })
    .then(data => render(Array.isArray(data.items) ? data.items : []))
    .catch(() => showEmpty('No se pudieron cargar las oportunidades. Inténtalo más tarde.'));
})();