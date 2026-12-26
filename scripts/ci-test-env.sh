#!/usr/bin/env bash
# 仅供 GitHub Actions 的临时 PostgreSQL 容器使用。
set -eu
: "${GITHUB_ENV:?Run in GitHub Actions}"
password=$(openssl rand -hex 24)
admin_password=$(openssl rand -hex 24)
secret=$(openssl rand -hex 32)
for value in "$password" "$admin_password" "$secret"; do
    echo "::add-mask::$value"
done
{
    echo 'COMPOSE_FILE=compose.yml:compose.override.yml:compose.test.yml'
    echo 'COMPOSE_PROJECT_NAME=luma-test'
    echo 'FASTAPI_ENV=development'
    echo 'PROJECT_NAME=Luma'
    echo 'FIRST_SUPERUSER=admin@example.com'
    echo 'EMAILS_FROM_EMAIL=info@example.com'
    echo "FIRST_SUPERUSER_PASSWORD=$admin_password"
    echo "SECRET_KEY=$secret"
    echo "POSTGRES_PASSWORD=$password"
    echo "DATABASE_URL=postgresql+psycopg://postgres:$password@127.0.0.1:5432/luma_test"
} >> "$GITHUB_ENV"
