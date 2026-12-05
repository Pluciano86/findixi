#!/usr/bin/env python3
"""Completa boutiques de Ropa y Accesorios que ya existen como borrador en Findixi.

Para cada boutique de boutiques.json:
  - busca su registro en Comercios (categoría 18), sin crear repetidos,
  - baja el logo y fotos de su web Shopify y las procesa con las MISMAS reglas que
    netlify/functions/image-validate-process.js:
      logo    -> fondo blanco, 1024x1024, 10% de margen, webp <= 1MB
      portada -> 1600x900 (cover), webp <= 2MB
  - llena descripción, web, redes y marca tienda online/física.

NO publica, NO habilita y NO cambia plan: eso lo hace un admin con su sesión
(la base de datos lo exige a propósito).

Modos (variable MODO):
  preview  -> solo lee y procesa; deja las imágenes y un reporte en out/ (sin escribir nada).
  aplicar  -> sube las imágenes escogidas y actualiza los registros.
              ELECCION (JSON) dice qué portada usar por tienda: {"Kriado": 0, ...}
"""
from __future__ import annotations

import io
import json
import os
import re
import sys
import time
from html import unescape
from pathlib import Path
from urllib.parse import urljoin, urlparse, urlencode, parse_qsl, urlunparse

import requests
from PIL import Image, ImageOps

AQUI = Path(__file__).resolve().parent
OUT = AQUI / "out"
BUCKET = "galeriacomercios"
CATEGORIA_ROPA = 18
UA = {"User-Agent": "Mozilla/5.0 (FindixiBot; +https://findixi.com)"}

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SERVICE = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
MODO = (os.environ.get("MODO") or "preview").strip().lower()
ELECCION = json.loads(os.environ.get("ELECCION") or "{}")
SOLO = [x.strip().lower() for x in (os.environ.get("SOLO") or "").split(",") if x.strip()]


def db_headers(extra=None):
    h = {"apikey": SERVICE, "Authorization": f"Bearer {SERVICE}"}
    h.update(extra or {})
    return h


def rest(method, path, **kw):
    r = requests.request(method, f"{SUPABASE_URL}/rest/v1/{path}", headers=db_headers(kw.pop("headers", None)), timeout=40, **kw)
    if r.status_code >= 300:
        raise RuntimeError(f"{method} {path} -> {r.status_code} {r.text[:300]}")
    return r.json() if r.text else None


# ---------------- buscar el registro ----------------

def buscar_comercio(nombre: str):
    ids_ropa = {row["idComercio"] for row in rest("GET", f"ComercioCategorias?select=idComercio&idCategoria=eq.{CATEGORIA_ROPA}")}
    filas = rest("GET", "Comercios?select=id,nombre,municipio,activo,estado_listing,telefono,direccion,webpage,instagram,facebook,logo,portada,descripcion,plan_nivel"
                 f"&nombre=ilike.*{requests.utils.quote(nombre)}*&order=id")
    en_ropa = [f for f in filas if f["id"] in ids_ropa]
    return en_ropa or filas


def contar_horarios(id_comercio: int) -> int:
    filas = rest("GET", f"Horarios?select=diaSemana&idComercio=eq.{id_comercio}")
    return len({f["diaSemana"] for f in filas if f.get("diaSemana") is not None})


# ---------------- imágenes de la web ----------------

def con_ancho(url: str, ancho: int) -> str:
    u = urlparse(url)
    q = [(k, v) for k, v in parse_qsl(u.query) if k != "width"]
    q.append(("width", str(ancho)))
    return urlunparse(u._replace(query=urlencode(q)))


def normalizar(url: str, base: str) -> str:
    url = unescape(url.strip().split(" ")[0]).replace("{width}", "1800")
    if url.startswith("//"):
        url = "https:" + url
    return urljoin(base, url)


def bajar(url: str) -> Image.Image | None:
    try:
        r = requests.get(url, headers=UA, timeout=40)
        r.raise_for_status()
        img = Image.open(io.BytesIO(r.content))
        img.load()
        return img
    except Exception as e:  # noqa: BLE001
        print(f"   ! no se pudo bajar {url[:90]}: {e}")
        return None


def html_de(url: str) -> str:
    r = requests.get(url, headers=UA, timeout=40)
    r.raise_for_status()
    return r.text


def buscar_logo(html: str, base: str) -> str | None:
    # 1) <img> dentro del encabezado con "logo" en la clase/alt/src
    for m in re.finditer(r"<img[^>]+>", html, re.I):
        tag = m.group(0)
        if re.search(r"logo", tag, re.I) or re.search(r"header__heading", tag, re.I):
            src = re.search(r'\bsrc="([^"]+)"', tag) or re.search(r"\bsrc='([^']+)'", tag)
            if src and "/cdn/shop/" in src.group(1):
                return normalizar(src.group(1), base)
    # 2) og:image
    og = re.search(r'property="og:image"\s+content="([^"]+)"', html) or re.search(r'content="([^"]+)"\s+property="og:image"', html)
    return normalizar(og.group(1), base) if og else None


