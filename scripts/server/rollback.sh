#!/usr/bin/env bash
# 轻记 LightLedger — 服务器端回滚脚本（由 GitHub Actions rollback.yml 远程执行）
# 用法：
#   bash rollback.sh previous          # 回滚到 previous_tag 记录的上一版本
#   bash rollback.sh <40位提交SHA>      # 回滚到指定镜像 light-ledger:<SHA>
set -euo pipefail

TARGET_ARG="${1:-previous}"
APP_DIR="${APP_DIR:-/opt/light-ledger}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-60}"

cd "$APP_DIR"
if [ ! -f .env ]; then
  echo "ERROR: $APP_DIR/.env 不存在"
  exit 1
fi

ENV_APP_PORT="$(grep -E '^APP_PORT=' .env | tail -n 1 | cut -d= -f2 || true)"
APP_PORT="${APP_PORT:-${ENV_APP_PORT:-3000}}"

CURRENT_TAG="$(cat "$APP_DIR/current_tag" 2>/dev/null || true)"

if [ "$TARGET_ARG" = "previous" ]; then
  TARGET_TAG="$(cat "$APP_DIR/previous_tag" 2>/dev/null || true)"
  if [ -z "$TARGET_TAG" ]; then
    echo "ERROR: 没有 previous_tag 记录，无法回滚到上一版本；可显式指定镜像 tag"
    exit 1
  fi
else
  case "$TARGET_ARG" in
    light-ledger:*) TARGET_TAG="$TARGET_ARG" ;;
    *) TARGET_TAG="light-ledger:${TARGET_ARG}" ;;
  esac
fi

if ! docker image inspect "$TARGET_TAG" >/dev/null 2>&1; then
  echo "ERROR: 本机不存在镜像 ${TARGET_TAG}"
  echo "当前可用镜像："
  docker images --format '{{.Repository}}:{{.Tag}}' | grep '^light-ledger:' || true
  exit 1
fi

echo "==> 回滚：${CURRENT_TAG:-无} -> ${TARGET_TAG}"
IMAGE_TAG="$TARGET_TAG" docker compose up -d --no-build

echo "==> 等待健康检查"
deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
healthy=0
while [ "$(date +%s)" -lt "$deadline" ]; do
  body="$(curl -fsS --max-time 3 "http://127.0.0.1:${APP_PORT}/health" 2>/dev/null || true)"
  if echo "$body" | grep -q '"status":"ok"'; then
    echo "健康检查通过: $body"
    healthy=1
    break
  fi
  sleep 2
done

if [ "$healthy" -ne 1 ]; then
  echo "ERROR: 回滚后健康检查仍失败"
  docker compose logs --tail=80 app || true
  exit 1
fi

if [ -n "$CURRENT_TAG" ]; then
  echo "$CURRENT_TAG" > "$APP_DIR/previous_tag"
fi
echo "$TARGET_TAG" > "$APP_DIR/current_tag"
echo "回滚完成：线上当前版本 ${TARGET_TAG}"
