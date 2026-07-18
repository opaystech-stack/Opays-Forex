import { useState, useMemo, useCallback, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Shield, Search, X, Download, ChevronLeft, ChevronRight,
  Loader2, Filter, Eye, FileJson, Activity,
} from 'lucide-react';
import { formatDateTime, actionBadge } from '../utils/format';
import Badge from '../components/Badge';
import { agentApi } from '../services/api';

const ACTION_OPTIONS = [
  { value: '', label: 'Toutes les actions' },
  { value: 'create', label: 'Création' },
  { value: 'update', label: 'Modification' },
  { value: 'delete', label: 'Suppression' },
  { value: 'login', label: 'Connexion' },
  { value: 'logout', label: 'Déconnexion' },
];

const ENTITY_TYPE_OPTIONS = [
  { value: '', label: 'Tous les types' },
  { value: 'transaction', label: 'Transaction' },
  { value: 'wallet', label: 'Portefeuille' },
  { value: 'customer', label: 'Client' },
  { value: 'loan', label: 'Prêt' },
  { value: 'expense', label: 'Dépense' },
  { value: 'debt', label: 'Dette' },
  { value: 'ticket', label: 'Ticket' },
  { value: 'invoice', label: 'Facture' },
  { value: 'agency', label: 'Agence' },
  { value: 'user', label: 'Utilisateur' },
  { value: 'member', label: 'Employé' },
  { value: 'transfer', label: 'Transfert' },
  { value: 'subscription', label: 'Abonnement' },
  { value: 'flight_booking', label: 'Billet avion' },
  { value: 'remote_order', label: 'Commande' },
  { value: 'template', label: 'Modèle' },
];

const PAGE_SIZE = 50;

// ---------------------------------------------------------------------------
// Composant principal
// ---------------------------------------------------------------------------