def fotos_portada(html: str, base: str, web: str, maximo=6):
    """Candidatas: fotos grandes de la portada de la web y, si faltan, fotos de productos."""
    vistos, urls = set(), []
    for m in re.finditer(r'(?:src|srcset|data-src)="([^"]+/cdn/shop/files/[^"]+)"', html):
        u = normalizar(m.group(1), base)
        clave = urlparse(u).path.rsplit("/", 1)[-1].lower()
        if clave in vistos or re.search(r"logo|icon|favicon|payment|badge", clave):
            continue
        vistos.add(clave)
        urls.append(u)
    try:
        prods = requests.get(urljoin(web, "/products.json?limit=12"), headers=UA, timeout=40).json().get("products", [])
        for p in prods:
            for im in (p.get("images") or [])[:1]:
                u = im.get("src")
                if not u:
                    continue
                clave = urlparse(u).path.rsplit("/", 1)[-1].lower()
                if clave not in vistos:
                    vistos.add(clave)
                    urls.append(u)
    except Exception as e:  # noqa: BLE001
        print(f"   ! products.json: {e}")
    cand = []
    for u in urls:
        if len(cand) >= maximo:
            break
        img = bajar(con_ancho(u, 1800))
        if img is None:
            continue
        w, h = img.size
        if w < 900 or h < 600:
            continue
        cand.append((u, img))
    return cand


# ---------------- procesar con las reglas de Findixi ----------------

def a_blanco(img: Image.Image) -> Image.Image:
    img = ImageOps.exif_transpose(img).convert("RGBA")
    fondo = Image.new("RGBA", img.size, (255, 255, 255, 255))
    fondo.alpha_composite(img)
    return fondo.convert("RGB")


def recortar_bordes_blancos(img: Image.Image) -> Image.Image:
    gris = ImageOps.invert(img.convert("L"))
    caja = gris.point(lambda p: 255 if p > 18 else 0).getbbox()
    return img.crop(caja) if caja else img


def procesar_logo(original: Image.Image):
    w, h = original.size
    tiene_alfa = original.mode in ("RGBA", "LA") or "transparency" in original.info
    plano = a_blanco(original)
    plano = recortar_bordes_blancos(plano)
    # Logo muy claro (ej. blanco sobre transparente): sobre blanco no se vería.
    lum = sum(ImageOps.grayscale(plano).tobytes()) / max(1, plano.size[0] * plano.size[1])
    aviso = "logo muy claro: revisar" if lum > 240 else None
    lienzo, margen = 1024, round(1024 * 0.10)
    interior = lienzo - 2 * margen
    plano.thumbnail((interior, interior), Image.LANCZOS)
    if max(plano.size) < interior:  # logos pequeños: escalar hasta el área interior
        f = interior / max(plano.size)
        plano = plano.resize((max(1, round(plano.size[0] * f)), max(1, round(plano.size[1] * f))), Image.LANCZOS)
    final = Image.new("RGB", (lienzo, lienzo), (255, 255, 255))
    final.paste(plano, ((lienzo - plano.size[0]) // 2, (lienzo - plano.size[1]) // 2))
    for q in (88, 82, 76, 70, 64, 58):
        buf = io.BytesIO()
        final.save(buf, "WEBP", quality=q, method=5)
        if buf.tell() <= 1024 * 1024:
            return buf.getvalue(), {"original": f"{w}x{h}", "transparente": tiene_alfa, "aviso": aviso}
    raise RuntimeError("logo demasiado pesado")


def procesar_portada(original: Image.Image, voff: float = 0.22):
    img = ImageOps.exif_transpose(original).convert("RGB")
    tw, th = 1600, 900
    w, h = img.size
    escala = max(tw / w, th / h)
    nw, nh = round(w * escala), round(h * escala)
    img = img.resize((nw, nh), Image.LANCZOS)
    x = (nw - tw) // 2
    # Fotos de modelo: la cara suele estar arriba; cortamos más de abajo que de arriba.
    y = round((nh - th) * max(0.0, min(1.0, voff)))
    img = img.crop((x, y, x + tw, y + th))
    for q in (84, 78, 72, 66, 60):
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=q, method=5)
        if buf.tell() <= 2 * 1024 * 1024:
            return buf.getvalue()
    raise RuntimeError("portada demasiado pesada")


# ---------------- subir y guardar ----------------

def subir(path: str, data: bytes, tipo: str) -> str:
    r = requests.post(f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}", data=data,
                      headers=db_headers({"Content-Type": tipo, "x-upsert": "true", "cache-control": "3600"}), timeout=60)
    if r.status_code >= 300:
        raise RuntimeError(f"storage {path} -> {r.status_code} {r.text[:200]}")
    return f"{SUPABASE_URL}/storage/v1/object/public/{BUCKET}/{path}"


