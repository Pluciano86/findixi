#!/bin/sh
# User-run launcher. The key is read by Python from a hidden Terminal prompt.
FINDIXI_TASK_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
exec python3 "$FINDIXI_TASK_ROOT/tools/fe/evaluate-private-key.py"
