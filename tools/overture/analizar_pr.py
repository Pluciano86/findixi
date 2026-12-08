#!/usr/bin/env python3
"""Análisis (solo lectura) de los lugares de Overture Maps en Puerto Rico vs. Findixi.

1) Baja los lugares de Overture dentro de Puerto Rico (archivo pr_places.parquet).
2) Lee los comercios de Findixi (solo lectura).
3) Empareja por cercanía (<=150 m) + nombre parecido.
4) Reporta: cuántos hay, de qué fuente/licencia, confianza, categorías, cuántos ya tiene
   Findixi y cuántos serían nuevos, por categoría y por pueblo, y muestras para revisar.
No escribe nada en la base de datos.
"""
import json, math, os, re, subprocess, sys, unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

import duckdb
import requests

AQUI = Path(__file__).resolve().parent
OUT = AQUI / "out"; OUT.mkdir(exist_ok=True)
SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
BBOX = (-67.95, 17.87, -65.21, 18.53)  # PR + Vieques/Culebra (sin Mona)


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\b(the|el|la|los|las|de|del|y|and|inc|llc|corp|pr|puerto rico)\b", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def parecido(a, b):
    a, b = norm(a), norm(b)
    if not a or not b:
        return 0
    if a in b or b in a:
        return 1
    return SequenceMatcher(None, a, b).ratio()


