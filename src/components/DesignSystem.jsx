import { motion } from 'framer-motion';
import { AlertCircle, RefreshCw } from 'lucide-react';

/**
 * État de chargement avec animation premium.
 * Utilisé dans toutes les pages qui chargent des données depuis l'API.
 */
export function LoadingState({ message = 'Chargement…' }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px 24px',
        gap: '16px',
      }}
    >
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 1.5, ease: 'linear' }}
      >
        <RefreshCw size={28} color="var(--indigo-strong)" />
      </motion.div>
      <span style={{ color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 500 }}>
        {message}
      </span>
    </motion.div>
  );
}

/**
 * État vide — affiché quand une liste est vide.
 * Props : icon, title, description, action (bouton optionnel)
 */
export function EmptyState({ icon, title, description, action }) {
  const Icon = icon || AlertCircle;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px 24px',
        gap: '12px',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          width: '56px',
          height: '56px',
          borderRadius: '16px',
          background: 'var(--indigo-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon size={24} color="var(--indigo-strong)" />
      </div>
      {title && (
        <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
          {title}
        </h3>
      )}
      {description && (
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '320px', lineHeight: 1.5 }}>
          {description}
        </p>
      )}
      {action}
    </motion.div>
  );
}

/**
 * Carte premium avec effet glass et ombre douce.
 * Variante du design system Fintech.
 */
export function GlassCard({ children, style, onClick, hoverable = false }) {
  return (
    <motion.div
      whileHover={hoverable ? { y: -2, boxShadow: 'var(--elev-2)' } : undefined}
      transition={{ duration: 0.2 }}
      onClick={onClick}
      style={{
        background: 'var(--card)',
        borderRadius: '16px',
        padding: '20px',
        boxShadow: 'var(--elev-1)',
        border: '1px solid var(--hairline)',
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Squelette de chargement (skeleton) pour les cartes.
 */
export function SkeletonCard() {
  return (
    <div
      style={{
        background: 'var(--card)',
        borderRadius: '16px',
        padding: '20px',
        boxShadow: 'var(--elev-1)',
        border: '1px solid var(--hairline)',
      }}
    >
      <div
        style={{
          height: '16px',
          width: '60%',
          background: 'linear-gradient(90deg, var(--hairline) 25%, var(--hairline-strong) 50%, var(--hairline) 75%)',
          backgroundSize: '200% 100%',
          borderRadius: '8px',
          marginBottom: '12px',
          animation: 'shimmer 1.5s infinite',
        }}
      />
      <div
        style={{
          height: '12px',
          width: '40%',
          background: 'linear-gradient(90deg, var(--hairline) 25%, var(--hairline-strong) 50%, var(--hairline) 75%)',
          backgroundSize: '200% 100%',
          borderRadius: '8px',
          animation: 'shimmer 1.5s infinite',
        }}
      />
    </div>
  );
}

/**
 * Header de page premium avec titre + sous-titre + actions.
 */
export function PageHeader({ title, subtitle, actions }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: '24px',
        flexWrap: 'wrap',
        gap: '12px',
      }}
    >
      <div>
        <h1
          style={{
            margin: 0,
            fontSize: '22px',
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: '-0.3px',
          }}
        >
          {title}
        </h1>
        {subtitle && (
          <p
            style={{
              margin: '4px 0 0',
              fontSize: '13px',
              color: 'var(--text-secondary)',
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
          {actions}
        </div>
      )}
    </div>
  );
}