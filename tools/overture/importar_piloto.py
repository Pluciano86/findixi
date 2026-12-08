#!/usr/bin/env python3
"""Importa el piloto de Overture (data/piloto_<pueblo>.json) a Findixi como borradores
"por reclamar": Comercios con activo=false, su categoría y, si aplica, su subcategoría.
Igual que crearComercio.js del admin. No sube fotos, no pone horario, no publica.

MODO=preview -> solo lee: confirma municipio, subcategorías, columnas y repetidos (no escribe).
MODO=aplicar -> inserta los que falten (no repite: mismo nombre a <=150 m ya existe = se salta).
Deja el reporte en tools/overture/out/importar_<pueblo>.json
"""
from __future__ import annotations
import json, math, os, re, sys, unicodedata
from pathlib import Path
import requests

AQUI = Path(__file__).resolve().parent
OUT = AQUI / "out"; OUT.mkdir(exist_ok=True)
URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
MODO = (os.environ.get("MODO") or "preview").strip().lower()
PUEBLO = (os.environ.get("PUEBLO") or "Ponce").strip()
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}"}


def rest(method, path, **kw):
    extra = kw.pop("headers", {})
    r = requests.request(method, f"{URL}/rest/v1/{path}", headers={**H, **extra}, timeout=60, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"{method} {path} -> {r.status_code} {r.text[:400]}")
    return r.json() if r.text else None


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def km(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


def repetidos():
    """Solo lectura: busca parecidos entre lo importado (IDS_DESDE..IDS_HASTA) y todo lo demás del pueblo."""
    from difflib import SequenceMatcher
    muni = rest("GET", f"Municipios?select=id&nombre=eq.{PUEBLO}")[0]
    desde, hasta = int(os.environ.get("IDS_DESDE", 7500)), int(os.environ.get("IDS_HASTA", 8082))
    todos = rest("GET", f"Comercios?select=id,nombre,telefono,latitud,longitud,activo,categoria,subCategorias&idMunicipio=eq.{muni['id']}&limit=5000")
    cc = rest("GET", "ComercioCategorias?select=idComercio,idCategoria&limit=20000")
    cats = {}
    for r in cc: cats.setdefault(r["idComercio"], []).append(r["idCategoria"])
    nuevos = [c for c in todos if desde <= c["id"] <= hasta]
    viejos = [c for c in todos if not (desde <= c["id"] <= hasta)]
    tel = lambda t: re.sub(r"\D", "", str(t or ""))[-7:]
    pares = []
    for a in nuevos:
        for b in viejos + [x for x in nuevos if x["id"] > a["id"]]:
            na, nb = norm(a["nombre"]), norm(b["nombre"])
            sim = SequenceMatcher(None, na, nb).ratio()
            contiene = len(min(na, nb, key=len)) >= 5 and (na in nb or nb in na)
            mismo_tel = tel(a["telefono"]) and tel(a["telefono"]) == tel(b["telefono"])
            d = km(float(a["latitud"]), float(a["longitud"]), float(b["latitud"]), float(b["longitud"])) \
                if a.get("latitud") and b.get("latitud") else 99
            if mismo_tel or ((sim >= 0.8 or contiene) and d <= 2.0):
                pares.append({"nuevo": [a["id"], a["nombre"], cats.get(a["id"])], "otro": [b["id"], b["nombre"], cats.get(b["id"]), b["activo"]],
                              "sim": round(sim, 2), "km": round(d, 2), "mismo_tel": bool(mismo_tel)})
    multi = [{"id": c["id"], "nombre": c["nombre"], "cats": cats.get(c["id"])} for c in viejos if len(cats.get(c["id"], [])) > 1]
    rep = {"pares": pares, "viejos_con_varias_categorias": multi}
    (OUT / f"repetidos_{norm(PUEBLO).replace(' ', '_')}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
    print(len(pares), "pares;", len(multi), "con varias categorías")


def main():
    if MODO == "repetidos":
        return repetidos()
    archivo = AQUI / "data" / f"piloto_{norm(PUEBLO).replace(' ', '_')}.json"
    lista = json.loads(archivo.read_text())
    rep = {"modo": MODO, "pueblo": PUEBLO, "total_lista": len(lista)}

    muni = rest("GET", f"Municipios?select=*&nombre=eq.{PUEBLO}")
    if not muni:
        sys.exit(f"No encontré el municipio {PUEBLO}")
    muni = muni[0]
    area = rest("GET", f"Area?select=nombre&idArea=eq.{muni['idArea']}")[0]["nombre"]
    rep["municipio"] = {"id": muni.get("id"), "idArea": muni["idArea"], "area": area}

    cats = {c["id"]: c["nombre"] for c in rest("GET", "Categorias?select=id,nombre")} if True else {}
    # Subcategorías que pide la lista (p. ej. "Fast Food" en Restaurantes)
    pedidas = {(o["id_categoria"], o["subcategoria"]) for o in lista if o.get("subcategoria")}
    subs = {}
    for idc, nombre in pedidas:
        hay = rest("GET", f"subCategoria?select=id,nombre,idCategoria,activo&idCategoria=eq.{idc}")
        m = [s for s in hay if norm(s["nombre"]) == norm(nombre)]
        rep.setdefault("subcategorias_existentes", {})[str(idc)] = [s["nombre"] for s in hay]
        if m:
            subs[(idc, nombre)] = m[0]["id"]
        elif MODO == "aplicar":
            nueva = rest("POST", "subCategoria", json={"nombre": nombre, "idCategoria": idc, "activo": True},
                         headers={"Prefer": "return=representation"})[0]
            subs[(idc, nombre)] = nueva["id"]
            rep.setdefault("subcategorias_creadas", []).append(nombre)
        else:
            rep.setdefault("subcategorias_a_crear", []).append(f"{nombre} (cat {idc})")

    # Lo que ya hay en el pueblo, para no repetir
    ya = rest("GET", f"Comercios?select=id,nombre,latitud,longitud&idMunicipio=eq.{muni['id']}&limit=5000")
    muestra = rest("GET", f"Comercios?select=*&idMunicipio=eq.{muni['id']}&activo=eq.false&limit=1")
    rep["columnas_ejemplo_borrador"] = sorted(muestra[0].keys()) if muestra else []
    rep["comercios_en_pueblo_antes"] = len(ya)

    def repetido(o):
        n = norm(o["nombre"])
        for c in ya:
            if norm(c["nombre"]) == n and c.get("latitud") and c.get("longitud") \
                    and km(o["lat"], o["lon"], float(c["latitud"]), float(c["longitud"])) <= 0.15:
                return True
        return False

    creados, saltados, errores = [], [], []
    for o in lista:
        if repetido(o):
            saltados.append(o["nombre"]); continue
        if MODO != "aplicar":
            continue
        fila = {
            "nombre": o["nombre"], "telefono": o.get("telefono"), "direccion": o.get("direccion") or "",
            "idMunicipio": muni["id"], "municipio": muni["nombre"], "latitud": o["lat"], "longitud": o["lon"],
            "idArea": muni["idArea"], "area": area, "categoria": cats.get(o["id_categoria"], o["categoria"]),
            "subCategorias": o.get("subcategoria"), "activo": False,
        }
        if o.get("facebook"): fila["facebook"] = o["facebook"]
        if o.get("web"): fila["webpage"] = o["web"]
        try:
            nuevo = rest("POST", "Comercios", json=fila, headers={"Prefer": "return=representation"})[0]
            idc = nuevo["id"]
            try:
                rest("POST", "ComercioCategorias", json={"idComercio": idc, "idCategoria": o["id_categoria"]})
                if o.get("subcategoria"):
                    rest("POST", "ComercioSubcategorias",
                         json={"idComercio": idc, "idSubcategoria": subs[(o["id_categoria"], o["subcategoria"])]})
            except Exception:
                rest("DELETE", f"Comercios?id=eq.{idc}")  # sin categoría no sirve: se revierte
                raise
            creados.append({"id": idc, "nombre": o["nombre"]})
            ya.append({"nombre": o["nombre"], "latitud": o["lat"], "longitud": o["lon"]})
        except Exception as e:
            errores.append({"nombre": o["nombre"], "error": str(e)[:300]})
            if len(errores) >= 5 and not creados:
                break  # algo está mal de raíz: parar

    rep.update(a_crear=len(lista) - len(saltados), saltados_repetidos=saltados,
               creados=len(creados), ids=[c["id"] for c in creados], errores=errores)
    (OUT / f"importar_{norm(PUEBLO).replace(' ', '_')}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
    print(json.dumps({k: v for k, v in rep.items() if k != "ids"}, ensure_ascii=False, indent=1)[:4000])


if __name__ == "__main__":
    main()
