#!/bin/bash
# Playwright MCP on one profile, headed on the container's screen. Over stdio
# by default (`docker exec -i <container> /opt/spike/mcp.sh`, which is how
# Ponos would start it next to its sessions), over HTTP with --port.
exec playwright-mcp \
  --config /opt/spike/playwright-mcp.json \
  --user-data-dir "/data/profiles/${PROFILE:-test}" \
  --output-dir /tmp/mcp-output \
  "$@"
