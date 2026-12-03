// Si una foto no carga (ej. un producto enlazado de una tienda que ya la borró),
// en vez del recuadro roto se ve el recuadro gris con el ícono de foto (css/skeleton.css).
// Solo actúa cuando la imagen está sola dentro de su recuadro, para no pintar de gris una tarjeta entera.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.fxRota) return;
  const caja = img.parentElement;
  if (!caja || caja.children.length !== 1) return;
  img.dataset.fxRota = '1';
  img.removeAttribute('srcset');
  img.removeAttribute('src');
  caja.classList.add('fx-sk-img', 'fx-sk-listo');
}, true);
