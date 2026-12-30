"""Migración de base de datos para Checklist Digital modular, potencias, OTP y categorías de materiales."""

from db_config import get_db_connection


def column_exists(cursor, table_name, col_name):
    cursor.execute(f"SHOW COLUMNS FROM {table_name} LIKE %s", (col_name,))
    return cursor.fetchone() is not None


def migrate():
    conn = get_db_connection()
    if not conn:
        raise RuntimeError("No se pudo conectar a MySQL.")

    cursor = conn.cursor(dictionary=True)
    try:
        # 1. Nuevas columnas en visitas_tecnicas
        nuevas_columnas = [
            ("ssid_wifi", "VARCHAR(100) DEFAULT NULL"),
            ("dns_primario", "VARCHAR(45) DEFAULT NULL"),
            ("dns_secundario", "VARCHAR(45) DEFAULT NULL"),
            ("potencia_nap_dbm", "DECIMAL(5,2) DEFAULT NULL"),
            ("potencia_nap_ok", "TINYINT(1) DEFAULT NULL"),
            ("potencia_conector_dbm", "DECIMAL(5,2) DEFAULT NULL"),
            ("potencia_conector_ok", "TINYINT(1) DEFAULT NULL"),
            ("potencia_onu_rx_dbm", "DECIMAL(5,2) DEFAULT NULL"),
            ("potencia_onu_tx_dbm", "DECIMAL(5,2) DEFAULT NULL"),
            ("potencia_onu_ok", "TINYINT(1) DEFAULT NULL"),
            ("potencia_fuera_rango", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("checklist_json", "LONGTEXT DEFAULT NULL"),
            ("borrador_tecnico_json", "LONGTEXT DEFAULT NULL"),
            ("borrador_actualizado_en", "DATETIME DEFAULT NULL"),
            ("observacion_supervisor", "TEXT DEFAULT NULL"),
            ("supervisor_reviso", "VARCHAR(100) DEFAULT NULL"),
            ("fecha_revision_supervisor", "DATETIME DEFAULT NULL"),
            ("estado_calidad_checklist", "ENUM('PENDIENTE','APROBADO','APROBADO_OBS','NO_PASA') NOT NULL DEFAULT 'PENDIENTE'"),
            ("motivo_no_pasa_checklist", "VARCHAR(150) DEFAULT NULL"),
        ]

        for col_name, col_def in nuevas_columnas:
            if not column_exists(cursor, "visitas_tecnicas", col_name):
                cursor.execute(f"ALTER TABLE visitas_tecnicas ADD COLUMN {col_name} {col_def};")
                print(f"[+] Columna añadida en visitas_tecnicas: {col_name}")

        # 2. Tabla visitas_autorizaciones_potencia
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS visitas_autorizaciones_potencia (
                id_autorizacion INT AUTO_INCREMENT PRIMARY KEY,
                id_visita INT NOT NULL,
                codigo_otp VARCHAR(10) DEFAULT NULL,
                motivo_excepcion VARCHAR(150) NOT NULL,
                detalle_solicitud TEXT DEFAULT NULL,
                potencia_nap_dbm DECIMAL(5,2) DEFAULT NULL,
                potencia_conector_dbm DECIMAL(5,2) DEFAULT NULL,
                potencia_onu_rx_dbm DECIMAL(5,2) DEFAULT NULL,
                potencia_onu_tx_dbm DECIMAL(5,2) DEFAULT NULL,
                tecnico_solicita VARCHAR(100) NOT NULL,
                estado ENUM('PENDIENTE','APROBADO','USADO','RECHAZADO','EXPIRADO') NOT NULL DEFAULT 'PENDIENTE',
                aprobado_por VARCHAR(100) DEFAULT NULL,
                fecha_solicitud DATETIME DEFAULT CURRENT_TIMESTAMP,
                fecha_aprobacion DATETIME DEFAULT NULL,
                fecha_expiracion DATETIME DEFAULT NULL,
                fecha_uso DATETIME DEFAULT NULL,
                INDEX idx_visita_estado (id_visita, estado)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        """)
        print("[+] Tabla visitas_autorizaciones_potencia verificada/creada.")

        # 3. Tabla parametros_operativos
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS parametros_operativos (
                clave VARCHAR(64) PRIMARY KEY,
                valor VARCHAR(255) NOT NULL,
                descripcion VARCHAR(255) DEFAULT NULL,
                actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                actualizado_por VARCHAR(100) DEFAULT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        """)

        defaults_parametros = [
            ("potencia_rx_max_dbm", "-24.0", "Límite máximo aceptable (más negativo bloquea) para RX/Enganche ONU en dBm"),
            ("potencia_tx_max_dbm", "-27.0", "Límite máximo aceptable para Retorno/TX ONU en dBm"),
            ("potencia_nap_max_dbm", "-24.0", "Límite máximo aceptable para Caja NAP en dBm"),
            ("potencia_conector_max_dbm", "-24.0", "Límite máximo aceptable para Conector domicilio en dBm"),
            ("dns_futurity_primario", "170.246.87.4", "DNS Primario Futurity"),
            ("dns_futurity_secundario", "1.1.1.1", "DNS Secundario Futurity"),
            ("app_min_version_code", "3", "Versión mínima obligatoria de APK Android (versionCode)"),
            ("app_latest_version_code", "3", "Última versión disponible de APK Android (versionCode)"),
            ("app_latest_version_name", "1.2.0", "Nombre de última versión APK Android"),
            ("app_release_notes", "Checklist digital modular, autoguardado anti-pérdida y lectura WiFi nativa.", "Notas de lanzamiento APK"),
        ]
        for clave, valor, desc in defaults_parametros:
            cursor.execute("""
                INSERT IGNORE INTO parametros_operativos (clave, valor, descripcion)
                VALUES (%s, %s, %s)
            """, (clave, valor, desc))
        print("[+] Tabla parametros_operativos verificada y poblada.")

        # 4. Reordenar categorías en materiales que hoy están en GENERAL
        cursor.execute("SELECT id_material, nombre_material, categoria FROM materiales WHERE activo = 1")
        mats = cursor.fetchall()
        actualizados = 0
        for m in mats:
            cat_actual = (m.get("categoria") or "GENERAL").strip().upper()
            if cat_actual != "GENERAL":
                continue
            nombre = (m.get("nombre_material") or "").upper()
            nueva_cat = "GENERAL"

            if "NEXXT" in nombre or "INTELIGENTE" in nombre or "SMART" in nombre:
                nueva_cat = "SMART HOME"
            elif any(k in nombre for k in ["FIBRA", "PIGTAIL", "PATCH CORD", "SPLITTER OPTICO", "SC/APC", "SC/UPC", "LC/UPC", "FC/UPC", "ROSETA", "NAP", "MINI MANGAS", "MANGAS", "TUBILLO", "LIMPIADOR", "UNION OPTICA", "UNION DOBLE", "UNIONES PARA FIBRA", "HUAWEI"]):
                nueva_cat = "FIBRA OPTICA"
            elif any(k in nombre for k in ["RG6", "COAXIAL"]):
                nueva_cat = "COAXIAL / HFC"
            elif any(k in nombre for k in ["UTP", "RJ45", "CAT.6", "CAT5E", "PLACA DOBLE", "PLACA SENCILLA", "PLACA 2 HUECOS"]):
                nueva_cat = "REDES / UTP"
            elif any(k in nombre for k in ["ENCHUFE", "TOMACORRIENTE", "CABLE GEMELO", "CINTA AISLANTE", "CANALETA", "CAJA DEXON", "CAJA PLASTICA"]):
                nueva_cat = "ELECTRICIDAD"
            elif any(k in nombre for k in ["ABRAZADERA", "AMARRAS", "BARRA DE SILICON", "BASES PARA ANTENAS", "BROCA", "CANDADO", "CINTA DOBLE FAZ", "CLAVOS", "GANCHOS", "GRAPAS", "HEBILLAS", "PREFORMADO", "TACO", "TORNILLO"]):
                nueva_cat = "FERRETERIA Y HERRAJES"

            if nueva_cat != "GENERAL":
                cursor.execute("UPDATE materiales SET categoria = %s WHERE id_material = %s", (nueva_cat, m["id_material"]))
                actualizados += 1

        conn.commit()
        print(f"[+] Categorías de materiales reorganizadas: {actualizados} ítems actualizados desde GENERAL.")

        cursor.execute("SELECT categoria, COUNT(*) AS total FROM materiales WHERE activo = 1 GROUP BY categoria ORDER BY total DESC")
        print("[=] Resumen categorías materiales:", cursor.fetchall())

    except Exception as e:
        conn.rollback()
        print(f"[!] Error en migración: {e}")
        raise
    finally:
        cursor.close()
        conn.close()


if __name__ == "__main__":
    migrate()