export default function Audit() {
  const { auditLogs, getAuditLogs, isUsingMock } = useApp();

  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Filtres
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [userIdFilter, setUserIdFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Pagination
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Détail
  const [selectedLog, setSelectedLog] = useState(null);
  const [showDetail, setShowDetail] = useState(false);

  // Monitoring Copilote (OIP / PX) — traces d'observabilité du LLM.
  const [traces, setTraces] = useState(null);
  const [traceStats, setTraceStats] = useState(null);
  const [traceError, setTraceError] = useState(null);

  const loadTraces = useCallback(async () => {
    try {
      const res = await agentApi.traces();
      if (res?.success) {
        setTraceStats(res.stats);
        setTraces(res.traces || []);
      } else {
        setTraceError(res?.error || 'Données de tracing indisponibles.');
      }
    } catch (err) {
      setTraceError(err?.response?.data?.error || err.message || 'Erreur de chargement des traces.');
    }
  }, []);

  useEffect(() => {
    loadTraces();
  }, [loadTraces]);

  // Chargement
  const loadLogs = useCallback(async (pageNum = 0) => {
    setLoading(true);
    setError(null);
    try {
      const filters = {
        limit: PAGE_SIZE,
        offset: pageNum * PAGE_SIZE,
      };
      if (actionFilter) filters.action = actionFilter;
      if (entityTypeFilter) filters.entityType = entityTypeFilter;
      if (userIdFilter) filters.userId = userIdFilter;
      if (dateFrom) filters.dateFrom = dateFrom;
      if (dateTo) filters.dateTo = dateTo;

      const res = await getAuditLogs(filters);
      if (res?.success) {
        setLogs(res.data || []);
        setTotal(res.total || 0);
      } else {
        setLogs([]);
        setTotal(0);
      }
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
      setLogs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [getAuditLogs, actionFilter, entityTypeFilter, userIdFilter, dateFrom, dateTo]);

  useEffect(() => {
    if (!isUsingMock) {
      loadLogs(page);
    }
  }, [page, loadLogs, isUsingMock]);

  // Réinitialiser la page quand les filtres changent
  useEffect(() => {
    setPage(0);
  }, [actionFilter, entityTypeFilter, userIdFilter, dateFrom, dateTo]);

  // Filtrage local (recherche texte sur userId/entityId)
  const filteredLogs = useMemo(() => {
    if (!searchQuery.trim()) return logs;
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      const u = (l.userId || '').toLowerCase();
      const e = (l.entityId || '').toLowerCase();
      const a = (l.action || '').toLowerCase();
      const et = (l.entityType || '').toLowerCase();
      const ip = (l.ipAddress || '').toLowerCase();
      return u.includes(q) || e.includes(q) || a.includes(q) || et.includes(q) || ip.includes(q);
    });
  }, [logs, searchQuery]);

  // Export CSV
  const exportCSV = useCallback(() => {
    const headers = ['Date', 'Action', 'Type entité', 'ID entité', 'Utilisateur', 'Adresse IP'];
    const rows = filteredLogs.map((l) => [
      `"${l.createdAt || ''}"`,
      `"${l.action || ''}"`,
      `"${l.entityType || ''}"`,
      `"${l.entityId || ''}"`,
      `"${l.userId || ''}"`,
      `"${l.ipAddress || ''}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit_logs_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filteredLogs]);

  // Ouvrir le détail
  const openDetail = useCallback((log) => {
    setSelectedLog(log);
    setShowDetail(true);
  }, []);

  // Effacer les filtres
  const clearFilters = useCallback(() => {
    setActionFilter('');
    setEntityTypeFilter('');
    setUserIdFilter('');
    setDateFrom('');
    setDateTo('');
    setSearchQuery('');
  }, []);

  const hasFilters = actionFilter || entityTypeFilter || userIdFilter || dateFrom || dateTo;

  // =====================================================================
  // Rendu
  // =====================================================================

  return (
    <div className="ofx-scrollable-page">
      {/* En-tête */}
      <div className="ofx-screen-header">
        <div className="ofx-screen-icon"><Shield size={28} /></div>
        <div>
          <h2 className="ofx-screen-title">Journal d'audit</h2>
          <p className="ofx-screen-desc">
            Consultez l'historique des actions et modifications sur la plateforme
          </p>
        </div>
      </div>

      {/* Erreur */}
      {error && (
        <div className="ofx-alert ofx-alert-error" style={{ marginBottom: '16px' }}>
          <span>{error}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* FILTRES                                                          */}
      {/* ================================================================= */}
      <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <Filter size={16} style={{ color: 'var(--text-secondary)' }} />
          <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>Filtres</span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              style={{
                marginLeft: 'auto',
                background: 'none',
                border: 'none',
                color: 'var(--indigo-strong)',
                cursor: 'pointer',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <X size={14} />
              Effacer les filtres
            </button>
          )}
        </div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: '12px',
        }}>
          {/* Action */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)', marginBottom: '4px', display: 'block' }}>
              Action
            </label>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '13px',
                outline: 'none',
              }}
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {/* Type d'entité */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)', marginBottom: '4px', display: 'block' }}>
              Type d'entité
            </label>
            <select
              value={entityTypeFilter}
              onChange={(e) => setEntityTypeFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '13px',
                outline: 'none',
              }}
            >
              {ENTITY_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {/* Utilisateur */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)', marginBottom: '4px', display: 'block' }}>
              Utilisateur (ID)
            </label>
            <input
              type="text"
              placeholder="ID utilisateur…"
              value={userIdFilter}
              onChange={(e) => setUserIdFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Date From */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)', marginBottom: '4px', display: 'block' }}>
              Date début
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Date To */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)', marginBottom: '4px', display: 'block' }}>
              Date fin
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        {/* Recherche locale */}
        <div style={{ position: 'relative', marginTop: '12px' }}>
          <Search size={16} style={{
            position: 'absolute',
            left: '12px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-secondary)',
            pointerEvents: 'none',
          }} />
          <input
            type="text"
            placeholder="Rechercher dans les résultats (ID, IP, action…)…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              fontSize: '13px',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{
                position: 'absolute',
                right: '8px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                padding: '4px',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* BARRE D'ACTIONS                                                   */}
      {/* ================================================================= */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '12px',
        flexWrap: 'wrap',
        gap: '8px',
      }}>
        <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
          {loading ? 'Chargement…' : `${total} entrée(s)`}
        </span>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportCSV}
            disabled={filteredLogs.length === 0}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: filteredLogs.length === 0 ? 'not-allowed' : 'pointer',
              opacity: filteredLogs.length === 0 ? 0.5 : 1,
            }}
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TABLEAU                                                           */}
      {/* ================================================================= */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
          <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 12px' }} />
          <p>Chargement des logs d'audit…</p>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px' }}>
          <Shield size={32} style={{ color: 'var(--text-secondary)', marginBottom: '12px', opacity: 0.4 }} />
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>
            {hasFilters ? 'Aucun log trouvé avec ces filtres.' : 'Aucun log d\'audit disponible.'}
          </p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '13px',
              minWidth: '800px',
            }}>
              <thead>
                <tr style={{
                  background: 'var(--bg-secondary)',
                  borderBottom: '1px solid var(--border-color)',
                }}>
                  <th style={thStyle}>Date</th>
                  <th style={thStyle}>Action</th>
                  <th style={thStyle}>Type entité</th>
                  <th style={thStyle}>ID entité</th>
                  <th style={thStyle}>Utilisateur</th>
                  <th style={thStyle}>IP</th>
                  <th style={{ ...thStyle, textAlign: 'center', width: '50px' }}>Détail</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => {
                  const badge = actionBadge(log.action);
                  return (
                    <tr
                      key={log.id}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                      <td style={tdStyle}>{formatDateTime(log.createdAt)}</td>
                      <td style={tdStyle}>
                        <Badge label={badge.label} color={badge.color} bg={badge.bg} />
                      </td>
                      <td style={{ ...tdStyle, color: 'var(--text-secondary)', fontStyle: log.entityType ? 'normal' : 'italic' }}>
                        {log.entityType || '—'}
                      </td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: '12px' }}>
                        {log.entityId || '—'}
                      </td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: '12px' }}>
                        {log.userId ? `${log.userId.slice(0, 12)}…` : '—'}
                      </td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: '12px' }}>
                        {log.ipAddress || '—'}
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'center' }}>
                        {(log.oldValues || log.newValues) ? (
                          <button
                            type="button"
                            onClick={() => openDetail(log)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--indigo-strong)',
                              cursor: 'pointer',
                              padding: '4px',
                              borderRadius: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            title="Voir les détails"
                          >
                            <Eye size={16} />
                          </button>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', opacity: 0.3 }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PAGINATION                                                       */}
      {/* ================================================================= */}
      {totalPages > 1 && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          marginTop: '16px',
          padding: '12px',
        }}>
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: page === 0 ? 'var(--text-secondary)' : 'var(--text-primary)',
              cursor: page === 0 ? 'not-allowed' : 'pointer',
              fontSize: '13px',
              fontWeight: 500,
              opacity: page === 0 ? 0.5 : 1,
            }}
          >
            <ChevronLeft size={16} />
            Précédent
          </button>

          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            Page {page + 1} / {totalPages}
          </span>

          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: page >= totalPages - 1 ? 'var(--text-secondary)' : 'var(--text-primary)',
              cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer',
              fontSize: '13px',
              fontWeight: 500,
              opacity: page >= totalPages - 1 ? 0.5 : 1,
            }}
          >
            Suivant
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* MONITORING COPILOTE — OIP / PX                                  */}
      {/* ================================================================= */}
      <div className="card" style={{ padding: '20px', marginTop: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <Activity size={20} style={{ color: 'var(--indigo-strong)' }} />
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
            Monitoring Copilote — OIP / PX
          </h3>
          <button
            type="button"
            onClick={loadTraces}
            style={{
              marginLeft: 'auto',
              background: 'none',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              padding: '5px 12px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              color: 'var(--indigo-strong)',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <Activity size={13} />
            Rafraîchir
          </button>
        </div>

        {traceError && (
          <div className="ofx-alert ofx-alert-error" style={{ marginBottom: '12px' }}>
            <span>{traceError}</span>
          </div>
        )}

        {traceStats && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: '12px',
            marginBottom: '20px',
          }}>
            {[
              { label: 'Total appels', value: traceStats.total ?? '—' },
              { label: 'Succès', value: traceStats.success ?? '—', color: '#10b981' },
              { label: 'Échecs', value: traceStats.failures ?? '—', color: '#ef4444' },
              { label: 'Taux succès', value: traceStats.successRate != null ? `${(traceStats.successRate * 100).toFixed(1)} %` : '—' },
              { label: 'Latence moy.', value: traceStats.avgLatencyMs != null ? `${Math.round(traceStats.avgLatencyMs)} ms` : '—' },
              { label: 'Tokens moy.', value: traceStats.avgTokens != null ? Math.round(traceStats.avgTokens) : '—' },
            ].map((stat) => (
              <div key={stat.label} style={{
                background: 'var(--bg-secondary)',
                borderRadius: '10px',
                padding: '12px',
                border: '1px solid var(--border-color)',
              }}>
                <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                  {stat.label}
                </p>
                <p style={{ margin: '4px 0 0', fontSize: '18px', fontWeight: 700, color: stat.color || 'var(--text-primary)' }}>
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        )}

        {traces && traces.length > 0 ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: '700px' }}>
              <thead>
                <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)' }}>
                  {['Heure', 'Intent OIP', 'Modèle LLM', 'Tokens', 'Latence', 'Statut'].map((h) => (
                    <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.3px', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {traces.slice(0, 50).map((tr, i) => (
                  <tr
                    key={tr.id ?? i}
                    style={{ borderBottom: '1px solid var(--border-color)' }}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
                      {tr.timestamp ? new Date(tr.timestamp).toLocaleTimeString('fr-FR') : '—'}
                    </td>
                    <td style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--indigo-strong)' }}>
                      {tr.intent ?? '—'}
                    </td>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
                      {tr.model ?? '—'}
                    </td>
                    <td style={{ padding: '8px 10px', color: 'var(--text-primary)' }}>
                      {tr.totalTokens ?? '—'}
                    </td>
                    <td style={{ padding: '8px 10px', color: 'var(--text-secondary)' }}>
                      {tr.latencyMs != null ? `${tr.latencyMs} ms` : '—'}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '20px',
                        fontSize: '11px',
                        fontWeight: 700,
                        background: tr.status === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
                        color: tr.status === 'success' ? '#10b981' : '#ef4444',
                      }}>
                        {tr.status === 'success' ? '✓ OK' : '✗ ERR'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !traceError && (
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center', padding: '24px 0', margin: 0 }}>
            Aucune trace disponible. Les traces apparaîtront ici après les premiers appels au Copilote.
          </p>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODAL DÉTAIL                                                     */}
      {/* ================================================================= */}
      {showDetail && selectedLog && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
          onClick={() => setShowDetail(false)}
        >
          <div
            className="card"
            style={{
              maxWidth: '640px',
              width: '100%',
              maxHeight: '80vh',
              overflowY: 'auto',
              padding: '24px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '20px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <FileJson size={20} style={{ color: 'var(--indigo-strong)' }} />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Détail du log
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDetail(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Métadonnées */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
              <DetailField label="Date" value={formatDateTime(selectedLog.createdAt)} />
              <DetailField
                label="Action"
                value={actionBadge(selectedLog.action).label}
                badge={actionBadge(selectedLog.action)}
              />
              <DetailField label="Type d'entité" value={selectedLog.entityType || '—'} />
              <DetailField label="ID entité" value={selectedLog.entityId || '—'} mono />
              <DetailField label="Utilisateur" value={selectedLog.userId || '—'} mono />
              <DetailField label="Adresse IP" value={selectedLog.ipAddress || '—'} mono />
            </div>

            {/* Anciennes valeurs */}
            {selectedLog.oldValues && (
              <div style={{ marginBottom: '16px' }}>
                <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Anciennes valeurs
                </h4>
                <pre style={{
                  background: 'var(--bg-secondary)',
                  padding: '12px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'monospace',
                  color: 'var(--text-primary)',
                  overflowX: 'auto',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  margin: 0,
                  lineHeight: 1.5,
                }}>
                  {typeof selectedLog.oldValues === 'string'
                    ? selectedLog.oldValues
                    : JSON.stringify(selectedLog.oldValues, null, 2)}
                </pre>
              </div>
            )}

            {/* Nouvelles valeurs */}
            {selectedLog.newValues && (
              <div>
                <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Nouvelles valeurs
                </h4>
                <pre style={{
                  background: 'var(--bg-secondary)',
                  padding: '12px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'monospace',
                  color: 'var(--text-primary)',
                  overflowX: 'auto',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  margin: 0,
                  lineHeight: 1.5,
                }}>
                  {typeof selectedLog.newValues === 'string'
                    ? selectedLog.newValues
                    : JSON.stringify(selectedLog.newValues, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sous-composants
// ---------------------------------------------------------------------------

function DetailField({ label, value, mono, badge }) {
  return (
    <div>
      <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
        {label}
      </span>
      {badge ? (
        <div style={{ marginTop: '4px' }}>
          <Badge label={value} color={badge.color} bg={badge.bg} />
        </div>
      ) : (
        <p style={{
          margin: '4px 0 0',
          fontSize: '13px',
          color: 'var(--text-primary)',
          fontFamily: mono ? 'monospace' : 'inherit',
          wordBreak: 'break-all',
        }}>
          {value}
        </p>
      )}
    </div>
  );
}

const thStyle = {
  padding: '10px 12px',
  textAlign: 'left',
  fontWeight: 600,
  fontSize: '12px',
  color: 'var(--text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.3px',
  whiteSpace: 'nowrap',
};

const tdStyle = {
  padding: '10px 12px',
  color: 'var(--text-primary)',
  verticalAlign: 'middle',
};