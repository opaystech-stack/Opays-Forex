import { motion } from 'framer-motion';

/**
 * Badge réutilisable avec point de couleur à gauche.
 * Variante premium du design system Fintech.
 *
 * Props :
 *  - label  : string         — texte affiché
 *  - color  : string         — couleur hex (ex: '#10B981')
 *  - bg     : string         — fond (ex: 'rgba(16,185,129,0.1)')
 *  - size   : 'sm' | 'md'    — taille (défaut: 'sm')
 *  - dot    : boolean        — montre le point de couleur (défaut: true)
 */
export default function Badge({ label, color = '#64748B', bg, size = 'sm', dot = true }) {
  if (!label) return null;
  const bgColor = bg || `${color}15`;
  const isSm = size === 'sm';

  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2 }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: dot ? '5px' : '0',
        padding: isSm ? '2px 8px' : '4px 12px',
        borderRadius: '999px',
        fontSize: isSm ? '11px' : '13px',
        fontWeight: 600,
        lineHeight: isSm ? '18px' : '20px',
        color,
        background: bgColor,
        whiteSpace: 'nowrap',
      }}
    >
      {dot && (
        <span
          style={{
            width: isSm ? '6px' : '8px',
            height: isSm ? '6px' : '8px',
            borderRadius: '50%',
            background: color,
            flexShrink: 0,
          }}
        />
      )}
      {label}
    </motion.span>
  );
}