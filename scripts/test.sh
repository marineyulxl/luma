#! /usr/bin/env sh

# Exit in case of error
set -e
export COMPOSE_FILE=compose.yml:compose.override.yml:compose.test.yml
export COMPOSE_PROJECT_NAME=luma-test
set -x

docker compose build
docker compose down -v --remove-orphans # Remove possibly previous broken stacks left hanging after an error
docker compose run --rm backend bash scripts/prestart.sh
docker compose up -d
docker compose exec -T backend bash scripts/tests-start.sh "$@"
docker compose down -v --remove-orphans
