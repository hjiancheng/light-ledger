#!/usr/bin/env bash
# 轻记 LightLedger — 服务器端部署脚本（由 GitHub Actions 通过 SSH 远程执行）
# 用法：bash deploy.sh <git-commit-sha>
# 行为：拉取指定提交 → 构建带 SHA 标签的镜像 → 启动 → 等待 /health → 失败自动回滚到上一版本
set -euo pipefail

SHA="${1:-}"
if [ -z "$SHA" ]; then
  echo "用法: deploy.sh <git-commit-sha>"
  exit 1
fi

APP_DIR="${APP_DIR:-/opt/light-ledger}"
APP_BRANCH="${APP_BRANCH:-main}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-60}"

cd "$APP_DIR"
if [ ! -f .env ]; then
  echo "ERROR: $APP_DIR/.env 不存在，请先在服务器运行 scripts/server/init.sh"
  exit 1
fi

# 容器内应用以非 root 用户 nextjs（uid 1001）运行，宿主机数据目录需对 uid 1001 可写
mkdir -p "$APP_DIR/data"
chown -R 1001:1001 "$APP_DIR/data" 2>/dev/null || true

ENV_APP_PORT="$(grep -E '^APP_PORT=' .env | tail -n 1 | cut -d= -f2 || true)"
APP_PORT="${APP_PORT:-${ENV_APP_PORT:-3000}}"

wait_healthy() {
  local deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
  local body=""
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if body="$(curl -fsS --max-time 3 "http://127.0.0.1:${APP_PORT}/health" 2>/dev/null)" \
      && echo "$body" | grep -q '"status":"ok"'; then
      echo "健康检查通过: $body"
      return 0
    fi
    sleep 2
  done
  echo "健康检查失败：${HEALTH_TIMEOUT}s 内 http://127.0.0.1:${APP_PORT}/health 未返回 status=ok"
  return 1
}

echo "==> [1/5] 拉取代码 $SHA"
git fetch --prune origin "$APP_BRANCH"
if ! git cat-file -e "${SHA}^{commit}" 2>/dev/null; then
  echo "ERROR: 服务器仓库里找不到提交 $SHA，请确认该提交已 push 到 main"
  exit 1
fi
git checkout -q main 2>/dev/null || git checkout -q -B main "$SHA"
git reset --hard -q "$SHA"

IMAGE_TAG="light-ledger:${SHA}"
PREV_TAG=""
if [ -f "$APP_DIR/current_tag" ]; then
  PREV_TAG="$(cat "$APP_DIR/current_tag")"
fi

echo "==> [2/5] 构建镜像 ${IMAGE_TAG}（上一版本: ${PREV_TAG:-无}）"
docker build -t "$IMAGE_TAG" .

echo "==> [3/5] 启动新版本并等待健康检查"
IMAGE_TAG="$IMAGE_TAG" docker compose up -d --no-build

if ! wait_healthy; then
  echo "--- 新版本容器最近日志 ---"
  docker compose logs --tail=80 app || true
  if [ -n "$PREV_TAG" ] && docker image inspect "$PREV_TAG" >/dev/null 2>&1; then
    echo "==> 自动回滚到上一版本 ${PREV_TAG}"
    IMAGE_TAG="$PREV_TAG" docker compose up -d --no-build
    if wait_healthy; then
      echo "已自动回滚到 ${PREV_TAG}，线上恢复"
    else
      echo "ERROR: 回滚后健康检查仍失败，请立即人工排查"
    fi
  else
    echo "ERROR: 没有可用的上一版本镜像，无法自动回滚"
  fi
  exit 1
fi

echo "==> [4/5] 写入演示数据（幂等，可重复执行）"
if ! docker compose exec -T app npm run seed < /dev/null; then
  echo "WARN: 演示数据初始化失败，不阻断本次上线；可稍后在服务器手动执行：docker compose exec app npm run seed"
fi

echo "==> [5/5] 记录版本标签并清理旧镜像"
if [ -n "$PREV_TAG" ]; then
  echo "$PREV_TAG" > "$APP_DIR/previous_tag"
fi
echo "$IMAGE_TAG" > "$APP_DIR/current_tag"

for img in $(docker images --format '{{.Repository}}:{{.Tag}}' | grep '^light-ledger:' || true); do
  if [ "$img" != "$IMAGE_TAG" ] && [ "$img" != "${PREV_TAG:-}" ]; then
    docker rmi "$img" >/dev/null 2>&1 || true
  fi
done

echo "部署完成：${IMAGE_TAG}（访问 http://127.0.0.1:${APP_PORT}/health 正常）"
