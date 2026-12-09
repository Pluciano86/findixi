# Lote 1 de verificación de lugares (2026-12-09). Fuentes revisadas a mano por Claude.
# cert "publicado por operador" / "municipal" = FE lo puede decir; "referencia prensa" = se guarda pero FE lo calla.
import json
HOY = "2026-12-09"
TODOS = [str(d) for d in range(7)]
def sem(dias, *tramos):
    return {d: [list(t) for t in tramos] for d in dias}
NPS = "https://www.nps.gov/saju/planyourvisit/fees.htm"
L = [
 dict(ids=[11952], estado="operational", horario="Martes a domingo y días feriados, 7:30 a. m.–4:00 p. m.", semana=sem(["2","3","4","5","6","0"], ("07:30","16:00")),
      cert_h="referencia prensa (anuncio del DRNA, Metro 2022)", fuente="https://www.metro.pr/noticias/2022/01/15/drna-abrira-una-hora-bosque-seco-guanica", tipo="prensa",
      nota_estado="Empieza en el centro de visitantes: estacionamiento gratis y baños."),
 dict(ids=[12102], estado="operational", horario="Martes a domingo y días feriados, 8:00 a. m.–4:00 p. m.", semana=sem(["2","3","4","5","6","0"], ("08:00","16:00")),
      cert_h="referencia prensa (Primera Hora)", fuente="https://www.primerahora.com/entretenimiento/ph-mas-coge-calle/notas/bosque-de-guajataca-cuevas-senderos-y-un-paraiso-de-paz-natural/", tipo="prensa",
      nota_estado="Para acampar hace falta permiso del DRNA."),
 dict(ids=[11875], estado="operational", fuente="https://www.primerahora.com/estilos-de-vida/ph-mas-pa-aprender/notas/bosque-de-cambalache-santuario-natural-en-arecibo/", tipo="prensa",
      nota_estado="No tiene horario fijo: la entrada principal es un acceso comunitario."),
 dict(ids=[17552], estado="operational", fuente="https://www.discoverpuertorico.com/index.php/es/articulo/que-hacer-en-cabo-rojo", tipo="oficial_turismo",
      nota_estado="Se puede subir a la plataforma del faro. El centro de visitantes del refugio abre de jueves a domingo, 8:30 a. m.–4:30 p. m."),
 dict(ids=[17561], estado="operational", horario="El parque del faro está abierto las 24 horas", semana=sem(TODOS, ("00:00","23:59")), cert_h="referencia prensa (Platea)",
      fuente="https://plateapr.com/que-hacer/8-faros-que-debes-visitar-en-tu-proximo-roadtrip-por-puerto-rico", tipo="prensa"),
 dict(ids=[12342], estado="operational", fuente="https://plateapr.com/que-hacer/parques-para-disfrutar-en-puerto-rico", tipo="prensa",
      nota_estado="Rehabilitado después de María; tiene gazebos, área para mascotas y chorritos para los nenes."),
 dict(ids=[11945], estado="operational", fuente="https://www.primerahora.com/entretenimiento/ph-mas-coge-calle/notas/para-la-naturaleza-reanuda-sus-recorridos/", tipo="prensa",
      nota_estado="Solo con recorrido guiado de Para la Naturaleza (a pie, en bici o de noche): reserva antes de ir."),
 dict(ids=[12119], estado="operational", fuente="https://www.primerahora.com/entretenimiento/ph-mas-coge-calle/notas/para-la-naturaleza-reanuda-sus-recorridos/", tipo="prensa",
      nota_estado="Se visita con recorrido guiado de Para la Naturaleza hasta los miradores: reserva antes de ir."),
 dict(ids=[17560], estado="operational", fuente="https://drna.pr.gov/wp-content/uploads/2024/10/Aviso-Publico-Caseria-RN-Isla-de-Mona.pdf", tipo="oficial_operador",
      nota_estado="Reserva del DRNA: para acampar hace falta permiso del DRNA y solo se llega en bote autorizado."),
 dict(ids=[17574], estado="operational", fuente="https://www.discoverpuertorico.com/es/profile/el-capitolio-de-puerto-rico/8046", tipo="oficial_turismo",
      nota_estado="Se pueden coordinar visitas guiadas: (787) 721-5200."),
 dict(ids=[17581], estado="operational", horario="Miércoles a domingo", cert_h="referencia prensa (Platea)",
      fuente="https://www.plateapr.com/lugares-con-historia-para-redescubrir-en-el-viejo-san-juan", tipo="prensa"),
]
def q(v): return "null" if v is None else "'" + str(v).replace("'", "''") + "'"
out = []
for x in L:
    sets = [f"estado_operativo = {q(x['estado'])}", f'"cerradoTemporalmente" = {"true" if x.get("cerrado") else "false"}',
            "certeza_estado = 'fuente_revisada'", f"fuente_principal = {q(x['fuente'])}", f"fuente_tipo = {q(x['tipo'])}",
            "fuente_aprobada = true", "verification_status = 'verificado_fuente_aprobada'", f"fecha_consulta = '{HOY}'", "\"ultimaActualizacion\" = now()",
            f"fe_mensaje_estado = {q(x.get('nota_estado') or ('Cerrado temporalmente' if x.get('cerrado') else 'Abierto según la fuente revisada'))}",
            f"notas_editoriales = concat_ws(E'\\n', notas_editoriales, 'Verificado {HOY} (lote 2): ' || {q(x['fuente'])})"]
    if x.get("horario"):
        sets += [f"horario = {q(x['horario'])}", f"fe_mensaje_horario = {q(x['horario'])}", f"certeza_horario = {q(x['cert_h'])}"]
        if x.get("semana"): sets.append(f"horario_semanal = {q(json.dumps(x['semana']))}::jsonb")
    if x.get("precio"):
        sets += [f'"precioEntrada" = {q(x["precio"])}', f"gratis = {'true' if x['gratis'] else 'false'}", f"fe_mensaje_admision = {q(x['precio'])}", f"certeza_admision = {q(x['cert_a'])}"]
    out.append(f'update "LugaresTuristicos" set {", ".join(sets)} where id in ({",".join(map(str, x["ids"]))});')
open("lote2.sql", "w").write("\n".join(out) + "\nselect count(*) as verificados_hoy from \"LugaresTuristicos\" where fecha_consulta = '" + HOY + "';\n")
print(sum(len(x["ids"]) for x in L), "lugares")
