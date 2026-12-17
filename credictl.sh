#!/usr/bin/env bash
# CrediCustomer 服务管理脚本：start | stop | restart | status | logs | build
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
SERVER_DIR="$DIR/server"
CLIENT_DIR="$DIR/client"
LOG="$SERVER_DIR/data/server.log"
PIDFILE="$SERVER_DIR/data/server.pid"

is_running() {
  [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null
}

start() {
  if is_running; then echo "CrediCustomer 已在运行 (PID $(cat "$PIDFILE"))"; return 0; fi
  cd "$SERVER_DIR" || exit 1
  nohup node src/index.js >> "$LOG" 2>&1 &
  echo $! > "$PIDFILE"
  sleep 1.5
  if is_running; then echo "CrediCustomer 已启动 (PID $(cat "$PIDFILE"))，日志：$LOG"; else echo "启动失败，请查看 $LOG"; tail -20 "$LOG"; exit 1; fi
}

stop() {
  if is_running; then kill "$(cat "$PIDFILE")" 2>/dev/null; sleep 1; echo "已停止"; else echo "未在运行"; fi
  rm -f "$PIDFILE"
}

restart() { stop; start; }

status() {
  if is_running; then
    echo "运行中 (PID $(cat "$PIDFILE"))"
    curl -s http://127.0.0.1:3100/api/meta; echo
  else
    echo "未运行"
  fi
}

build() {
  cd "$CLIENT_DIR" && npm run build
}

case "${1:-status}" in
  start) start ;;
  stop) stop ;;
  restart) restart ;;
  status) status ;;
  build) build ;;
  logs) tail -n 60 "$LOG" 2>/dev/null || echo "暂无日志" ;;
  *) echo "用法: $0 {start|stop|restart|status|build|logs}"; exit 1 ;;
esac