def sync_imagenes(id_comercio: int, tipo: str, path: str):
    otro = "portada" if tipo == "logo" else "logo"
    hay = rest("GET", f"imagenesComercios?select=id&idComercio=eq.{id_comercio}&{tipo}=eq.true&limit=1")
    if hay:
        rest("PATCH", f"imagenesComercios?id=eq.{hay[0]['id']}", json={"imagen": path})
    else:
        rest("POST", "imagenesComercios", json={"idComercio": id_comercio, "imagen": path, tipo: True, otro: False})


def diagnostico(ids):
    """Solo lectura: qué carga el perfil de estos comercios (fotos y productos)."""
    for idc in ids:
        c = rest("GET", f"Comercios?select=id,nombre,logo,portada,plan_nivel,permite_perfil&id=eq.{idc}")
        print(f"\n== {idc} {c[0]['nombre'] if c else '?'}", json.dumps(c, ensure_ascii=False)[:400])
        imgs = rest("GET", f"imagenesComercios?select=id,imagen,logo,portada&idComercio=eq.{idc}")
        print("   imagenesComercios:", len(imgs), [i["imagen"][-60:] for i in imgs][:10])
        menus = rest("GET", f"menus?select=id,titulo&idComercio=eq.{idc}")
        print("   menus:", len(menus), [m["titulo"] for m in menus][:20])
        if menus:
            ids_m = ",".join(str(m["id"]) for m in menus)
            prods = rest("GET", f"productos?select=id,nombre,imagen,imagenes,activo&idMenu=in.({ids_m})&limit=400")
            print("   productos:", len(prods), "activos:", sum(1 for p in prods if p.get("activo") is not False))
            for p in prods[:4]:
                ims = p.get("imagenes") or []
                print("     -", p.get("nombre"), "| imagenes:", len(ims), "|", str(ims[0] if ims else "")[:130])
            tam = {}
            for p in prods[:6]:
                ims = p.get("imagenes") or []
                u = ims[0] if ims else None
                u = u.get("src") if isinstance(u, dict) else u
                if u:
                    try:
                        r = requests.get(u, headers=UA, timeout=30)
                        im = Image.open(io.BytesIO(r.content))
                        tam[u[-50:]] = f"{im.size[0]}x{im.size[1]} {len(r.content)//1024}KB"
                    except Exception as e:  # noqa: BLE001
                        tam[u[-50:]] = f"error {e}"[:80]
            print("   tamaños:", json.dumps(tam, ensure_ascii=False))


