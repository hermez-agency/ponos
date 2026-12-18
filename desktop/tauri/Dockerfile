# The desktop app's build, for a machine without Rust or the -dev packages:
#
#   docker build -t ponos-desktop-build desktop/tauri
#   docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/desktop/tauri:/src" \
#     ponos-desktop-build
#
# Ubuntu 24.04 rather than the newest: an AppImage and a .deb run on the
# glibc they were linked against and every later one, so the oldest Ubuntu
# still supported is the widest reach. The bundles land in
# src-tauri/target/release/bundle/, owned by whoever ran the container.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential ca-certificates curl file pkg-config \
      libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev \
      libssl-dev libxdo-dev xdg-utils \
      nodejs npm \
    && rm -rf /var/lib/apt/lists/*

# Rust where any user can run it: the container runs as the caller's uid, so
# that nothing it writes in the mounted tree belongs to root.
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
RUN curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable \
    && chmod -R a+rwX /opt/rustup /opt/cargo

# Cargo's registry and npm's cache in the mounted tree, writable by the caller.
ENV CARGO_HOME=/src/.cargo npm_config_cache=/src/.npm HOME=/src APPIMAGE_EXTRACT_AND_RUN=1
WORKDIR /src
CMD ["sh", "-c", "npm ci --no-audit --no-fund && npm run build"]
