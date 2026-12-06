#!/usr/bin/env bash
# Launches the app with an Electron binary stored on a filesystem that allows execution.
# (This project lives on a vfat volume, where node_modules/electron cannot be executed.)
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERSION="37.10.3"
ELECTRON_DIR="${HOME}/.cache/coordslab/electron-${VERSION}"
ZIP="${HOME}/.cache/electron/electron-v${VERSION}-linux-x64.zip"

if [ ! -x "${ELECTRON_DIR}/electron" ]; then
  if [ ! -f "${ZIP}" ]; then
    ZIP="/tmp/electron-v${VERSION}.zip"
    curl -L -o "${ZIP}" "https://github.com/electron/electron/releases/download/v${VERSION}/electron-v${VERSION}-linux-x64.zip"
  fi
  mkdir -p "${ELECTRON_DIR}"
  unzip -q -o "${ZIP}" -d "${ELECTRON_DIR}"
  chmod +x "${ELECTRON_DIR}/electron"
fi

exec "${ELECTRON_DIR}/electron" --no-sandbox "${APP_DIR}" "$@"
