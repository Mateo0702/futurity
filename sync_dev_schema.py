"""Sincroniza la estructura de optimizador_rutas_dev (pruebas) tomando como referencia optimizador_rutas (producción).
Solo agrega tablas/columnas faltantes y alinea tipos/NULL/ENUM; NO elimina tablas ni columnas nuevas de pruebas.
"""

import os
import mysql.connector
from dotenv import load_dotenv

load_dotenv()


def build_column_sql(col):
    col_type = col["COLUMN_TYPE"]
    nullable = "NULL" if col["IS_NULLABLE"] == "YES" else "NOT NULL"
    default_val = col["COLUMN_DEFAULT"]
    extra = col["EXTRA"] or ""

    if default_val is None:
        default_sql = "DEFAULT NULL" if col["IS_NULLABLE"] == "YES" else ""
    elif str(default_val).upper() in ("CURRENT_TIMESTAMP", "CURRENT_TIMESTAMP()"):
        default_sql = "DEFAULT CURRENT_TIMESTAMP"
    elif "int" in col_type or "decimal" in col_type or "float" in col_type or "double" in col_type or "tinyint" in col_type:
        default_sql = f"DEFAULT {default_val}"
    else:
        escaped = str(default_val).replace("'", "''")
        default_sql = f"DEFAULT '{escaped}'"

    parts = [f"`{col['COLUMN_NAME']}`", col_type, nullable, default_sql, extra]
    return " ".join(p for p in parts if p)


def sync_dev_from_prod(prod_db="optimizador_rutas", dev_db="optimizador_rutas_dev"):
    conn = mysql.connector.connect(
        host=os.environ.get("DB_HOST", "localhost"),
        user=os.environ.get("DB_USER", "root"),
        password=os.environ.get("DB_PASSWORD", "Futurity2026"),
        use_pure=True,
    )
    cur = conn.cursor(dictionary=True)

    try:
        def load_schema(db_name):
            cur.execute(
                """
                SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA
                FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = %s
                ORDER BY TABLE_NAME, ORDINAL_POSITION
                """,
                (db_name,),
            )
            res = {}
            for row in cur.fetchall():
                res.setdefault(row["TABLE_NAME"], []).append(row)
            return res

        prod = load_schema(prod_db)
        dev = load_schema(dev_db)

        # 1. Crear tablas faltantes (omitiendo backups históricos)
        for table_name in sorted(prod):
            if table_name.startswith("directorio_clientes_backup"):
                continue
            if table_name not in dev:
                cur.execute(f"SHOW CREATE TABLE `{prod_db}`.`{table_name}`")
                create_row = cur.fetchone()
                create_sql = create_row["Create Table"].replace(
                    f"CREATE TABLE `{table_name}`",
                    f"CREATE TABLE IF NOT EXISTS `{dev_db}`.`{table_name}`",
                    1,
                )
                cur.execute(create_sql)
                print(f"[+] Tabla creada en {dev_db}: {table_name}")

        # 2. Agregar columnas faltantes y alinear diferencias de tipo / NULL / ENUM
        for table_name in sorted(set(prod) & set(dev)):
            p_cols = {c["COLUMN_NAME"]: c for c in prod[table_name]}
            d_cols = {c["COLUMN_NAME"]: c for c in dev[table_name]}

            for col_name, p_col in p_cols.items():
                if col_name not in d_cols:
                    col_def = build_column_sql(p_col)
                    sql = f"ALTER TABLE `{dev_db}`.`{table_name}` ADD COLUMN {col_def}"
                    cur.execute(sql)
                    print(f"[+] Columna agregada en {dev_db}.{table_name}: {col_name} ({p_col['COLUMN_TYPE']})")
                else:
                    d_col = d_cols[col_name]
                    if (
                        p_col["COLUMN_TYPE"] != d_col["COLUMN_TYPE"]
                        or p_col["IS_NULLABLE"] != d_col["IS_NULLABLE"]
                    ):
                        col_def = build_column_sql(p_col)
                        sql = f"ALTER TABLE `{dev_db}`.`{table_name}` MODIFY COLUMN {col_def}"
                        cur.execute(sql)
                        print(
                            f"[~] Columna alineada en {dev_db}.{table_name}.{col_name}: "
                            f"{d_col['COLUMN_TYPE']} (NULL={d_col['IS_NULLABLE']}) -> "
                            f"{p_col['COLUMN_TYPE']} (NULL={p_col['IS_NULLABLE']})"
                        )

        conn.commit()
        print("[OK] Sincronización estructural de producción -> pruebas completada.")
    except Exception as e:
        conn.rollback()
        print(f"[!] Error sincronizando esquemas: {e}")
        raise
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    sync_dev_from_prod()
