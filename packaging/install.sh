#!/bin/sh
# Where the installer was while the root of the repository held the Python's: the notes of
# 2.0.0 give this address. It hands over to `install.sh`, with whatever was set for it.
set -eu
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/install.sh | sh -s -- "$@"
