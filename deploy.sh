#!/bin/bash
# Puts this folder's world on your own server, in a container. Settings: deploy.conf (see deploy.conf.example)
set -euo pipefail
cd "$(dirname "$0")"
[ -f deploy.conf ] || { echo "First copy deploy.conf.example to deploy.conf and put in your own server."; exit 1; }
STORE= BUCKET=; . ./deploy.conf; : "${SITE:?}" "${HOST:?}" "${FOLDER:?}"
# the big files can live in Cloudflare R2, named after their content: send only those that are not there yet
if [ -n "$STORE" ]; then for f in bake/*.webp bake/*.bin music/*.flac; do
  n=$(basename "$f"); k=${n%.*}-$(shasum -a 256 "$f" | cut -c1-12).${n##*.}; case $n in *.webp) t=image/webp;; *.flac) t=audio/flac;; *) t=application/octet-stream;; esac
  [ "$(curl -sI -o /dev/null -w '%{http_code}' "$STORE/$k?check=$(date +%s)")" = 200 ] && continue
  echo "sending $k"; npx --yes wrangler@4 r2 object put "$BUCKET/$k" --file "$f" --ct $t --cc "public, max-age=31536000, immutable" --remote -y </dev/null >/dev/null 2>&1 || echo "  not sent: until it is, visitors get your server's copy. Sign in and run this again: npx wrangler@4 login --scopes account:read user:read workers:write zone:read"
done; fi
ssh "$HOST" "mkdir -p '$FOLDER'"
rsync -az --delete --exclude='.*' src vendor bake music docker index.html Dockerfile docker-compose.yml "$HOST:$FOLDER/"
rsync -az .dockerignore "$HOST:$FOLDER/"
ssh "$HOST" "cd '$FOLDER' && STORE='$STORE' docker compose up -d --build --wait --quiet-pull && docker ps --filter name=neon-forest --format '{{.Names}} {{.Status}}'"
# the page works either way, but say so if the far copies cannot be used by it
[ -z "$STORE" ] || for a in $(curl -s --compressed "$SITE/$(curl -s "$SITE/" | grep -oE 'src-[0-9a-f]+' | head -1)/load.js" | grep -oE "$STORE/[a-zA-Z0-9._-]+"); do
  curl -s -o /dev/null -H "Origin: $SITE" -w "${a##*/} %{http_code} %{size_download} bytes, %{time_total} s\n" "$a"
done
