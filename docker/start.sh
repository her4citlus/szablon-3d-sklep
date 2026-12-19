#!/bin/sh
# Start sklepu w kontenerze (Dockerfile, CMD). Kolejność jak na serwerze bez Dockera:
# aktualizacja bazy (migracje), budowanie (tylko gdy trzeba), uruchomienie.
set -eu
cd /app

echo "[sklep] Aktualizacja bazy: kopia i zaległe migracje (corepack pnpm aktualizuj)"
corepack pnpm aktualizuj

# Budujemy przy pierwszym starcie kontenera, po nowym obrazie i po zmianie adresu sklepu.
ZNACZNIK=.next/zbudowano-dla.txt
OCZEKIWANY="$(cat .wersja-obrazu) ${NEXT_PUBLIC_SERVER_URL:-}"
if [ ! -f .next/BUILD_ID ] || [ "$(cat "$ZNACZNIK" 2>/dev/null || true)" != "$OCZEKIWANY" ]; then
  echo "[sklep] Budowanie sklepu: kilka minut, tylko przy pierwszym starcie i po zmianach"
  corepack pnpm build
  printf '%s' "$OCZEKIWANY" > "$ZNACZNIK"
fi

echo "[sklep] Start na porcie 3210"
# exec: sygnał zatrzymania z Dockera trafia wprost do sklepu.
NODE_OPTIONS=--no-deprecation exec node node_modules/next/dist/bin/next start -p 3210 -H 0.0.0.0
