"""Use an existing key for the approved, capped test without saving the key."""
import getpass
import json
import os
from pathlib import Path
import re
import subprocess
import sys

if sys.argv[1:] not in ([], ['--verify-observed-failures']):
    raise SystemExit('Modo de evaluación no permitido.')

root = Path(__file__).resolve().parents[2]
# Check the durable freeze before requesting a secret. This never resets it.
ledger = root / 'evidence/live-budget-ledger.json'
if ledger.exists():
    try:
        state = json.loads(ledger.read_text())
        if not isinstance(state, dict) or state.get('pending') or state.get('stopped'):
            print('El registro de gasto tiene una operación incierta o un bloqueo.')
            print('No introduzcas la clave ni repitas la prueba; primero hay que revisar ese registro.')
            raise SystemExit(3)
    except (OSError, ValueError):
        print('No se pudo verificar el registro de gasto. No se solicitó la clave ni se inició ninguna llamada.')
        raise SystemExit(3)

# This subprocess only reads the sanitized ledger and performs local arithmetic.
# It never imports the evaluator or sends HTTP.
preflight = subprocess.run(['node', str(root / 'tools/fe/plan-count-retry.mjs')], cwd=root,
                           stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
try:
    plan = json.loads(preflight.stdout)
except ValueError:
    print('No se pudo comprobar el presupuesto. No se solicitó la clave.')
    raise SystemExit(3)
if sys.argv[1:] != ['--verify-observed-failures'] or not plan.get('ready') or plan.get('limitUSD') != 2:
    print('El presupuesto o el alcance no permite iniciar estas dos verificaciones.')
    raise SystemExit(3)

if not sys.stdin.isatty():
    print('Abre este lanzador en Terminal: necesita entrada oculta interactiva.')
    raise SystemExit(2)

print('Findixi: revisión de dos fallos observados.' if sys.argv[1:] else 'Findixi: cuatro conversaciones de prueba.')
print('Tope TOTAL acumulado US$2.00; conserva el consumo de todos los intentos.')
print('Solo consultas ficticias y catálogo público. No publica ni cambia datos.')
print('Usa la clave OpenAI existente. No se mostrará ni se guardará.')
secret = getpass.getpass('Clave existente de Findixi (entrada oculta): ').strip()
if not re.fullmatch(r'sk-[A-Za-z0-9_-]{20,}', secret):
    print('La entrada no tiene un formato válido. No se inició la prueba.')
    raise SystemExit(2)

env = {k: os.environ[k] for k in ('PATH', 'TMPDIR', 'LANG', 'LC_ALL') if k in os.environ}
env.update(OPENAI_KEY=secret, FE_LIVE_EVAL_APPROVED='YES', FE_OPENAI_MODEL='gpt-5.4-mini-2026-03-17')
child = subprocess.Popen(['node', str(root / 'tools/fe/evaluate-live.mjs'), *sys.argv[1:]], cwd=root,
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
