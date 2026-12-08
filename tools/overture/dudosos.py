#!/usr/bin/env python3
"""Solo lectura: lista de 'dudosos' entre los negocios importados de Overture (ids >= DESDE).
  1) Categoría dudosa: el nombre dice otra cosa (ej. 'Beauty Supply' en Salones, 'Panadería' en Restaurantes).
  2) Posible repetido: mismo nombre (sin palabras genéricas) a <=2 km, o mismo teléfono, contra cualquier comercio.
Deja out/dudosos.csv para revisarlo en una hoja. No cambia nada."""
import csv, json, os, re, sys
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent))
import piloto_ponce as P  # noqa: E402

DESDE = int(os.environ.get("DESDE", "7500"))
CADENAS = re.compile(r"burger king|chick-fil-a|domino|kfc|little caesars|marco's|mcdonald|papa john|pizza hut|pollo tropical|popeyes|panda|subway|"
                     r"taco bell|taco maker|wendy|firehouse|church's|checkers|starbucks|dunkin|denny|ihop|chili's|applebee|olive garden|"
                     r"rainbow|charlotte russe|payless|marshalls|ross|old navy|forever 21|zara|h&m|aeropostale|claire|planet fitness|"
                     r"great clips|supercuts|sally beauty|walgreens|cvs|krispy|baskin|cold stone|golden corral|sizzler|longhorn|el mes[oó]n|"
                     r"metro pizza|pinchos|cafe con leche|sbarro|five guys|jersey mike|tropical smoothie|smoothie king", re.I)

# Palabras que en esa categoría huelen a error -> (motivo, categoría sugerida)
SOSPECHAS = {
    "Restaurantes": [(r"panader|bakery|reposter", "Parece panadería", "Panaderías"),
                     (r"heladeri|helados|ice cream|frozen yogurt|piragua|donut", "Parece de dulces", "Antojitos Dulces"),
                     (r"\bcoffee\b|\bcafe\b|cafeteria", "Parece coffee shop", "Coffee Shops"),
                     (r"food truck|truck|trailer|carrito", "Parece food truck", "Food Trucks"),
                     (r"catering|banquet|salon de actividades|event|market|mercado|supply|distribu|liquor|licor|\bgas\b|gasolin|\bfarm\b|finca|hotel|motel", "Puede que no sea restaurante", "")],
    "Salones de Belleza": [(r"supply|store|tienda|distribu|wholesale|cosmetics", "Parece tienda de productos", ""),
                           (r"^(?!.*(salon|beauty|hair|unas|nails)).*(barber|barberia)", "Parece barbería", "Barberias"),
                           (r"^(?!.*(salon|hair|unas|nails|beauty)).*(\bspa\b|massage|masaje)", "Parece spa", "Spas"),
                           (r"tattoo|tatuaje|piercing|clinic|clinica|medical|dental", "No es salón", "")],
    "Barberias": [(r"^(?!.*barber).*(salon|beauty|nails|unas)", "Parece salón de belleza", "Salones de Belleza")],
    "Ropa y Accesorios": [(r"repair|print|imprent|uniform|optic|pharma|farmacia|tattoo|bridal|novias|alquiler|rental|cleaners|lavander|sastr|tailor|embroider|bordado|screen", "Puede que no sea tienda de ropa", ""),
                          (r"\bsalon\b|beauty|barber|nails", "Parece de belleza", "Salones de Belleza")],
    "Spas": [(r"healing|reiki|therap|terapia|fisio|physio|chiro|clinic|clinica|medical|rehab|acupunt|wellness center|holistic|yoga", "Parece terapia o clínica", ""),
             (r"^(?!.*\bspa\b).*(nails|salon|hair)", "Parece salón de belleza", "Salones de Belleza")],
    "Gimnasios": [(r"school|escuela|academ|dance|baile|ballet|karate|taekwondo|martial|swim|natacion|club|park|parque|cancha|court", "Parece academia o club, no gimnasio", "")],
    "Coffee Shops": [(r"restaurant|grill|(?<!coffee )\bbar\b|pizza|burger|pinchos|criollo", "Parece restaurante", "Restaurantes")],
    "Antojitos Dulces": [(r"restaurant|grill|pizza|burger|pinchos", "Parece restaurante", "Restaurantes")],
    "Panaderías": [(r"restaurant|grill|pizza|pinchos|bar\b", "Parece restaurante", "Restaurantes")],
    "Jangueo": [(r"liquor|licor|colmado|market|mercado|\bgas\b|gasolin|supply|distribu", "Parece tienda, no jangueo", ""),
                (r"restaurant|restaurante|cocina|grill|food|pizza|burger|tacos|mariscos", "Restaurante con barra", "Restaurantes + Jangueo")],
    "Food Trucks": [], "Estéticas": [], "Dispensarios": [], "Playgrounds": [],
}


