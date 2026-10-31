"""Use an existing key for the approved, capped test without saving the key."""
import getpass
import os
from pathlib import Path
import re
import subprocess
import sys

if not sys.stdin.isatty():
    print('Abre este lanzador en Terminal: necesita entrada oculta interactiva.')
    raise SystemExit(2)

root = Path(__file__).resolve().parents[2]
print('Findixi: cuatro conversaciones de prueba. Tope combinado US$0.50.')
print('Solo consultas ficticias y catálogo público. No publica ni cambia datos.')
print('Usa la clave OpenAI existente. No se mostrará ni se guardará.')
secret = getpass.getpass('Clave existente de Findixi (entrada oculta): ').strip()
if not re.fullmatch(r'sk-[A-Za-z0-9_-]{20,}', secret):
    print('La entrada no tiene un formato válido. No se inició la prueba.')
    raise SystemExit(2)

env = {k: os.environ[k] for k in ('PATH', 'TMPDIR', 'LANG', 'LC_ALL') if k in os.environ}
env.update(OPENAI_KEY=secret, FE_LIVE_EVAL_APPROVED='YES', FE_OPENAI_MODEL='gpt-5.4-mini-2026-03-17')
child = subprocess.Popen(['node', str(root / 'tools/fe/evaluate-live.mjs')], cwd=root,
                         env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True)
for line in child.stdout:
    safe = line.replace(secret, '[REDACTED]')
    print(re.sub(r'sk-[A-Za-z0-9_-]{20,}', '[REDACTED]', safe), end='', flush=True)
code = child.wait()
secret = None
env.clear()
print('\nEl proceso terminó; la clave no se escribió en archivos ni historial.')
print('Puedes cerrar esta ventana.')
raise SystemExit(code)
