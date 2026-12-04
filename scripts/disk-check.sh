#!/usr/bin/env bash
# Disk check: stop when the disk has too little free space.
# A full disk stops the computer, and "make check" builds many Docker images.
# Usage: scripts/disk-check.sh <minimum free GB> [path]
# The default path is the Docker data folder. If Docker does not answer, the path is "/".
set -euo pipefail

min_gb=$1
path=${2:-$(docker info --format '{{.DockerRootDir}}' 2> /dev/null || echo /)}
[ -e "$path" ] || path=/

free_kb=$(df -Pk "$path" | awk 'NR == 2 { print $4 }')
free_gb=$((free_kb / 1024 / 1024))

if [ "$free_gb" -lt "$min_gb" ]; then
  echo "Disk check: only $free_gb GB free on $path. You need $min_gb GB or more." >&2
  echo "Run \"make clean-docker\", or \"docker system df\" to see what uses the space." >&2
  exit 1
fi
echo "Disk check: $free_gb GB free on $path."
