"""Clasificador de categorías de eventos (compartido por PRticket, Ticketera y PieTix).

Antes, palabras sueltas en la descripción ("experiencia", "magia", "relaciones")
mandaban conciertos y comedias a categorías raras. Ahora:
- El título y la categoría de la boletería pesan mucho más que la descripción.
- Se buscan palabras completas (no pedazos de otras palabras).
- Categorías especiales (Magia, Experiencia) necesitan señal en el título.
- Si no hay señal suficiente, se usa "Otro".
"""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Dict, Iterable, Optional, Set

_REGLAS_PATH = Path(__file__).with_name("reglas_categorias_eventos.json")
_REGLAS: Optional[dict] = None


def _reglas() -> dict:
    global _REGLAS
    if _REGLAS is None:
        _REGLAS = json.loads(_REGLAS_PATH.read_text(encoding="utf-8"))
    return _REGLAS


def _norm(texto: str) -> str:
    t = unicodedata.normalize("NFD", str(texto or "").lower())
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    t = re.sub(r"[^a-z0-9ñ]+", " ", t)
    return " " + re.sub(r"\s+", " ", t).strip() + " "


def _tiene(texto_norm: str, palabra: str) -> bool:
    return (" " + _norm(palabra).strip() + " ") in texto_norm


def _limpiar_descripcion(descripcion: str) -> str:
    reglas = _reglas()
    frases = re.split(r"(?<=[.!?])\s+", str(descripcion or ""))
    buenas = [f for f in frases if not any(b in f.lower() for b in reglas["boilerplate"])]
    return " ".join(buenas)[:700]


def puntuar_evento(nombre: str, descripcion: str = "", lugar: str = "", categoria_origen: str = "") -> Dict[int, float]:
    reglas = _reglas()
    t = _norm(nombre)
    d = _norm(_limpiar_descripcion(descripcion))
    v = _norm(lugar)
    o = _norm(categoria_origen)
    puntos: Dict[int, float] = {}
    for cid, cat in reglas["categories"].items():
        factor = float(reglas.get("desc_factor", {}).get(cid, 1))
        s = ds = dw = 0.0
        for kw in cat.get("strong", []):
            if _tiene(t, kw):
                s += 4
            if not cat.get("title_only") and _tiene(d, kw):
                ds += 1.5
        for kw in cat.get("weak", []):
            if _tiene(t, kw):
                s += 2
            if not cat.get("title_only") and _tiene(d, kw):
                dw += 0.5
        for kw in cat.get("title_only_strong", []):
            if _tiene(t, kw):
                s += 2
        for kw in reglas.get("venues", {}).get(cid, []):
            if _tiene(v, kw) or _tiene(d, kw):
                s += 1.5
        for kw in reglas.get("source_labels", {}).get(cid, []):
            if _tiene(o, kw):
                s += 3
                break
        s += (min(ds, 3) + min(dw, 1.5)) * factor
        puntos[int(cid)] = s
    return puntos


def clasificar_evento(
    nombre: str,
    descripcion: str = "",
    lugar: str = "",
    categoria_origen: str = "",
    ids_validos: Optional[Iterable[int]] = None,
) -> int:
    """Devuelve el id de categoriaEventos para el evento."""
    reglas = _reglas()
    otro_id = int(reglas["otro_id"])
    validos: Optional[Set[int]] = set(int(i) for i in ids_validos) if ids_validos is not None else None
    puntos = puntuar_evento(nombre, descripcion, lugar, categoria_origen)
    mejor, mejor_puntos = None, 0.0
    for cid in reglas["order"]:
        cid = int(cid)
        if validos is not None and cid not in validos:
            continue
        if puntos.get(cid, 0) > mejor_puntos:
            mejor, mejor_puntos = cid, puntos[cid]
    if mejor is None or mejor_puntos < 1:
        return otro_id
    return mejor


if __name__ == "__main__":  # prueba rápida
    pruebas = [
        ("Mal Gusto Stand-Up Comedy", "Una noche llena de comedia y una experiencia única"),
        ("Tributo Sinfónico a Franco De Vita", "una experiencia mágica"),
        ("Magia, Magia", "exponentes de la magia puertorriqueña"),
        ("El Cascanueces 2026", "Ballet Concierto presenta la magia de la Navidad"),
        ("Puerto Rico Burger Festival 2026", "El festival de hamburguesas"),
        ("Vaqueros de Bayamón - Semifinal BSN 2026", ""),
        ("KASKADE", "EVENT RULES Admission is for adults 18+ only."),
    ]
    for n, desc in pruebas:
        print(n, "->", clasificar_evento(n, desc))
