#!/usr/bin/env bash
set -eu

if [ "$#" -ne 1 ]; then
  printf '%s\n' '사용법: scripts/loop.sh "작업 설명"' >&2
  exit 2
fi

exec node "$(dirname -- "${BASH_SOURCE[0]}")/loop.mjs" "$1"
