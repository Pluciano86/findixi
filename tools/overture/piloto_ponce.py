#!/usr/bin/env python3
"""Piloto (solo lectura): lista de negocios de Overture en Ponce que Findixi no tiene,
asignados a las categorías actuales de Findixi. Deja CSV y resumen en out/. No escribe en la base."""
import csv, json, math, os, re, subprocess, unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path
import duckdb, requests

AQUI = Path(__file__).resolve().parent
OUT = AQUI / "out"; OUT.mkdir(exist_ok=True)
SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/"); KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
PUEBLO = os.environ.get("PUEBLO", "Ponce")
CONF_MIN = float(os.environ.get("CONF_MIN", "0.8"))

# basic_category de Overture -> categoría de Findixi (id)
MAPA = [
    # (patrón sobre la categoría de Overture, id Findixi). Se usa la categoría más específica y la básica.
    (r"^barber", 13),
    (r"hair_salon|nail_salon|beauty_salon|personal_or_beauty_service|hair_", 12),
    (r"esthetic|eyelash|eyebrow|waxing|tanning|skin_care", 14),
    (r"^spa$|day_spa|medical_spa|massage|wellness_service", 15),
    (r"^gym$|fitness_center|fitness_studio|yoga|pilates|crossfit|martial_arts|boxing_gym|cycling_studio", 16),
    (r"cannabis|dispensary|marijuana", 6),
    (r"food_truck", 5),
    (r"bakery|pastry", 2),
    (r"coffee_shop|^cafe$|tea_room|tea_house", 4),
    (r"ice_cream|frozen_yogurt|dessert|candy|chocolate|donut|bubble_tea|cupcake|smoothie|juice_bar|shaved_ice|creperie|waffle", 9),
    (r"night_club|nightclub|dance_club|lounge|karaoke|hookah", 11),
    (r"^bar$|^pub$|sports_bar|cocktail_bar|wine_bar|beer_bar|brewery|brewpub|tavern|beer_garden", 3),
    (r"playground|indoor_play|kids_play|trampoline_park", 10),
    (r"restaurant|eatery|diner|pizzeria|burger|steakhouse|seafood|sushi|taco|barbecue|bbq|buffet|bistro|food_court|deli$|sandwich|chicken|wings", 1),
    (r"fashion|apparel|clothing|boutique|shoe_store|jewelry|accessor|lingerie|swimwear|bridal|handbag", 18),
]
# Por nombre (Overture a veces pone "casual_eatery" a panaderías, heladerías, etc.)
POR_NOMBRE = [
    (r"\b(barber|barberia|barbershop|barbers)\b", 13),
    (r"\b(panaderia|bakery|reposteria)\b", 2),
    (r"\b(heladeria|helados|ice cream|piragua|piraguas|frappe|limonada|limonadas|acai|postres|dulceria|crepes?)\b", 9),
    (r"\b(cafe|coffee|cafeteria)\b", 4),
]
# Lo que no va en Findixi aunque la categoría parezca.
EXCLUIR = r"tattoo|tatuaje|optica|optical|clinica|clinic|dermatolog|medical|hospital|policia|police|abogad|legal|iglesia|church|galeria|gallery|cancha|court|shooting|tiro|bolera|bowling|paintball|club de pesca|academy|academia|escuela|school"
CATS = {1: "Restaurantes", 2: "Panaderías", 3: "Bares", 4: "Coffee Shops", 5: "Food Trucks", 6: "Dispensarios", 9: "Antojitos Dulces",
        10: "Playgrounds", 11: "Jangueo", 12: "Salones de Belleza", 13: "Barberias", 14: "Estéticas", 15: "Spas", 16: "Gimnasios", 18: "Ropa y Accesorios"}


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\b(the|el|la|los|las|de|del|y|and|inc|llc|corp|pr|puerto rico|ponce)\b", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


NUMEROS = {"1": "uno", "2": "dos", "3": "tres", "4": "cuatro", "5": "cinco", "6": "seis", "7": "siete", "8": "ocho", "9": "nueve",
           "10": "diez", "11": "once", "12": "doce", "13": "trece", "14": "catorce", "15": "quince", "20": "veinte"}
