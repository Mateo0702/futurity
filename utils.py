import re
from datetime import datetime, date

def format_antiguedad(antiguedad_meses=None, fecha_instalacion=None):
    """
    Formatea la antigüedad en años y meses comprensibles.
    """
    total_meses = 0
    if antiguedad_meses is not None and str(antiguedad_meses).isdigit():
        total_meses = int(antiguedad_meses)
    elif fecha_instalacion:
        try:
            if isinstance(fecha_instalacion, str):
                for fmt in ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y"):
                    try:
                        d = datetime.strptime(fecha_instalacion.split()[0], fmt).date()
                        break
                    except Exception:
                        d = None
            elif isinstance(fecha_instalacion, (datetime, date)):
                d = fecha_instalacion if isinstance(fecha_instalacion, date) else fecha_instalacion.date()
            else:
                d = None

            if d:
                today = date.today()
                total_meses = (today.year - d.year) * 12 + (today.month - d.month)
        except Exception:
            total_meses = 0

    if total_meses <= 0:
        return "Nuevo (< 1 mes)"

    anios = total_meses // 12
    meses = total_meses % 12

    if anios > 0 and meses > 0:
        return f"{anios} año{'s' if anios > 1 else ''} y {meses} mes{'es' if meses > 1 else ''}"
    elif anios > 0:
        return f"{anios} año{'s' if anios > 1 else ''}"
    else:
        return f"{meses} mes{'es' if meses > 1 else ''}"

def normalizar_horario_texto(texto_preferencia):
    """
    Convierte frases de Call Center en ventanas de tiempo (minutos desde medianoche).
    Jornada laboral por defecto: 08:00 (480) a 18:00 (1080).
    """
    inicio_default = 480  # 8:00 AM
    fin_default = 1080    # 6:00 PM

    if not texto_preferencia:
        return inicio_default, fin_default

    texto = texto_preferencia.lower().strip()

    # 1. Palabras clave específicas
    if "medio dia" in texto or "medio día" in texto:
        return 720, 840  # 12:00 PM a 02:00 PM

    # 2. Búsqueda de RANGOS horarios explícitos (Ej: "11:30 - 14:00", "08:00 a 10:30", "11h30 - 14h00", "2pm a 5pm", "11:30 hasta 14:00")
    rango_regex = re.search(
        r'(\d{1,2})(?:[:hH](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|a|hasta|\/)\s*(\d{1,2})(?:[:hH](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?',
        texto,
        re.IGNORECASE
    )
    if rango_regex:
        h1 = int(rango_regex.group(1))
        m1 = int(rango_regex.group(2)) if rango_regex.group(2) else 0
        p1 = (rango_regex.group(3) or '').lower().replace('.', '')
        
        h2 = int(rango_regex.group(4))
        m2 = int(rango_regex.group(5)) if rango_regex.group(5) else 0
        p2 = (rango_regex.group(6) or '').lower().replace('.', '')

        # Ajuste AM/PM
        if p1 == 'pm' and h1 < 12:
            h1 += 12
        elif (p2 == 'pm' or 'tarde' in texto) and h1 < 12 and h1 < 8:
            h1 += 12

        if p2 == 'pm' and h2 < 12:
            h2 += 12
        elif (h2 < h1 or (h2 >= 1 and h2 <= 7 and h1 >= 8)) and h2 < 12:
            h2 += 12

        inicio_min = h1 * 60 + m1
        fin_min = h2 * 60 + m2
        if fin_min > inicio_min:
            return inicio_min, fin_min

    # 3. Búsqueda de horas exactas con formato de dos puntos (Ej: "8:30" o "15:00")
    coincidencia_colon = re.search(r'(\d{1,2}):(\d{2})', texto)
    if coincidencia_colon:
        horas = int(coincidencia_colon.group(1))
        minutos = int(coincidencia_colon.group(2))
        
        # Convertir formato 12h a 24h asumiendo horario laboral
        if horas < 8 and "pm" in texto: 
            horas += 12
        elif horas == 12 and "am" in texto:
            horas = 0
            
        minutos_totales = (horas * 60) + minutos
        return minutos_totales, minutos_totales + 60

    # 3. Buscar formato tipo "13h30" o "13 h 30"
    coincidencia_h_min = re.search(r'(\d{1,2})\s*h\s*(\d{2})', texto)
    if coincidencia_h_min:
        horas = int(coincidencia_h_min.group(1))
        minutos = int(coincidencia_h_min.group(2))
        minutos_totales = (horas * 60) + minutos
        return minutos_totales, minutos_totales + 60

    # 4. Buscar formato tipo "13h" o "13 h"
    coincidencia_h = re.search(r'(\d{1,2})\s*h\b', texto)
    if coincidencia_h:
        horas = int(coincidencia_h.group(1))
        if horas < 8 and "pm" in texto:
            horas += 12
        minutos_totales = horas * 60
        return minutos_totales, minutos_totales + 60

    # 5. Buscar formato tipo "3pm", "3 pm", "3 am", "3am" (sin minutos)
    coincidencia_ampm = re.search(r'(\d{1,2})\s*(pm|am|p\.m\.|a\.m\.)', texto)
    if coincidencia_ampm:
        horas = int(coincidencia_ampm.group(1))
        periodo = coincidencia_ampm.group(2).replace('.', '').strip()
        if periodo == "pm" and horas < 12:
            horas += 12
        elif periodo == "am" and horas == 12:
            horas = 0
        minutos_totales = horas * 60
        return minutos_totales, minutos_totales + 60

    # 6. Palabras clave generales (mañana / tarde)
    if "mañana" in texto:
        return 480, 780   # 08:00 AM a 01:00 PM
    elif "tarde" in texto:
        return 780, 1080  # 01:00 PM a 06:00 PM
    elif "coordinar" in texto or "llamar" in texto:
        return inicio_default, fin_default

    return inicio_default, fin_default

