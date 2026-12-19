# Obraz sklepu dla Dockera. Opis i komendy: docs/WDROZENIE.md, „Uruchomienie w Dockerze”.
#
# Sklep buduje się przy PIERWSZYM starcie kontenera (docker/start.sh), a nie w obrazie, bo:
# - strony główna, regulamin i kontakt są przy budowaniu wypełniane danymi z bazy, a baza leży
#   w wolumenie, którego podczas budowania obrazu nie ma;
# - adres sklepu (NEXT_PUBLIC_SERVER_URL) trafia do zbudowanej wersji, a podajesz go w .env.
# Dlatego obraz ma pełne biblioteki (także te do budowania) i pierwszy start trwa kilka minut.

# --- Etap 1: biblioteki (z pnpm-lock.yaml, dokładnie te wersje) ---
FROM node:24-bookworm-slim AS biblioteki
ENV COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate && chmod -R a+rX /opt/corepack
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
RUN corepack pnpm install --frozen-lockfile

# --- Etap 2: obraz do uruchomienia ---
FROM node:24-bookworm-slim AS sklep
ENV COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL=file:/app/baza/sklep.db
COPY --from=biblioteki /opt/corepack /opt/corepack
RUN corepack enable
WORKDIR /app
# Kod i biblioteki należą do zwykłego użytkownika `node` (bez uprawnień roota).
COPY --chown=node:node --from=biblioteki /app/node_modules ./node_modules
COPY --chown=node:node . .
# Katalogi na dane z wolumenów (baza, zdjęcia, modele 3D, pliki z zapytań o druk, kopie) i na wynik
# budowania. Katalog musi istnieć w obrazie z właścicielem `node`, inaczej nowy wolumen należy do roota.
RUN mkdir -p baza public/media public/modele3d dane/zapytania-o-druk kopie .next \
    && chown -R node:node baza public/media public/modele3d dane/zapytania-o-druk kopie .next \
    && chmod +x docker/start.sh \
    && date -u +%Y%m%d%H%M%S > .wersja-obrazu
USER node
EXPOSE 3210
# Długi czas startu: przy pierwszym uruchomieniu sklep się buduje.
HEALTHCHECK --interval=30s --timeout=10s --start-period=20m --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3210/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["docker/start.sh"]
