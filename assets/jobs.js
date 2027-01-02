(() => {
  const list = document.querySelector('#jobs-list');
  const status = document.querySelector('#jobs-status');
  const endpoint = 'https://elbellocubano.com/api/enlaces?action=jobs-public';
  function showEmpty(message) { status.textContent = message; list.replaceChildren(); }
  const viewer = document.createElement('dialog'); viewer.className = 'job-photo-viewer'; viewer.setAttribute('aria-label', 'Imagen ampliada del trabajo');
  const viewerClose = document.createElement('button'); viewerClose.type = 'button'; viewerClose.className = 'job-viewer-close'; viewerClose.textContent = '×'; viewerClose.setAttribute('aria-label', 'Cerrar imagen');
  const viewerImage = document.createElement('img'); viewerImage.className = 'job-viewer-image'; viewerImage.alt = '';
  const viewerControls = document.createElement('div'); viewerControls.className = 'job-viewer-controls';
  const viewerPrevious = document.createElement('button'); viewerPrevious.type = 'button'; viewerPrevious.className = 'job-gallery-arrow'; viewerPrevious.textContent = '‹'; viewerPrevious.setAttribute('aria-label', 'Imagen anterior');
  const viewerCount = document.createElement('span'); viewerCount.className = 'job-gallery-count';
  const viewerNext = document.createElement('button'); viewerNext.type = 'button'; viewerNext.className = 'job-gallery-arrow'; viewerNext.textContent = '›'; viewerNext.setAttribute('aria-label', 'Imagen siguiente');
  viewerControls.append(viewerPrevious, viewerCount, viewerNext); viewer.append(viewerClose, viewerImage, viewerControls); document.body.append(viewer);
  let viewerPhotos = [], viewerIndex = 0, viewerTitle = '', viewerOnChange = () => {};
  function updateViewer() {
    if (!viewerPhotos.length) return;
    viewerImage.src = viewerPhotos[viewerIndex]; viewerImage.alt = 'Imagen ' + (viewerIndex + 1) + ' del trabajo: ' + viewerTitle;
    viewerCount.textContent = (viewerIndex + 1) + ' / ' + viewerPhotos.length; viewerOnChange(viewerIndex);
  }
  function openViewer(photos, index, title, onChange) {
    viewerPhotos = photos; viewerIndex = index; viewerTitle = title; viewerOnChange = onChange;
    updateViewer(); viewer.showModal();
  }
  viewerClose.addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  viewerPrevious.addEventListener('click', () => { viewerIndex = (viewerIndex + viewerPhotos.length - 1) % viewerPhotos.length; updateViewer(); });
  viewerNext.addEventListener('click', () => { viewerIndex = (viewerIndex + 1) % viewerPhotos.length; updateViewer(); });
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); viewerPrevious.click(); }
    if (event.key === 'ArrowRight') { event.preventDefault(); viewerNext.click(); }
  });
  // Deslizar sobre la imagen ampliada para avanzar o retroceder.
  let touchStart = null;
  viewerImage.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { touchStart = null; return; }
    touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }, { passive: true });
  viewerImage.addEventListener('touchmove', event => {
    if (event.touches.length !== 1) touchStart = null;
  }, { passive: true });
  viewerImage.addEventListener('touchcancel', () => { touchStart = null; }, { passive: true });
  viewerImage.addEventListener('touchend', event => {
    if (!touchStart || event.touches.length || event.changedTouches.length !== 1 || viewerPhotos.length < 2) { touchStart = null; return; }
    const dx = event.changedTouches[0].clientX - touchStart.x;
    const dy = event.changedTouches[0].clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    if (dx < 0) viewerNext.click(); else viewerPrevious.click();
  }, { passive: true });
  function render(items) {
    list.replaceChildren();
    if (!items.length) { showEmpty('Pronto publicaremos nuevas oportunidades de trabajo.'); return; }
    status.textContent = '';
    for (const item of items) {
      const card = document.createElement('article'); card.className = 'job-public-card';
      const media = document.createElement('div'); media.className = 'job-public-media';
      const gallery = document.createElement('div'); gallery.className = 'job-public-gallery'; gallery.setAttribute('aria-label', 'Imágenes del trabajo: ' + item.title);
      const photos = Array.isArray(item.photoUrls) && item.photoUrls.length ? item.photoUrls : [item.photoUrl];
      const validPhotos = photos.filter(Boolean);
      validPhotos.forEach((url, index) => {
        const slide = document.createElement('div'); slide.className = 'job-public-slide'; slide.setAttribute('aria-label', (index + 1) + ' de ' + validPhotos.length);
        const photo = document.createElement('img'); photo.dataset.src = url;
        if (index === 0) { photo.src = url; delete photo.dataset.src; }
        photo.alt = (index === 0 ? 'Portada del trabajo: ' : 'Imagen del trabajo: ') + item.title;
        photo.loading = 'lazy'; photo.decoding = 'async';
        const opener = document.createElement('button'); opener.type = 'button'; opener.className = 'job-public-image-button'; opener.setAttribute('aria-label', 'Ampliar imagen ' + (index + 1) + ' de ' + validPhotos.length + ' de ' + item.title);
        opener.append(photo); opener.addEventListener('click', () => openViewer(validPhotos, index, item.title, current => { loadSlide(current); gallery.scrollTo({left:current*gallery.clientWidth,behavior:'smooth'}); }));
        slide.append(opener); gallery.append(slide);
      });
      media.append(gallery);
      const loadSlide = index => {
        const image = gallery.children[index]?.querySelector('img[data-src]');
        if (image) { image.src = image.dataset.src; delete image.dataset.src; }
      };
      if (validPhotos.length > 1) {
        const controls = document.createElement('div'); controls.className = 'job-gallery-controls';
        const previous = document.createElement('button'); previous.type = 'button'; previous.className = 'job-gallery-arrow'; previous.textContent = '‹'; previous.setAttribute('aria-label', 'Imagen anterior');
        const count = document.createElement('span'); count.className = 'job-gallery-count'; count.setAttribute('aria-live', 'polite'); count.textContent = '1 / ' + validPhotos.length;
        const next = document.createElement('button'); next.type = 'button'; next.className = 'job-gallery-arrow'; next.textContent = '›'; next.setAttribute('aria-label', 'Imagen siguiente');
        const move = direction => { const current=Math.round(gallery.scrollLeft/Math.max(1,gallery.clientWidth));const target=(current+direction+validPhotos.length)%validPhotos.length;loadSlide(target);gallery.scrollTo({left:target*gallery.clientWidth,behavior:'smooth'}); };
        previous.addEventListener('click', () => move(-1)); next.addEventListener('click', () => move(1));
        let scheduled = false;
        gallery.addEventListener('scroll', () => { if (scheduled) return; scheduled = true; requestAnimationFrame(() => { const index = Math.min(validPhotos.length - 1, Math.round(gallery.scrollLeft / gallery.clientWidth)); loadSlide(index); count.textContent = (index + 1) + ' / ' + validPhotos.length; scheduled = false; }); }, {passive:true});
        controls.append(previous, count, next); media.append(controls);
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          let paused=false,resumeTimer=0;
          gallery.addEventListener('pointerenter',()=>{paused=true;});
          gallery.addEventListener('pointerleave',()=>{paused=false;});
          gallery.addEventListener('focusin',()=>{paused=true;});
          gallery.addEventListener('focusout',event=>{if(!gallery.contains(event.relatedTarget))paused=false;});
          gallery.addEventListener('touchstart',()=>{paused=true;clearTimeout(resumeTimer);resumeTimer=setTimeout(()=>{paused=false;},7000);},{passive:true});
          setInterval(()=>{if(paused||document.hidden||viewer.open)return;const current=Math.round(gallery.scrollLeft/Math.max(1,gallery.clientWidth));const target=(current+1)%validPhotos.length;loadSlide(target);gallery.scrollTo({left:target*gallery.clientWidth,behavior:'smooth'});},5000);
        }
      }
      const copy = document.createElement('div'); copy.className = 'job-public-copy';
      const title = document.createElement('h2'); title.className = 'job-public-title'; title.textContent = item.title;
      const description = document.createElement('p'); description.textContent = item.description;
      copy.append(description);
      const meta = document.createElement('div'); meta.className = 'job-public-meta';
      if (item.pay) { const pay = document.createElement('p'); pay.textContent = 'Pago: ' + item.pay; meta.append(pay); }
      if (item.city) { const city = document.createElement('p'); city.textContent = 'Ciudad: ' + item.city; meta.append(city); }
      if (meta.childElementCount) copy.append(meta);
      if (item.whatsappUrl) {
        const contact = document.createElement('a'); contact.className = 'job-whatsapp-link';
        contact.href = item.whatsappUrl; contact.target = '_blank'; contact.rel = 'noopener noreferrer';
        contact.setAttribute('aria-label', 'Me interesa: contactar por WhatsApp para ' + item.title);
        contact.title = 'Me interesa';
        contact.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 3.2A12.6 12.6 0 0 0 5.1 22.1L3.4 28.6l6.7-1.7A12.6 12.6 0 1 0 16 3.2Zm0 22.9a10.3 10.3 0 0 1-5.3-1.5l-.4-.2-3.9 1 1-3.8-.3-.4A10.3 10.3 0 1 1 16 26.1Zm5.7-7.7c-.3-.1-1.8-.9-2.1-1s-.5-.1-.7.2-.8 1-1 1.2-.4.2-.7.1a8.5 8.5 0 0 1-2.5-1.5 9.3 9.3 0 0 1-1.7-2.1c-.2-.3 0-.5.1-.7l.5-.6c.1-.2.2-.4.3-.5s0-.4 0-.6-.7-1.7-.9-2.3c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4s-1 1-1 2.4 1 2.8 1.2 3 .2.4 2.4 3.7a11.8 11.8 0 0 0 4.6 2.8c.6.2 1.2.3 1.6.2.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4s-.2-.2-.5-.4Z"/></svg>';
        const label=document.createElement('span');label.textContent='Me interesa';contact.append(label);copy.append(contact);
      }
      card.append(title, media, copy); list.append(card);
    }  }
  status.textContent = 'Cargando oportunidades…';
  fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(response => { if (response.status === 404) return { items: [] }; if (!response.ok) throw new Error(); return response.json(); })
    .then(data => render(Array.isArray(data.items) ? data.items : []))
    .catch(() => showEmpty('No se pudieron cargar las oportunidades. Inténtalo más tarde.'));
})();