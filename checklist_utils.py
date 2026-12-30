"""Utilidades compartidas para el Checklist Digital, normalización de potencias, OTP y serialización."""

from datetime import date, datetime, timedelta
from decimal import Decimal
import json
import os


DEFAULT_PARAMETROS_OPERATIVOS = {
    "potencia_rx_max_dbm": "-24.0",
    "potencia_tx_max_dbm": "-27.0",
    "potencia_nap_max_dbm": "-24.0",
    "potencia_conector_max_dbm": "-24.0",
    "dns_futurity_primario": "170.246.87.4",
    "dns_futurity_secundario": "1.1.1.1",
    "app_min_version_code": "3",
    "app_latest_version_code": "3",
    "app_latest_version_name": "1.2.0",
    "app_release_notes": "Checklist digital modular, autoguardado anti-pérdida y lectura WiFi nativa.",
}


def serializar_fila(row):
    """Convierte tipos Decimal, datetime, date y timedelta a formatos compatibles con JSON."""
    if not isinstance(row, dict):
        return row
    out = {}
    for k, v in row.items():
        if isinstance(v, Decimal):
            out[k] = float(v)
        elif isinstance(v, datetime):
            out[k] = v.isoformat(sep=" ")
        elif isinstance(v, date):
            out[k] = v.isoformat()
        elif isinstance(v, timedelta):
            total_sec = int(v.total_seconds())
            h = total_sec // 3600
            m = (total_sec % 3600) // 60
            s = total_sec % 60
            out[k] = f"{h:02d}:{m:02d}:{s:02d}"
        else:
            out[k] = v
    return out


def get_parametros_operativos(cursor):
    """Lee parámetros operativos desde BD con fallback seguro a valores por defecto."""
    params = dict(DEFAULT_PARAMETROS_OPERATIVOS)
    try:
        cursor.execute("SELECT clave, valor FROM parametros_operativos")
        for r in cursor.fetchall():
            clave = r.get("clave") if isinstance(r, dict) else r[0]
            valor = r.get("valor") if isinstance(r, dict) else r[1]
            if clave and valor is not None:
                params[clave] = str(valor)
    except Exception as e:
        print(f"[Checklist] Aviso leyendo parametros_operativos: {e}")

    return {
        "potencia_rx_max_dbm": _safe_float(params.get("potencia_rx_max_dbm"), -24.0),
        "potencia_tx_max_dbm": _safe_float(params.get("potencia_tx_max_dbm"), -27.0),
        "potencia_nap_max_dbm": _safe_float(params.get("potencia_nap_max_dbm"), -24.0),
        "potencia_conector_max_dbm": _safe_float(params.get("potencia_conector_max_dbm"), -24.0),
        "dns_futurity_primario": params.get("dns_futurity_primario", "170.246.87.4"),
        "dns_futurity_secundario": params.get("dns_futurity_secundario", "1.1.1.1"),
        "app_min_version_code": int(_safe_float(params.get("app_min_version_code"), 3)),
        "app_latest_version_code": int(_safe_float(params.get("app_latest_version_code"), 3)),
        "app_latest_version_name": params.get("app_latest_version_name", "1.2.0"),
        "app_release_notes": params.get("app_release_notes", ""),
    }


def _safe_float(val, default=None):
    try:
        if val is None or str(val).strip() == "":
            return default
        return float(str(val).strip().replace(",", "."))
    except (ValueError, TypeError):
        return default


def normalizar_dbm(val):
    """Auto-normaliza valores en dBm: si se ingresa positivo (> 0) lo convierte a negativo."""
    num = _safe_float(val, None)
    if num is None:
        return None
    if num > 0:
        num = -abs(num)
    return round(num, 2)


def visita_exenta_potencia(visita_row, solucion_tecnico=""):
    """Determina si la visita está exenta de validación estricta de potencia óptica."""
    estado = str((visita_row or {}).get("estado") or "").upper()
    if estado in ("CANCELADA", "REAGENDADA"):
        return True

    problema = str((visita_row or {}).get("problema") or "").upper()
    solucion = str(solucion_tecnico or (visita_row or {}).get("solucion_tecnico") or "").upper()
    for term in ("RETIRO", "RETIRAR", "CANCELAD", "REAGEND"):
        if term in problema or term in solucion:
            return True

    servicio = str((visita_row or {}).get("servicio") or (visita_row or {}).get("producto") or "").upper()
    # Solo Cable/TV sin Internet/Fibra/GPON/Combo no lleva ONU óptica
    tiene_tv = any(k in servicio for k in ("CABLE", "TV", "CATV", "HFC"))
    tiene_fibra_net = any(k in servicio for k in ("INTERNET", "FIBRA", "GPON", "COMBO", "FTTH", "PYME", "DEDICADO"))
    if tiene_tv and not tiene_fibra_net:
        return True

    return False


