#!/bin/bash

# 牛巴士本地启动器：启动网页与 DSH 合同桥，然后打开浏览器。
PROJECT_DIR="/Users/macbook/Documents/newplus/niubashi"
PORT=8000
URL="http://127.0.0.1:${PORT}/"
LOG_FILE="/tmp/niubashi-http.log"
BRIDGE_LOG="/tmp/niubashi-contract.log"

if ! command -v python3 >/dev/null 2>&1; then
  echo "未找到 Python 3，无法启动牛巴士。请先安装 Python 3。"
  read -r -p "按回车键关闭窗口..."
  exit 1
fi
if [ ! -f "${PROJECT_DIR}/index.html" ]; then
  echo "未找到项目文件：${PROJECT_DIR}/index.html"
  read -r -p "按回车键关闭窗口..."
  exit 1
fi

if ! curl --silent --fail --max-time 1 "http://127.0.0.1:8765/status" >/dev/null 2>&1; then
  nohup python3 "${PROJECT_DIR}/dsh_contract_bridge.py" </dev/null >"$BRIDGE_LOG" 2>&1 &
fi
if ! curl --silent --fail --max-time 1 "$URL" >/dev/null 2>&1; then
  nohup python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$PROJECT_DIR" >"$LOG_FILE" 2>&1 &
fi

for _ in {1..20}; do
  if curl --silent --fail --max-time 1 "$URL" >/dev/null 2>&1; then
    open "$URL"
    exit 0
  fi
  sleep 0.25
done

echo "牛巴士启动失败，请查看日志：$LOG_FILE"
read -r -p "按回车键关闭窗口..."
exit 1
