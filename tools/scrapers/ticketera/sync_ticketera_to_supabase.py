#!/usr/bin/env python3
"""
Sincroniza export CSV de Ticketera hacia Supabase.

Flujo:
1) Lee CSVs en exports/ticketera/
2) Upsert de eventos (sin borrar todo)
3) Reemplaza sedes/fechas para eventos sincronizados
4) Actualiza boleterías (source=ticketera)
"""

from __future__ import annotations

import csv
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


SOURCE_NAME = "ticketera"
EXPORT_DIR = Path("exports/ticketera")
EVENTOS_CSV = EXPORT_DIR / "eventos_ticketera.csv"
SEDES_CSV = EXPORT_DIR / "eventos_municipios_ticketera.csv"
FECHAS_CSV = EXPORT_DIR / "eventoFechas_ticketera.csv"
BOLETERIAS_CSV = EXPORT_DIR / "eventos_boleterias_ticketera.csv"
CACHE_VENUES_CSV = Path("exports/event_venues_cache.csv")


def load_env_file(path: Path) -> Dict[str, str]:
    env: Dict[str, str] = {}
    if not path.exists():
        return env
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip("'").strip('"')
        if key:
            env[key] = value
    return env


def clean(value: Any) -> str:
    return str(value or "").strip()


def normalize_text(value: str) -> str:
    value = unicodedata.normalize("NFKD", value or "")
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    value = value.lower()
    value = re.sub(r"[^a-z0-9\s/]+", " ", value)
    value = re.sub(r"\s+", " ", value).strip()
    return value


def make_localidad_key(nombre_lugar: str, municipio_id: int) -> str:
    return f"{normalize_text(nombre_lugar)}|{str(municipio_id).strip()}"


def load_venues_cache(path: Path) -> Dict[str, dict]:
    cache: Dict[str, dict] = {}
    if not path.exists():
        return cache
    with path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            key = clean(row.get("key"))
            if not key:
                continue
            cache[key] = {
                "direccion": clean(row.get("direccion")),
                "latitud": clean(row.get("latitud")),
                "longitud": clean(row.get("longitud")),
                "fuente": clean(row.get("fuente")),
            }
    return cache


def detect_non_event_reason(*parts: str) -> str:
    norm = f" {normalize_text(' '.join([p or '' for p in parts]))} "
    if not norm.strip():
        return ""
    # Alquiler y parking se revisan solo en el NOMBRE: muchas descripciones de eventos reales
    # mencionan "estacionamiento" o "parking" (ej. "un estacionamiento por boleto" en VIP).
    norm_titulo = f" {normalize_text(parts[0] if parts else '')} "

    rental_markers = (
        " alquiler ",
        " alquila ",
        " alquilar ",
        " renta ",
        " rent ",
        " rental ",
        " for rent ",
    )
    if any(marker in norm_titulo for marker in rental_markers):
        return "no_event_alquiler_renta"

    non_event_markers = (
        " parking ",
        " parking vip ",
        " vip parking ",
        " valet parking ",
        " estacionamiento ",
        " estacionamientos ",
        " alquiler de salon ",
        " alquiler de salones ",
        " alquiler de venue ",
        " renta de salon ",
        " renta de salones ",
        " renta de venue ",
    )
    if any(marker in norm_titulo for marker in non_event_markers):
        return "no_event_parking_venue"

    sale_markers = (
        " venta ",
        " vende ",
        " se vende ",
        " for sale ",
    )
    ticket_sale_allow = (
        " venta de boletos ",
        " venta de boleto ",
        " venta de entradas ",
        " venta de entrada ",
        " ticket sale ",
    )
    if any(marker in norm for marker in sale_markers):
        if any(marker in norm for marker in ticket_sale_allow):
            return ""
        product_markers = (
            " gazebo ",
            " gazebos ",
            " salon ",
            " actividades ",
            " carpa ",
            " carpas ",
            " silla ",
            " sillas ",
            " mesa ",
            " mesas ",
            " inflable ",
            " inflables ",
            " articulo ",
            " articulos ",
            " producto ",
            " productos ",
            " mercancia ",
            " merchandise ",
            " equipo ",
            " equipos ",
        )
        if any(marker in norm for marker in product_markers):
            return "no_event_venta_articulo"
        if norm.strip().startswith("venta "):
            return "no_event_venta_articulo"
    return ""


