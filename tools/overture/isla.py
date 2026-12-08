#!/usr/bin/env python3
"""Toda la isla: negocios de Overture que Findixi no tiene, con las mismas reglas del piloto de Ponce,
y (MODO=aplicar) se guardan como borradores "por reclamar" (activo=false), igual que crearComercio.js.

Reglas (las mismas que Peter aprobó en Ponce):
  - confianza >= 0.8, sin lo que viene solo de Foursquare, en las categorías actuales de Findixi
  - fuera: clubes de nutrición, doctores, licorerías (además de las exclusiones del piloto)
  - Bares ya no existe: los bares van a Jangueo (con su tipo: Bar, Pub, Sports Bar, Lounge, Discoteca)
  - comida rápida (cadenas como Subway, McDonald's... y lo que Overture marca fast food): subcategoría "Fast Food"
  - restaurantes con barra (Bar & Grill, Sports Bar, Lounge...): también en Jangueo
  - sin repetidos: ni contra lo que ya hay en Findixi ni dentro de Overture (mismo teléfono, mismo nombre cerca,
    "Panadería X" = "X Bakery", "Punto 11" = "Punto Once")
MODO=preview -> solo cuenta y deja out/isla_resumen.json y out/isla_muestra.csv
MODO=aplicar -> inserta (en tandas) y deja out/isla_resultado.json
SALTAR=Ponce (por defecto): pueblos que ya se hicieron.
"""
import csv, json, os, re, sys
from collections import Counter, defaultdict
from pathlib import Path
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import piloto_ponce as P  # noqa: E402

MODO = (os.environ.get("MODO") or "preview").strip().lower()
SALTAR = {P.norm(x) for x in (os.environ.get("SALTAR") or "Ponce").split(",") if x.strip()}
H = {"apikey": P.KEY, "Authorization": f"Bearer {P.KEY}", "Content-Type": "application/json"}

EXCLUIR_MAS = r"repair|reparacion|\bsupply\b|supplies|distribuidor|wholesale|mayorista|healing|colmado|supermercado|\bnutri|club de nutricion|herbalife|\bdr\b|\bdra\b|doctor|liquor|licorer|farmacia|pharmacy|funeral|seguros|insurance"
FAST_FOOD = re.compile(r"burger king|chick-fil-a|domino|kfc|little caesars|marco's pizza|mcdonald|papa john|pizza hut|pollo tropical|popeyes|"
                       r"panda express|subway|taco bell|taco maker|wendy's|firehouse subs|hot potato|mes[oó]n s[aá]ndwich|church's|checkers|"
                       r"jersey mike|five guys|sbarro|arby's|dairy queen|krystal|smoothie king|el mes[oó]n", re.I)
BARRA = re.compile(r"\bbar\b|lounge|cocktail|\bpub\b|sport", re.I)
NO_BARRA = re.compile(r"juice bar|soup bar|sushi bar|salad bar|snack bar|nail bar|brow bar|lash bar|smoothie bar|acai bar|coffee bar|candy bar", re.I)


def rest(method, path, **kw):
    extra = kw.pop("headers", {})
    r = requests.request(method, f"{P.SUPABASE_URL}/rest/v1/{path}", headers={**H, **extra}, timeout=120, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"{method} {path[:60]} -> {r.status_code} {r.text[:300]}")
    return r.json() if r.text else None


def tipo_jangueo(r):
    """Subcategoría de Jangueo según lo que dice Overture o el nombre."""
    t = f"{r.get('basic_category') or ''} {P.norm(r['nombre'])}"
    if re.search(r"night_club|nightclub|dance_club|discoteca|disco\b", t): return "Discoteca"
    if re.search(r"sports_bar|sport", t): return "Sports Bar"
    if re.search(r"lounge|hookah", t): return "Lounge"
    if re.search(r"\bpub\b|tavern|beer|brew|cervecer", t): return "Pub"
    if re.search(r"cocktail|cocteler", t): return "Coctelería"
    return "Bar"


