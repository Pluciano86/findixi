"""User-run, authorized V2 batch; secret is piped privately, never put in argv/env/files."""
import getpass
import json
from pathlib import Path
import re
import subprocess
import sys
root = Path(__file__).resolve().parent
pre = subprocess.run(['node', str(root / 'verify-final-review-live.mjs'), '--preflight'], capture_output=True, text=True)
try:
    ready = json.loads(pre.stdout).get('ready') is True
except ValueError:
    ready = False
if not ready:
    raise SystemExit('No se inicia: hay una tanda previa, reserva o bloqueo que revisar. No repitas ni borres el ledger.')
if not sys.stdin.isatty():
    raise SystemExit('Abre el lanzador manualmente en Terminal para usar entrada oculta.')
print('FE V2: un solo turno para diagnosticar la revisión final. Mismo máximo acumulado US$2; reserva e historial conservados.')
print('Usa solamente la clave existente autorizada. No se mostrará ni se guardará.')
secret = getpass.getpass('Clave existente (entrada oculta): ').strip()
if not re.fullmatch(r'sk-[A-Za-z0-9_-]{20,}', secret):
    raise SystemExit('Formato inválido. No se inició consumo.')
child = subprocess.Popen(['node', str(root / 'verify-final-review-live.mjs'), '--approved-hidden-stdin'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
child.stdin.write(secret + '\n')
child.stdin.close()
for line in child.stdout:
    print(re.sub(r'sk-[A-Za-z0-9_-]{20,}', '[REDACTED]', line.replace(secret, '[REDACTED]')), end='', flush=True)
code = child.wait()
secret = None
print('\nTerminó. La clave no se escribió en archivos, argumentos ni historial. No reintentes si aparece un bloqueo; avisa el resultado sin enviar la clave.')
raise SystemExit(code)
