#!/usr/bin/env python3
"""Chequeo de salud de la sincronización de eventos (último paso del workflow).

1. Sube a Supabase la lista de eventos descartados (por el scraper y por el sync),
   con su motivo, a la tabla `eventos_sync_descartes`.
2. Ejecuta el mantenimiento (`fn_eventos_mantenimiento`): desactiva eventos cuyas
   fechas ya pasaron y reactiva los que vuelvan a tener fechas futuras.
3. Guarda un resumen de la corrida en `eventos_sync_corridas`.
4. Falla (exit 1) si algo anda mal, para que GitHub envíe el correo de aviso:
   - alguna boletería trajo 0 eventos, o
   - no ha entrado ningún evento nuevo en las últimas 48 horas.
"""
from __future__ import annotations

import csv
import json
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional

FUENTES = ["prticket", "ticketera", "pietix"]
HORAS_SIN_NUEVOS = 48


def load_env_file(path: Path) -> Dict[str, str]:
    data: Dict[str, str] = {}
    if not path.exists():
        return data
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        data[k.strip()] = v.strip().strip('"').strip("'")
    return data


class Supabase:
    def __init__(self, url: str, key: str) -> None:
        self.base = url.rstrip("/") + "/rest/v1"
        self.key = key

    def req(self, method: str, path: str, query: Optional[Dict[str, str]] = None,
            body=None, prefer: str = "", count: bool = False):
        url = f"{self.base}/{path}"
        if query:
            url += "?" + urllib.parse.urlencode(query)
        headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
        }
        prefs = [p for p in [prefer, "count=exact" if count else ""] if p]
        if prefs:
            headers["Prefer"] = ",".join(prefs)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        r = urllib.request.Request(url, data=data, headers=headers, method=method)
        with urllib.request.urlopen(r, timeout=60) as resp:
            raw = resp.read().decode("utf-8") or "null"
            total = None
            cr = resp.headers.get("Content-Range")
            if cr and "/" in cr:
                try:
                    total = int(cr.split("/")[-1])
                except ValueError:
                    total = None
            return json.loads(raw), total


def leer_csv(path: Path) -> List[dict]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def main() -> int:
    repo_root = Path(__file__).resolve().parents[3]
    env: Dict[str, str] = {}
    env.update(load_env_file(repo_root / ".env"))
    env.update(load_env_file(repo_root / ".env.local"))
    env.update(os.environ)
    url = (env.get("SUPABASE_URL") or "").strip()
    key = (env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not url or not key:
        print("ERROR: Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY", file=sys.stderr)
        return 1
    sb = Supabase(url, key)

    problemas: List[str] = []
    resumen: Dict[str, dict] = {}

    # Pasos del workflow que fallaron (GitHub pasa el resultado de cada paso)
    for k, v in sorted(env.items()):
        if k.startswith("PASO_") and v and v not in ("success", "skipped"):
            problemas.append(f"Falló el paso {k[5:].lower()} ({v})")

    # 1) Descartados
    for fuente in FUENTES:
        carpeta = repo_root / "exports" / fuente
        eventos_csv = leer_csv(carpeta / f"eventos_{fuente}.csv")
        filas: Dict[tuple, dict] = {}
        for etapa, nombre_archivo in (("scraper", f"no_dated_items_{fuente}.csv"),
                                      ("sync", f"descartes_sync_{fuente}.csv")):
            for r in leer_csv(carpeta / nombre_archivo):
                u = (r.get("url") or "").strip()
                motivo = (r.get("motivo") or "").strip()[:300]
                if not u:
                    continue
                filas[(u, motivo)] = {
                    "source": fuente,
                    "etapa": etapa,
                    "url": u,
                    "nombre": (r.get("nombre") or "").strip()[:300],
                    "motivo": motivo,
                    "ultima_vez": _hace_horas(0),
                }
        lote = list(filas.values())
        if lote:
            try:
                sb.req("POST", "eventos_sync_descartes",
                       {"on_conflict": "source,url,motivo"}, lote,
                       prefer="resolution=merge-duplicates,return=minimal")
            except Exception as exc:  # no tumbar el chequeo por esto
                print(f"[salud] WARNING no se pudieron guardar descartes de {fuente}: {exc}")
        resumen[fuente] = {"eventos_csv": len(eventos_csv), "descartados": len(lote)}
        print(f"[salud] {fuente}: {len(eventos_csv)} eventos leídos, {len(lote)} descartados")
        if len(eventos_csv) == 0:
            problemas.append(f"{fuente} trajo 0 eventos (¿cambió la página o se cayó el scraper?)")

    # 2) Mantenimiento: eventos pasados / reactivados / posibles duplicados
    mant = {}
    try:
        mant, _ = sb.req("POST", "rpc/fn_eventos_mantenimiento", body={})
        print(f"[salud] mantenimiento: {json.dumps(mant, ensure_ascii=False)}")
    except Exception as exc:
        print(f"[salud] WARNING mantenimiento falló: {exc}")

    # 3) ¿Entraron eventos nuevos en las últimas 48 horas?
    nuevos = None
    try:
        _, nuevos = sb.req("GET", "eventos", {
            "select": "id",
            "creado": "gte." + _hace_horas(HORAS_SIN_NUEVOS),
            "limit": "1",
        }, count=True)
    except Exception as exc:
        print(f"[salud] WARNING no se pudo contar eventos nuevos: {exc}")
    print(f"[salud] eventos nuevos en {HORAS_SIN_NUEVOS}h: {nuevos}")
    if nuevos == 0:
        problemas.append(f"No ha entrado ningún evento nuevo en {HORAS_SIN_NUEVOS} horas")

    # 4) Guardar la corrida
    try:
        sb.req("POST", "eventos_sync_corridas", body={
            "ok": not problemas,
            "nuevos_48h": nuevos,
            "resumen": resumen,
            "mantenimiento": mant,
            "problemas": problemas,
        }, prefer="return=minimal")
    except Exception as exc:
        print(f"[salud] WARNING no se pudo guardar la corrida: {exc}")

    if problemas:
        print("::error::" + " | ".join(problemas))
        return 1
    print("[salud] Todo bien ✅")
    return 0


def _hace_horas(horas: int) -> str:
    from datetime import datetime, timedelta, timezone
    return (datetime.now(timezone.utc) - timedelta(hours=horas)).replace(microsecond=0).isoformat()


if __name__ == "__main__":
    sys.exit(main())
