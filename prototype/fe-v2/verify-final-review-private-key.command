#!/bin/sh
FE_V2_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec python3 "$FE_V2_ROOT/verify-final-review-hidden-key.py"
