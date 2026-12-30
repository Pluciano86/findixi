// Mapa de Cerca de Mí para Android: el mismo mapa de la web (Leaflet + Carto), dentro de un WebView.
// En Android, react-native-maps usa Google Maps y necesita una llave de Google; este no depende de Google.
// En iPhone se sigue usando el mapa del teléfono (Apple Maps) con react-native-maps.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, type ComponentType, type Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import type { Region } from 'react-native-maps';
import { DEFAULT_APP_BASE_URLS } from '@findixi/shared';

// La llave del mapa de Carto es de navegador (la misma que usa la web); la da la función de Netlify.
const WEB_BASE: string = (DEFAULT_APP_BASE_URLS as { public?: string })?.public || 'https://test.findixi.com';
const CONFIG_MAPA = `${WEB_BASE}/.netlify/functions/carto-browser-config`;

// Los tipos de WebView (componente de clase) chocan con los de React 19; se usa con este tipo.
const Web = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;

export type PinWeb = {
  key: string;
  tipo: 'grupo' | 'playa' | 'comercio';
  lat: number;
  lon: number;
  cantidad?: number;
  color?: string;
  logo?: string;
  seleccionado?: boolean;
};

type Coordenada = { latitude: number; longitude: number };
type Margen = { top: number; right: number; bottom: number; left: number };

export type MapaAndroidRef = {
  animateToRegion: (r: Region, ms?: number) => void;
  fitToCoordinates: (coords: Coordenada[], opts?: { edgePadding?: Margen; animated?: boolean }) => void;
};

type Props = {
  initialRegion: Region;
  pins: PinWeb[];
  usuario?: (Coordenada & { imagen?: string }) | null;
  onPinPress: (key: string) => void;
  onRegionChangeComplete?: (r: Region, detalles: { isGesture: boolean }) => void;
  onPanDrag?: () => void;
  style?: StyleProp<ViewStyle>;
};

