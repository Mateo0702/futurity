import React from 'react';
import { motion } from 'framer-motion';

/**
 * Tarjeta KPI animada estilo glass/elevación suave.
 */
export function GlassStatsCard({
  children,
  className = 'metric-kpi-card',
  delay = 0,
  style,
  hoverY = -4
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: hoverY, transition: { duration: 0.18 } }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
}

/**
 * Indicador de pestaña/opción activa con deslizamiento físico compartido (layoutId).
 */
export function AnimatedTabPill({
  layoutId,
  className = '',
  style
}) {
  return (
    <motion.div
      layoutId={layoutId}
      className={className}
      transition={{ type: 'spring', stiffness: 440, damping: 34 }}
      style={style}
    />
  );
}

/**
 * Contenedor con transición de entrada suave para paneles y bloques informativos.
 */
export function SmoothPanel({
  children,
  className = '',
  style,
  delay = 0
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
}