MAPEO_NODOS = {
    '10.101.1.18': '1.18',
    '10.101.18': '1.18',
    '10.101.1.50': '1.50',
    '10.11.99.1': '99.1',
    '10.80.80.134': 'BAÑOS',
    '10.17.200.52': 'AZOGUES',
    '10.101.100.10': 'ESTADIO',
    '100.64.21.2': 'FIBRACOM VALLE',
    '10.64.20.2': 'FIBRACOM SANTA ANA',
    '100.64.20.2': 'FIBRACOM SANTA ANA'
}

def normalizar_gpon_sn(sn_raw):
    """
    Convierte cadenas de números de serie GPON de códigos de barras (16 dígitos hex)
    a formato estándar ASCII GPON (4 letras + 8 dígitos hex).
    """
    if not sn_raw:
        return ''
    sn = str(sn_raw).strip().upper()
    
    VENDOR_HEX_MAP = {
        '43444B54': 'CDKT', # C-Data / Kingtype
        '48575443': 'HWTC', # Huawei
        '54504C47': 'TPLG', # TP-Link
        '5A544547': 'ZTEG', # ZTE
        '46485454': 'FHTT', # Fiberhome
        '414C434C': 'ALCL', # Alcatel / Nokia
        '56534F4C': 'VSOL', # V-Sol
    }
    
    if len(sn) == 16:
        prefix8 = sn[:8]
        if prefix8 in VENDOR_HEX_MAP:
            return VENDOR_HEX_MAP[prefix8] + sn[8:]
        try:
            vendor_ascii = bytes.fromhex(prefix8).decode('ascii')
            if vendor_ascii.isalnum() and len(vendor_ascii) == 4:
                return vendor_ascii.upper() + sn[8:]
        except Exception:
            pass
            
    return sn

def obtener_variantes_sn_gpon(sn_raw):
    """
    Retorna una lista de representaciones equivalentes para un número de serie GPON o router.
    Permite coincidir tanto en formato Hexadecimal (16 caracteres, ej: 54504C4745C24FC8)
    como en formato ASCII normalizado (12 caracteres, ej: TPLG45C24FC8), además de la cadena original.
    """
    if not sn_raw:
        return []
    s = str(sn_raw).strip().upper()
    if not s or s in ('SIN_SERIE', 'S/N', 'NONE', 'NAN'):
        return []
    variantes = {s}
    
    norm = normalizar_gpon_sn(s)
    if norm:
        variantes.add(norm)
        
    # Si tenemos formato 4 letras + 8 hex (12 chars total, ej: TPLG45C24FC8)
    if len(norm) == 12 and norm[:4].isalpha():
        vendor_prefix = norm[:4]
        suffix8 = norm[4:]
        try:
            hex_prefix = vendor_prefix.encode('ascii').hex().upper()
            variantes.add(hex_prefix + suffix8)
        except Exception:
            pass

    # Si el original tenía 16 hex chars (ej: 54504C4745C24FC8)
    if len(s) == 16:
        try:
            ascii_vendor = bytes.fromhex(s[:8]).decode('ascii').upper()
            if ascii_vendor.isalnum() and len(ascii_vendor) == 4:
                variantes.add(ascii_vendor + s[8:])
        except Exception:
            pass

    return list(variantes)

