#!/usr/bin/env bash
set -e

# ==============================================================================
# PMS Enterprise Database Initialization Script
# Strategy: Container-per-Company + Database-per-Hotel + Centralized Control Plane
#
# Created Databases:
#   1. pms_global_control      - Control Plane (Companies, Hotels, IAM, Currencies, Ubigeo INEI)
#
# Note: Company tenant databases are provisioned dynamically inside dedicated
# company containers (`pms_company_pg_<ruc>`) on ports 5440+.
#
# Enabled Extensions:
#   - uuid-ossp (UUID generation)
#   - pgcrypto  (Cryptographic hashing and encryption)
# ==============================================================================

echo "===================================================="
echo ">>> PMS Database Initialization Starting..."
echo "===================================================="

MAINTENANCE_DB="${POSTGRES_DB:-postgres}"
DB_USER="${POSTGRES_USER:-postgres}"

init_database() {
    local db_name="$1"
    echo "----------------------------------------------------"
    echo ">>> Initializing database: '${db_name}'"
    echo "----------------------------------------------------"

    # Check if database exists
    local exists
    exists=$(psql -v ON_ERROR_STOP=1 --username "$DB_USER" --dbname "$MAINTENANCE_DB" -tAc "SELECT 1 FROM pg_database WHERE datname = '$db_name';")

    if [ "$exists" != "1" ]; then
        echo ">>> Database '${db_name}' does not exist. Creating..."
        psql -v ON_ERROR_STOP=1 --username "$DB_USER" --dbname "$MAINTENANCE_DB" -c "CREATE DATABASE \"$db_name\";"
        echo ">>> Database '${db_name}' created successfully."
    else
        echo ">>> Database '${db_name}' already exists. Skipping creation."
    fi

    # Enable required extensions
    echo ">>> Enabling extensions ('uuid-ossp', 'pgcrypto') in '${db_name}'..."
    psql -v ON_ERROR_STOP=1 --username "$DB_USER" --dbname "$db_name" <<-EOSQL
        CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
        CREATE EXTENSION IF NOT EXISTS "pgcrypto";
EOSQL
    echo ">>> Extensions successfully configured in '${db_name}'."
}

# 1. Initialize Control Plane Database
init_database "pms_global_control"

echo "===================================================="
echo ">>> PMS Control Plane database and extensions initialized!"
echo "===================================================="