def has_explicit_non_pr_marker(*parts: str) -> bool:
    norm = f" {normalize_text(' '.join([p or '' for p in parts]))} "
    if not norm.strip():
        return False
    # Regla de negocio: descartar cualquier evento que mencione "Florida".
    if " florida " in norm:
        return True
    if " puerto rico " in norm:
        return False
    non_pr_markers = (
        " florida usa ",
        " florida united states ",
        " miami fl ",
        " miami florida ",
        " orlando fl ",
        " orlando florida ",
        " tampa fl ",
        " tampa florida ",
        " jacksonville fl ",
        " jacksonville florida ",
        " fort lauderdale fl ",
        " fort lauderdale florida ",
        " west palm beach fl ",
        " west palm beach florida ",
        " miami dade ",
        " miami ",
        " orlando ",
        " new york ",
        " los angeles ",
        " mexico ",
        " cdmx ",
        " ciudad de mexico ",
        " republica dominicana ",
        " dominican republic ",
        " santo domingo ",
        " bogota ",
        " medellin ",
        " lima ",
        " madrid ",
        " buenos aires ",
        " chile ",
        " argentina ",
        " colombia ",
        " peru ",
    )
    return any(marker in norm for marker in non_pr_markers)


def should_skip_localidad_upsert(lugar: str, direccion: str) -> Tuple[bool, str]:
    nombre_norm = normalize_text(lugar)
    direccion_norm = normalize_text(direccion)
    merged = f" {nombre_norm} {direccion_norm} "

    exact_generic_labels = {
        "multiple location",
        "multiple locations",
        "parking vip",
        "enumerado con 2 precios",
        "enumerado con 2 precios vision limitada",
    }
    if nombre_norm in exact_generic_labels:
        return True, "label_generico"

    starts_generic_labels = (
        "general single ticket",
        "group pass",
        "crc_",
    )
    if any(nombre_norm.startswith(prefix) for prefix in starts_generic_labels):
        return True, "label_placeholder"

    if "general single ticket" in merged or "group pass" in merged:
        return True, "label_placeholder"

    if has_explicit_non_pr_marker(lugar, direccion):
        return True, "outside_pr_marker"

    return False, ""


def to_bool(value: Any) -> bool:
    text = clean(value).lower()
    return text in {"1", "true", "t", "yes", "y"}


def to_int(value: Any, default: int = 0) -> int:
    try:
        return int(str(value).strip())
    except Exception:
        return default


def to_float(value: Any, default: Optional[float] = None) -> Optional[float]:
    text = clean(value)
    if not text:
        return default
    try:
        return float(text)
    except Exception:
        return default