def parsear_informacion_tecnica(visitas, cursor=None):
    """
    Parsea el campo `informacion_tecnico` de una lista de visitas y extrae
    los valores estructurados de Caja, Hilo, IP, VLAN, Usuario y Password.
    También enriquece con Cédula, Total Mensual, Antigüedad, Equipos y Nodo desde directorio_clientes.
    """
    if not visitas:
        return visitas

    close_conn = False
    conn = None
    if cursor is None:
        try:
            import db_config
            conn = db_config.get_db_connection()
            cursor = conn.cursor(dictionary=True)
            close_conn = True
        except Exception as err:
            print(f"Error conectando a BD en parsear_informacion_tecnica: {err}")

    try:
        dict_clientes = {}
        if cursor:
            contratos_set = set()
            for v in visitas:
                c = v.get('contrato')
                if c:
                    c_str = str(c).strip().upper()
                    if c_str:
                        contratos_set.add(c_str)
                        contratos_set.add(c_str.lstrip('0'))
            
            if contratos_set:
                c_list = list(contratos_set)
                format_strings = ','.join(['%s'] * len(c_list))
                cursor.execute(f"""
                    SELECT contrato, cedula, total_mensual, antiguedad, fecha_instalacion, numero_serie,
                           ip_cliente, ip_nodo, velocidad_mbps, producto, vendedor,
                           modelo_ont, router_principal, numero_serie_router,
                           router_secundario, numero_serie_router_secundario,
                           tipo_mesh, cantidad_routers, modo_acceso
                    FROM directorio_clientes
                    WHERE UPPER(contrato) IN ({format_strings})
                """, tuple(c_list))
                for row in cursor.fetchall():
                    ck = str(row['contrato']).strip().upper()
                    dict_clientes[ck] = row
                    dict_clientes[ck.lstrip('0')] = row

        for v in visitas:
            v['info_caja'] = None
            v['info_hilo'] = None
            v['info_ip'] = None
            v['info_vlan'] = None
            v['info_usr'] = None
            v['info_pas'] = None
            
            info = v.get('informacion_tecnico')
            if info:
                for line in info.split('\n'):
                    line = line.strip()
                    if line.upper().startswith('CAJA:'):
                        v['info_caja'] = line[5:].strip()
                    elif line.upper().startswith('HILO:'):
                        v['info_hilo'] = line[5:].strip()
                    elif line.upper().startswith('IP:'):
                        v['info_ip'] = line[3:].strip()
                    elif line.upper().startswith('VLAN:'):
                        v['info_vlan'] = line[5:].strip()
                    elif line.upper().startswith('USR:'):
                        v['info_usr'] = line[4:].strip()
                    elif line.upper().startswith('PAS:'):
                        v['info_pas'] = line[4:].strip()

            # Enriquecer con datos comerciales del cliente y Equipos Instalados
            c_val = str(v.get('contrato') or '').strip().upper()
            cli_info = dict_clientes.get(c_val) or dict_clientes.get(c_val.lstrip('0'))
            if cli_info:
                v['cedula'] = cli_info.get('cedula') or v.get('cedula')
                v['total_mensual'] = float(cli_info['total_mensual']) if cli_info.get('total_mensual') is not None else None
                v['numero_serie'] = cli_info.get('numero_serie') or v.get('numero_serie') or 'S/N'
                v['antiguedad_fmt'] = format_antiguedad(cli_info.get('antiguedad'), cli_info.get('fecha_instalacion'))
                v['ip_nodo'] = cli_info.get('ip_nodo')
                v['nodo_nombre'] = MAPEO_NODOS.get(cli_info.get('ip_nodo'), cli_info.get('ip_nodo'))
                
                # Equipos actuales
                v['modelo_ont'] = cli_info.get('modelo_ont') or v.get('modelo_onu')
                v['router_principal'] = cli_info.get('router_principal') or v.get('modelo_router')
                v['numero_serie_router'] = cli_info.get('numero_serie_router') or v.get('numero_serie_router')
                v['router_secundario'] = cli_info.get('router_secundario') or v.get('router_secundario')
                v['numero_serie_router_secundario'] = cli_info.get('numero_serie_router_secundario') or v.get('numero_serie_router_secundario')
                v['tipo_mesh'] = cli_info.get('tipo_mesh') or v.get('tipo_mesh')
                v['cantidad_routers'] = cli_info.get('cantidad_routers') or v.get('cantidad_routers') or 1
                v['modo_acceso'] = cli_info.get('modo_acceso')
                
                if not v.get('info_ip') and cli_info.get('ip_cliente'):
                    v['info_ip'] = cli_info.get('ip_cliente')
                if v.get('velocidad_mbps') is None and cli_info.get('velocidad_mbps') is not None:
                    v['velocidad_mbps'] = cli_info.get('velocidad_mbps')
                if not v.get('producto') and cli_info.get('producto'):
                    v['producto'] = cli_info.get('producto')
                if not v.get('vendedor') and cli_info.get('vendedor'):
                    v['vendedor'] = cli_info.get('vendedor')
            else:
                v['total_mensual'] = v.get('total_mensual')
                v['numero_serie'] = v.get('numero_serie') or 'S/N'
                v['antiguedad_fmt'] = v.get('antiguedad_fmt') or 'N/D'

    except Exception as e:
        print(f"Error enriqueciendo visitas con datos de cliente: {e}")
    finally:
        if close_conn and cursor:
            try:
                cursor.close()
                if conn:
                    conn.close()
            except Exception:
                pass

    return visitas


