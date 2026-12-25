# A bare machine to install Ponos on: what a Ubuntu has, plus a systemd to be PID 1 of when
# the proof wants one. No Node, and no Python but where the scenario is about leaving it.
FROM ubuntu:24.04
ARG PYTHON=""
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update -qq \
 && apt-get install -y -qq --no-install-recommends ca-certificates curl git procps sudo systemd systemd-sysv dbus-user-session libpam-systemd $PYTHON >/dev/null \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --shell /bin/bash ponos
