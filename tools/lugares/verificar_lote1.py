# Lote 1 de verificación de lugares (2026-12-09). Fuentes revisadas a mano por Claude.
# cert "publicado por operador" / "municipal" = FE lo puede decir; "referencia prensa" = se guarda pero FE lo calla.
import json
HOY = "2026-12-09"
TODOS = [str(d) for d in range(7)]
def sem(dias, *tramos):
    return {d: [list(t) for t in tramos] for d in dias}
NPS = "https://www.nps.gov/saju/planyourvisit/fees.htm"
L = [
 dict(ids=[12669, 17544], estado="operational", horario="Todos los días, 9:00 a. m.–5:00 p. m. (cerrado Acción de Gracias, Navidad y Año Nuevo)",
      semana=sem(TODOS, ("09:00","17:00")), cert_h="publicado por operador (NPS)",
      precio="$10 adultos, vale 24 horas para El Morro y San Cristóbal; 15 años o menos gratis", gratis=False, cert_a="publicado por operador (NPS)",
      fuente=NPS, tipo="oficial_operador"),
 dict(ids=[17568], estado="operational", precio="Gratis (muralla y puerta, al aire libre)", gratis=True, cert_a="publicado por operador (NPS)",
      fuente="https://home.nps.gov/saju/espanol/index.htm", tipo="oficial_operador"),
 dict(ids=[16413, 17562], estado="operational", horario="Corredor PR-191: todos los días, 8:00 a. m.–5:00 p. m. Entrada gratis, sin reservación.",
      semana=sem(TODOS, ("08:00","17:00")), cert_h="publicado por operador (USFS)", precio="Gratis", gratis=True, cert_a="publicado por operador (USFS)",
      fuente="https://fs.usda.gov/r08/elyunque/conditions", tipo="oficial_operador",
      nota_estado="La Mina, Big Tree y Baño de Oro siguen cerrados; El Yunque Peak abierto hasta Los Picachos."),
 dict(ids=[12031], estado="operational", horario="Todos los días, 8:00 a. m.–4:00 p. m. (cerrado Acción de Gracias, Navidad, Año Nuevo y Reyes)",
      semana=sem(TODOS, ("08:00","16:00")), cert_h="publicado por operador (USFS)",
      fuente="https://www.fs.usda.gov/r08/elyunque/about-area/faqs", tipo="oficial_operador"),
 dict(ids=[17564], estado="temporarily_closed", cerrado=True, nota_estado="El sendero y la cascada La Mina siguen cerrados por construcción (Servicio Forestal).",
      fuente="https://www.fs.usda.gov/alerts/elyunque/alerts-notices", tipo="oficial_operador"),
 dict(ids=[17543], estado="temporarily_closed", cerrado=True, nota_estado="Cerrado al público desde 2023; los alcaldes de Camuy, Hatillo y Lares buscan reabrirlo.",
      fuente="https://www.elnuevodia.com/noticias/locales/notas/tres-alcaldes-se-unen-por-el-parque-de-las-cavernas-del-rio-camuy-presentan-acuerdos-para-impulsar-su-desarrollo/", tipo="prensa"),
 dict(ids=[11623], estado="operational", horario="Miércoles, viernes y sábado 10:00 a. m.–5:00 p. m.; jueves 10:00 a. m.–8:00 p. m. (gratis de 5 a 8); domingo 11:00 a. m.–5:00 p. m.; lunes y martes cerrado",
      semana={**sem(["3","5","6"], ("10:00","17:00")), "4": [["10:00","20:00"]], "0": [["11:00","17:00"]]}, cert_h="publicado por operador (MAPR)",
      precio="$15 general, $12 residentes con ID, $5 niños, estudiantes y 65+", gratis=False, cert_a="referencia prensa (Platea)",
      fuente="https://www.mapr.org/en/activity-calendar", tipo="oficial_operador"),
 dict(ids=[11626], estado="operational", precio="$6 general; $4 niños hasta 12, estudiantes, maestros y 65+", gratis=False, cert_a="publicado por operador (Museo de las Américas)",
      fuente="https://www.museolasamericas.org/en/?p=8", tipo="oficial_operador"),
 dict(ids=[12324], estado="operational", horario="Todos los días, 9:00 a. m.–5:30 p. m.", semana=sem(TODOS, ("09:00","17:30")), cert_h="municipal (Municipio de Ponce, vía Platea)",
      precio="Gratis", gratis=True, cert_a="municipal (Municipio de Ponce, vía Platea)",
      fuente="https://www.plateapr.com/que-hacer/museos-espacios-culturales-ponce", tipo="prensa"),
 dict(ids=[17548], estado="operational", horario="Todos los días, 8:00 a. m.–4:30 p. m.", semana=sem(TODOS, ("08:00","16:30")), cert_h="publicado por Discover Puerto Rico",
      precio="$3 (incluye la sala de exhibición)", gratis=False, cert_a="publicado por Discover Puerto Rico",
      fuente="https://www.discoverpuertorico.com/es/articulo/que-hacer-en-utuado", tipo="oficial_turismo"),
 dict(ids=[12713], estado="operational", horario="Martes a domingo", cert_h="referencia prensa (El Nuevo Día, julio 2026)", precio="Gratis", gratis=True, cert_a="referencia prensa (El Nuevo Día, julio 2026)",
      fuente="https://www.elnuevodia.com/noticias/el-nuevo-dia-educador/notas/10-lugares-al-aire-libre-para-visitar-en-familia-este-verano/", tipo="prensa"),
 dict(ids=[17545], estado="operational", horario="Miércoles a domingo, 8:30–11:40 a. m. y 1:00–4:00 p. m.", semana=sem(["3","4","5","6","0"], ("08:30","11:40"), ("13:00","16:00")),
      cert_h="referencia prensa (Platea)", precio="Gratis", gratis=True, cert_a="referencia prensa (Platea)",
      fuente="https://plateapr.com/que-hacer/rutas-museos-puerto-rico", tipo="prensa"),
 dict(ids=[17546], estado="operational", horario="Abierto al público los viernes 1:00–4:00 p. m.; boletos por adelantado en su página", semana={"5": [["13:00","16:00"]]},
      cert_h="referencia prensa (Platea)", fuente="https://plateapr.com/que-hacer/museos-puerto-rico-ciencia-tecnologia-naturaleza", tipo="prensa",
      nota_estado="No venden comida ni bebida: lleva merienda."),
 dict(ids=[17385], estado="operational", horario="Miércoles a domingo, 8:00 a. m.–4:00 p. m. (recorridos con Para la Naturaleza; se recomienda reservar)",
      semana=sem(["3","4","5","6","0"], ("08:00","16:00")), cert_h="referencia (National Trust Distinctive Destinations)",
      fuente="https://savingplaces.org/distinctive-destinations/hacienda-buena-vista", tipo="referencia"),
 dict(ids=[11872], estado="operational", precio="Gratis (acceso público por acuerdo con el DRNA, 2025)", gratis=True, cert_a="publicado (acuerdo judicial con el DRNA, 2025)",
      fuente="https://www.metro.pr/noticias/2025/07/20/ya-puedes-visitar-la-cueva-del-indio-en-arecibo-de-manera-gratuita/", tipo="prensa",
      nota_estado="Rocas afiladas y resbalosas: zapatos cerrados."),
 dict(ids=[17496], estado="operational", nota_estado="Las instalaciones del DRNA siguen cerradas desde los terremotos de 2020; no hay agua ni servicios y solo se llega en bote.",
      fuente="https://www.elnuevodia.com/noticias/seguridad/notas/drna-realizara-rondas-y-vuelos-diarios-a-caja-de-muertos-tras-vandalismo-de-sismografo/", tipo="prensa"),
 dict(ids=[17382], estado="temporarily_closed", cerrado=True, nota_estado="Las instalaciones del DRNA en Caja de Muertos están cerradas desde 2020.",
      fuente="https://www.elnuevodia.com/noticias/seguridad/notas/drna-realizara-rondas-y-vuelos-diarios-a-caja-de-muertos-tras-vandalismo-de-sismografo/", tipo="prensa"),
 dict(ids=[17593, 14180], estado="operational", horario="De noche, solo con operadores de kayak autorizados", cert_h="publicado por Discover Puerto Rico",
      fuente="https://www.discoverpuertorico.com/es/articulo/explorando-las-bahias-bioluminiscentes-de-puerto-rico", tipo="oficial_turismo",
      nota_estado="No se permite bañarse. Mejor en noches sin luna."),
 dict(ids=[17283], estado="operational", horario="De noche, con operadores de bote o kayak", cert_h="publicado por Discover Puerto Rico",
      fuente="https://www.discoverpuertorico.com/es/articulo/explorando-las-bahias-bioluminiscentes-de-puerto-rico", tipo="oficial_turismo",
      nota_estado="Es la única bahía bioluminiscente donde se permite bañarse."),
]
def q(v): return "null" if v is None else "'" + str(v).replace("'", "''") + "'"
out = []
for x in L:
    sets = [f"estado_operativo = {q(x['estado'])}", f'"cerradoTemporalmente" = {"true" if x.get("cerrado") else "false"}',
            "certeza_estado = 'fuente_revisada'", f"fuente_principal = {q(x['fuente'])}", f"fuente_tipo = {q(x['tipo'])}",
            "fuente_aprobada = true", "verification_status = 'verificado_fuente_aprobada'", f"fecha_consulta = '{HOY}'", "\"ultimaActualizacion\" = now()",
            f"fe_mensaje_estado = {q(x.get('nota_estado') or ('Cerrado temporalmente' if x.get('cerrado') else 'Abierto según la fuente revisada'))}",
            f"notas_editoriales = concat_ws(E'\\n', notas_editoriales, 'Verificado {HOY} (lote 1): ' || {q(x['fuente'])})"]
    if x.get("horario"):
        sets += [f"horario = {q(x['horario'])}", f"fe_mensaje_horario = {q(x['horario'])}", f"certeza_horario = {q(x['cert_h'])}"]
        if x.get("semana"): sets.append(f"horario_semanal = {q(json.dumps(x['semana']))}::jsonb")
    if x.get("precio"):
        sets += [f'"precioEntrada" = {q(x["precio"])}', f"gratis = {'true' if x['gratis'] else 'false'}", f"fe_mensaje_admision = {q(x['precio'])}", f"certeza_admision = {q(x['cert_a'])}"]
    out.append(f'update "LugaresTuristicos" set {", ".join(sets)} where id in ({",".join(map(str, x["ids"]))});')
open("lote1.sql", "w").write("\n".join(out) + "\nselect count(*) as verificados_hoy from \"LugaresTuristicos\" where fecha_consulta = '" + HOY + "';\n")
print(sum(len(x["ids"]) for x in L), "lugares")
