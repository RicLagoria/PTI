#!/usr/bin/env bash
# Para la demo en vivo de PDC: manda un pedido por vez al gateway, sin parar, y
# muestra qué réplica de cliente-api lo atendió. Mientras corre, desde otra
# terminal se baja o se mata una réplica y se ve cómo el tráfico se reparte
# entre las que quedan sin que ningún pedido falle. Ctrl+C corta y resume.
#
#   bash despliegue/pdc/mirar-balanceo.sh          (un pedido cada 0,5 s)
#   PAUSA=0.2 bash despliegue/pdc/mirar-balanceo.sh
#
# Columnas: hora, código HTTP, cuánto tardó y réplica. "a -> b" quiere decir que el gateway
# probó la réplica a, la encontró caída y reintentó en b: el usuario no lo nota.
set -uo pipefail
cd "$(dirname "$0")/.."
CERT=nginx/certs/agrovision.crt
PAUSA="${PAUSA:-0.5}"
VERDE=$'\e[32m'; ROJO=$'\e[31m'; AMARILLO=$'\e[33m'; GRIS=$'\e[90m'; NORMAL=$'\e[0m'

TOKEN=$(curl -s --cacert "$CERT" -X POST -H "Content-Type: application/json" \
  -d '{"usuario":"lector","contrasena":"Lector2026!"}' https://localhost/api/auth/login \
  | tr -d '\r' | sed -nE 's/.*"token" *: *"([^"]+)".*/\1/p')
if [ -z "$TOKEN" ]; then
  echo "No se pudo entrar como 'lector': ¿está arriba el gateway, o respondió 429?" >&2
  exit 1
fi

# IP:puerto -> nombre corto de la réplica (api-1, api-2...). Se actualiza seguido
# porque una réplica nueva puede traer otra IP; no se vacía, porque una réplica
# bajada pierde la IP y el gateway la sigue nombrando por la vieja.
declare -A NOMBRE
mapear() {
  local id nombre ip
  for id in $(docker ps -aq --filter label=com.docker.compose.service=cliente-api); do
    read -r nombre ip <<< "$(docker inspect -f '{{.Name}} {{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$id")"
    [ -n "$ip" ] && NOMBRE["$ip:8000"]="api-${nombre##*-}"
  done
}
traducir() {
  local salida="" parte
  IFS=',' read -ra partes <<< "$1"
  for parte in "${partes[@]}"; do
    salida+="${salida:+ -> }${NOMBRE[$parte]:-$parte}"
  done
  echo "$salida"
}

declare -A CUENTA
ok=0; mal=0; reintentos=0
resumen() {
  echo
  echo "Pedidos OK: $ok   con error: $mal   que saltaron de réplica: $reintentos"
  for r in $(printf '%s\n' "${!CUENTA[@]}" | sort); do
    printf '  %-8s atendió %d\n' "$r" "${CUENTA[$r]}"
  done
  exit 0
}
trap resumen INT

mapear
n=0
while true; do
  n=$((n + 1))
  [ $((n % 10)) -eq 0 ] && mapear
  # La última línea que agrega -w es el tiempo total; el awk la toma como "t".
  read -r codigo tiempo replica <<< "$(curl -s --max-time 10 --cacert "$CERT" -o /dev/null -D - \
    -w 'TIEMPO %{time_total}\n' -H "Authorization: Bearer $TOKEN" https://localhost/api/imagenes \
    | tr -d '\r' | awk '/^HTTP/{c=$2} /^TIEMPO /{t=$2} tolower($0) ~ /^x-atendido-por:/{sub(/^[^:]*: */, ""); gsub(/ /, ""); r=$0} END{printf "%s %d %s\n", c, t * 1000, r}')"
  hora=$(date +%H:%M:%S)
  if [ "${codigo:-}" = "200" ]; then
    ok=$((ok + 1))
    nombre=$(traducir "$replica")
    final="${nombre##* -> }"
    CUENTA[$final]=$(( ${CUENTA[$final]:-0} + 1 ))
    if [[ "$replica" == *,* ]]; then
      reintentos=$((reintentos + 1))
      echo "${GRIS}$hora${NORMAL} ${VERDE}200${NORMAL} $(printf '%5d ms' "$tiempo") ${AMARILLO}$nombre  (reintento en otra réplica)${NORMAL}"
    else
      echo "${GRIS}$hora${NORMAL} ${VERDE}200${NORMAL} $(printf '%5d ms' "$tiempo") $nombre"
    fi
  else
    mal=$((mal + 1))
    echo "${GRIS}$hora${NORMAL} ${ROJO}${codigo:-sin respuesta} ERROR${NORMAL} $(printf '%5d ms' "${tiempo:-0}") $(traducir "${replica:-}")"
  fi
  sleep "$PAUSA"
done
