#!/usr/bin/env python3
"""Une la categoría Bares (3) dentro de Jangueo (11).
MODO=preview -> solo lee y reporta.
MODO=aplicar -> a cada comercio de Bares le pone Jangueo, pasa las subcategorías de Bares a Jangueo
                (sin repetir nombres), quita el enlace a Bares (con respaldo en out/) y desactiva
                la categoría Bares. También añade Jangueo a los restaurantes con barra de IDS_BARRA.
"""
from __future__ import annotations
import json, os, re, unicodedata
from pathlib import Path
import requests

AQUI = Path(__file__).resolve().parent
OUT = AQUI / "out"; OUT.mkdir(exist_ok=True)
URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
MODO = (os.environ.get("MODO") or "preview").strip().lower()
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}"}
BARES, JANGUEO = 3, 11
IDS_BARRA = json.loads((AQUI / "data" / "barra_ponce.json").read_text())  # restaurantes con barra (piloto Ponce)


def rest(method, path, **kw):
    extra = kw.pop("headers", {})
    r = requests.request(method, f"{URL}/rest/v1/{path}", headers={**H, **extra}, timeout=60, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"{method} {path} -> {r.status_code} {r.text[:400]}")
    return r.json() if r.text else None


def todo(path, paso=1000):
    filas, i = [], 0
    while True:
        lote = rest("GET", path, headers={"Range": f"{i}-{i + paso - 1}"})
        filas += lote
        if len(lote) < paso:
            return filas
        i += paso


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def main():
    cats = rest("GET", "Categorias?select=*&id=in.(3,11)")
    enlaces = todo(f"ComercioCategorias?select=*&idCategoria=in.({BARES},{JANGUEO})")
    en_bares = {e["idComercio"] for e in enlaces if e["idCategoria"] == BARES}
    en_jang = {e["idComercio"] for e in enlaces if e["idCategoria"] == JANGUEO}
    subs = rest("GET", f"subCategoria?select=*&idCategoria=in.({BARES},{JANGUEO})")
    sub_b = [s for s in subs if s["idCategoria"] == BARES]
    sub_j = {norm(s["nombre"]): s for s in subs if s["idCategoria"] == JANGUEO}
    cs = todo(f"ComercioSubcategorias?select=*&idSubcategoria=in.({','.join(str(s['id']) for s in sub_b) or '0'})")
    barra = rest("GET", f"Comercios?select=id,nombre,categoria&id=in.({','.join(map(str, IDS_BARRA)) or '0'})") if IDS_BARRA else []
    rep = {
        "modo": MODO, "categorias": cats,
        "comercios_en_bares": len(en_bares), "comercios_en_jangueo": len(en_jang),
        "en_las_dos": len(en_bares & en_jang),
        "subcategorias_bares": [s["nombre"] for s in sub_b],
        "subcategorias_jangueo": [s["nombre"] for s in sub_j.values()],
        "enlaces_subcategoria_bares": len(cs),
        "restaurantes_con_barra": [b["nombre"] for b in barra],
    }
    if MODO == "aplicar":
        respaldo = {"enlaces_bares": [e for e in enlaces if e["idCategoria"] == BARES], "subcategorias_bares": sub_b,
                    "comercio_subcategorias": cs}
        (OUT / "respaldo_bares.json").write_text(json.dumps(respaldo, ensure_ascii=False, indent=1))
        # 1) Jangueo a todos los de Bares + restaurantes con barra
        poner = sorted((en_bares | set(IDS_BARRA)) - en_jang)
        for i in range(0, len(poner), 200):
            rest("POST", "ComercioCategorias", json=[{"idComercio": c, "idCategoria": JANGUEO} for c in poner[i:i + 200]])
        # 2) Subcategorías de Bares -> Jangueo (si ya hay una igual en Jangueo, se reapuntan los enlaces)
        movidas, fusionadas = [], []
        for s in sub_b:
            igual = sub_j.get(norm(s["nombre"]))
            if igual:
                tienen = {x["idComercio"] for x in cs if x["idSubcategoria"] == igual["id"]}
                for x in [x for x in cs if x["idSubcategoria"] == s["id"]]:
                    if x["idComercio"] not in tienen:
                        rest("POST", "ComercioSubcategorias", json={"idComercio": x["idComercio"], "idSubcategoria": igual["id"]})
                rest("PATCH", f"subCategoria?id=eq.{s['id']}", json={"activo": False})
                fusionadas.append(s["nombre"])
            else:
                rest("PATCH", f"subCategoria?id=eq.{s['id']}", json={"idCategoria": JANGUEO})
                movidas.append(s["nombre"])
        # 3) Quitar enlace a Bares (hay respaldo) y texto viejo
        rest("DELETE", f"ComercioCategorias?idCategoria=eq.{BARES}")
        rest("PATCH", "Comercios?categoria=eq.Bares", json={"categoria": "Jangueo"}, headers={"Prefer": "return=minimal"})
        # 4) Desactivar Bares si la tabla tiene esa columna
        if cats and any("activa" in c for c in cats):
            rest("PATCH", f"Categorias?id=eq.{BARES}", json={"activa": False})
        rep.update(jangueo_anadido=len(poner), subcategorias_movidas=movidas, subcategorias_fusionadas=fusionadas)
    (OUT / "unir_bares.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
    print(json.dumps(rep, ensure_ascii=False, indent=1)[:4000])


if __name__ == "__main__":
    main()
