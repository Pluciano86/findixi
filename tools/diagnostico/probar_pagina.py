#!/usr/bin/env python3
"""Abre páginas de Findixi como un iPhone y guarda errores, memoria y una foto. Solo lectura."""
import asyncio, json, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path(__file__).resolve().parent / "out"
URLS = [u.strip() for u in (os.environ.get("URLS") or "").split(",") if u.strip()]

async def main():
    OUT.mkdir(exist_ok=True)
    rep = []
    async with async_playwright() as p:
        b = await p.webkit.launch()
        ctx = await b.new_context(**p.devices["iPhone 13"])
        for i, url in enumerate(URLS):
            pg = await ctx.new_page()
            r = {"url": url, "consola": [], "errores": [], "navegaciones": [], "fallidas": []}
            pg.on("console", lambda m, r=r: r["consola"].append(f"{m.type}: {m.text[:200]}") if m.type in ("error", "warning") else None)
            pg.on("pageerror", lambda e, r=r: r["errores"].append(str(e)[:300]))
            pg.on("framenavigated", lambda f, r=r: r["navegaciones"].append(f.url) if f == pg.main_frame else None)
            pg.on("requestfailed", lambda q, r=r: r["fallidas"].append(f"{q.failure} {q.url[:120]}"))
            pg.on("crash", lambda *_ , r=r: r.setdefault("crash", True))
            try:
                await pg.goto(url, wait_until="domcontentloaded", timeout=45000)
                for _ in range(6):
                    await pg.wait_for_timeout(2500)
                    await pg.evaluate("window.scrollBy(0, 1500)")
                r["imagenes"] = await pg.evaluate("""() => [...document.images].filter(i=>i.complete&&i.naturalWidth).map(i=>i.naturalWidth*i.naturalHeight).reduce((a,b)=>a+b,0)""")
                r["num_imagenes"] = await pg.evaluate("document.images.length")
                r["megapixeles_imagenes"] = round(r["imagenes"] / 1e6, 1)
                r["mas_grandes"] = await pg.evaluate("""() => [...document.images].filter(i=>i.naturalWidth).sort((a,b)=>b.naturalWidth*b.naturalHeight-a.naturalWidth*a.naturalHeight).slice(0,8).map(i=>i.naturalWidth+'x'+i.naturalHeight+' '+(i.currentSrc||i.src).slice(-70))""")
                r["titulo"] = await pg.title()
                await pg.screenshot(path=str(OUT / f"pagina-{i}.png"), full_page=False)
            except Exception as e:
                r["error_carga"] = str(e)[:300]
            r["consola"] = r["consola"][:40]; r["fallidas"] = r["fallidas"][:30]
            rep.append(r)
            await pg.close()
        await b.close()
    (OUT / "reporte.json").write_text(json.dumps(rep, ensure_ascii=False, indent=2))
    print(json.dumps(rep, ensure_ascii=False, indent=2))

asyncio.run(main())