class SupabaseRest:
    def __init__(self, url: str, service_role_key: str) -> None:
        self.url = url.rstrip("/")
        self.headers = {
            "apikey": service_role_key,
            "Authorization": f"Bearer {service_role_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def _request(
        self,
        method: str,
        table: str,
        query: Optional[Dict[str, str]] = None,
        payload: Optional[Any] = None,
        prefer: Optional[str] = None,
    ) -> Any:
        query_string = urllib.parse.urlencode(query or {})
        endpoint = f"{self.url}/rest/v1/{table}"
        if query_string:
            endpoint = f"{endpoint}?{query_string}"

        headers = dict(self.headers)
        if prefer:
            headers["Prefer"] = prefer

        data = None
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")

        req = urllib.request.Request(endpoint, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=60) as response:
                raw = response.read().decode("utf-8", errors="replace")
                if not raw:
                    return None
                return json.loads(raw)
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace") if hasattr(exc, "read") else ""
            raise RuntimeError(f"Supabase HTTP {exc.code} {exc.reason} on {table} ({method}) | query={query} | body={body}") from exc

    def select(self, table: str, query: Dict[str, str]) -> List[dict]:
        result = self._request("GET", table, query=query)
        return result or []

    def insert(
        self,
        table: str,
        rows: List[dict],
        *,
        on_conflict: Optional[str] = None,
        merge_duplicates: bool = False,
        returning: bool = True,
    ) -> List[dict]:
        query: Dict[str, str] = {}
        if on_conflict:
            query["on_conflict"] = on_conflict

        prefer_parts: List[str] = []
        if merge_duplicates:
            prefer_parts.append("resolution=merge-duplicates")
        prefer_parts.append("return=representation" if returning else "return=minimal")
        prefer = ",".join(prefer_parts)

        result = self._request("POST", table, query=query, payload=rows, prefer=prefer)
        return result or []

    def patch(self, table: str, query: Dict[str, str], payload: dict) -> List[dict]:
        result = self._request("PATCH", table, query=query, payload=payload, prefer="return=representation")
        return result or []

    def delete(self, table: str, query: Dict[str, str]) -> None:
        self._request("DELETE", table, query=query, prefer="return=minimal")


def read_csv(path: Path) -> List[dict]:
    if not path.exists():
        raise FileNotFoundError(f"No existe CSV: {path}")
    with path.open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def build_in_filter(values: List[int]) -> str:
    cleaned = [str(int(v)) for v in values if int(v) > 0]
    if not cleaned:
        return "()"
    return f"({','.join(cleaned)})"


def resumen_propio(lugar: str) -> str:
    """Descripción corta escrita por Findixi. El texto de la ticketera no se publica:
    se guarda aparte (descripcion_fuente) solo para clasificar el evento."""
    lugar = (lugar or "").strip()
    base = f"Evento en {lugar}." if lugar else "Evento en Puerto Rico."
    return f"{base} Fecha, hora, precios y boletos en Ticketera."


