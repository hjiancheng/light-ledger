#!/usr/bin/env bash
# 轻记 LightLedger — 云服务器首次初始化（Ubuntu 22.04 / 24.04，root 运行，可重复执行）
#
# 用法（在服务器上以 root 运行，PUBLIC_IP 换成你的公网 IP）：
#   sudo env PUBLIC_IP=1.2.3.4 bash /tmp/init.sh
#
# 可用环境变量：
#   DEPLOY_USER   日常部署用户（默认自动识别：sudo 的普通用户 / ubuntu / root；阿里云轻量默认 root）
#   APP_DIR       仓库部署目录（默认 /opt/light-ledger）
#   APP_PORT      对外暴露端口（默认 3000）
#   REPO_URL      GitHub 仓库地址
#   DOCKER_MIRRORS Docker Hub 镜像加速地址（空格分隔，可自行增删）
set -euo pipefail

CLOUD_VENDOR="$(cat /sys/class/dmi/id/sys_vendor 2>/dev/null || true)"
IS_ALIYUN=0
case "$CLOUD_VENDOR" in
  *Alibaba*|*Aliyun*) IS_ALIYUN=1 ;;
esac

if [ -z "${DEPLOY_USER:-}" ]; then
  if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
    DEPLOY_USER="$SUDO_USER"
  elif [ "$(id -un)" != "root" ]; then
    DEPLOY_USER="$(id -un)"
  elif id ubuntu >/dev/null 2>&1; then
    DEPLOY_USER="ubuntu"
  else
    DEPLOY_USER="root"
  fi
fi

APP_DIR="${APP_DIR:-/opt/light-ledger}"
APP_PORT="${APP_PORT:-3000}"
REPO_URL="${REPO_URL:-https://github.com/hjiancheng/light-ledger.git}"
APP_BRANCH="${APP_BRANCH:-main}"
PUBLIC_IP="${PUBLIC_IP:-}"
if [ -z "${DOCKER_MIRRORS:-}" ]; then
  if [ "$IS_ALIYUN" -eq 1 ]; then
    DOCKER_MIRRORS="https://docker.m.daocloud.io https://mirror.ccs.tencentyun.com"
  else
    DOCKER_MIRRORS="https://mirror.ccs.tencentyun.com https://docker.m.daocloud.io"
  fi
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "ERROR: 请用 root 运行（例如 ssh ubuntu@IP 后执行 sudo env PUBLIC_IP=x.x.x.x bash /tmp/init.sh）"
  exit 1
fi

if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  echo "ERROR: 用户 $DEPLOY_USER 不存在；请通过 DEPLOY_USER=xxx 指定实际登录用户（如 root/ubuntu）"
  exit 1
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "ERROR: 仅支持 Ubuntu/Debian 系统"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

echo "==> [1/6] 安装基础工具"
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openssl

echo "==> [2/6] 安装 Docker 与 Compose 插件"
install_docker_from_repo() {
  local base="$1"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL --retry 3 "${base}/gpg" | gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg || return 1
  chmod a+r /etc/apt/keyrings/docker.gpg
  # shellcheck disable=SC1091
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] ${base} ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y || return 1
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin || return 1
}

if ! command -v docker >/dev/null 2>&1; then
  if [ "$IS_ALIYUN" -eq 1 ]; then
    DOCKER_REPOS="https://mirrors.aliyun.com/docker-ce/linux/ubuntu https://mirrors.cloud.tencent.com/docker-ce/linux/ubuntu"
  else
    DOCKER_REPOS="https://mirrors.cloud.tencent.com/docker-ce/linux/ubuntu https://mirrors.aliyun.com/docker-ce/linux/ubuntu"
  fi
  installed=0
  for repo in $DOCKER_REPOS; do
    if install_docker_from_repo "$repo"; then
      installed=1
      echo "Docker 安装源：$repo"
      break
    fi
    echo "WARN: 从 $repo 安装失败，尝试下一个源..."
  done
  if [ "$installed" -ne 1 ]; then
    echo "WARN: 镜像源均失败，回退到官方安装脚本（阿里云镜像）..."
    curl -fsSL https://get.docker.com | sh -s -- --mirror Aliyun
  fi
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose 插件不可用，请检查上面的安装输出"
  exit 1
