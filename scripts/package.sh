#!/usr/bin/env bash
# 打包源码提交物：<班级>-<学号>-<姓名>-源码.zip
# 用法：
#   CLASS_NAME=软件2301 STUDENT_ID=20230001 STUDENT_NAME=张三 bash scripts/package.sh
# 或：
#   bash scripts/package.sh 软件2301 20230001 张三
# 说明：不含 node_modules / .next / .git / .env / 数据库文件 / 日志；保留 .env.example、docs、.github。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLASS_NAME="${CLASS_NAME:-${1:-}}"
STUDENT_ID="${STUDENT_ID:-${2:-}}"
STUDENT_NAME="${STUDENT_NAME:-${3:-}}"

if [ -z "$CLASS_NAME" ] || [ -z "$STUDENT_ID" ] || [ -z "$STUDENT_NAME" ]; then
  echo "用法: CLASS_NAME=班级 STUDENT_ID=学号 STUDENT_NAME=姓名 bash scripts/package.sh" >&2
  exit 1
fi

OUT_DIR="${OUT_DIR:-$ROOT/../dist}"
mkdir -p "$OUT_DIR"
ZIP="$OUT_DIR/${CLASS_NAME}-${STUDENT_ID}-${STUDENT_NAME}-源码.zip"

ROOT="$ROOT" ZIP="$ZIP" PREFIX="${CLASS_NAME}-${STUDENT_ID}-${STUDENT_NAME}-源码" python - <<'PY'
import fnmatch
import os
import zipfile

root = os.environ['ROOT']
zip_path = os.environ['ZIP']
prefix = os.environ['PREFIX']

exclude_dirs = {
    'node_modules', '.next', '.git', 'data', 'coverage', 'playwright-report',
    'test-results', 'test-results-llm', 'dist', 'backups', '.workbuddy',
    '__pycache__', '.idea', '.vscode',
}
exclude_file_globs = ['*.log', '*.sqlite', '*.sqlite-*', '*.tsbuildinfo', 'Thumbs.db', '.DS_Store']
allow_files = {'.env.example'}
exclude_extra = {'.session_secret'}


def excluded(rel: str) -> bool:
    if rel in allow_files:
        return False
    if rel in exclude_extra:
        return True
    base = os.path.basename(rel)
    if rel == '.env' or rel.startswith('.env.'):
        return True
    return any(fnmatch.fnmatch(base, g) or fnmatch.fnmatch(rel, g) for g in exclude_file_globs)


files = []
for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = sorted(d for d in dirnames if d not in exclude_dirs)
    for filename in sorted(filenames):
        rel = os.path.relpath(os.path.join(dirpath, filename), root).replace('\\', '/')
        if not excluded(rel):
            files.append(rel)

if os.path.exists(zip_path):
    os.remove(zip_path)

with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    for rel in files:
        zf.write(os.path.join(root, rel), f'{prefix}/{rel}')

size_mb = os.path.getsize(zip_path) / (1024 * 1024)
print(f'已生成: {zip_path}')
print(f'文件数: {len(files)}，大小: {size_mb:.2f} MB')
for rel in files:
    print('  ', rel)
PY