def main():
    coms = P.todo("Comercios?select=id,nombre,municipio,telefono,latitud,longitud,categoria,activo,owner_user_id,estado_listing")
    coms = [c for c in coms if c.get("estado_listing") != "archivado"]
    cats = {c["id"]: c["nombre"] for c in P.todo("Categorias?select=id,nombre")}
    cc = defaultdict(list)
    for r in P.todo("ComercioCategorias?select=idComercio,idCategoria"):
        cc[r["idComercio"]].append(cats.get(r["idCategoria"], ""))

    def celda(la, lo): return (int(la / 0.018), int(lo / 0.019))
    rejilla, por_tel = defaultdict(list), defaultdict(list)
    for c in coms:
        if c.get("latitud") and c.get("longitud"):
            c["_la"], c["_lo"] = float(c["latitud"]), float(c["longitud"])
            rejilla[celda(c["_la"], c["_lo"])].append(c)
        t = re.sub(r"\D", "", c.get("telefono") or "")[-10:]
        if len(t) == 10: por_tel[t].append(c)

    filas, vistos_pares = [], set()
    for c in coms:
        if c["id"] < DESDE or c.get("activo") or c.get("owner_user_id"): continue
        nombre_n = P.norm(c["nombre"])
        mis_cats = cc.get(c["id"]) or [c.get("categoria") or ""]
        principal = mis_cats[0]
        # 1) Categoría dudosa
        for cat in mis_cats:
            for patron, motivo, sugerida in SOSPECHAS.get(cat, []):
                if re.search(patron, nombre_n):
                    if cat == "Jangueo" and "Restaurantes" in mis_cats and sugerida == "Restaurantes + Jangueo": continue
                    filas.append({"tipo": "Categoría", "c": c, "cats": mis_cats, "motivo": motivo, "sugerencia": sugerida, "otro": None})
                    break
            else:
                continue
            break
        # 2) Posible repetido (no cadenas)
        if CADENAS.search(c["nombre"]) or not c.get("_la"): continue
        ci, cj = celda(c["_la"], c["_lo"])
        candidatos = [o for di in (-1, 0, 1) for dj in (-1, 0, 1) for o in rejilla.get((ci + di, cj + dj), [])]
        t = re.sub(r"\D", "", c.get("telefono") or "")[-10:]
        if len(t) == 10: candidatos += [o for o in por_tel[t] if o.get("_la")]
        for o in candidatos:
            if o["id"] == c["id"]: continue
            par = tuple(sorted((c["id"], o["id"])))
            if par in vistos_pares: continue
            d = P.metros(c["_la"], c["_lo"], o["_la"], o["_lo"])
            to = re.sub(r"\D", "", o.get("telefono") or "")[-10:]
            if P.mismo_negocio(c["nombre"], o["nombre"], d, t if len(t) == 10 else "", to if len(to) == 10 else ""):
                vistos_pares.add(par)
                # se propone archivar el más nuevo (el importado), nunca uno publicado o con dueño
                filas.append({"tipo": "Repetido", "c": c, "cats": mis_cats, "otro": o, "d": d,
                              "motivo": f"Mismo nombre{' y teléfono' if t and t == to else ''} a {round(d)} m", "sugerencia": "Archivar"})

    out = P.OUT / "dudosos.csv"
    with open(out, "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["Acción", "Tipo", "Pueblo", "Nombre", "Categoría actual", "Motivo", "Sugerencia", "Repetido de", "Teléfono", "ID", "ID del otro", "Buscar en Google"])
        for f in sorted(filas, key=lambda x: (x["tipo"], x["c"].get("municipio") or "", x["c"]["nombre"])):
            c, o = f["c"], f["otro"]
            accion = "Archivar" if f["tipo"] == "Repetido" else ("Cambiar" if f["sugerencia"] else "Revisar")
            w.writerow([accion, f["tipo"], c.get("municipio") or "", c["nombre"], ", ".join(f["cats"]), f["motivo"], f["sugerencia"],
                        f"{o['nombre']} ({'publicado' if o.get('activo') else 'borrador'})" if o else "", c.get("telefono") or "",
                        c["id"], o["id"] if o else "", "https://www.google.com/maps/search/?api=1&query=" + quote(f"{c['nombre']} {c.get('municipio') or ''} Puerto Rico")])
    resumen = {"total": len(filas), "categoria": sum(1 for f in filas if f["tipo"] == "Categoría"),
               "repetidos": sum(1 for f in filas if f["tipo"] == "Repetido")}
    (P.OUT / "dudosos_resumen.json").write_text(json.dumps(resumen, ensure_ascii=False))
    print(resumen)


if __name__ == "__main__":
    main()