fi

echo "==> [3/6] 配置 Docker 日志轮转与镜像加速"
mkdir -p /etc/docker
if [ ! -f /etc/docker/daemon.json ]; then
  MIRRORS_JSON="$(printf '"%s",' $DOCKER_MIRRORS | sed 's/,$//')"
  cat > /etc/docker/daemon.json <<EOF
{
  "registry-mirrors": [${MIRRORS_JSON}],
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
EOF
else
  echo "已存在 /etc/docker/daemon.json，跳过覆盖（请自行确认里面有 registry-mirrors）"
fi
systemctl enable docker >/dev/null 2>&1 || true
systemctl restart docker

echo "==> [4/6] 低内存机型自动加 2G Swap（避免构建镜像时 OOM）"
MEM_KB="$(awk '/MemTotal/ {print $2}' /proc/meminfo)"
if [ "$MEM_KB" -lt 3500000 ] && ! swapon --show | grep -q .; then
  if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
  fi
  swapon /swapfile || true
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "已启用 2G Swap"
else
  echo "内存充足或已有 Swap，跳过"
fi

echo "==> [5/6] 准备应用目录与 .env"
mkdir -p "$APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  echo "仓库已存在：$APP_DIR"
else
  git clone --branch "$APP_BRANCH" "$REPO_URL" "$APP_DIR"
fi
mkdir -p "$APP_DIR/data"

if [ ! -f "$APP_DIR/.env" ]; then
  SESSION_SECRET="$(openssl rand -hex 32)"
  if [ -z "$PUBLIC_IP" ]; then
    PUBLIC_IP="$(curl -4 -fsS --max-time 5 https://ifconfig.me 2>/dev/null || true)"
  fi
  [ -n "$PUBLIC_IP" ] || PUBLIC_IP="127.0.0.1"
  cat > "$APP_DIR/.env" <<EOF
# 由 scripts/server/init.sh 生成，仅存在于服务器，禁止提交到仓库
NODE_ENV=production
PORT=3000
APP_PORT=${APP_PORT}
DATABASE_PATH=/app/data/app.sqlite
SESSION_SECRET=${SESSION_SECRET}
SESSION_TTL_DAYS=7
APP_URL=http://${PUBLIC_IP}:${APP_PORT}
# 未配置 LLM_API_KEY 时自动走本地规则桩；接入 DeepSeek 后把 LLM_MOCK 改为 0 并填入 Key
LLM_MOCK=1
LLM_API_KEY=
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-chat
LLM_TIMEOUT_MS=8000
AI_RATE_LIMIT_PER_HOUR=20
EOF
  chmod 600 "$APP_DIR/.env"
  echo "已生成 $APP_DIR/.env（SESSION_SECRET 为随机 64 位十六进制）"
else
  echo ".env 已存在，保持不动"
fi

echo "==> [6/6] 权限与防火墙"
usermod -aG docker "$DEPLOY_USER"
chown -R "$DEPLOY_USER":"$DEPLOY_USER" "$APP_DIR"
# 容器内应用以非 root 用户 nextjs（uid 1001）运行，数据目录需对 uid 1001 可写
mkdir -p "$APP_DIR/data"
chown -R 1001:1001 "$APP_DIR/data"

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow "${APP_PORT}/tcp" >/dev/null 2>&1 || true
  echo "已在本机 ufw 放行 ${APP_PORT}/tcp"
fi

cat <<EOF

================ 初始化完成 ================
部署目录 : ${APP_DIR}
部署用户 : ${DEPLOY_USER}（已加入 docker 组）
对外端口 : ${APP_PORT}（还需在云控制台「防火墙」放行 TCP ${APP_PORT}）
公网地址 : http://${PUBLIC_IP}:${APP_PORT}
健康检查 : http://${PUBLIC_IP}:${APP_PORT}/health
下一步   : 把代码 push 到 GitHub main 分支，由 GitHub Actions 自动部署
==========================================
EOF