GENERICAS = r"\b(restaurant|restaurante|rest|bakery|panaderia|reposteria|cafe|cafeteria|coffee|shop|bar|grill|lounge|bistro|mini|market|salon|beauty|studio|barbershop|barberia|boutique|tienda|store|shops|supply|y|and|&)\b"


def nucleo(s):
    """Nombre sin palabras genéricas: 'Panadería Sueño Real' y 'Sueño Real Bakery' quedan iguales."""
    n = norm(s)
    n = " ".join(NUMEROS.get(w, w) for w in n.split())
    return re.sub(r"\s+", " ", re.sub(GENERICAS, " ", n)).strip()


def mismo_negocio(a, b, metros_entre, tel_a="", tel_b=""):
    """Repetido si: mismo núcleo de nombre a <=2 km; o mismo teléfono con núcleos parecidos."""
    na, nb = nucleo(a), nucleo(b)
    if len(na) >= 3 and na == nb and metros_entre <= 2000: return True
    if tel_a and tel_a == tel_b and na and nb and (na in nb or nb in na or SequenceMatcher(None, na, nb).ratio() >= 0.6): return True
    return False


def parecido(a, b):
    a, b = norm(a), norm(b)
    if not a or not b: return 0
    if a in b or b in a: return 1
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


def j(x):
    return json.loads(x) if isinstance(x, str) and x else None


def categoria_findixi(r):
    basica = str(r.get("basic_category") or "")
    jer = (j(r.get("taxonomy")) or {}).get("hierarchy") or []
    especifica = str(jer[-1]) if jer else ""
    nombre = norm(r["nombre"])
    if re.search(EXCLUIR, nombre) or re.search(r"health_care|clinic|legal|police|worship|school|gallery|museum", basica + " " + especifica):
        return None
    if re.search(r"eatery|restaurant|food|cafe|coffee|bakery|beauty|personal|salon|dessert|ice_cream|smoothie", basica + " " + especifica):
        for patron, cid in POR_NOMBRE:
            if re.search(patron, nombre):
                if cid == 13 and not re.search(r"beauty|personal|salon|barber", basica + " " + especifica):
                    continue
                return cid
    for valor in (especifica, basica):
        for patron, cid in MAPA:
            if valor and re.search(patron, valor):
                return cid
    return None


