#!/usr/bin/env python3
"""Pa' Divertirse en toda la isla: parques acuáticos, paintball, go-karts, boleras, trampolines, escape rooms,
mini golf, arcades, cines y aventura, desde Overture. Mismas reglas de siempre (confianza, sin repetidos,
borradores 'por reclamar'). MODO=preview cuenta; MODO=aplicar guarda."""
import csv, json, os, re, sys
from collections import Counter, defaultdict
from pathlib import Path
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import piloto_ponce as P  # noqa: E402

MODO = (os.environ.get("MODO") or "preview").strip().lower()
CONF_MIN = float(os.environ.get("CONF_MIN", "0.7"))
H = {"apikey": P.KEY, "Authorization": f"Bearer {P.KEY}", "Content-Type": "application/json"}

# (patrón en categoría de Overture o nombre, tipo en Findixi)
TIPOS = [
    (r"water_park|parque acuatico|waterpark|splash", "Parques acuáticos"),
    (r"paintball|airsoft|laser_tag|laser tag", "Paintball"),
    (r"go_kart|\bgo.?karts?\b|karting", "Go-karts"),
    (r"bowling|bolera|boliche", "Boleras"),
    (r"trampoline|trampolin", "Trampolines"),
    (r"escape_room|escape room", "Escape rooms"),
    (r"mini_golf|miniature_golf|mini golf|putt", "Mini golf"),
    (r"arcade|game_room|gaming_lounge|video_game|family_entertainment|amusement_park|theme_park|fun_center|funland", "Arcades"),
    (r"movie_theater|\bcinemas?\b|\bcine\b|theatre_movie", "Cines"),
    (r"zip_line|zipline|canopy|kayak|snorkel|scuba|dive_shop|diving|surf_school|surfing|paddle|boat_tour|boat_rental|jet_ski|"
     r"horseback|horse_riding|atv|four_wheel|adventure|climbing_gym|rock_climbing|rappel|tour_operator|eco_tour|bike_rental|"
     r"skate_park|skating_rink|roller", "Aventura"),
    (r"playground|indoor_play|kids_play|play_area|children_s_amusement|kids_club", "Para niños"),
]
NO_ES = r"tiro|poligono|shooting|car wash|tire|battery|service center|autokart|parts|wireless|electronic|oficina|\bdr\b|\bdra\b|school|escuela|academ|church|iglesia|clinic|hotel|motel|resort|restaurant|bar\b|repair|store|tienda|supply|rental car|car rental|real estate"


