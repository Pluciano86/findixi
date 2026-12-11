// Cómo se ve la foto de un evento dentro de una tarjeta (marco 7:4 con fondo borroso).
// Lo usan el listado de eventos y "Lo de hoy", para que las dos se vean igual.
// Los flyers verticales o cuadrados (como los de Instagram) se enseñan completos, sin cortarlos.
import { EVENT_IMAGE_FOCUS_OVERRIDES } from '../shared/eventoImageFocusOverrides.js';

const focusDetectCache = new Map();

function normalizarNombreFocus(valor = '') {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getDefaultFocusForRatio(ratio = 1) {
  if (ratio < 0.85) return { x: 0.5, y: 0.33, zoom: 1.16 };
  if (ratio < 1.1) return { x: 0.5, y: 0.36, zoom: 1.14 };
  if (ratio < 1.4) return { x: 0.5, y: 0.42, zoom: 1.1 };
  return { x: 0.5, y: 0.48, zoom: 1.04 };
}

function getManualFocusOverride(evento, imageUrl = '') {
  const bySourceEventId = EVENT_IMAGE_FOCUS_OVERRIDES?.bySourceEventId || {};
  const byEventName = EVENT_IMAGE_FOCUS_OVERRIDES?.byEventName || {};
  const byImageIncludes = EVENT_IMAGE_FOCUS_OVERRIDES?.byImageIncludes || [];
  const sourceEventId = String(evento?.source_event_id || '').trim().toLowerCase();
  const sourceEventIdNoSpaces = sourceEventId.replace(/\s+/g, '');
  const sourceEventIdSlug = sourceEventId
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  const eventNameNorm = normalizarNombreFocus(evento?.nombre || '');
  const imageLower = String(imageUrl || '').toLowerCase();

  if (sourceEventId && bySourceEventId[sourceEventId]) {
    return bySourceEventId[sourceEventId];
  }

  if (sourceEventIdNoSpaces && bySourceEventId[sourceEventIdNoSpaces]) {
    return bySourceEventId[sourceEventIdNoSpaces];
  }

  if (sourceEventIdSlug && bySourceEventId[sourceEventIdSlug]) {
    return bySourceEventId[sourceEventIdSlug];
  }

  if (eventNameNorm && byEventName[eventNameNorm]) {
    return byEventName[eventNameNorm];
  }

  if (eventNameNorm) {
    for (const [key, value] of Object.entries(byEventName)) {
      if (!key) continue;
      const keyNorm = normalizarNombreFocus(key);
      if (keyNorm && (eventNameNorm.includes(keyNorm) || keyNorm.includes(eventNameNorm))) {
        return value;
      }
    }
  }

  for (const item of byImageIncludes) {
    const match = String(item?.match || '').toLowerCase().trim();
    if (match && imageLower.includes(match)) {
      return item;
    }
  }

  return null;
}

async function detectSmartFocus(imageUrl = '') {
  const key = String(imageUrl || '').trim();
  if (!key) return { x: 0.5, y: 0.45, zoom: 1.12 };
  if (focusDetectCache.has(key)) return focusDetectCache.get(key);

  const promise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      const width = Number(img.naturalWidth || 0);
      const height = Number(img.naturalHeight || 0);
      if (!width || !height) {
        resolve({ x: 0.5, y: 0.45, zoom: 1.12 });
        return;
      }

      const ratio = width / height;
      const fallback = getDefaultFocusForRatio(ratio);

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve(fallback);
        return;
      }

      const sampleW = 140;
      const sampleH = Math.max(72, Math.round(sampleW * (height / width)));
      canvas.width = sampleW;
      canvas.height = sampleH;

      try {
        ctx.drawImage(img, 0, 0, sampleW, sampleH);
        const imageData = ctx.getImageData(0, 0, sampleW, sampleH);
        const data = imageData.data;
        const lum = new Float32Array(sampleW * sampleH);
        let k = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          lum[k++] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }

        let sumEnergy = 0;
        let sumX = 0;
        let sumY = 0;
        for (let y = 1; y < sampleH - 1; y++) {
          for (let x = 1; x < sampleW - 1; x++) {
            const idx = y * sampleW + x;
            const l = lum[idx];
            const gx = Math.abs(lum[idx + 1] - lum[idx - 1]);
            const gy = Math.abs(lum[idx + sampleW] - lum[idx - sampleW]);
            const diag = Math.abs(lum[idx + sampleW + 1] - lum[idx - sampleW - 1]);
            const contrast = Math.abs(l - ((lum[idx - 1] + lum[idx + 1] + lum[idx - sampleW] + lum[idx + sampleW]) / 4));

            let energy = gx * 0.9 + gy * 1.0 + diag * 0.5 + contrast * 1.1;
            if (y < sampleH * 0.42) energy *= 1.08;
            if (y > sampleH * 0.86) energy *= 0.9;

            if (energy <= 0.1) continue;
            const weighted = Math.pow(energy, 1.15);
            sumEnergy += weighted;
            sumX += weighted * x;
            sumY += weighted * y;
          }
        }

        if (sumEnergy <= 0) {
          resolve(fallback);
          return;
        }

        const fx = clamp(sumX / sumEnergy / (sampleW - 1), 0.14, 0.86);
        const fyRaw = sumY / sumEnergy / (sampleH - 1);
        const fy = clamp(fyRaw, 0.16, 0.82);
        const zoom = fallback.zoom;
        resolve({ x: fx, y: fy, zoom });
      } catch (err) {
        resolve(fallback);
      }
    };

    img.onerror = () => resolve({ x: 0.5, y: 0.45, zoom: 1.12 });
    img.src = key;
  });

  focusDetectCache.set(key, promise);
  return promise;
}

