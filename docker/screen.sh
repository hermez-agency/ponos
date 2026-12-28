#!/bin/sh
# The container's screen: TigerVNC's Xvnc is the X server and the VNC server at
# once — one process instead of Xvfb plus x11vnc scraping it. It listens to
# localhost only and asks no password: nobody reaches it but what runs beside
# it — websockify, and the console, which relays it to whoever its Machine page
# lets in (`server/machine/`) —, never a published VNC port. -AcceptSetDesktopSize lets
# noVNC's `resize=remote` give the screen the size of the tab.
set -eu

display=${DISPLAY:-:1}
number=${display#:}

# A display left by a stopped container, or by an Xvnc that died: Xvnc refuses
# to start on it.
rm -f "/tmp/.X${number}-lock" "/tmp/.X11-unix/X${number}"

exec Xvnc "$display" -geometry "${PONOS_DESKTOP_GEOMETRY:-1600x1000}" -depth 24 \
    -localhost -SecurityTypes None -AlwaysShared -AcceptSetDesktopSize