def son_mismo_cliente(nombre1, nombre2):
    """
    Determina si dos cadenas de nombres corresponden a la misma persona,
    manejando orden invertido (Apellidos Nombres vs Nombres Apellidos),
    espaciado irregular, mayúsculas, notas entre paréntesis y acentos.
    """
    if not nombre1 or not nombre2:
        return True
    
    import unicodedata
    def limpiar_tokens(n):
        # Quitar paréntesis y notas como (CONSENTIMIENTO)
        n = re.sub(r'\(.*?\)', '', str(n).upper())
        # Normalizar acentos
        n = unicodedata.normalize('NFKD', n).encode('ASCII', 'ignore').decode('utf-8')
        # Extraer tokens alfanuméricos de al menos 2 caracteres
        tokens = re.findall(r'[A-Z0-9]{2,}', n)
        stopwords = {'DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'SAN', 'SANTA', 'SR', 'SRA'}
        return set(t for t in tokens if t not in stopwords)
    
    t1 = limpiar_tokens(nombre1)
    t2 = limpiar_tokens(nombre2)
    if not t1 or not t2:
        return True
    
    # Exactamente los mismos tokens
    if t1 == t2:
        return True
    
    # Si comparten al menos 2 nombres/apellidos clave (ej: "CESAR CONDOR" y "CESAR NICEFERO CONDOR DELZO")
    inter = t1.intersection(t2)
    if len(inter) >= 2:
        return True
    
    # Si uno es subconjunto estricto del otro (ej: "CONDOR DELZO" y "CESAR NICEFERO CONDOR DELZO")
    if t1.issubset(t2) or t2.issubset(t1):
        return True
        
    return False


_COORDS_PARENS_RE = re.compile(r'\s*\(\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*\)')


def sincronizar_direccion_con_coordenadas(direccion, lat, lon):
    """
    Reemplaza cualquier par de coordenadas decimales previo entre paréntesis
    en `direccion` cuando existen `lat` y `lon` válidos.
    """
    raw_dir = str(direccion or '').strip()
    lat_s = str(lat).strip() if lat is not None else ''
    lon_s = str(lon).strip() if lon is not None else ''
    if not (lat_s and lon_s):
        return raw_dir
    dir_limpia = _COORDS_PARENS_RE.sub('', raw_dir).strip()
    return f"{dir_limpia} ({lat_s}, {lon_s})" if dir_limpia else f"({lat_s}, {lon_s})"