def rest(method, path, **kw):
    extra = kw.pop("headers", {})
    r = requests.request(method, f"{P.SUPABASE_URL}/rest/v1/{path}", headers={**H, **extra}, timeout=120, **kw)
    if r.status_code >= 400: raise RuntimeError(f"{method} {path[:50]} -> {r.status_code} {r.text[:300]}")
    return r.json() if r.text else None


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

    cat = next(c for c in P.todo("Categorias?select=id,nombre,slug") if c.get("slug") == "pa-divertirse")
    subs = {s["nombre"]: s["id"] for s in P.todo(f"subCategoria?select=id,nombre&idCategoria=eq.{cat['id']}")}
    munis = [m for m in P.todo("Municipios?select=id,nombre,latitud,longitud,idArea") if m.get("latitud")]
    areas = {a["idArea"]: a["nombre"] for a in P.todo("Area?select=idArea,nombre")}
    por_nombre = {P.norm(m["nombre"]): m for m in munis}
    coms = P.todo("Comercios?select=id,nombre,latitud,longitud,telefono")
    lugares = P.todo("LugaresTuristicos?select=id,nombre,latitud,longitud")
    tels = {re.sub(r"\D", "", c.get("telefono") or "")[-10:] for c in coms if c.get("telefono")}
    existentes = [c for c in coms + lugares if c.get("latitud") and c.get("longitud")]

    from difflib import SequenceMatcher
    pueblos_re = re.compile(r"\b(" + "|".join(re.escape(P.norm(m["nombre"])) for m in munis if P.norm(m["nombre"])) + r")\b")
    def comp(n): return re.sub(r"\s+", " ", pueblos_re.sub(" ", P.nucleo(n))).strip()
    def parecidos(a, b):
        ca, cb = comp(a), comp(b)
        return SequenceMatcher(None, ca, cb).ratio() if len(ca) >= 3 and len(cb) >= 3 else 0

    def municipio_de(r):
        a = P.j(r.get("addresses")) or []
        loc = P.norm((a[0].get("locality") or "") if a else "")
        return por_nombre.get(loc) or min(munis, key=lambda m: P.metros(r["lat"], r["lon"], m["latitud"], m["longitud"]))

    cand, descartes = [], Counter()
    for r in rows:
        if not r.get("nombre"): continue
        jer = (P.j(r.get("taxonomy")) or {}).get("hierarchy") or []
        texto = f"{r.get('basic_category') or ''} {' '.join(map(str, jer))} {P.norm(r['nombre'])}"
        tipo = next((t for patron, t in TIPOS if re.search(patron, texto)), None)
        if not tipo: continue
        nn = P.norm(r["nombre"])
        if tipo == "Cines" and not re.search(r"cine|imax|theat|teatro", nn): descartes["no es pa' divertirse"] += 1; continue
        if "casacadas" in nn: descartes["repetido"] += 1; continue  # Las Cascadas sale dos veces en Overture
        if re.search(r"\b(playa|beach|plaza|pelota|estadio|cancha|embarcadero|pasivo|lago|esmeralda|danosa)\b", nn) and \
           not re.search(r"water ?sports|rental|surf school|acuatic|water ?park|trampolin|bowling|cinemas?", nn):
            descartes["no es pa' divertirse"] += 1; continue
        if re.search(r"^parque\b", nn) and not re.search(r"acuatic|water|trampolin|aventura|recreativo de los ninos|diversion", nn):
            descartes["no es pa' divertirse"] += 1; continue
        if re.search(NO_ES, P.norm(r["nombre"])) and tipo not in ("Cines",): descartes["no es pa' divertirse"] += 1; continue
        if re.search(r"health|medicine|clinic|automotive|vehicle|gas_station|electronics|books_music|eatery|restaurant|bar$|store$|shop$|real_estate",
                     str(r.get("basic_category") or "")) and not re.search(r"sporting_goods|recreational_equipment", str(r.get("basic_category") or "")):
            descartes["no es pa' divertirse"] += 1; continue
        fuentes = {s.get("dataset") for s in (P.j(r.get("sources")) or [])}
        if "Foursquare" in fuentes and len(fuentes - {"Overture"}) == 1: descartes["solo Foursquare"] += 1; continue
        if (r.get("confidence") or 0) < CONF_MIN: descartes["confianza baja"] += 1; continue
        r["tel"] = re.sub(r"\D", "", ((P.j(r.get("phones")) or [""])[0]))[-10:]
        if r["tel"] and r["tel"] in tels: descartes["ya en Findixi (teléfono)"] += 1; continue
        if any(P.metros(r["lat"], r["lon"], float(c["latitud"]), float(c["longitud"])) <= 300 and
               (P.parecido(r["nombre"], c["nombre"]) >= 0.72 or P.mismo_negocio(r["nombre"], c["nombre"], 0)) for c in existentes) or \
           any(P.metros(r["lat"], r["lon"], float(c["latitud"]), float(c["longitud"])) <= 3000 and parecidos(r["nombre"], c["nombre"]) >= 0.75 for c in existentes):
            descartes["ya en Findixi"] += 1; continue
        if any(P.mismo_negocio(r["nombre"], v["nombre"], P.metros(r["lat"], r["lon"], v["lat"], v["lon"]), r["tel"], v["tel"]) or
               (parecidos(r["nombre"], v["nombre"]) >= 0.75 and P.metros(r["lat"], r["lon"], v["lat"], v["lon"]) <= 3000) for v in cand):
            descartes["repetido"] += 1; continue
        r.update(tipo=tipo, muni=municipio_de(r))
        cand.append(r)

    resumen = {"modo": MODO, "nuevos": len(cand), "por_tipo": dict(Counter(r["tipo"] for r in cand).most_common()),
               "descartes": dict(descartes), "por_pueblo_top": Counter(r["muni"]["nombre"] for r in cand).most_common(15)}
    with open(P.OUT / "divertirse.csv", "w", newline="") as fh:
        w = csv.writer(fh); w.writerow(["tipo", "nombre", "pueblo", "telefono", "overture", "confianza"])
        for r in sorted(cand, key=lambda x: (x["tipo"], x["muni"]["nombre"])):
            w.writerow([r["tipo"], r["nombre"], r["muni"]["nombre"], r["tel"], r.get("basic_category"), round(r.get("confidence") or 0, 2)])

    if MODO == "aplicar" and cand:
        filas = []
        for r in cand:
            a = P.j(r.get("addresses")) or []; ws = P.j(r.get("websites")) or []; so = P.j(r.get("socials")) or []; t = r["tel"]
            filas.append({"nombre": r["nombre"].strip()[:200], "telefono": f"{t[-10:-7]}-{t[-7:-4]}-{t[-4:]}" if len(t) == 10 else (t or None),
                          "direccion": ((a[0].get("freeform") or "") if a else "").strip(), "idMunicipio": r["muni"]["id"],
                          "municipio": r["muni"]["nombre"], "latitud": round(r["lat"], 7), "longitud": round(r["lon"], 7),
                          "idArea": r["muni"]["idArea"], "area": areas.get(r["muni"]["idArea"]), "categoria": cat["nombre"],
                          "subCategorias": r["tipo"], "facebook": next((s for s in so if "facebook" in s), None),
                          "instagram": next((s for s in so if "instagram" in s), None), "webpage": ws[0] if ws else None, "activo": False})
        hechos = rest("POST", "Comercios", json=filas, headers={"Prefer": "return=representation"})
        ids = [h["id"] for h in hechos]
        rest("POST", "ComercioCategorias", json=[{"idComercio": i, "idCategoria": cat["id"]} for i in ids])
        rest("POST", "ComercioSubcategorias", json=[{"idComercio": i, "idSubcategoria": subs[r["tipo"]]} for i, r in zip(ids, cand) if r["tipo"] in subs])
        resumen.update(creados=len(ids), id_desde=min(ids), id_hasta=max(ids))

    (P.OUT / "divertirse_resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=1))
    print(json.dumps(resumen, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
