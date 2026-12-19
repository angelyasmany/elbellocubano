'use strict';
(() => {
  const phrases = [
    'Todo lo puedo en Cristo que me fortalece.',
    '¡Dale con fe! Un paso pequeño también mueve tu historia.',
    'Respira, ora y sigue: todavía hay camino.',
    'Haz tu parte con amor y confía el camino a Dios.',
    'Hoy también puedes ser una bendición para alguien.',
    'Con fe y constancia, vuelve a intentarlo.',
    'Que el miedo no apague lo bonito que llevas dentro.',
    '¡La fe no se rinde, compadre: seguimos adelante!',
    'No tienes que correr; también se avanza paso a paso.',
    'Si hoy cuesta, pide fuerzas y da el siguiente paso.'
  ];
  const nodes = document.querySelectorAll('[data-faith-text]');
  const button = document.getElementById('toggle-faith');
  let index = 0, paused = false;
  const timer = setInterval(() => {
    if (paused || document.hidden) return;
    index = (index + 1) % phrases.length;
    nodes.forEach(node => {
      node.classList.remove('faith-changing');
      node.textContent = phrases[index];
      requestAnimationFrame(() => node.classList.add('faith-changing'));
    });
  }, 3000);
  button.addEventListener('click', () => {
    paused = !paused;
    button.setAttribute('aria-pressed', String(paused));
    button.setAttribute('aria-label', paused ? 'Reanudar frases de ánimo' : 'Pausar frases de ánimo');
    button.title = paused ? 'Reanudar frases' : 'Pausar frases';
    button.textContent = paused ? '▶' : 'Ⅱ';
  });
  window.addEventListener('pagehide', () => clearInterval(timer), {once:true});
})();