def evaluar_potencias_visita(visita_row, datos, params):
    """Evalúa potencias de última milla contra los rangos configurados."""
    solucion = datos.get("solucion_tecnico") or ""
    exento = visita_exenta_potencia(visita_row, solucion)

    nap = normalizar_dbm(datos.get("potencia_nap_dbm"))
    conector = normalizar_dbm(datos.get("potencia_conector_dbm"))
    onu_rx = normalizar_dbm(datos.get("potencia_onu_rx_dbm"))
    onu_tx = normalizar_dbm(datos.get("potencia_onu_tx_dbm"))

    motivos = []
    if not exento:
        rx_max = params["potencia_rx_max_dbm"]
        tx_max = params["potencia_tx_max_dbm"]
        nap_max = params["potencia_nap_max_dbm"]
        con_max = params["potencia_conector_max_dbm"]

        if nap is not None and (nap == 0 or nap < nap_max):
            motivos.append(f"Caja NAP ({nap} dBm < {nap_max} dBm)")
        if conector is not None and (conector == 0 or conector < con_max):
            motivos.append(f"Conector domicilio ({conector} dBm < {con_max} dBm)")
        if onu_rx is not None and (onu_rx == 0 or onu_rx < rx_max):
            motivos.append(f"ONU Enganche/RX ({onu_rx} dBm < {rx_max} dBm)")
        if onu_tx is not None and (onu_tx == 0 or onu_tx < tx_max):
            motivos.append(f"ONU Retorno/TX ({onu_tx} dBm < {tx_max} dBm)")

    return {
        "exento": exento,
        "fuera_rango": len(motivos) > 0,
        "motivos": motivos,
        "valores": {
            "potencia_nap_dbm": nap,
            "potencia_conector_dbm": conector,
            "potencia_onu_rx_dbm": onu_rx,
            "potencia_onu_tx_dbm": onu_tx,
        },
    }


def enviar_alerta_telegram(mensaje):
    """Envía alerta al grupo de operaciones en Telegram si las credenciales están configuradas."""
    bot_token = os.environ.get("TELEGRAM_BOT_TOKEN")
    chat_id = os.environ.get("TELEGRAM_CHAT_ID_OPERACIONES") or os.environ.get("TELEGRAM_CHAT_ID")
    if not bot_token or not chat_id or not mensaje:
        return {"enviado": False, "motivo": "Telegram no configurado"}
    try:
        import requests
        url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
        resp = requests.post(
            url,
            json={"chat_id": chat_id, "text": mensaje, "parse_mode": "Markdown"},
            timeout=5,
        )
        return {"enviado": resp.status_code == 200, "status_code": resp.status_code}
    except Exception as e:
        print(f"[Telegram] Error enviando alerta: {e}")
        return {"enviado": False, "motivo": str(e)}


def parse_checklist_json(raw_val):
    if not raw_val:
        return None
    if isinstance(raw_val, dict):
        return raw_val
    try:
        return json.loads(raw_val)
    except Exception:
        return None