def main():
    pq = AQUI / "pr_places.parquet"
    if not pq.exists():
        subprocess.run(["overturemaps", "download", "--bbox=-67.95,17.87,-65.21,18.53", "-f", "geoparquet", "--type=place", "-o", str(pq)], check=True)
    con = duckdb.connect(); con.execute("INSTALL spatial; LOAD spatial;")
    rows = con.execute(f"""SELECT id, names.primary AS nombre, ST_Y(geometry) AS lat, ST_X(geometry) AS lon, basic_category, confidence,
        to_json(taxonomy) AS taxonomy, to_json(websites) AS websites, to_json(socials) AS socials, to_json(phones) AS phones,
        to_json(addresses) AS addresses, to_json(sources) AS sources, to_json(brand) AS brand FROM '{pq}'""").fetchdf().to_dict("records")

    munis = todo("Municipios?select=id,nombre,latitud,longitud")
    m = next(x for x in munis if x["nombre"].lower() == PUEBLO.lower())
    coms = todo("Comercios?select=id,nombre,latitud,longitud,idMunicipio,telefono")
    tels_findixi = {re.sub(r"\D", "", c.get("telefono") or "")[-10:] for c in coms if c.get("telefono")}
    lugares = todo("LugaresTuristicos?select=id,nombre,latitud,longitud")

    # Pueblo: el que dice la dirección de Overture; si no dice, el centro de pueblo más cercano.
    def pueblo(r):
        a = j(r.get("addresses")) or []
        loc = (a[0].get("locality") or "") if a else ""
        if loc: return loc
        return min(munis, key=lambda x: metros(r["lat"], r["lon"], x["latitud"] or 0, x["longitud"] or 0) if x.get("latitud") else 9e9)["nombre"]

    cand, descartes = [], Counter()
    sin_mapear = Counter()
    for r in rows:
        if norm(pueblo(r)) != norm(PUEBLO): continue
        if metros(r["lat"], r["lon"], m["latitud"], m["longitud"]) > 25000: descartes["lejos del pueblo"] += 1; continue
        fuentes = {s.get("dataset") for s in (j(r.get("sources")) or [])}
        if "Foursquare" in fuentes and len(fuentes - {"Overture"}) == 1: descartes["solo Foursquare (otra licencia)"] += 1; continue
        if (r.get("confidence") or 0) < CONF_MIN: descartes["confianza baja"] += 1; continue
        cid = categoria_findixi(r)
        if not cid:
            sin_mapear[str(r.get("basic_category"))] += 1; continue
        tel = re.sub(r"\D", "", ((j(r.get("phones")) or [""])[0]))[-10:]
        r.update({"cat": cid, "tel": tel, "fuentes": sorted(fuentes - {"Overture"})})
        cand.append(r)

    def es_cadena(r):
        b = j(r.get("brand"))
        return bool(b and (b.get("names") or {}).get("primary"))

    # Ya en Findixi: mismo teléfono, o nombre parecido a <=150 m
    nuevos = []
    for r in cand:
        if r["tel"] and r["tel"] in tels_findixi: descartes["ya en Findixi (mismo teléfono)"] += 1; continue
        cerca = [c for c in coms + lugares if c.get("latitud") and metros(r["lat"], r["lon"], c["latitud"], c["longitud"]) <= 150]
        if any(parecido(r["nombre"], c["nombre"]) >= 0.72 for c in cerca): descartes["ya en Findixi (nombre y lugar)"] += 1; continue
        cerca2 = [c for c in coms if c.get("latitud") and metros(r["lat"], r["lon"], c["latitud"], c["longitud"]) <= 2000]
        if not es_cadena(r) and any(mismo_negocio(r["nombre"], c["nombre"], metros(r["lat"], r["lon"], c["latitud"], c["longitud"])) for c in cerca2):
            descartes["ya en Findixi (mismo nombre, otra dirección cercana)"] += 1; continue
        nuevos.append(r)

    # Repetidos dentro de Overture: mismo teléfono + nombre parecido, o mismo nombre a <=80 m
    finales, vistos = [], []
    for r in sorted(nuevos, key=lambda x: -(x.get("confidence") or 0)):
        rep = any((r["tel"] and r["tel"] == v["tel"] and parecido(r["nombre"], v["nombre"]) >= 0.7) or
                  (parecido(r["nombre"], v["nombre"]) >= 0.9 and metros(r["lat"], r["lon"], v["lat"], v["lon"]) <= 80) or
                  (not es_cadena(r) and mismo_negocio(r["nombre"], v["nombre"], metros(r["lat"], r["lon"], v["lat"], v["lon"]), r["tel"], v["tel"]))
                  for v in vistos)
        if rep: descartes["repetido en Overture"] += 1; continue
        vistos.append(r); finales.append(r)

    with open(OUT / f"piloto_{norm(PUEBLO).replace(' ', '_')}.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["overture_id", "nombre", "categoria_findixi", "id_categoria", "categoria_overture", "confianza", "cadena", "telefono", "web", "facebook_u_otra_red", "direccion", "lat", "lon", "fuentes"])
        for r in sorted(finales, key=lambda x: (x["cat"], x["nombre"].lower())):
            ws = j(r.get("websites")) or []; so = j(r.get("socials")) or []; a = j(r.get("addresses")) or []
            w.writerow([r["id"], r["nombre"], CATS[r["cat"]], r["cat"], r.get("basic_category"), round(r.get("confidence") or 0, 2),
                        "sí" if es_cadena(r) else "", r["tel"], ws[0] if ws else "", so[0] if so else "",
                        (a[0].get("freeform") or "") if a else "", round(r["lat"], 6), round(r["lon"], 6), "|".join(r["fuentes"])])
    rep = {"pueblo": PUEBLO, "confianza_min": CONF_MIN, "nuevos_para_findixi": len(finales),
           "por_categoria": {CATS[k]: v for k, v in Counter(r["cat"] for r in finales).most_common()},
           "cadenas": sum(1 for r in finales if es_cadena(r)),
           "con_telefono": sum(1 for r in finales if r["tel"]), "con_web": sum(1 for r in finales if j(r.get("websites"))),
           "descartes": dict(descartes), "sin_categoria_findixi_top": sin_mapear.most_common(40)}
    (OUT / "piloto_resumen.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1))
    print(json.dumps(rep, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
