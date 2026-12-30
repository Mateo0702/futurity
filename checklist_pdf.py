"""Generador de Checklist Técnico Digital en PDF (ReportLab) con colores empresariales Futurity (Rojo, Blanco y Negro)."""

from io import BytesIO
import os
from datetime import datetime
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (
    Image,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from checklist_utils import parse_checklist_json


# Paleta empresarial Futurity: Rojo, Blanco y Negro
FUTURITY_BLACK = colors.HexColor("#111827")
FUTURITY_DARK = colors.HexColor("#1F2937")
FUTURITY_RED = colors.HexColor("#B91C1C")
FUTURITY_RED_BRIGHT = colors.HexColor("#DC2626")
FUTURITY_RED_SOFT = colors.HexColor("#FEF2F2")
FUTURITY_GRAY_BG = colors.HexColor("#F8FAFC")
FUTURITY_BORDER = colors.HexColor("#CBD5E1")
FUTURITY_MUTED = colors.HexColor("#475569")
FUTURITY_GREEN_DARK = colors.HexColor("#15803D")

ACTIVIDADES_TEXTO = {
    1: "Ha enviado al operador todo el material fotográfico, coordenadas y potencia de esta actividad.",
    2: "Presentó al cliente pruebas del ancho de banda contratado en el domicilio sin novedades.",
    3: "Instaló y enseñó el funcionamiento del aplicativo para administrar el router al cliente.",
    4: "Tomó una prueba fotográfica del lugar y estado de cómo se deja el equipo en préstamo.",
    5: "El cliente aprueba el trabajo realizado en su domicilio sin novedades.",
    6: "El router se ubicó en un punto estratégico recomendado por el técnico.",
    7: "Se cableó todos los dispositivos que permitan conexión Ethernet (TV, consolas, PC, etc.).",
    8: "¿El cliente requiere equipos adicionales para estabilidad del servicio? (Especificar)",
    9: "El ancho de banda satura correctamente en todos los dispositivos del cliente.",
    10: "Se configuró los equipos de acuerdo a los parámetros indicados como DNS, WiFi, etc.",
}


def _esc(val, default="—"):
    if val is None:
        return default
    txt = str(val).strip()
    if not txt:
        return default
    return (
        txt.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def _safe_image(path, max_w, max_h):
    """Carga una imagen manteniendo relación de aspecto dentro de max_w x max_h sin lanzar excepciones."""
    if not path or not os.path.isfile(path):
        return None
    try:
        reader = ImageReader(path)
        iw, ih = reader.getSize()
        if not iw or not ih:
            return None
        scale = min(max_w / float(iw), max_h / float(ih))
        return Image(path, width=iw * scale, height=ih * scale)
    except Exception as e:
        print(f"[ChecklistPDF] No se pudo insertar imagen {path}: {e}")
        return None


def _es_servicio_tv(servicio_str):
    s = str(servicio_str or "").upper()
    return any(k in s for k in ("TV", "CABLE", "COMBO", "CATV", "HFC"))


def _draw_footer(canvas_obj, doc):
    canvas_obj.saveState()
    w, _ = letter
    canvas_obj.setStrokeColor(FUTURITY_RED)
    canvas_obj.setLineWidth(1.5)
    canvas_obj.line(30, 34, w - 30, 34)

    canvas_obj.setFont("Helvetica-Bold", 7.5)
    canvas_obj.setFillColor(FUTURITY_BLACK)
    canvas_obj.drawString(30, 22, "FUTURITY • EL INTERNET DEL FUTURO")

    canvas_obj.setFont("Helvetica", 7.5)
    canvas_obj.setFillColor(FUTURITY_MUTED)
    canvas_obj.drawRightString(
        w - 30,
        22,
        f"Comprobante Digital de Visita Técnica • Pág. {doc.page}",
    )
    canvas_obj.restoreState()


def generar_checklist_pdf_bytes(visita, materiales_usados=None, equipos_retirados=None):
    """Genera los bytes de un PDF institucional (Rojo, Blanco y Negro) para una visita técnica."""
    materiales_usados = materiales_usados or []
    equipos_retirados = equipos_retirados or []
    ck = parse_checklist_json(visita.get("checklist_json")) or {}

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=28,
        rightMargin=28,
        topMargin=24,
        bottomMargin=44,
    )

    styles = getSampleStyleSheet()
    st_white_title = ParagraphStyle(
        "FTitleWhite", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=14, leading=16, textColor=colors.white
    )
    st_white_sub = ParagraphStyle(
        "FSubWhite", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=colors.HexColor("#FCA5A5")
    )
    st_order_badge = ParagraphStyle(
        "FOrderBadge", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=12, leading=14, alignment=TA_CENTER, textColor=colors.white
    )
    st_order_date = ParagraphStyle(
        "FOrderDate", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, leading=9.5, alignment=TA_CENTER, textColor=colors.white
    )
    st_sec = ParagraphStyle(
        "FSec", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=colors.white
    )
    st_lbl = ParagraphStyle(
        "FLbl", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.8, leading=10, textColor=FUTURITY_BLACK
    )
    st_val = ParagraphStyle(
        "FVal", parent=styles["Normal"], fontName="Helvetica", fontSize=7.8, leading=10, textColor=FUTURITY_DARK
    )
    st_val_bold = ParagraphStyle(
        "FValB", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.8, leading=10, textColor=FUTURITY_BLACK
    )
    st_val_red = ParagraphStyle(
        "FValRed", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.8, leading=10, textColor=FUTURITY_RED
    )
    st_th = ParagraphStyle(
        "FTh", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.5, leading=9.5, textColor=colors.white
    )
    st_small = ParagraphStyle(
        "FSmall", parent=styles["Normal"], fontName="Helvetica", fontSize=7.2, leading=9.2, textColor=FUTURITY_MUTED
    )

    story = []

    def section_bar(title_text):
        t = Table([[Paragraph(title_text, st_sec)]], colWidths=[556])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), FUTURITY_BLACK),
            ("LINEBELOW", (0, 0), (-1, -1), 2.0, FUTURITY_RED),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        return t

    # 1. CABECERA CORPORATIVA (NEGRO + ROJO + BLANCO)
    logo_path = os.path.join("static", "img", "logo_futurity.png")
    if not os.path.isfile(logo_path):
        logo_path = os.path.join("frontend", "public", "img", "logo_futurity.png")
    logo_img = _safe_image(logo_path, 96, 38)
    logo_cell = logo_img if logo_img else Paragraph("<b>FUTURITY</b>", st_white_title)

    id_visita = visita.get("id_visita") or "—"
    fecha_prog = _esc(visita.get("fecha_programada"))
    hora_fin = str(visita.get("hora_fin_visita") or "")
    hora_cierre = hora_fin[11:16] if len(hora_fin) >= 16 else (hora_fin or "—")

    center_header = [
        Paragraph("CHECKLIST DE SERVICIO TÉCNICO", st_white_title),
        Paragraph("COMPROBANTE OFICIAL DE ATENCIÓN EN DOMICILIO", st_white_sub),
    ]
    right_badge = [
        Paragraph(f"ORDEN VT-{_esc(id_visita)}", st_order_badge),
        Paragraph(f"Fecha: {fecha_prog}<br/>Cierre: {_esc(hora_cierre)}", st_order_date),
    ]

    header_tbl = Table(
        [[logo_cell, center_header, right_badge]],
        colWidths=[110, 326, 120],
    )
    header_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (1, 0), FUTURITY_BLACK),
        ("BACKGROUND", (2, 0), (2, 0), FUTURITY_RED),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (0, 0), "CENTER"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LINEBELOW", (0, 0), (-1, -1), 3.0, FUTURITY_RED),
    ]))
    story.append(header_tbl)
    story.append(Spacer(1, 8))

    # 2. DATOS DEL CLIENTE Y ORDEN
    story.append(section_bar("1. DATOS GENERALES DE LA ORDEN Y CLIENTE"))
    servicio = visita.get("servicio") or visita.get("producto") or "INTERNET"
    tipo_gestion = "INSTALACIÓN" if visita.get("es_instalacion") else (visita.get("problema") or "SOPORTE TÉCNICO")
    tec1 = _esc(visita.get("tecnico_principal"))
    tec2 = _esc(visita.get("tecnico_apoyo"), "N/A")
    placa = _esc(visita.get("placa_cierre") or visita.get("placa_tecnico"))

    datos_rows = [
        [Paragraph("Contrato N°:", st_lbl), Paragraph(f"#{_esc(visita.get('contrato'))}", st_val_bold),
         Paragraph("Empresa:", st_lbl), Paragraph(_esc(visita.get("empresa"), "FUTURITY"), st_val)],
        [Paragraph("Cliente:", st_lbl), Paragraph(_esc(visita.get("cliente")), st_val_bold),
         Paragraph("Teléfonos:", st_lbl), Paragraph(_esc(visita.get("telefonos")), st_val)],
        [Paragraph("Servicio / Plan:", st_lbl), Paragraph(_esc(servicio), st_val),
         Paragraph("Tipo Gestión:", st_lbl), Paragraph(_esc(tipo_gestion), st_val)],
        [Paragraph("Sector / Zona:", st_lbl), Paragraph(_esc(visita.get("sector")), st_val),
         Paragraph("Dirección:", st_lbl), Paragraph(_esc(visita.get("direccion")), st_val)],
        [Paragraph("Técnico 1:", st_lbl), Paragraph(tec1, st_val_bold),
         Paragraph("Técnico 2 / Placa:", st_lbl), Paragraph(f"{tec2} • {placa}", st_val)],
    ]
    if visita.get("observacion_callcenter"):
        datos_rows.append([
            Paragraph("Req. Call Center:", st_lbl),
            Paragraph(_esc(visita.get("observacion_callcenter")), st_val),
            "", ""
        ])

    datos_tbl = Table(datos_rows, colWidths=[84, 194, 88, 190])
    datos_style = [
        ("GRID", (0, 0), (-1, -1), 0.5, FUTURITY_BORDER),
        ("BACKGROUND", (0, 0), (0, -1), FUTURITY_GRAY_BG),
        ("BACKGROUND", (2, 0), (2, -1), FUTURITY_GRAY_BG),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    if visita.get("observacion_callcenter"):
        datos_style.append(("SPAN", (1, -1), (3, -1)))
    datos_tbl.setStyle(TableStyle(datos_style))
    story.append(datos_tbl)
    story.append(Spacer(1, 7))

    # 3. CONECTIVIDAD, EQUIPOS Y WIFI
    story.append(section_bar("2. CONECTIVIDAD, EQUIPOS Y PARÁMETROS WI-FI"))
    onu_txt = _esc(visita.get("modelo_onu"))
    if visita.get("numero_serie_onu"):
        onu_txt += f" (SN: {_esc(visita.get('numero_serie_onu'))})"
    rtr_txt = _esc(visita.get("modelo_router"))
    if visita.get("numero_serie_router"):
        rtr_txt += f" (SN: {_esc(visita.get('numero_serie_router'))})"
    mesh_txt = (
        f"Sí — {_esc(visita.get('router_secundario'))} ({_esc(visita.get('tipo_mesh'), 'Mesh')})"
        if visita.get("router_secundario")
        else "No aplica"
    )
    dns_txt = f"{_esc(visita.get('dns_primario'))} / {_esc(visita.get('dns_secundario'))}"

    eq_rows = [
        [Paragraph("ONU / ONT:", st_lbl), Paragraph(onu_txt, st_val),
         Paragraph("Router Principal:", st_lbl), Paragraph(rtr_txt, st_val)],
        [Paragraph("Red Mesh:", st_lbl), Paragraph(mesh_txt, st_val),
         Paragraph("IP Designada:", st_lbl), Paragraph(_esc(visita.get("info_ip"), "Dinámica / N/D"), st_val)],
        [Paragraph("Nombre WiFi (SSID):", st_lbl), Paragraph(_esc(visita.get("ssid_wifi")), st_val_bold),
         Paragraph("DNS Primario / Sec.:", st_lbl), Paragraph(dns_txt, st_val)],
    ]

    wifi_zonas = ck.get("wifi_zonas") or []
    zonas_con_valor = [z for z in wifi_zonas if isinstance(z, dict) and z.get("dbm") not in (None, "")]

    eq_tbl = Table(eq_rows, colWidths=[88, 190, 92, 186])
    eq_style = [
        ("GRID", (0, 0), (-1, -1), 0.5, FUTURITY_BORDER),
        ("BACKGROUND", (0, 0), (0, -1), FUTURITY_GRAY_BG),
        ("BACKGROUND", (2, 0), (2, -1), FUTURITY_GRAY_BG),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    eq_tbl.setStyle(TableStyle(eq_style))
    story.append(eq_tbl)

    if zonas_con_valor:
        story.append(Spacer(1, 5))
        pisos_map = {}
        for z in zonas_con_valor:
            p = int(z.get("piso") or 1)
            pisos_map.setdefault(p, []).append(z)

        heat_rows = [[
            Paragraph("Piso", st_th),
            Paragraph("Ambiente / Equipo", st_th),
            Paragraph("Señal (dBm)", st_th),
            Paragraph("Cobertura / Banda", st_th),
        ]]
        heat_styles = [
            ("BACKGROUND", (0, 0), (-1, 0), FUTURITY_DARK),
            ("GRID", (0, 0), (-1, -1), 0.5, FUTURITY_BORDER),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 3.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ]
        row_idx = 1
        for piso_num in sorted(pisos_map.keys()):
            piso_lbl = "Planta Baja" if piso_num == 1 else f"Piso {piso_num}"
            for z in pisos_map[piso_num]:
                try:
                    dbm_n = float(str(z.get("dbm")).replace(",", "."))
                except (TypeError, ValueError):
                    dbm_n = -99.0
                if dbm_n >= -60.0:
                    bg_c = colors.HexColor("#DCFCE7")
                    cob_lbl = "OPTIMA"
                    txt_c = FUTURITY_GREEN_DARK
                elif dbm_n >= -70.0:
                    bg_c = colors.HexColor("#FEF3C7")
                    cob_lbl = "ACEPTABLE"
                    txt_c = colors.HexColor("#B45309")
                else:
                    bg_c = FUTURITY_RED_SOFT
                    cob_lbl = "DEBIL / MESH"
                    txt_c = FUTURITY_RED

                tags = []
                if z.get("es_router"):
                    tags.append("[ROUTER]")
                if z.get("es_mesh"):
                    tags.append("[MESH]")
                amb_txt = _esc(z.get("zona")) + (f" <b>{' '.join(tags)}</b>" if tags else "")
                rango_txt = ""
                if z.get("dbm_min") is not None and z.get("dbm_max") is not None and z.get("dbm_min") != z.get("dbm_max"):
                    rango_txt = f" ({z.get('dbm_min')}..{z.get('dbm_max')})"
                band_txt = _esc(z.get("band"), "WiFi")
                cob_style = ParagraphStyle(f"Cob{row_idx}", parent=st_val_bold, textColor=txt_c)

                heat_rows.append([
                    Paragraph(piso_lbl, st_val),
                    Paragraph(amb_txt, st_val_bold),
                    Paragraph(f"<b>{_esc(z.get('dbm'))} dBm</b>{rango_txt}", st_val),
                    Paragraph(f"{cob_lbl} • {band_txt}", cob_style),
                ])
                heat_styles.append(("BACKGROUND", (2, row_idx), (3, row_idx), bg_c))
                row_idx += 1

        heat_tbl = Table(heat_rows, colWidths=[76, 186, 140, 154])
        heat_tbl.setStyle(TableStyle(heat_styles))
        story.append(heat_tbl)

    story.append(Spacer(1, 7))

    # 4. POTENCIAS ÓPTICAS Y MATERIALES
    story.append(section_bar("3. PARÁMETROS ÓPTICOS DE ÚLTIMA MILLA Y MATERIALES"))

    def fmt_dbm(val):
        return f"{val} dBm" if val is not None else "—"

    pot_rows = [
        [Paragraph("Punto de Medición", st_th), Paragraph("Lectura", st_th), Paragraph("Estado", st_th)],
        [Paragraph("Caja NAP", st_val), Paragraph(fmt_dbm(visita.get("potencia_nap_dbm")), st_val_bold),
         Paragraph("OK" if visita.get("potencia_nap_ok") else "Rev.", st_val_bold if visita.get("potencia_nap_ok") else st_val_red)],
        [Paragraph("Conector Domicilio", st_val), Paragraph(fmt_dbm(visita.get("potencia_conector_dbm")), st_val_bold),
         Paragraph("OK" if visita.get("potencia_conector_ok") else "Rev.", st_val_bold if visita.get("potencia_conector_ok") else st_val_red)],
        [Paragraph("ONU Enganche (RX)", st_val), Paragraph(fmt_dbm(visita.get("potencia_onu_rx_dbm")), st_val_bold),
         Paragraph("OK" if visita.get("potencia_onu_ok") and not visita.get("potencia_fuera_rango") else ("FUERA RANGO" if visita.get("potencia_fuera_rango") else "Rev."),
                   st_val_red if visita.get("potencia_fuera_rango") else st_val_bold)],
        [Paragraph("ONU Retorno (TX)", st_val), Paragraph(fmt_dbm(visita.get("potencia_onu_tx_dbm")), st_val_bold),
         Paragraph("OTP Auth." if visita.get("potencia_fuera_rango") else "OK", st_val_red if visita.get("potencia_fuera_rango") else st_val)],
    ]
    pot_tbl = Table(pot_rows, colWidths=[116, 76, 78])
    pot_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FUTURITY_DARK),
        ("GRID", (0, 0), (-1, -1), 0.5, FUTURITY_BORDER),
        ("ALIGN", (1, 1), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
    ]))

    mat_rows = [[Paragraph("Material Utilizado", st_th), Paragraph("Cantidad", st_th)]]
    if materiales_usados:
        for m in materiales_usados:
            cant = m.get("cantidad_usada")
            uni = m.get("unidad_medida") or "U"
            mat_rows.append([
                Paragraph(_esc(m.get("nombre_material")), st_val),
                Paragraph(f"<b>{_esc(cant)}</b> {_esc(uni, '')}", st_val),
            ])
    else:
        mat_rows.append([Paragraph("Sin materiales adicionales registrados.", st_small), Paragraph("—", st_val)])

    mat_tbl = Table(mat_rows, colWidths=[208, 70])
    mat_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FUTURITY_RED),
        ("GRID", (0, 0), (-1, -1), 0.5, FUTURITY_BORDER),
        ("ALIGN", (1, 1), (1, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
    ]))

    combo_tbl = Table([[pot_tbl, mat_tbl]], colWidths=[274, 282])
    combo_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(combo_tbl)
    story.append(Spacer(1, 6))

    # BLOQUES OPCIONALES CATV / SMART HOME
    catv_checks = ck.get("catv_checks") or {}
    smart_checks = ck.get("smart_home_checks") or {}
    show_catv = _es_servicio_tv(servicio) or any(bool(v) for v in catv_checks.values())
    show_smart = bool(ck.get("aplica_smart_home"))
    if show_catv or show_smart:
        extra_blocks = []
        if show_catv:
            extra_blocks.append(Paragraph(
                "<b>CATV EN FIBRA Y HFC:</b> "
                + (" [OK] " if catv_checks.get("senal_tvs") else " [ ] ") + "Señal TVs  | "
                + (" [OK] " if catv_checks.get("conectores_rg6") else " [ ] ") + "Conectores RG6  | "
                + (" [OK] " if catv_checks.get("distribucion_tvs") else " [ ] ") + "Distribución  | "
                + (" [OK] " if catv_checks.get("grilla_canales") else " [ ] ") + "Grilla Canales",
                st_val,
            ))
        if show_smart:
            extra_blocks.append(Paragraph(
                "<b>SMART HOME:</b> "
                + (" [OK] " if smart_checks.get("pruebas_funcionamiento") else " [ ] ") + "Pruebas OK  | "
                + (" [OK] " if smart_checks.get("senal_wifi_adecuada") else " [ ] ") + "WiFi Adecuado  | "
                + (" [OK] " if smart_checks.get("equipos_perfectas_condiciones") else " [ ] ") + "Equipos Perfectos",
                st_val,
            ))
        blk_tbl = Table([[b] for b in extra_blocks], colWidths=[556])
        blk_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), FUTURITY_RED_SOFT),
            ("BOX", (0, 0), (-1, -1), 0.75, FUTURITY_RED),
            ("LEFTPADDING", (0, 0), (-1, -1), 7),
            ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(blk_tbl)
        story.append(Spacer(1, 6))

    # 5. ACTIVIDADES VERIFICADAS POR EL TÉCNICO
    story.append(section_bar("4. VERIFICACIÓN DE ACTIVIDADES EN SITIO"))
    actividades = ck.get("actividades") or {}
    act_rows = [[
        Paragraph("N°", st_th),
        Paragraph("Actividad verificada", st_th),
        Paragraph("Resp.", st_th),
        Paragraph("Observaciones", st_th),
    ]]
    act_styles = [
        ("BACKGROUND", (0, 0), (-1, 0), FUTURITY_DARK),
        ("GRID", (0, 0), (-1, -1), 0.5, FUTURITY_BORDER),
        ("ALIGN", (0, 0), (0, -1), "CENTER"),
        ("ALIGN", (2, 0), (2, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]

    for num in range(1, 11):
        ans = actividades.get(str(num)) or actividades.get(num) or {}
        resp = str(ans.get("respuesta") or ("SI" if num in (1, 4) else "—")).upper()
        obs = _esc(ans.get("observacion"), "—")
        es_novedad = (num == 8 and resp == "SI") or (num != 8 and resp == "NO")
        resp_style = st_val_red if es_novedad else ParagraphStyle(
            f"RespOk{num}", parent=st_val_bold, textColor=FUTURITY_GREEN_DARK if resp in ("SI", "NO") else FUTURITY_MUTED, alignment=TA_CENTER
        )
        if es_novedad:
            act_styles.append(("BACKGROUND", (0, num), (-1, num), FUTURITY_RED_SOFT))
        elif num % 2 == 0:
            act_styles.append(("BACKGROUND", (0, num), (-1, num), FUTURITY_GRAY_BG))
        act_rows.append([
            Paragraph(f"<b>{num}</b>", st_val),
            Paragraph(ACTIVIDADES_TEXTO[num], st_val),
            Paragraph(resp, resp_style),
            Paragraph(obs, st_small),
        ])

    act_tbl = Table(act_rows, colWidths=[24, 336, 40, 156])
    act_tbl.setStyle(TableStyle(act_styles))
    story.append(act_tbl)
    story.append(Spacer(1, 7))

    # 6. SOLUCIÓN Y OBSERVACIONES DEL TÉCNICO
    story.append(section_bar("5. SOLUCIÓN APLICADA Y OBSERVACIONES"))
    sol_rows = [
        [Paragraph("Solución Aplicada:", st_lbl), Paragraph(_esc(visita.get("solucion_tecnico")), st_val_bold)],
        [Paragraph("Observación Técnico:", st_lbl), Paragraph(_esc(visita.get("observacion_tecnico")).replace("\n", "<br/>"), st_val)],
    ]
    if equipos_retirados:
        ret_str = "<br/>".join(
            f"• {_esc(e.get('tipo_equipo'))} {_esc(e.get('modelo'), '')} SN: <b>{_esc(e.get('numero_serie'))}</b> ({_esc(e.get('motivo_retiro'))})"
            for e in equipos_retirados
        )
        sol_rows.append([Paragraph("Equipos Retirados:", st_lbl), Paragraph(ret_str, st_val)])
    if visita.get("observacion_supervisor"):
        sol_rows.append([Paragraph("Obs. Supervisor:", st_lbl), Paragraph(_esc(visita.get("observacion_supervisor")), st_val)])

    sol_tbl = Table(sol_rows, colWidths=[110, 446])
    sol_tbl.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.5, FUTURITY_BORDER),
        ("BACKGROUND", (0, 0), (0, -1), FUTURITY_GRAY_BG),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(sol_tbl)
    story.append(Spacer(1, 8))

    # 7. EVIDENCIA FOTOGRÁFICA Y FIRMA DE CONFORMIDAD
    uploads_dir = os.path.join("static", "uploads")
    foto_path = os.path.join(uploads_dir, str(visita.get("foto_equipos") or "")) if visita.get("foto_equipos") else None
    foto_img = _safe_image(foto_path, 150, 90) if foto_path else None

    firma_raw = str(visita.get("firma_cliente") or "").strip()
    firma_img = None
    firma_texto = "Sin firma registrada"
    if firma_raw.startswith("SIN_FIRMA"):
        firma_texto = f"Cierre autorizado sin firma ({_esc(firma_raw.replace('SIN_FIRMA:', '').strip())})"
    elif firma_raw:
        firma_path = os.path.join(uploads_dir, firma_raw)
        firma_img = _safe_image(firma_path, 170, 75)
        if firma_img:
            firma_texto = f"Firma de conformidad del cliente • {_esc(visita.get('cliente'))}"
        else:
            firma_texto = f"Firma registrada ({_esc(firma_raw)})"

    left_ev = [Paragraph("<b>EVIDENCIA DE EQUIPOS EN SITIO</b>", st_lbl)]
    if foto_img:
        left_ev.append(Spacer(1, 3))
        left_ev.append(foto_img)
    else:
        left_ev.append(Spacer(1, 10))
        left_ev.append(Paragraph("Evidencia digital archivada en sistema Atlas.", st_small))

    right_ev = [Paragraph("<b>CONFORMIDAD DEL ABONADO</b>", st_lbl)]
    if firma_img:
        right_ev.append(Spacer(1, 3))
        right_ev.append(firma_img)
    right_ev.append(Spacer(1, 4))
    right_ev.append(Paragraph(firma_texto, st_small))
    if visita.get("coordenadas_tecnico"):
        right_ev.append(Paragraph(f"GPS Cierre: {_esc(visita.get('coordenadas_tecnico'))}", st_small))

    ev_tbl = Table([[left_ev, right_ev]], colWidths=[278, 278])
    ev_tbl.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1.0, FUTURITY_BLACK),
        ("LINEBEFORE", (1, 0), (1, 0), 0.75, FUTURITY_BORDER),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ]))
    story.append(ev_tbl)

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    buf.seek(0)
    return buf.getvalue()
