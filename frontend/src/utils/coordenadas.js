const COORDS_IN_PARENS_REGEX = /\s*\(\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*\)/g;

/**
 * Elimina pares de coordenadas decimales entre paréntesis de una dirección.
 */
export function stripCoordsFromDireccion(direccion) {
  return String(direccion || '').replace(COORDS_IN_PARENS_REGEX, '').trim();
}

/**
 * Sincroniza la dirección visible con latitud/longitud cuando ambas existen,
 * reemplazando cualquier par de coordenadas previo entre paréntesis.
 */
export function formatDireccionConCoords(direccion, latitud, longitud) {
  const rawDir = String(direccion || '');
  const latStr = latitud !== null && latitud !== undefined ? String(latitud).trim() : '';
  const lonStr = longitud !== null && longitud !== undefined ? String(longitud).trim() : '';

  if (!latStr || !lonStr) {
    return rawDir;
  }

  const cleanDir = stripCoordsFromDireccion(rawDir);
  return cleanDir ? `${cleanDir} (${latStr}, ${lonStr})` : `(${latStr}, ${lonStr})`;
}