function aplicarFocusEnImagen(imgMain, focus) {
  if (!imgMain || !focus) return;
  const x = clamp(Number(focus.x ?? 0.5), 0, 1);
  const y = clamp(Number(focus.y ?? 0.5), 0, 1);
  const zoom = clamp(Number(focus.zoom ?? 1.08), 1.0, 1.4);
  imgMain.style.height = '100%';
  imgMain.style.width = '100%';
  imgMain.style.maxWidth = '100%';
  imgMain.style.objectFit = 'cover';
  imgMain.style.objectPosition = `${(x * 100).toFixed(2)}% ${(y * 100).toFixed(2)}%`;
  imgMain.style.transform = `scale(${zoom.toFixed(3)})`;
  imgMain.style.transformOrigin = 'center';
}

function parseNumeric(value, fallback = null) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function getEventoImagePresentation(evento) {
  const modeRaw = String(evento?.image_crop_mode || '').toLowerCase().trim();
  const mode = modeRaw === 'contain_blur' ? 'contain_blur' : 'cover';
  const x = parseNumeric(evento?.image_focus_x, 0.5);
  const y = parseNumeric(evento?.image_focus_y, mode === 'contain_blur' ? 0.5 : 0.26);
  const zoom = parseNumeric(evento?.image_zoom, mode === 'contain_blur' ? 1.0 : 1.08);
  return {
    mode,
    x: clamp(x, 0, 1),
    y: clamp(y, 0, 1),
    zoom: mode === 'contain_blur' ? clamp(zoom, 1.0, 1.12) : clamp(zoom, 1.0, 1.4),
  };
}

