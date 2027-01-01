(() => {
  'use strict';
  const header = document.querySelector('#header');
  const navLinks = [...document.querySelectorAll('.navigation a')];
  const sections = navLinks.map(a => document.querySelector(a.hash));
  let scrollFrame = 0;
  function updateHeader() {
    header.classList.toggle('compact', scrollY > 45);
    const line = header.offsetHeight + 30;
    let active = 0;
    for (let i = 0; i < sections.length; i++) if (sections[i].getBoundingClientRect().top <= line) active = i;
    if (scrollY > 50 && scrollY + innerHeight >= document.documentElement.scrollHeight - 5) active = sections.length - 1;
    navLinks.forEach((a,i) => { a.classList.toggle('active',i === active); if (i === active) a.setAttribute('aria-current','location'); else a.removeAttribute('aria-current'); });
    scrollFrame = 0;
  }
  addEventListener('scroll', () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateHeader); }, {passive:true});
  updateHeader();
  const track = document.querySelector('#service-track');
  const viewport = document.querySelector('#carousel-viewport');
  const carousel = document.querySelector('.carousel');
  const originals = [...track.children];
  const count = originals.length;
  const prev = document.querySelector('#prev'), next = document.querySelector('#next'), toggle = document.querySelector('#toggle');
  const dots = document.querySelector('#carousel-dots');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let pos = count, timer = 0, moving = false, paused = reduced.matches, hover = false, focused = false, onScreen = true, dialogOpen = false;
  let step = 0, visible = 3, settleTimer = 0;
  const cloneSet = () => originals.map(card => card.cloneNode(true));
  track.prepend(...cloneSet()); track.append(...cloneSet());
  const cards = [...track.children];
  const dotButtons = originals.map((card,i) => {
    const btn = document.createElement('button'); btn.type='button'; btn.className='dot'; btn.setAttribute('aria-label',`Mostrar ${card.querySelector('h2').textContent}`); btn.addEventListener('click',()=>goTo(i)); dots.append(btn); return btn;
  });
  const logical = () => ((pos % count) + count) % count;
  function measure() {
    const gap = parseFloat(getComputedStyle(track).gap) || 0;
    const width = cards[0].getBoundingClientRect().width;
    step = width + gap; visible = Math.max(1, Math.round((track.clientWidth + gap)/step));
  }
  function paint(animate = false) {
    track.classList.toggle('animated', animate && !reduced.matches);
    track.style.transform = `translate3d(${-pos*step}px,0,0)`;
    dotButtons.forEach((btn,i)=>{const current=i===logical();btn.classList.toggle('active',current);if(current) btn.setAttribute('aria-current','true');else btn.removeAttribute('aria-current');});
    cards.forEach((card,i)=>{const shown = i>=pos && i<pos+visible;card.tabIndex = shown ? 0 : -1;if(shown) card.removeAttribute('aria-hidden');else card.setAttribute('aria-hidden','true');});
  }
  function finish() {
    if(!moving) return; clearTimeout(settleTimer); moving=false;
    // Reset to the middle copy invisibly once a complete cycle is crossed.
    if (pos < count || pos >= count*2) {pos = count + logical();paint(false);}
  }
  function move(delta) {
    if (moving) return; pos+=delta; moving=true; paint(true);
    if (reduced.matches) finish(); else settleTimer=setTimeout(finish,680);
  }
  function goTo(i) {
    if(moving) finish(); let delta=i-logical(); if(delta) move(delta); schedule();
  }
  function schedule() {
    clearInterval(timer); timer=0;
    if(!paused && !hover && !focused && onScreen && !dialogOpen && !document.hidden && !reduced.matches) timer=setInterval(()=>move(1),3000);
  }
  function syncPause() {toggle.setAttribute('aria-pressed',String(paused));toggle.setAttribute('aria-label',paused?'Reanudar movimiento automático':'Pausar movimiento automático');toggle.querySelector('use').setAttribute('href',paused?'#i-play':'#i-pause');schedule();}
  track.addEventListener('transitionend',e=>{if(e.propertyName==='transform')finish();});
  next.addEventListener('click',()=>{move(1);schedule();});prev.addEventListener('click',()=>{move(-1);schedule();});
  toggle.addEventListener('click',()=>{paused=!paused;syncPause();});
  carousel.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=true;schedule();}});carousel.addEventListener('pointerleave',()=>{hover=false;schedule();});
  carousel.addEventListener('focusin',()=>{focused=true;schedule();});carousel.addEventListener('focusout',()=>{setTimeout(()=>{focused=carousel.contains(document.activeElement);schedule();},0);});
  document.addEventListener('visibilitychange',schedule);
  reduced.addEventListener('change',()=>{paused=reduced.matches;syncPause();});
  if('IntersectionObserver' in window) new IntersectionObserver(([entry])=>{onScreen=entry.isIntersecting;schedule();},{threshold:0.12}).observe(viewport);
  let touchX=null,touchY=null;
  viewport.addEventListener('touchstart',e=>{touchX=e.changedTouches[0].clientX;touchY=e.changedTouches[0].clientY;},{passive:true});
  viewport.addEventListener('touchend',e=>{if(touchX===null)return;const dx=e.changedTouches[0].clientX-touchX,dy=e.changedTouches[0].clientY-touchY;touchX=touchY=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.4){move(dx<0?1:-1);schedule();}},{passive:true});
  new ResizeObserver(()=>{if(moving)finish();measure();paint(false);}).observe(viewport);
  measure();paint(false);syncPause();
  // The details remain part of this single preview index; they do not create new routes.
  const dialog = document.querySelector('#detail-dialog');
  const content = document.querySelector('#dialog-content');
  let opener = null;
  function showDetail(id, anchor) {
    const template = document.getElementById(`detalle-${id}`); if(!template)return;
    opener=anchor; content.replaceChildren(template.content.cloneNode(true)); dialogOpen=true; schedule();
    document.body.classList.add('dialog-open'); if(!dialog.open) dialog.showModal(); dialog.scrollTop=0; dialog.querySelector('.close-dialog').focus();
  }
  function closeDetail(){if(dialog.open)dialog.close();}
  document.addEventListener('click',e=>{const card=e.target.closest('[data-detail]');if(card){e.preventDefault();showDetail(card.dataset.detail,card);}else if(e.target.closest('[data-close],.dialog-brand'))closeDetail();});
  dialog.querySelector('.close-dialog').addEventListener('click',closeDetail);
  dialog.querySelector('.back-button').addEventListener('click',closeDetail);
  dialog.addEventListener('click',e=>{if(e.target===dialog){const rect=dialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)closeDetail();}});
  dialog.addEventListener('close',()=>{document.body.classList.remove('dialog-open');dialogOpen=false;if(opener && opener.isConnected)opener.focus({preventScroll:true});opener=null;schedule();});
})();
