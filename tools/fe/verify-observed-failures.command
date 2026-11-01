#!/bin/sh
# User-run hidden-key prompt for two targeted checks; keeps the existing ledger.
FINDIXI_TASK_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
exec python3 "$FINDIXI_TASK_ROOT/tools/fe/evaluate-private-key.py" --verify-observed-failures