const html = (inicial: Region) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  html,body,#m{margin:0;height:100%;width:100%;background:#e9eef2}
  .leaflet-control-attribution{font-size:9px}
  .pin{display:flex;align-items:center;justify-content:center;border-radius:999px;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.35);overflow:hidden;box-sizing:border-box}
  .pin img{width:100%;height:100%;object-fit:cover}
  .sel{box-shadow:0 0 0 4px rgba(236,127,37,.45),0 3px 10px rgba(0,0,0,.4)}
  .grupo{background:#023047;color:#fff;font:600 14px sans-serif;border:3px solid #fff}
  .playa{background:#0ea5e9;border:3px solid #fff;font-size:18px}
  .yo{width:18px;height:18px;border-radius:999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.25)}
</style></head><body><div id="m"></div><script>
  var post = function (o) { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
  var aLimites = function (r) {
    return [[r.latitude - r.latitudeDelta / 2, r.longitude - r.longitudeDelta / 2],
            [r.latitude + r.latitudeDelta / 2, r.longitude + r.longitudeDelta / 2]];
  };
  var map = L.map('m', { zoomControl: false, attributionControl: true });
  map.fitBounds(aLimites(${JSON.stringify(inicial)}));
  var URL_MAPA = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
  var base = L.tileLayer(URL_MAPA, {
    subdomains: 'abcd', maxZoom: 20, attribution: '&copy; OpenStreetMap &copy; CARTO'
  }).addTo(map);
  window.ponerLlave = function (k) { if (k) base.setUrl(URL_MAPA + '?key=' + encodeURIComponent(k)); };
  map.attributionControl.setPrefix(false);

  // ¿El movimiento lo hizo la persona con el dedo?
  var tocando = false, gesto = false;
  var cont = map.getContainer();
  cont.addEventListener('touchstart', function () { tocando = true; gesto = true; }, { passive: true });
  cont.addEventListener('touchend', function () { tocando = false; }, { passive: true });
  map.on('dragstart', function () { post({ t: 'pan' }); });
  map.on('moveend', function () {
    var b = map.getBounds(), c = map.getCenter();
    post({ t: 'region', gesto: gesto, r: {
      latitude: c.lat, longitude: c.lng,
      latitudeDelta: Math.abs(b.getNorth() - b.getSouth()),
      longitudeDelta: Math.abs(b.getEast() - b.getWest())
    } });
    if (!tocando) gesto = false;
  });

  var capa = L.layerGroup().addTo(map), yo = null;
  var esc = function (s) { return String(s || '').replace(/"/g, '&quot;'); };
  window.setPins = function (pins) {
    capa.clearLayers();
    pins.forEach(function (p) {
      var tam, clase, adentro;
      if (p.tipo === 'grupo') { tam = 40; clase = 'pin grupo'; adentro = String(p.cantidad || ''); }
      else if (p.tipo === 'playa') { tam = p.seleccionado ? 46 : 36; clase = 'pin playa'; adentro = '🏖️'; }
      else {
        tam = p.seleccionado ? 50 : 38; clase = 'pin';
        adentro = p.logo ? '<img src="' + esc(p.logo) + '" onerror="this.remove()">' : '';
      }
      if (p.seleccionado) clase += ' sel';
      var borde = p.tipo === 'comercio' ? 'border:3px solid ' + esc(p.color || '#2563eb') + ';' : '';
      var icono = L.divIcon({
        className: '', iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2],
        html: '<div class="' + clase + '" style="width:' + tam + 'px;height:' + tam + 'px;' + borde + '">' + adentro + '</div>'
      });
      L.marker([p.lat, p.lon], { icon: icono, zIndexOffset: p.seleccionado ? 900 : p.tipo === 'grupo' ? 500 : 0 })
        .on('click', function () { post({ t: 'pin', key: p.key }); })
        .addTo(capa);
    });
  };
  window.setUsuario = function (u) {
    if (yo) { map.removeLayer(yo); yo = null; }
    if (!u) return;
    yo = L.marker([u.latitude, u.longitude], {
      icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="yo"></div>' }),
      zIndexOffset: 1000, interactive: false
    }).addTo(map);
  };
  window.animarA = function (r, ms) {
    map.flyToBounds(aLimites(r), { duration: Math.max(0.1, (ms || 350) / 1000) });
  };
  window.ajustarA = function (coords, m, animar) {
    if (!coords.length) return;
    var b = L.latLngBounds(coords.map(function (c) { return [c.latitude, c.longitude]; }));
    map.fitBounds(b, { paddingTopLeft: [m.left, m.top], paddingBottomRight: [m.right, m.bottom], animate: animar !== false, maxZoom: 17 });
  };
  post({ t: 'listo' });
</script></body></html>`;

export const MapaAndroid = forwardRef<MapaAndroidRef, Props>(function MapaAndroid(
  { initialRegion, pins, usuario, onPinPress, onRegionChangeComplete, onPanDrag, style },
  ref
) {
  const webRef = useRef<WebView>(null);
  const listoRef = useRef(false);
  const pendientes = useRef<string[]>([]);
  // El HTML se arma una sola vez con la vista inicial; después todo va por mensajes.
  const fuente = useMemo(() => ({ html: html(initialRegion), baseUrl: WEB_BASE }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const correr = useCallback((js: string) => {
    if (listoRef.current) webRef.current?.injectJavaScript(`${js};true;`);
    else pendientes.current.push(js);
  }, []);

  useImperativeHandle(ref, () => ({
    animateToRegion: (r, ms) => correr(`window.animarA(${JSON.stringify(r)}, ${ms ?? 350})`),
    fitToCoordinates: (coords, opts) =>
      correr(
        `window.ajustarA(${JSON.stringify(coords)}, ${JSON.stringify(
          opts?.edgePadding ?? { top: 40, right: 40, bottom: 40, left: 40 }
        )}, ${opts?.animated !== false})`
      ),
  }));

  useEffect(() => {
    let vivo = true;
    fetch(CONFIG_MAPA)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { key?: string } | null) => {
        if (vivo && j?.key) correr(`window.ponerLlave(${JSON.stringify(j.key)})`);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [correr]);

  useEffect(() => {
    correr(`window.setPins(${JSON.stringify(pins)})`);
  }, [pins, correr]);

  useEffect(() => {
    correr(`window.setUsuario(${JSON.stringify(usuario ? { latitude: usuario.latitude, longitude: usuario.longitude } : null)})`);
  }, [usuario?.latitude, usuario?.longitude, correr]); // eslint-disable-line react-hooks/exhaustive-deps

  const alMensaje = (e: WebViewMessageEvent) => {
    let m: { t: string; key?: string; r?: Region; gesto?: boolean };
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.t === 'listo') {
      listoRef.current = true;
      const cola = pendientes.current.splice(0);
      // Lo último de cada tipo es lo que vale; correrlo todo en orden es barato.
      cola.forEach((js) => webRef.current?.injectJavaScript(`${js};true;`));
    } else if (m.t === 'pin' && m.key) onPinPress(m.key);
    else if (m.t === 'pan') onPanDrag?.();
    else if (m.t === 'region' && m.r) onRegionChangeComplete?.(m.r, { isGesture: !!m.gesto });
  };

  return (
    <Web
      ref={webRef}
      style={style}
      source={fuente}
      originWhitelist={['*']}
      onMessage={alMensaje}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      overScrollMode="never"
      setBuiltInZoomControls={false}
      androidLayerType="hardware"
    />
  );
});