function detectImageShapeHint(imageUrl = '') {
  const value = String(imageUrl || '').toLowerCase();
  if (!value) return 'unknown';
  if (/(1210x450|1200x450|banner|landscape|16x9|16_9)/.test(value)) return 'ultra_wide';
  if (/(1920x1080|1280x720|1280x768|wide|horizontal|cover)/.test(value)) return 'wide';
  if (/(1080x1080|square|1x1)/.test(value)) return 'square';
  if (/(1080x1350|1080x1920|portrait|poster|flyer|4x5|3x4)/.test(value)) return 'portrait';
  // Flyers que vienen de Instagram (casi siempre verticales o cuadrados)
  if (/\/galeriaeventos\/instagram\//.test(value)) return 'portrait';
  return 'unknown';
}

function getCardImageLayout(evento, imageUrl, fuente) {
  const source = String(fuente ?? evento?.source ?? '').trim().toLowerCase();
  const shape = detectImageShapeHint(imageUrl);
  const baseRatio = '7 / 4';

  // Ticketera: centrar tomando como referencia el ancho.
  if (source === 'ticketera') {
    return { aspectRatio: baseRatio, fitMode: 'width', forceBlurBg: true, shape };
  }

  // PRticket: centrar tomando como referencia la altura.
  if (source === 'prticket' || source === 'prtickets') {
    return { aspectRatio: baseRatio, fitMode: 'height', forceBlurBg: true, shape };
  }

  // Pietix: mantener layout 7:4.
  if (source === 'pietix') {
    // Siempre adaptada sin recorte para no cortar textos del arte.
    return { aspectRatio: baseRatio, fitMode: 'contain', forceBlurBg: true, shape };
  }

  if (shape === 'portrait' || shape === 'square') {
    return { aspectRatio: baseRatio, fitMode: 'contain', forceBlurBg: true, shape };
  }
  return { aspectRatio: baseRatio, fitMode: 'cover', forceBlurBg: false, shape };
}

export function aplicarEstiloImagenTarjeta(contenedor, imageUrl, evento, fuente) {
  if (!contenedor || !imageUrl) return;
  const frame = contenedor.querySelector('[data-event-image-frame="true"]');
  const imgMain = contenedor.querySelector('[data-event-main-image="true"]');
  const imgBg = contenedor.querySelector('[data-event-bg-image="true"]');
  if (!imgMain || !imgBg || !frame) return;

  const presentation = getEventoImagePresentation(evento);
  const layout = getCardImageLayout(evento, imageUrl, fuente);
  frame.style.aspectRatio = layout.aspectRatio;

  const applyBlurBg = () => {
    imgBg.style.objectFit = 'cover';
    imgBg.style.objectPosition = 'center center';
    imgBg.style.transform = 'scale(1.12)';
    imgBg.style.filter = 'blur(16px)';
    imgBg.style.opacity = '1';
  };

  const applyCoverBg = () => {
    imgBg.style.objectFit = 'cover';
    imgBg.style.objectPosition = 'center center';
    imgBg.style.transform = 'scale(1.10)';
    imgBg.style.filter = 'blur(16px)';
    imgBg.style.opacity = '1';
  };

  const applyAxisFit = (axis = 'width') => {
    const zoom = clamp(presentation.zoom, 1.0, 1.04);
    imgMain.style.display = 'block';
    imgMain.style.objectFit = 'contain';
    imgMain.style.objectPosition = 'center center';
    imgMain.style.transformOrigin = 'center';
    imgMain.style.transform = `scale(${zoom.toFixed(3)})`;
    imgMain.style.maxWidth = 'none';
    imgMain.style.maxHeight = 'none';

    if (axis === 'height') {
      imgMain.style.width = 'auto';
      imgMain.style.height = '100%';
    } else {
      imgMain.style.width = '100%';
      imgMain.style.height = 'auto';
    }
  };

  if (layout.fitMode === 'width') {
    applyAxisFit('width');
    applyBlurBg();
    return;
  }

  if (layout.fitMode === 'height') {
    applyAxisFit('height');
    applyBlurBg();
    return;
  }

  const useContainBlur =
    layout.fitMode === 'contain' ||
    presentation.mode === 'contain_blur' ||
    layout.forceBlurBg ||
    layout.shape === 'portrait' ||
    layout.shape === 'square';

  if (useContainBlur) {
    const containZoom = layout.forceBlurBg
      ? clamp(presentation.zoom, 1.0, 1.03)
      : clamp(presentation.zoom, 1.0, 1.08);
    imgMain.style.height = '100%';
    imgMain.style.width = '100%';
    imgMain.style.maxWidth = '100%';
    imgMain.style.objectFit = 'contain';
    // Sin un enfoque guardado, la imagen completa va centrada
    const tieneFoco = evento?.image_focus_x != null && evento?.image_focus_x !== '';
    imgMain.style.objectPosition = tieneFoco ? `${(presentation.x * 100).toFixed(2)}% ${(presentation.y * 100).toFixed(2)}%` : 'center center';
    imgMain.style.transform = `scale(${containZoom.toFixed(3)})`;
    imgMain.style.transformOrigin = 'center';
    applyBlurBg();
    return;
  }

  applyCoverBg();

  const presetFocus = { x: presentation.x, y: presentation.y, zoom: presentation.zoom };
  aplicarFocusEnImagen(imgMain, presetFocus);

  const manual = getManualFocusOverride(evento, imageUrl);
  if (manual) {
    aplicarFocusEnImagen(imgMain, manual);
    return;
  }
  detectSmartFocus(imageUrl).then((autoFocus) => {
    aplicarFocusEnImagen(imgMain, autoFocus);
  });
}