def main():
    pq = P.AQUI / "pr_places.parquet"
    if not pq.exists():
        import subprocess
        subprocess.run(["overturemaps", "download", "--bbox=-67.95,17.87,-65.21,18.53", "-f", "geoparquet", "--type=place", "-o", str(pq)], check=True)
    import duckdb
    con = duckdb.connect(); con.execute("INSTALL spatial; LOAD spatial;")
    rows = con.execute(f"""SELECT id, names.primary AS nombre, ST_Y(geometry) AS lat, ST_X(geometry) AS lon, basic_category, confidence,
        to_json(taxonomy) AS taxonomy, to_json(websites) AS websites, to_json(socials) AS socials, to_json(phones) AS phones,
        to_json(addresses) AS addresses, to_json(sources) AS sources, to_json(brand) AS brand FROM '{pq}'""").fetchdf().to_dict("records")

    munis = [m for m in P.todo("Municipios?select=id,nombre,latitud,longitud,idArea") if m.get("latitud")]
    areas = {a["idArea"]: a["nombre"] for a in P.todo("Area?select=idArea,nombre")}
    por_nombre = {P.norm(m["nombre"]): m for m in munis}
    coms = P.todo("Comercios?select=id,nombre,latitud,longitud,telefono")
    tels_findixi = {re.sub(r"\D", "", c.get("telefono") or "")[-10:] for c in coms if c.get("telefono")}
    lugares = P.todo("LugaresTuristicos?select=id,nombre,latitud,longitud")
    subs = P.todo("subCategoria?select=id,nombre,idCategoria")
    sub_id = {(s["idCategoria"], P.norm(s["nombre"])): s["id"] for s in subs}

    # Rejilla para buscar vecinos rápido (unos 2 km por celda)
    def celda(lat, lon): return (int(lat / 0.018), int(lon / 0.019))
    rejilla = defaultdict(list)
    for c in coms + lugares:
        if c.get("latitud") and c.get("longitud"):
            c["_lat"], c["_lon"] = float(c["latitud"]), float(c["longitud"])
            rejilla[celda(c["_lat"], c["_lon"])].append(c)

    def cerca_de(lat, lon, radio):
        ci, cj = celda(lat, lon)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for c in rejilla.get((ci + di, cj + dj), []):
                    d = P.metros(lat, lon, c["_lat"], c["_lon"])
                    if d <= radio: yield c, d

    def municipio_de(r):
        a = P.j(r.get("addresses")) or []
        loc = P.norm((a[0].get("locality") or "") if a else "")
        if loc in por_nombre: return por_nombre[loc]
        return min(munis, key=lambda m: P.metros(r["lat"], r["lon"], m["latitud"], m["longitud"]))

    def es_cadena(r):
        b = P.j(r.get("brand"))
        return bool(b and (b.get("names") or {}).get("primary"))

    descartes, cand = Counter(), []
    for r in rows:
        if not r.get("nombre"): continue
        fuentes = {s.get("dataset") for s in (P.j(r.get("sources")) or [])}
        if "Foursquare" in fuentes and len(fuentes - {"Overture"}) == 1: descartes["solo Foursquare"] += 1; continue
        if (r.get("confidence") or 0) < P.CONF_MIN: descartes["confianza baja"] += 1; continue
        cid = P.categoria_findixi(r)
        if not cid: continue
        if re.search(EXCLUIR_MAS, P.norm(r["nombre"])) or re.search(r"supplier|distributor|wholesale|grocery|convenience|repair", str(r.get("basic_category") or "")):
            descartes["no es para Findixi"] += 1; continue
        m = municipio_de(r)
        if P.norm(m["nombre"]) in SALTAR: descartes["pueblo ya hecho"] += 1; continue
        if P.metros(r["lat"], r["lon"], m["latitud"], m["longitud"]) > 30000: descartes["lejos de su pueblo"] += 1; continue
        tel = re.sub(r"\D", "", ((P.j(r.get("phones")) or [""])[0]))[-10:]
        r.update(cat=cid, tel=tel, muni=m, cadena=es_cadena(r))
        cand.append(r)

    nuevos = []
    for r in cand:
        if r["tel"] and r["tel"] in tels_findixi: descartes["ya en Findixi (teléfono)"] += 1; continue
        vecinos = list(cerca_de(r["lat"], r["lon"], 2000))
        if any(d <= 150 and P.parecido(r["nombre"], c["nombre"]) >= 0.72 for c, d in vecinos): descartes["ya en Findixi (nombre y lugar)"] += 1; continue
        if not r["cadena"] and any(P.mismo_negocio(r["nombre"], c["nombre"], d) for c, d in vecinos if "telefono" in c):
            descartes["ya en Findixi (mismo nombre cerca)"] += 1; continue
        nuevos.append(r)

    finales, vistos = [], defaultdict(list)
    for r in sorted(nuevos, key=lambda x: -(x.get("confidence") or 0)):
        ci, cj = celda(r["lat"], r["lon"])
        cerca = [v for di in (-1, 0, 1) for dj in (-1, 0, 1) for v in vistos.get((ci + di, cj + dj), [])]
        rep = False
        for v in cerca:
            d = P.metros(r["lat"], r["lon"], v["lat"], v["lon"])
            if (r["tel"] and r["tel"] == v["tel"] and P.parecido(r["nombre"], v["nombre"]) >= 0.7) or \
               (P.parecido(r["nombre"], v["nombre"]) >= 0.9 and d <= 80) or \
               (not r["cadena"] and P.mismo_negocio(r["nombre"], v["nombre"], d, r["tel"], v["tel"])):
                rep = True; break
        if rep: descartes["repetido en Overture"] += 1; continue
        vistos[(ci, cj)].append(r); finales.append(r)

    # Clasificar: Bares -> Jangueo, Fast Food, restaurantes con barra
    for r in finales:
        r["subs"], r["extra_cats"] = [], []
        if r["cat"] == 3:
            r["cat"] = 11
        if r["cat"] == 11:
            s = sub_id.get((11, P.norm(tipo_jangueo(r))))
            if s: r["subs"].append(s)
        if r["cat"] == 1:
            if FAST_FOOD.search(r["nombre"]) or r.get("basic_category") == "fast_food_restaurant":
                s = sub_id.get((1, P.norm("Fast Food")))
                if s: r["subs"].append(s)
            elif BARRA.search(r["nombre"]) and not NO_BARRA.search(r["nombre"]):
                r["extra_cats"].append(11)

    resumen = {
        "modo": MODO, "nuevos": len(finales),
        "por_categoria": {P.CATS.get(k, k): v for k, v in Counter(r["cat"] for r in finales).most_common()},
        "fast_food": sum(1 for r in finales if any(s == sub_id.get((1, "fast food")) for s in r["subs"])),
        "restaurantes_con_barra": sum(1 for r in finales if 11 in r["extra_cats"]),
        "cadenas": sum(1 for r in finales if r["cadena"]),
        "por_pueblo": dict(Counter(r["muni"]["nombre"] for r in finales).most_common()),
        "descartes": dict(descartes),
    }
    with open(P.OUT / "isla_muestra.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["pueblo", "nombre", "categoria", "extra", "telefono", "overture"])
        for r in sorted(finales, key=lambda x: (x["muni"]["nombre"], x["cat"], x["nombre"])):
            w.writerow([r["muni"]["nombre"], r["nombre"], P.CATS.get(r["cat"]), "+Jangueo" if r["extra_cats"] else ("Fast Food" if r["subs"] and r["cat"] == 1 else ""), r["tel"], r.get("basic_category")])

    if MODO == "aplicar":
        creados, errores = [], []
        cat_nombre = {c["id"]: c["nombre"] for c in P.todo("Categorias?select=id,nombre")}
        sub_nombre = {s["id"]: s["nombre"] for s in subs}
        for i in range(0, len(finales), 200):
            tanda = finales[i:i + 200]
            filas = []
            for r in tanda:
                a = P.j(r.get("addresses")) or []; ws = P.j(r.get("websites")) or []; so = P.j(r.get("socials")) or []
                tel = r["tel"]
                filas.append({
                    "nombre": r["nombre"].strip()[:200],
                    "telefono": f"{tel[-10:-7]}-{tel[-7:-4]}-{tel[-4:]}" if len(tel) == 10 else (tel or None),
                    "direccion": ((a[0].get("freeform") or "") if a else "").strip(),
                    "idMunicipio": r["muni"]["id"], "municipio": r["muni"]["nombre"],
                    "latitud": round(r["lat"], 7), "longitud": round(r["lon"], 7),
                    "idArea": r["muni"]["idArea"], "area": areas.get(r["muni"]["idArea"]),
                    "categoria": cat_nombre.get(r["cat"]),
                    "subCategorias": ", ".join(sub_nombre[s] for s in r["subs"]) or None,
                    "facebook": next((s for s in so if "facebook" in s), None),
                    "instagram": next((s for s in so if "instagram" in s), None),
                    "webpage": ws[0] if ws else None,
                    "activo": False,
                })
            try:
                hechos = rest("POST", "Comercios", json=filas, headers={"Prefer": "return=representation"})
                ids = [h["id"] for h in hechos]
                rest("POST", "ComercioCategorias", json=[{"idComercio": cid, "idCategoria": c} for cid, r in zip(ids, tanda) for c in [r["cat"], *r["extra_cats"]]])
                subs_filas = [{"idComercio": cid, "idSubcategoria": s} for cid, r in zip(ids, tanda) for s in r["subs"]]
                if subs_filas: rest("POST", "ComercioSubcategorias", json=subs_filas)
                creados += ids
            except Exception as e:
                errores.append({"tanda": i, "error": str(e)[:400]})
                if len(errores) >= 3 and not creados: break
            print(f"tanda {i}: {len(creados)} creados, {len(errores)} errores", flush=True)
        resumen.update(creados=len(creados), id_desde=min(creados) if creados else None, id_hasta=max(creados) if creados else None, errores=errores)
        (P.OUT / "isla_ids.json").write_text(json.dumps(creados))

    (P.OUT / "isla_resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=1))
    print(json.dumps({k: v for k, v in resumen.items() if k != "por_pueblo"}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
