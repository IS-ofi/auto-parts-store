#!/bin/sh
# Один і той самий механізм на staging і prod (міграції — частина образу, а не кроки CI).
set -eu

# 1) Структура: швидкі адитивні міграції, БЛОКУЮЧИЙ крок із таймаутом (MIGRATE_TIMEOUT_MS, 60 с).
#    Збій = контейнер не стартує = нова версія не проходить health-check, стара продовжує працювати.
node scripts/migrate.js schema

# 2) Дані та індекси: неблокуючі, у фоні, після старту сервера; збій логується, але не валить контейнер.
(node scripts/migrate.js data || echo "[entrypoint] data migrations failed (non-fatal), see log above") &
(node scripts/indexes.js || echo "[entrypoint] index build failed (non-fatal), see log above") &

exec node server/server.js