def calcular_semaforo_checklist(visita, checklist_parsed=None):
    """Evalúa automáticamente la calidad técnica de un checklist finalizado: ROJO, AMARILLO o VERDE."""
    if checklist_parsed is None:
        checklist_parsed = parse_checklist_json((visita or {}).get("checklist_json"))

    alertas_rojas = []
    alertas_amarillas = []

    # 1. Potencia fuera de rango / OTP
    if visita.get("potencia_fuera_rango") in (1, True, "1"):
        alertas_rojas.append("Cerrada con potencia óptica fuera de rango (OTP)")

    # 2. Evidencias obligatorias (foto y firma)
    if not visita.get("foto_equipos"):
        alertas_rojas.append("Falta fotografía principal de equipos")

    firma = str(visita.get("firma_cliente") or "").strip()
    if not firma:
        alertas_rojas.append("Falta firma de conformidad")
    elif firma.startswith("SIN_FIRMA"):
        if "CLIENTE_AUSENTE" in firma or "OTROS" in firma:
            alertas_amarillas.append("Cerrada sin firma del cliente")

    # 3. Checklist digital estructurado
    if not checklist_parsed:
        alertas_amarillas.append("Sin detalle de checklist digital (cierre legado)")
    else:
        # Actividades con novedad
        acts = checklist_parsed.get("actividades") or {}
        novedades = []
        for num_key, ans in acts.items():
            if not isinstance(ans, dict):
                continue
            resp = str(ans.get("respuesta") or "").upper()
            n_int = int(num_key) if str(num_key).isdigit() else 0
            es_novedad = (n_int == 8 and resp == "SI") or (n_int in (2, 3, 5, 6, 7, 9, 10) and resp == "NO")
            if es_novedad:
                obs_txt = str(ans.get("observacion") or "").strip()
                novedades.append(f"Act. #{n_int}" + (f": {obs_txt}" if obs_txt else ""))
        if novedades:
            alertas_amarillas.append("Novedades en checklist (" + "; ".join(novedades[:2]) + ("..." if len(novedades) > 2 else "") + ")")

        # Smart Home activo con checks sin marcar
        if checklist_parsed.get("aplica_smart_home"):
            sh = checklist_parsed.get("smart_home_checks") or {}
            if not all(bool(sh.get(k)) for k in ("pruebas_funcionamiento", "senal_wifi_adecuada", "equipos_perfectas_condiciones")):
                alertas_amarillas.append("Smart Home activo con verificaciones incompletas")

        # Servicio con TV y bloque CATV incompleto
        serv = str(visita.get("servicio") or visita.get("producto") or "").upper()
        if any(k in serv for k in ("TV", "CABLE", "COMBO", "CATV", "HFC")):
            catv = checklist_parsed.get("catv_checks") or {}
            if not all(bool(catv.get(k)) for k in ("senal_tvs", "conectores_rg6", "distribucion_tvs", "grilla_canales")):
                alertas_amarillas.append("Servicio TV/Combo con checks CATV incompletos")

        # Anti-trampa WiFi / Cobertura por Zonas y Pisos
        wifi_zonas = checklist_parsed.get("wifi_zonas") or []
        zonas_medidas = [z for z in wifi_zonas if isinstance(z, dict) and z.get("dbm") not in (None, "")]
        if zonas_medidas:
            sin_mov = [str(z.get("zona") or "Zona") for z in zonas_medidas if z.get("movimiento_ok") is False]
            if sin_mov:
                alertas_amarillas.append("Medición WiFi sin desplazamiento (" + ", ".join(sin_mov[:2]) + ")")

            mapa_meta = checklist_parsed.get("mapa_wifi_meta") or {}
            try:
                dur_seg = int(mapa_meta.get("duracion_recorrido_seg") or 0)
            except (TypeError, ValueError):
                dur_seg = 0
            if len(zonas_medidas) >= 2 and 0 < dur_seg < 20:
                alertas_amarillas.append(f"Recorrido WiFi sospechosamente rápido ({dur_seg}s en {len(zonas_medidas)} zonas)")

            zonas_debiles = []
            for z in zonas_medidas:
                val_z = _safe_float(z.get("dbm"), None)
                if val_z is not None and val_z < -70.0:
                    zonas_debiles.append(str(z.get("zona") or "Zona"))
            act8 = acts.get("8") or acts.get(8) or {}
            if zonas_debiles and str(act8.get("respuesta") or "").upper() == "NO":
                alertas_amarillas.append("Zona WiFi débil (< -70 dBm) sin equipo adicional sugerido en Act. #8")

            bssids_medidos = [str(z.get("bssid") or "").strip().upper() for z in zonas_medidas if z.get("bssid")]
            if visita.get("router_secundario") and len(bssids_medidos) >= 2 and len(set(bssids_medidos)) == 1:
                alertas_amarillas.append("Mesh instalado pero todas las zonas WiFi comparten el mismo BSSID")

    # 4. Datos de red para internet
    exento_pot = visita_exenta_potencia(visita)
    if not exento_pot:
        if not visita.get("ssid_wifi") or not visita.get("dns_primario"):
            alertas_amarillas.append("Falta SSID WiFi o DNS configurado")
        if visita.get("potencia_onu_rx_dbm") is None and checklist_parsed:
            alertas_amarillas.append("Sin lectura RX de ONU registrada")

    if alertas_rojas:
        return {
            "nivel": "ROJO",
            "prioridad_orden": 1,
            "label": "Crítico / Revisar",
            "alertas": alertas_rojas + alertas_amarillas,
        }
    if alertas_amarillas:
        return {
            "nivel": "AMARILLO",
            "prioridad_orden": 2,
            "label": "Con Novedades",
            "alertas": alertas_amarillas,
        }
    return {
        "nivel": "VERDE",
        "prioridad_orden": 3,
        "label": "OK Automático",
        "alertas": ["Cumple todos los parámetros técnicos"],
    }