def sync() -> int:
    repo_root = Path(__file__).resolve().parents[3]
    env = {}
    env.update(load_env_file(repo_root / ".env"))
    env.update(load_env_file(repo_root / ".env.local"))
    env.update(os.environ)

    supabase_url = clean(env.get("SUPABASE_URL"))
    service_role = clean(env.get("SUPABASE_SERVICE_ROLE_KEY"))
    if not supabase_url or not service_role:
        print("ERROR: Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY", file=sys.stderr)
        return 1

    eventos = read_csv(repo_root / EVENTOS_CSV)
    sedes = read_csv(repo_root / SEDES_CSV)
    fechas = read_csv(repo_root / FECHAS_CSV)
    boleterias = read_csv(repo_root / BOLETERIAS_CSV)

    sb = SupabaseRest(supabase_url, service_role)

    categorias_rows = sb.select(
        "categoriaEventos",
        {"select": "id,nombre", "limit": "2000"},
    )
    valid_categoria_ids = {to_int(r.get("id")) for r in categorias_rows if to_int(r.get("id")) > 0}
    categoria_otros_id = next(
        (
            to_int(r.get("id"))
            for r in categorias_rows
            if clean(r.get("nombre")).strip().lower() in {"otros", "otro", "other", "others"}
            and to_int(r.get("id")) > 0
        ),
        None,
    )

    # Mapa de evento existente por URL (source ticketera)
    existing_boleterias = sb.select(
        "eventos_boleterias",
        {
            "select": "evento_id,source,url_evento",
            "source": f"eq.{SOURCE_NAME}",
            "limit": "5000",
        },
    )
    existing_by_url = {clean(r.get("url_evento")).lower(): to_int(r.get("evento_id")) for r in existing_boleterias if clean(r.get("url_evento"))}
    existing_by_source_event_id: Dict[str, int] = {}
    existing_categoria_by_event_id: Dict[int, Optional[int]] = {}
    existing_activo_by_event_id: Dict[int, Optional[bool]] = {}
    existing_event_ids = sorted({event_id for event_id in existing_by_url.values() if event_id > 0})
    if existing_event_ids:
        existing_events_rows = sb.select(
            "eventos",
            {
                "select": "id,categoria,activo",
                "id": f"in.{build_in_filter(existing_event_ids)}",
                "limit": "5000",
            },
        )
        for item in existing_events_rows:
            event_id = to_int(item.get("id"))
            categoria_id = to_int(item.get("categoria")) or None
            if event_id > 0:
                existing_categoria_by_event_id[event_id] = categoria_id
                existing_activo_by_event_id[event_id] = None if item.get("activo") is None else bool(item.get("activo"))

    def obtener_categoria_existente(event_id: int) -> Optional[int]:
        if event_id <= 0:
            return None
        if event_id in existing_categoria_by_event_id:
            return existing_categoria_by_event_id[event_id]
        rows = sb.select(
            "eventos",
            {
                "select": "id,categoria,activo",
                "id": f"eq.{event_id}",
                "limit": "1",
            },
        )
        categoria_id = to_int(rows[0].get("categoria")) if rows else 0
        categoria_final = categoria_id or None
        existing_categoria_by_event_id[event_id] = categoria_final
        return categoria_final

    def obtener_activo_existente(event_id: int) -> Optional[bool]:
        if event_id <= 0:
            return None
        if event_id in existing_activo_by_event_id:
            return existing_activo_by_event_id[event_id]
        rows = sb.select(
            "eventos",
            {
                "select": "id,activo",
                "id": f"eq.{event_id}",
                "limit": "1",
            },
        )
        activo_val = None if not rows else (None if rows[0].get("activo") is None else bool(rows[0].get("activo")))
        existing_activo_by_event_id[event_id] = activo_val
        return activo_val

    temp_to_real_event_id: Dict[int, int] = {}
    skipped_non_event = 0
    descartes_sync: List[dict] = []
    skipped_non_pr = 0
    sedes_sin_localidad_generica = 0
    sedes_sin_localidad_non_pr = 0
    sedes_localidad_con_coords = 0
    categorias_manual_preservadas = 0
    venues_cache = load_venues_cache(CACHE_VENUES_CSV)

    # 1) Upsert eventos base
    for row in eventos:
        temp_event_id = to_int(row.get("id"))
        url_evento = clean(row.get("enlaceboletos"))
        if not temp_event_id or not url_evento:
            continue
        non_event_reason = detect_non_event_reason(
            clean(row.get("nombre")),
            clean(row.get("descripcion")),
            clean(row.get("lugar")),
            clean(row.get("direccion")),
        )
        if non_event_reason:
            skipped_non_event += 1
            descartes_sync.append({"url": url_evento, "nombre": clean(row.get("nombre")), "motivo": f"no_evento: {non_event_reason}"})
            continue
        if has_explicit_non_pr_marker(
            clean(row.get("nombre")),
            clean(row.get("descripcion")),
            clean(row.get("lugar")),
            clean(row.get("direccion")),
        ):
            skipped_non_pr += 1
            descartes_sync.append({"url": url_evento, "nombre": clean(row.get("nombre")), "motivo": "fuera_de_pr"})
            continue
        url_key = url_evento.lower()
        source_event_id = clean(row.get("source_event_id"))
        categoria_csv = (
            to_int(row.get("categoria"))
            if to_int(row.get("categoria")) in valid_categoria_ids
            else categoria_otros_id
        )
        payload = {
            "source_event_id": source_event_id or None,
            "nombre": clean(row.get("nombre")),
            "descripcion": resumen_propio(clean(row.get("lugar"))),
            "costo": clean(row.get("costo")),
            "gratis": to_bool(row.get("gratis")),
            "lugar": clean(row.get("lugar")),
            "direccion": clean(row.get("direccion")),
            "municipio_id": to_int(row.get("municipio_id")) or None,
            "categoria": categoria_csv,
            "enlaceboletos": url_evento,
            "boletos_por_localidad": to_bool(row.get("boletos_por_localidad")),
            "imagen": clean(row.get("imagen")),
            "activo": True,
        }
        crop_mode = clean(row.get("image_crop_mode")).lower()
        if crop_mode in {"cover", "contain_blur"}:
            payload["image_crop_mode"] = crop_mode
        focus_x = to_float(row.get("image_focus_x"))
        focus_y = to_float(row.get("image_focus_y"))
        focus_zoom = to_float(row.get("image_zoom"))
        focus_confidence = to_int(row.get("image_focus_confidence"), -1)
        focus_source = clean(row.get("image_focus_source"))
        if focus_x is not None:
            payload["image_focus_x"] = max(0.0, min(1.0, focus_x))
        if focus_y is not None:
            payload["image_focus_y"] = max(0.0, min(1.0, focus_y))
        if focus_zoom is not None:
            payload["image_zoom"] = max(1.0, min(1.5, focus_zoom))
        if 0 <= focus_confidence <= 100:
            payload["image_focus_confidence"] = focus_confidence
        if focus_source:
            payload["image_focus_source"] = focus_source

        existing_event_id = existing_by_url.get(url_key)
        if not existing_event_id and source_event_id:
            sid_key = source_event_id.lower()
            if sid_key not in existing_by_source_event_id:
                lookup_rows = sb.select(
                    "eventos",
                    {
                        "select": "id,enlaceboletos",
                        "source_event_id": f"eq.{source_event_id}",
                        "limit": "5",
                    },
                )
                best_id = 0
                target_netloc = urllib.parse.urlparse(url_evento).netloc.lower()
                for lookup in lookup_rows:
                    lookup_id = to_int(lookup.get("id"))
                    lookup_link = clean(lookup.get("enlaceboletos"))
                    if not lookup_id:
                        continue
                    lookup_netloc = urllib.parse.urlparse(lookup_link).netloc.lower()
                    if lookup_netloc and target_netloc and lookup_netloc == target_netloc:
                        best_id = lookup_id
                        break
                    if not best_id:
                        best_id = lookup_id
                existing_by_source_event_id[sid_key] = best_id
            existing_event_id = existing_by_source_event_id.get(sid_key) or None
        if not existing_event_id:
            lookup_by_link = sb.select(
                "eventos",
                {
                    "select": "id",
                    "enlaceboletos": f"eq.{url_evento}",
                    "limit": "1",
                },
            )
            if lookup_by_link:
                existing_event_id = to_int(lookup_by_link[0].get("id"))
        if existing_event_id:
            # No pisar el resumen que escribió Findixi (función eventos-resumir).
            payload.pop("descripcion", None)
            categoria_manual = obtener_categoria_existente(existing_event_id)
            if categoria_manual:
                if categoria_manual != categoria_csv:
                    categorias_manual_preservadas += 1
                payload["categoria"] = categoria_manual
            activo_manual = obtener_activo_existente(existing_event_id)
            if activo_manual is False:
                payload["activo"] = False
            updated = sb.patch("eventos", {"id": f"eq.{existing_event_id}"}, payload)
            if not updated:
                raise RuntimeError(f"No se pudo actualizar evento id={existing_event_id} url={url_evento}")
            real_event_id = to_int(updated[0].get("id"))
        else:
            created = sb.insert("eventos", [payload], returning=True)
            if not created:
                raise RuntimeError(f"No se pudo crear evento url={url_evento}")
            real_event_id = to_int(created[0].get("id"))

        if not real_event_id:
            raise RuntimeError(f"Evento sin id retornado para url={url_evento}")
        temp_to_real_event_id[temp_event_id] = real_event_id
        # Texto original de la ticketera: tabla privada (sin acceso público), solo para clasificar.
        texto_fuente = clean(row.get("descripcion"))
        if texto_fuente:
            try:
                sb.insert(
                    "eventos_texto_fuente",
                    [{"evento_id": real_event_id, "descripcion": texto_fuente, "fuente": SOURCE_NAME}],
                    on_conflict="evento_id",
                    merge_duplicates=True,
                    returning=False,
                )
            except Exception as _exc:  # no detiene la sincronización
                print(f"[sync_{SOURCE_NAME}] WARNING texto fuente evento={real_event_id}: {_exc}")
        existing_categoria_by_event_id[real_event_id] = payload.get("categoria")
        existing_activo_by_event_id[real_event_id] = None if payload.get("activo") is None else bool(payload.get("activo"))
        existing_by_url[url_key] = real_event_id
        if source_event_id:
            existing_by_source_event_id[source_event_id.lower()] = real_event_id

    real_event_ids = sorted({v for v in temp_to_real_event_id.values() if v > 0})
    if not real_event_ids:
        print("WARNING: No se sincronizaron eventos.")
        return 0

    # 2) Borrar sedes/fechas previas de esos eventos para recrearlas limpias
    sedes_prev = sb.select(
        "eventos_municipios",
        {
            "select": "id,event_id",
            "event_id": f"in.{build_in_filter(real_event_ids)}",
            "limit": "5000",
        },
    )
    sedes_prev_ids = [to_int(r.get("id")) for r in sedes_prev if to_int(r.get("id")) > 0]
    if sedes_prev_ids:
        sb.delete(
            "eventoFechas",
            {"evento_municipio_id": f"in.{build_in_filter(sedes_prev_ids)}"},
        )
    sb.delete("eventos_municipios", {"event_id": f"in.{build_in_filter(real_event_ids)}"})

    # 3) Insertar sedes nuevas + resolver localidad_id
    temp_sede_to_real_sede: Dict[int, int] = {}
    for row in sedes:
        temp_event_id = to_int(row.get("event_id"))
        real_event_id = temp_to_real_event_id.get(temp_event_id)
        if not real_event_id:
            continue

        municipio_id = to_int(row.get("municipio_id"))
        lugar = clean(row.get("lugar"))
        direccion = clean(row.get("direccion"))
        if not municipio_id or not lugar:
            continue

        skip_localidad, skip_reason = should_skip_localidad_upsert(lugar, direccion)
        localidad_id = 0
        if skip_localidad:
            if skip_reason == "outside_pr_marker":
                sedes_sin_localidad_non_pr += 1
            else:
                sedes_sin_localidad_generica += 1
        else:
            cache_key = make_localidad_key(lugar, municipio_id)
            cache_hit = venues_cache.get(cache_key, {})
            cache_lat = to_float(cache_hit.get("latitud"))
            cache_lng = to_float(cache_hit.get("longitud"))
            cache_dir = clean(cache_hit.get("direccion"))
            cache_fuente = clean(cache_hit.get("fuente")) or "google_places"

            localidad_upsert = {
                "nombre": lugar,
                "municipio_id": municipio_id,
                "direccion_formateada": (direccion or cache_dir or None),
                "fuente_geocoding": "sync_ticketera",
                "estado_geocoding": "pendiente",
                "metadata": {"source": SOURCE_NAME},
            }
            if cache_lat is not None and cache_lng is not None:
                localidad_upsert["latitud"] = cache_lat
                localidad_upsert["longitud"] = cache_lng
                localidad_upsert["fuente_geocoding"] = cache_fuente
                localidad_upsert["estado_geocoding"] = "resuelto"
                localidad_upsert["confianza"] = 95
                sedes_localidad_con_coords += 1

            localidad_rows = sb.insert(
                "evento_localidades",
                [localidad_upsert],
                on_conflict="municipio_id,nombre_normalizado",
                merge_duplicates=True,
                returning=True,
            )
            if not localidad_rows:
                raise RuntimeError(f"No se pudo upsert localidad {municipio_id}|{lugar}")
            localidad_id = to_int(localidad_rows[0].get("id"))

        sede_payload = {
            "event_id": real_event_id,
            "municipio_id": municipio_id,
            "lugar": lugar,
            "direccion": direccion,
            "enlaceboletos": clean(row.get("enlaceboletos")) or None,
            "localidad_id": localidad_id or None,
        }
        sede_created = sb.insert("eventos_municipios", [sede_payload], returning=True)
        if not sede_created:
            raise RuntimeError(f"No se pudo crear sede evento={real_event_id} lugar={lugar}")
        real_sede_id = to_int(sede_created[0].get("id"))
        temp_sede_id = to_int(row.get("id"))
        if temp_sede_id and real_sede_id:
            temp_sede_to_real_sede[temp_sede_id] = real_sede_id

    # 4) Insertar fechas
    fechas_payload: List[dict] = []
    for row in fechas:
        temp_sede_id = to_int(row.get("evento_municipio_id"))
        real_sede_id = temp_sede_to_real_sede.get(temp_sede_id)
        if not real_sede_id:
            continue
        fecha = clean(row.get("fecha"))
        hora = clean(row.get("horainicio"))
        if not fecha or not hora:
            continue
        fechas_payload.append(
            {
                "evento_municipio_id": real_sede_id,
                "fecha": fecha,
                "horainicio": hora,
                "mismahora": to_bool(row.get("mismahora")),
            }
        )
    if fechas_payload:
        sb.insert("eventoFechas", fechas_payload, returning=False)

    # 5) Reemplazar boleterías Ticketera para estos eventos
    sb.delete(
        "eventos_boleterias",
        {
            "source": f"eq.{SOURCE_NAME}",
            "evento_id": f"in.{build_in_filter(real_event_ids)}",
        },
    )

    boleterias_payload: List[dict] = []
    for row in boleterias:
        temp_event_id = to_int(row.get("evento_id"))
        real_event_id = temp_to_real_event_id.get(temp_event_id)
        if not real_event_id:
            continue
        url_evento = clean(row.get("url_evento"))
        if not url_evento:
            continue
        boleterias_payload.append(
            {
                "evento_id": real_event_id,
                "source": SOURCE_NAME,
                "source_display": "Ticketera",
                "logo_key": SOURCE_NAME,
                "url_evento": url_evento,
                "prioridad": to_int(row.get("prioridad"), 10),
                "activo": to_bool(row.get("activo")) if clean(row.get("activo")) else True,
                "metadata": {"source_event_id": clean(row.get("source_event_id"))},
            }
        )
    if boleterias_payload:
        sb.insert("eventos_boleterias", boleterias_payload, returning=False)

    try:
        _desc_path = repo_root / EXPORT_DIR / "descartes_sync_ticketera.csv"
        _desc_path.parent.mkdir(parents=True, exist_ok=True)
        with _desc_path.open("w", newline="", encoding="utf-8") as _fh:
            _w = csv.DictWriter(_fh, fieldnames=["url", "nombre", "motivo"])
            _w.writeheader()
            _w.writerows(descartes_sync)
    except Exception as _exc:  # el registro nunca debe tumbar el sync
        print(f"[sync_ticketera] WARNING no se pudo guardar descartes: {_exc}")
    print(f"[sync_ticketera] eventos_upsert: {len(temp_to_real_event_id)}")
    print(f"[sync_ticketera] eventos_descartados_no_evento: {skipped_non_event}")
    print(f"[sync_ticketera] eventos_descartados_no_pr: {skipped_non_pr}")
    print(f"[sync_ticketera] sedes_sin_localidad_generica: {sedes_sin_localidad_generica}")
    print(f"[sync_ticketera] sedes_sin_localidad_no_pr: {sedes_sin_localidad_non_pr}")
    print(f"[sync_ticketera] sedes_localidad_con_coords: {sedes_localidad_con_coords}")
    print(f"[sync_ticketera] categorias_manual_preservadas: {categorias_manual_preservadas}")
    print(f"[sync_ticketera] sedes_insertadas: {len(temp_sede_to_real_sede)}")
    print(f"[sync_ticketera] fechas_insertadas: {len(fechas_payload)}")
    print(f"[sync_ticketera] boleterias_insertadas: {len(boleterias_payload)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(sync())