def metros(la1, lo1, la2, lo2):
    R = 6371000; r = math.radians
    d = math.sin(r(la2 - la1) / 2) ** 2 + math.cos(r(la1)) * math.cos(r(la2)) * math.sin(r(lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(d))


def todo(path):
    out, f = [], 0
    while True:
        r = requests.get(f"{SUPABASE_URL}/rest/v1/{path}", headers={"apikey": KEY, "Authorization": f"Bearer {KEY}", "Range": f"{f}-{f+999}"}, timeout=60)
        r.raise_for_status(); d = r.json(); out += d
        if len(d) < 1000: return out
        f += 1000


def main():
    pq = AQUI / "pr_places.parquet"
    if not pq.exists():
        subprocess.run(["overturemaps", "download", f"--bbox={','.join(map(str, BBOX))}", "-f", "geoparquet", "--type=place", "-o", str(pq)], check=True)
    con = duckdb.connect(); con.execute("INSTALL spatial; LOAD spatial;")
    cols = [r[0] for r in con.execute(f"DESCRIBE SELECT * FROM '{pq}'").fetchall()]
    print("columnas:", cols)
    sel = ["id", "names.primary AS nombre", "ST_Y(geometry) AS lat", "ST_X(geometry) AS lon"]
    for c, exp in [("basic_category", "basic_category"), ("confidence", "confidence"), ("operating_status", "operating_status"),
                   ("taxonomy", "to_json(taxonomy) AS taxonomy"), ("categories", "to_json(categories) AS categories"),
                   ("websites", "to_json(websites) AS websites"), ("socials", "to_json(socials) AS socials"),
                   ("phones", "to_json(phones) AS phones"), ("addresses", "to_json(addresses) AS addresses"),
                   ("sources", "to_json(sources) AS sources")]:
        if c in cols: sel.append(exp)
    rows = con.execute(f"SELECT {', '.join(sel)} FROM '{pq}'").fetchdf().to_dict("records")
    print("lugares Overture en la caja de PR:", len(rows))

    # Solo los que la dirección dice PR (la caja toca un poco de mar/otras islas)
    def region(r):
        try:
            a = json.loads(r["addresses"]) if isinstance(r.get("addresses"), str) else []
            return (a[0].get("region") or "", a[0].get("country") or "", a[0].get("locality") or "") if a else ("", "", "")
        except Exception: return ("", "", "")
    for r in rows:
        r["region"], r["pais"], r["pueblo_ov"] = region(r)
        try:
            s = json.loads(r["sources"]) if isinstance(r.get("sources"), str) else []
            r["fuentes"] = sorted({x.get("dataset") for x in s if x.get("dataset")})
            r["licencias"] = sorted({x.get("license") for x in s if x.get("license")})
        except Exception: r["fuentes"], r["licencias"] = [], []
    rows = [r for r in rows if r["pais"] in ("PR", "US", "") ]

    # Findixi
    munis = {m["id"]: m for m in todo("Municipios?select=id,nombre,latitud,longitud")}
    coms = todo("Comercios?select=id,nombre,latitud,longitud,idMunicipio,activo,estado_listing,google_place_id")
    cats = defaultdict(set)
    for cc in todo("ComercioCategorias?select=idComercio,idCategoria"): cats[cc["idComercio"]].add(cc["idCategoria"])
    catnom = {c["id"]: c["nombre"] for c in todo("Categorias?select=id,nombre")}
    lugares = todo("LugaresTuristicos?select=id,nombre,latitud,longitud")
    playas = todo("playas?select=id,nombre,latitud,longitud")
    print("Findixi: comercios", len(coms), "lugares", len(lugares), "playas", len(playas))

    # rejilla para buscar cercanos rápido
    def celda(la, lo): return (round(la * 500), round(lo * 500))  # ~200 m
    grid = defaultdict(list)
    for tipo, lista in (("comercio", coms), ("lugar", lugares), ("playa", playas)):
        for x in lista:
            if x.get("latitud") is None or x.get("longitud") is None: continue
            grid[celda(x["latitud"], x["longitud"])].append((tipo, x))

    def pueblo_cercano(la, lo):
        best = min(munis.values(), key=lambda m: metros(la, lo, m["latitud"] or 0, m["longitud"] or 0) if m.get("latitud") else 9e9)
        return best["nombre"]

    match, nuevos = [], []
    for r in rows:
        la, lo = r["lat"], r["lon"]; c = celda(la, lo); mejor = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for tipo, x in grid.get((c[0] + dx, c[1] + dy), []):
                    d = metros(la, lo, x["latitud"], x["longitud"])
                    if d > 150: continue
                    p = parecido(r["nombre"], x["nombre"])
                    if p >= 0.72 and (mejor is None or p > mejor[0]): mejor = (p, tipo, x, d)
        r["pueblo"] = pueblo_cercano(la, lo)
        if mejor: r["findixi"] = {"tipo": mejor[1], "id": mejor[2]["id"], "nombre": mejor[2]["nombre"], "m": round(mejor[3])}; match.append(r)
        else: nuevos.append(r)

    def cat(r): return r.get("basic_category") or "sin_categoria"
    conf = Counter(("alta" if (r.get("confidence") or 0) >= 0.8 else "media" if (r.get("confidence") or 0) >= 0.5 else "baja") for r in rows)
    rep = {
        "total_overture_pr": len(rows),
        "ya_en_findixi": len(match),
        "nuevos": len(nuevos),
        "nuevos_confianza_alta": sum(1 for r in nuevos if (r.get("confidence") or 0) >= 0.8),
        "confianza": dict(conf),
        "operating_status": dict(Counter(r.get("operating_status") or "?" for r in rows)),
        "fuentes": dict(Counter(f for r in rows for f in r["fuentes"]).most_common()),
        "licencias": dict(Counter(l for r in rows for l in r["licencias"]).most_common()),
        "con_telefono": sum(1 for r in rows if isinstance(r.get("phones"), str) and r["phones"] not in ("null", "[]")),
        "con_web": sum(1 for r in rows if isinstance(r.get("websites"), str) and r["websites"] not in ("null", "[]")),
        "con_redes": sum(1 for r in rows if isinstance(r.get("socials"), str) and r["socials"] not in ("null", "[]")),
        "top_categorias_total": Counter(cat(r) for r in rows).most_common(45),
        "top_categorias_nuevos_conf_alta": Counter(cat(r) for r in nuevos if (r.get("confidence") or 0) >= 0.8).most_common(45),
        "nuevos_por_pueblo_conf_alta": Counter(r["pueblo"] for r in nuevos if (r.get("confidence") or 0) >= 0.8).most_common(78),
        "findixi_comercios_sin_par_en_overture": len(coms) - len({m["findixi"]["id"] for m in match if m["findixi"]["tipo"] == "comercio"}),
    }
    (OUT / "reporte.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
    print(json.dumps(rep, ensure_ascii=False, indent=1))

    # muestras para revisar calidad
    import csv, random
    random.seed(7)
    def j(x):
        return json.loads(x) if isinstance(x, str) and x else None
    def fila(r):
        ph = j(r.get("phones")) or []; ws = j(r.get("websites")) or []
        so = j(r.get("socials")) or []
        return [r["id"], r["nombre"], cat(r), round(r.get("confidence") or 0, 2), r.get("operating_status"), r["pueblo"], r.get("pueblo_ov"),
                ph[0] if ph else "", ws[0] if ws else "", so[0] if so else "", "|".join(r["fuentes"]), r["lat"], r["lon"],
                json.dumps(r.get("findixi"), ensure_ascii=False) if r.get("findixi") else ""]
    hdr = ["id", "nombre", "categoria", "confianza", "estado", "pueblo_cercano", "pueblo_overture", "telefono", "web", "red", "fuentes", "lat", "lon", "findixi"]
    for nombre, lista in (("muestra_nuevos.csv", random.sample(nuevos, min(300, len(nuevos)))),
                          ("muestra_ya_en_findixi.csv", random.sample(match, min(150, len(match)))),
                          ("nuevos_ponce_conf_alta.csv", [r for r in nuevos if r["pueblo"] == "Ponce" and (r.get("confidence") or 0) >= 0.8])):
        with open(OUT / nombre, "w", newline="") as fh:
            w = csv.writer(fh); w.writerow(hdr); [w.writerow(fila(r)) for r in lista]


if __name__ == "__main__":
    main()