def main():
    if not SUPABASE_URL or not SERVICE:
        sys.exit("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY")
    if MODO == "diagnostico":
        diagnostico([int(x) for x in (os.environ.get("IDS") or "").split(",") if x.strip()])
        return
    OUT.mkdir(exist_ok=True)
    datos = json.loads((AQUI / "boutiques.json").read_text(encoding="utf-8"))
    reporte = []
    for b in datos:
        nombre = b["nombre"]
        if SOLO and not any(x in nombre.lower() for x in SOLO):
            continue
        print(f"\n== {nombre}")
        r = {"nombre": nombre}
        reporte.append(r)
        filas = buscar_comercio(b["buscar"])
        r["coincidencias"] = [{k: f.get(k) for k in ("id", "nombre", "municipio", "estado_listing", "activo")} for f in filas]
        if len(filas) != 1:
            r["error"] = f"esperaba 1 registro y encontré {len(filas)}; no toco nada"
            print("   ", r["error"])
            continue
        fila = filas[0]
        idc = fila["id"]
        r["id"] = idc
        r["horarios_dias"] = contar_horarios(idc)
        r["antes"] = {k: fila.get(k) for k in ("telefono", "direccion", "webpage", "instagram", "facebook", "logo", "portada", "plan_nivel")}

        web = b["web"].rstrip("/")
        try:
            html = html_de(web + "/")
        except Exception as e:  # noqa: BLE001
            r["error"] = f"no abrió la web: {e}"
            continue

        logo_url = b.get("logo") or buscar_logo(html, web + "/")
        r["logo_fuente"] = logo_url
        logo_img = bajar(con_ancho(logo_url, 1200)) if logo_url else None
        if logo_img is not None:
            logo_bytes, info = procesar_logo(logo_img)
            r["logo_info"] = info
            (OUT / f"{idc}-logo.webp").write_bytes(logo_bytes)
        else:
            r["logo_info"] = {"aviso": "sin logo"}
            logo_bytes = None

        cand = []
        if b.get("portada"):
            img = bajar(con_ancho(b["portada"], 1800))
            if img is not None:
                cand.append((b["portada"], img))
        cand += fotos_portada(html, web + "/", web)
        r["portadas"] = []
        portadas_bytes = []
        for i, (u, img) in enumerate(cand[:6]):
            data = procesar_portada(img)
            (OUT / f"{idc}-portada-{i}.webp").write_bytes(data)
            portadas_bytes.append((u, img, data))
            r["portadas"].append({"i": i, "fuente": u, "tamano_original": f"{img.size[0]}x{img.size[1]}"})

        cambios = {k: v for k, v in {
            "descripcion": b.get("descripcion"),
            # La web tal como la usa la tienda (sin inventar "www.": algunas no funcionan con www).
            "webpage": web.replace("https://", ""),
            "instagram": b.get("instagram"),
            "facebook": b.get("facebook"),
            "tiktok": b.get("tiktok"),
            "tiendaOnline": True,
            "tiendaFisica": True,
        }.items() if v not in (None, "")}
        r["cambios_texto"] = cambios

        # Diagnóstico: ¿la tienda responde como Shopify en la web guardada?
        for prueba in (f"https://{cambios['webpage']}", "https://www." + cambios["webpage"].removeprefix("www.")):
            try:
                pr = requests.get(prueba.rstrip("/") + "/products.json?limit=1", headers=UA, timeout=30, allow_redirects=True)
                r.setdefault("shopify", {})[prueba] = f"{pr.status_code} -> {pr.url[:60]}"
            except Exception as e:  # noqa: BLE001
                r.setdefault("shopify", {})[prueba] = f"error: {str(e)[:80]}"
        print("   shopify:", r.get("shopify"))

        if MODO == "solo_texto":
            rest("PATCH", f"Comercios?id=eq.{idc}", json=cambios, headers={"Prefer": "return=minimal"})
            r["aplicado"] = sorted(cambios.keys())
            print("    aplicado:", r["aplicado"])
            continue
        if MODO != "aplicar":
            continue
        if nombre not in ELECCION:
            r["aplicado"] = "no: falta escoger portada"
            continue

        stamp = int(time.time() * 1000)
        payload = dict(cambios)
        if logo_bytes:
            orig = io.BytesIO()
            logo_img.convert("RGBA").save(orig, "PNG")
            p_orig = f"branding/comercios/{idc}/logo/original-{stamp}.png"
            p_proc = f"branding/comercios/{idc}/logo/procesado-{stamp}.webp"
            u_orig = subir(p_orig, orig.getvalue(), "image/png")
            u_proc = subir(p_proc, logo_bytes, "image/webp")
            payload.update({"logo": u_proc, "logo_url_original": u_orig, "logo_url_procesado": u_proc,
                            "logo_estado": "aprobado", "logo_aprobado": True,
                            "logo_revision_notas": "Logo tomado de la web oficial de la tienda y optimizado por Findixi."})
            sync_imagenes(idc, "logo", p_proc)
        # ELECCION: "5" (portada #5) o "0:0.02" (portada #0, recorte más arriba).
        partes = str(ELECCION[nombre]).split(":")
        idx = int(partes[0])
        if 0 <= idx < len(portadas_bytes):
            u, img, data = portadas_bytes[idx]
            if len(partes) > 1:
                data = procesar_portada(img, float(partes[1]))
                (OUT / f"{idc}-portada-{idx}-final.webp").write_bytes(data)
            orig = io.BytesIO()
            ImageOps.exif_transpose(img).convert("RGB").save(orig, "JPEG", quality=90)
            p_orig = f"branding/comercios/{idc}/portada/original-{stamp}.jpg"
            p_proc = f"branding/comercios/{idc}/portada/procesado-{stamp}.webp"
            u_orig = subir(p_orig, orig.getvalue(), "image/jpeg")
            u_proc = subir(p_proc, data, "image/webp")
            payload.update({"portada": u_proc, "portada_url_original": u_orig, "portada_url_procesado": u_proc,
                            "portada_estado": "aprobado", "portada_aprobada": True})
            sync_imagenes(idc, "portada", p_proc)
        rest("PATCH", f"Comercios?id=eq.{idc}", json=payload, headers={"Prefer": "return=minimal"})
        r["aplicado"] = sorted(payload.keys())
        print("    aplicado:", r["aplicado"])

    (OUT / "reporte.json").write_text(json.dumps(reporte, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(reporte, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
