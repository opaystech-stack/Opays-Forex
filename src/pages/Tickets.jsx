import { useState, useMemo, useCallback, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  MessageSquare, Plus, Search, X, Download, CheckCircle2,
  AlertCircle, Loader2, Save, Bell, BellRing,
  Filter,
} from 'lucide-react';
import { ticketApi, apiClient } from '../services/api';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function statusBadge(status) {
  switch (status) {
    case 'open':
    case 'ouvert':
      return { label: 'Ouvert', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
    case 'in_progress':
    case 'en_cours':
    case 'in progress':
      return { label: 'En cours', color: '#6366F1', bg: 'rgba(99,102,241,0.1)' };
    case 'closed':
    case 'fermé':
    case 'ferme':
    case 'resolved':
      return { label: 'Fermé', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
    default:
      return { label: status || '—', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
}

function priorityBadge(priority) {
  switch (priority) {
    case 'high':
    case 'haute':
      return { label: 'Haute', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' };
    case 'medium':
    case 'moyenne':
      return { label: 'Moyenne', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' };
    case 'low':
    case 'basse':
      return { label: 'Basse', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
    default:
      return { label: priority || '—', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
}

function notificationTypeStyle(type) {
  switch (type) {
    case 'success':
      return { color: '#10B981', bg: 'rgba(16,185,129,0.1)', icon: CheckCircle2 };
    case 'warning':
      return { color: '#F59E0B', bg: 'rgba(245,158,11,0.1)', icon: AlertCircle };
    case 'error':
      return { color: '#EF4444', bg: 'rgba(239,68,68,0.1)', icon: AlertCircle };
    case 'reminder':
      return { color: '#6366F1', bg: 'rgba(99,102,241,0.1)', icon: BellRing };
    default:
      return { color: '#64748B', bg: 'rgba(100,116,139,0.1)', icon: Bell };
  }
}

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Tous' },
  { value: 'open', label: 'Ouvert' },
  { value: 'in_progress', label: 'En cours' },
  { value: 'closed', label: 'Fermé' },
];

const PRIORITY_FILTER_OPTIONS = [
  { value: '', label: 'Toutes' },
  { value: 'low', label: 'Basse' },
  { value: 'medium', label: 'Moyenne' },
  { value: 'high', label: 'Haute' },
];

const NOTIF_TYPE_OPTIONS = [
  { value: '', label: 'Tous les types' },
  { value: 'info', label: 'Info' },
  { value: 'warning', label: 'Avertissement' },
  { value: 'success', label: 'Succès' },
  { value: 'error', label: 'Erreur' },
  { value: 'reminder', label: 'Rappel' },
];

// ---------------------------------------------------------------------------
// Composant principal
// ---------------------------------------------------------------------------

export default function Tickets() {
  const { user, tickets, setTickets, isUsingMock } = useApp();

  // --- État local : Tickets ---
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ subject: '', description: '', priority: 'medium' });
  const [formError, setFormError] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyLoading, setReplyLoading] = useState(false);
  const [closingLoading, setClosingLoading] = useState(false);
  const [message, setMessage] = useState(null);

  // --- État local : Notifications ---
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifTypeFilter, setNotifTypeFilter] = useState('');
  const [notifLoading, setNotifLoading] = useState(false);

  // --- Chargement initial des notifications ---
  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiClient.get('/notifications');
      if (res?.success && Array.isArray(res.data)) {
        setNotifications(res.data);
      }
    } catch {
      // silencieux en mode mock / hors-ligne
    }
  }, []);

  const loadUnreadCount = useCallback(async () => {
    try {
      const res = await apiClient.get('/notifications/unread-count');
      if (res?.success && res.data) {
        setUnreadCount(res.data.count);
      }
    } catch {
      // silencieux
    }
  }, []);

  useEffect(() => {
    if (!isUsingMock) {
      loadNotifications();
      loadUnreadCount();
    }
  }, [isUsingMock, loadNotifications, loadUnreadCount]);

  // --- Filtrage ---
  const filteredTickets = useMemo(() => {
    let result = Array.isArray(tickets) ? tickets : [];
    if (statusFilter) {
      result = result.filter((tk) => {
        const s = (tk.status || '').toLowerCase();
        return s === statusFilter || s === statusFilter.replace('_', ' ');
      });
    }
    if (priorityFilter) {
      result = result.filter((tk) => (tk.priority || '').toLowerCase() === priorityFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((tk) => {
        const subject = (tk.subject || tk.title || '').toLowerCase();
        const body = (tk.body || tk.description || '').toLowerCase();
        return subject.includes(q) || body.includes(q);
      });
    }
    return result;
  }, [tickets, searchQuery, statusFilter, priorityFilter]);

  // --- Statistiques ---
  const stats = useMemo(() => {
    const list = Array.isArray(tickets) ? tickets : [];
    const total = list.length;
    const open = list.filter((tk) => {
      const s = (tk.status || '').toLowerCase();
      return s === 'open' || s === 'ouvert';
    }).length;
    const resolved = list.filter((tk) => {
      const s = (tk.status || '').toLowerCase();
      return s === 'closed' || s === 'fermé' || s === 'ferme' || s === 'resolved';
    }).length;
    return { total, open, resolved };
  }, [tickets]);

  // --- Notifications filtrées ---
  const filteredNotifications = useMemo(() => {
    let result = Array.isArray(notifications) ? notifications : [];
    if (notifTypeFilter) {
      result = result.filter((n) => n.type === notifTypeFilter);
    }
    return result;
  }, [notifications, notifTypeFilter]);

  // --- Créer un ticket ---
  const handleCreateTicket = async (e) => {
    e.preventDefault();
    setFormError(null);
    if (!formData.subject.trim()) {
      setFormError('Le sujet est requis');
      return;
    }
    setFormLoading(true);
    try {
      let ticket;
      if (isUsingMock) {
        ticket = {
          id: crypto.randomUUID(),
          subject: formData.subject.trim(),
          body: formData.description.trim(),
          description: formData.description.trim(),
          title: formData.subject.trim(),
          priority: formData.priority,
          status: 'open',
          createdBy: user?.id,
          createdAt: new Date().toISOString(),
          replies: [],
        };
      } else {
        const res = await ticketApi.create({
          title: formData.subject.trim(),
          description: formData.description.trim(),
          priority: formData.priority,
        });
        ticket = {
          ...res.data,
          subject: res.data.title || res.data.subject,
          body: res.data.description || res.data.body,
          replies: [],
        };
      }
      setTickets([ticket, ...tickets]);
      setMessage({ type: 'success', text: 'Ticket créé avec succès' });
      setShowForm(false);
      setFormData({ subject: '', description: '', priority: 'medium' });
    } catch (err) {
      setFormError(err.message || 'Une erreur est survenue');
    } finally {
      setFormLoading(false);
    }
  };

  // --- Répondre à un ticket ---
  const handleReply = async () => {
    if (!replyText.trim() || !selectedTicket) return;
    setReplyLoading(true);
    try {
      const id = selectedTicket.id;
      const ticket = tickets.find((tk) => tk.id === id);
      const replies = [
        ...(ticket.replies || []),
        { text: replyText.trim(), at: new Date().toISOString(), by: user?.name || user?.email || 'Moi' },
      ];
      if (!isUsingMock) {
        const currentBody = ticket.body || ticket.description || '';
        await ticketApi.update(id, {
          description: `${currentBody}\n\n[Reply ${new Date().toISOString()}]: ${replyText.trim()}`,
          status: 'in_progress',
        });
      }
      setTickets(tickets.map((tk) => (tk.id === id ? { ...tk, replies, status: 'in_progress' } : tk)));
      setSelectedTicket((prev) =>
        prev?.id === id ? { ...prev, replies, status: 'in_progress' } : prev
      );
      setReplyText('');
      setMessage({ type: 'success', text: 'Réponse envoyée' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Erreur lors de l\'envoi' });
    } finally {
      setReplyLoading(false);
    }
  };

  // --- Fermer un ticket ---
  const handleCloseTicket = async () => {
    if (!selectedTicket) return;
    if (!window.confirm('Fermer définitivement ce ticket ?')) return;
    setClosingLoading(true);
    try {
      const id = selectedTicket.id;
      if (!isUsingMock) {
        await ticketApi.update(id, { status: 'closed' });
      }
      setTickets(tickets.map((tk) => (tk.id === id ? { ...tk, status: 'closed' } : tk)));
      setSelectedTicket((prev) => (prev?.id === id ? { ...prev, status: 'closed' } : prev));
      setMessage({ type: 'success', text: 'Ticket fermé' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Erreur lors de la fermeture' });
    } finally {
      setClosingLoading(false);
    }
  };

  // --- Marquer toutes les notifications comme lues ---
  const handleMarkAllRead = async () => {
    try {
      if (!isUsingMock) {
        await apiClient.put('/notifications/read-all');
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
      setMessage({ type: 'success', text: 'Toutes les notifications marquées comme lues' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Erreur' });
    }
  };

  // --- Exporter CSV ---
  const exportCSV = useCallback(() => {
    const headers = ['Sujet', 'Description', 'Statut', 'Priorité', 'Date création', 'Réponses'];
    const rows = filteredTickets.map((tk) => [
      `"${(tk.subject || tk.title || '').replace(/"/g, '""')}"`,
      `"${(tk.body || tk.description || '').replace(/"/g, '""')}"`,
      `"${tk.status || ''}"`,
      `"${tk.priority || ''}"`,
      `"${tk.createdAt || tk.created_at || ''}"`,
      `"${(tk.replies || []).length}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tickets_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filteredTickets]);

  // --- Ouvrir le détail ---
  const openDetail = useCallback((ticket) => {
    setSelectedTicket(ticket);
    setShowDetail(true);
    setReplyText('');
  }, []);

  // --- Ouvrir le formulaire ---
  const openAddForm = useCallback(() => {
    setFormData({ subject: '', description: '', priority: 'medium' });
    setFormError(null);
    setShowForm(true);
  }, []);

  // =========================================================================
  // Rendu
  // =========================================================================

  return (
    <div className="ofx-scrollable-page">
      {/* En-tête */}
      <div className="ofx-screen-header">
        <div className="ofx-screen-icon"><MessageSquare size={28} /></div>
        <div>
          <h2 className="ofx-screen-title">{'Tickets de support'}</h2>
          <p className="ofx-screen-desc">{'Gérez les demandes d\'assistance et les notifications'}</p>
        </div>
      </div>

      {/* Messages flash */}
      {message && (
        <div
          className={`ofx-alert ${message.type === 'success' ? 'ofx-alert-success' : 'ofx-alert-error'}`}
          style={{ marginBottom: '16px' }}
        >
          {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{message.text}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* STATISTIQUES                                                     */}
      {/* ================================================================= */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
        gap: '12px',
        marginBottom: '20px',
      }}>
        {[
          { label: 'Total tickets', value: stats.total, icon: MessageSquare, color: '#6366F1' },
          { label: 'Ouverts', value: stats.open, icon: AlertCircle, color: '#10B981' },
          { label: 'Résolus', value: stats.resolved, icon: CheckCircle2, color: '#64748B' },
        ].map((stat) => (
          <div key={stat.label} className="card" style={{
            padding: '16px',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: `${stat.color}15`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <stat.icon size={22} color={stat.color} />
            </div>
            <div>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)' }}>{stat.label}</p>
              <p style={{ margin: '2px 0 0', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                {stat.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* ================================================================= */}
      {/* BARRE D'ACTIONS + FILTRES                                        */}
      {/* ================================================================= */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        marginBottom: '12px',
        flexWrap: 'wrap',
      }}>
        {/* Recherche */}
        <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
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
            placeholder="Rechercher par sujet ou contenu…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '10px 12px 10px 36px',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              fontSize: '14px',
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

        {/* Bouton Nouveau ticket */}
        <button
          type="button"
          className="btn btn-primary"
          onClick={openAddForm}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: '10px',
            fontWeight: 600,
            fontSize: '14px',
            whiteSpace: 'nowrap',
          }}
        >
          <Plus size={18} />
          <span>Nouveau ticket</span>
        </button>

        {/* Bouton Export CSV */}
        <button
          type="button"
          className="btn btn-secondary"
          onClick={exportCSV}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: '10px',
            fontWeight: 600,
            fontSize: '14px',
            whiteSpace: 'nowrap',
          }}
        >
          <Download size={18} />
          <span>CSV</span>
        </button>
      </div>

      {/* Filtres statut et priorité */}
      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '16px',
        flexWrap: 'wrap',
        alignItems: 'center',
      }}>
        <Filter size={14} style={{ color: 'var(--text-secondary)', marginRight: '4px' }} />
        {STATUS_FILTER_OPTIONS.map((opt) => {
          const isActive = statusFilter === opt.value;
          const badge = opt.value ? statusBadge(opt.value) : null;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: `1px solid ${isActive ? 'var(--indigo-strong)' : 'var(--border-color)'}`,
                background: isActive ? 'var(--indigo-soft)' : 'transparent',
                color: isActive ? 'var(--indigo-strong)' : 'var(--text-secondary)',
                fontWeight: isActive ? 600 : 400,
                fontSize: '13px',
                cursor: 'pointer',
                transition: 'all 0.15s',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              {badge && <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: badge.color, display: 'inline-block' }} />}
              {opt.label}
            </button>
          );
        })}

        <span style={{ width: '1px', height: '24px', background: 'var(--border-color)', margin: '0 4px' }} />

        {PRIORITY_FILTER_OPTIONS.map((opt) => {
          const isActive = priorityFilter === opt.value;
          const badge = opt.value ? priorityBadge(opt.value) : null;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPriorityFilter(opt.value)}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: `1px solid ${isActive ? 'var(--indigo-strong)' : 'var(--border-color)'}`,
                background: isActive ? 'var(--indigo-soft)' : 'transparent',
                color: isActive ? 'var(--indigo-strong)' : 'var(--text-secondary)',
                fontWeight: isActive ? 600 : 400,
                fontSize: '13px',
                cursor: 'pointer',
                transition: 'all 0.15s',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              {badge && <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: badge.color, display: 'inline-block' }} />}
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Compteur */}
      <p style={{
        fontSize: '13px',
        color: 'var(--text-secondary)',
        marginBottom: '12px',
      }}>
        {filteredTickets.length} ticket{filteredTickets.length !== 1 ? 's' : ''}
        {(searchQuery || statusFilter || priorityFilter) && ` (filtrés sur ${(Array.isArray(tickets) ? tickets : []).length} total)`}
      </p>

      {/* ================================================================= */}
      {/* TABLEAU DES TICKETS                                               */}
      {/* ================================================================= */}
      {filteredTickets.length === 0 ? (
        <div className="card" style={{
          textAlign: 'center',
          padding: '40px 20px',
          color: 'var(--text-secondary)',
        }}>
          <MessageSquare size={40} style={{ opacity: 0.3, marginBottom: '12px' }} />
          <p style={{ fontSize: '15px', fontWeight: 500, marginBottom: '4px' }}>
            {searchQuery || statusFilter || priorityFilter ? 'Aucun ticket trouvé' : 'Aucun ticket'}
          </p>
          <p style={{ fontSize: '13px' }}>
            {searchQuery || statusFilter || priorityFilter
              ? 'Essayez de modifier vos filtres'
              : 'Cliquez sur "Nouveau ticket" pour créer votre premier ticket'}
          </p>
        </div>
      ) : (
        <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '14px',
            }}>
              <thead>
                <tr style={{
                  background: 'var(--bg-secondary)',
                  borderBottom: '1px solid var(--border-color)',
                }}>
                  <th style={thStyle}>Sujet</th>
                  <th style={thStyle}>Statut</th>
                  <th style={thStyle}>Priorité</th>
                  <th style={thStyle}>Date</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map((tk) => {
                  const sBadge = statusBadge(tk.status);
                  const pBadge = priorityBadge(tk.priority);
                  return (
                    <tr
                      key={tk.id}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        transition: 'background 0.15s',
                        cursor: 'pointer',
                      }}
                      className="ofx-table-row"
                      onClick={() => openDetail(tk)}
                    >
                      <td style={tdStyle}>
                        <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                          {tk.subject || tk.title || 'Sans sujet'}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 500,
                          color: sBadge.color,
                          background: sBadge.bg,
                        }}>
                          {sBadge.label}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 500,
                          color: pBadge.color,
                          background: pBadge.bg,
                        }}>
                          {pBadge.label}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          {formatDate(tk.createdAt || tk.created_at)}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(tk);
                          }}
                          style={iconBtnStyle}
                          title="Voir le détail"
                        >
                          <MessageSquare size={14} />
                        </button>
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
      {/* PANNEAU LATÉRAL DÉTAIL TICKET                                    */}
      {/* ================================================================= */}
      {showDetail && selectedTicket && (
        <>
          {/* Backdrop */}
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.4)',
              zIndex: 998,
            }}
            onClick={() => setShowDetail(false)}
          />

          {/* Panneau latéral */}
          <div style={{
            position: 'fixed',
            top: 0,
            right: 0,
            width: 'min(520px, 100vw)',
            height: '100vh',
            background: 'var(--bg-primary)',
            zIndex: 999,
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '-4px 0 24px rgba(0,0,0,0.15)',
            overflow: 'hidden',
          }}>
            {/* Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-color)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  background: 'var(--indigo-soft)',
                  color: 'var(--indigo-strong)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <MessageSquare size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedTicket.subject || selectedTicket.title || 'Ticket'}
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {formatDateTime(selectedTicket.createdAt || selectedTicket.created_at)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetail(false)}
                style={{
                  background: 'var(--bg-secondary)',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Contenu scrollable */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
              {/* Badges */}
              <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
                {(() => {
                  const b = statusBadge(selectedTicket.status);
                  return (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 14px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: b.color,
                      background: b.bg,
                    }}>
                      {b.label}
                    </span>
                  );
                })()}
                {(() => {
                  const b = priorityBadge(selectedTicket.priority);
                  return (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 14px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: b.color,
                      background: b.bg,
                    }}>
                      {b.label}
                    </span>
                  );
                })()}
              </div>

              {/* Description */}
              <div style={{ marginBottom: '24px' }}>
                <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Description
                </h4>
                <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-primary)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                  {selectedTicket.body || selectedTicket.description || 'Aucune description'}
                </p>
              </div>

              {/* Historique des réponses */}
              <div style={{ marginBottom: '20px' }}>
                <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Réponses ({Array.isArray(selectedTicket.replies) ? selectedTicket.replies.length : 0})
                </h4>
                {Array.isArray(selectedTicket.replies) && selectedTicket.replies.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {selectedTicket.replies.map((r, idx) => (
                      <div
                        key={idx}
                        className="card"
                        style={{
                          padding: '12px 14px',
                          borderLeft: '3px solid var(--indigo-strong)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--indigo-strong)' }}>
                            {r.by || 'Réponse'}
                          </span>
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                            {formatDateTime(r.at)}
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
                          {r.text}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '13px', fontStyle: 'italic' }}>
                    Aucune réponse pour le moment
                  </p>
                )}
              </div>

              {/* Formulaire de réponse */}
              {selectedTicket.status !== 'closed' && selectedTicket.status !== 'fermé' && selectedTicket.status !== 'ferme' && (
                <div style={{
                  padding: '16px',
                  borderRadius: '12px',
                  background: 'var(--bg-secondary)',
                  marginBottom: '20px',
                }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Ajouter une réponse
                  </h4>
                  <textarea
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Écrivez votre réponse…"
                    rows={3}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-primary)',
                      color: 'var(--text-primary)',
                      fontSize: '14px',
                      outline: 'none',
                      boxSizing: 'border-box',
                      resize: 'vertical',
                      fontFamily: 'inherit',
                      marginBottom: '10px',
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={replyLoading || !replyText.trim()}
                    onClick={handleReply}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 18px',
                      borderRadius: '10px',
                      fontWeight: 600,
                      fontSize: '14px',
                    }}
                  >
                    {replyLoading ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <MessageSquare size={16} />
                    )}
                    <span>Envoyer</span>
                  </button>
                </div>
              )}

              {/* Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
                {selectedTicket.status !== 'closed' && selectedTicket.status !== 'fermé' && selectedTicket.status !== 'ferme' && (
                  <button
                    type="button"
                    onClick={handleCloseTicket}
                    disabled={closingLoading}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 18px',
                      borderRadius: '10px',
                      fontWeight: 600,
                      fontSize: '14px',
                      width: '100%',
                      justifyContent: 'center',
                      background: 'rgba(239,68,68,0.1)',
                      border: '1px solid rgba(239,68,68,0.2)',
                      color: '#EF4444',
                      cursor: 'pointer',
                    }}
                  >
                    {closingLoading ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <X size={16} />
                    )}
                    <span>Fermer le ticket</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* MODAL CRÉATION DE TICKET                                         */}
      {/* ================================================================= */}
      {showForm && (
        <>
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.4)',
              zIndex: 999,
            }}
            onClick={() => setShowForm(false)}
          />
          <div style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 'min(480px, 92vw)',
            maxHeight: '90vh',
            background: 'var(--bg-primary)',
            borderRadius: '16px',
            zIndex: 1000,
            boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}>
            {/* Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-color)',
            }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Nouveau ticket
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                style={{
                  background: 'var(--bg-secondary)',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Formulaire */}
            <form onSubmit={handleCreateTicket} style={{ padding: '20px', overflowY: 'auto' }}>
              {formError && (
                <div className="ofx-alert ofx-alert-error" style={{ marginBottom: '16px' }}>
                  <AlertCircle size={14} />
                  <span>{formError}</span>
                </div>
              )}

              <div style={{ marginBottom: '16px' }}>
                <label style={labelStyle}>
                  Sujet <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <input
                  type="text"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  placeholder="Ex: Problème de transfert"
                  style={inputStyle}
                  required
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={labelStyle}>Description</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Décrivez votre problème en détail…"
                  rows={4}
                  style={{
                    ...inputStyle,
                    resize: 'vertical',
                    minHeight: '80px',
                    fontFamily: 'inherit',
                  }}
                />
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={labelStyle}>Priorité</label>
                <select
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                  style={inputStyle}
                >
                  <option value="low">Basse</option>
                  <option value="medium">Moyenne</option>
                  <option value="high">Haute</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="btn btn-secondary"
                  style={{
                    padding: '10px 20px',
                    borderRadius: '10px',
                    fontWeight: 600,
                    fontSize: '14px',
                  }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={formLoading}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 20px',
                    borderRadius: '10px',
                    fontWeight: 600,
                    fontSize: '14px',
                    opacity: formLoading ? 0.7 : 1,
                  }}
                >
                  {formLoading ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Save size={16} />
                  )}
                  <span>Créer le ticket</span>
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* SECTION NOTIFICATIONS                                            */}
      {/* ================================================================= */}
      <div style={{ marginTop: '40px' }}>
        <div className="ofx-section">
          <div className="ofx-section-header" style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Bell size={20} />
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: '22px',
                  height: '22px',
                  padding: '0 6px',
                  borderRadius: '11px',
                  background: '#EF4444',
                  color: '#fff',
                  fontSize: '12px',
                  fontWeight: 700,
                }}>
                  {unreadCount}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                {NOTIF_TYPE_OPTIONS.map((opt) => {
                  const isActive = notifTypeFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setNotifTypeFilter(opt.value)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        border: `1px solid ${isActive ? 'var(--indigo-strong)' : 'var(--border-color)'}`,
                        background: isActive ? 'var(--indigo-soft)' : 'transparent',
                        color: isActive ? 'var(--indigo-strong)' : 'var(--text-secondary)',
                        fontWeight: isActive ? 600 : 400,
                        fontSize: '12px',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleMarkAllRead}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 12px',
                    borderRadius: '6px',
                    fontWeight: 500,
                    fontSize: '12px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <CheckCircle2 size={14} />
                  <span>Tout marquer comme lu</span>
                </button>
              )}
            </div>
          </div>

          <div style={{ marginTop: '16px' }}>
            {filteredNotifications.length === 0 ? (
              <p className="ofx-empty" style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-secondary)' }}>
                {notifTypeFilter ? 'Aucune notification de ce type' : 'Aucune notification'}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {filteredNotifications.map((n) => {
                  const nStyle = notificationTypeStyle(n.type);
                  const Icon = nStyle.icon;
                  const isUnread = !n.read;
                  return (
                    <div
                      key={n.id}
                      className="card"
                      style={{
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                        borderLeft: isUnread ? `3px solid ${nStyle.color}` : '3px solid transparent',
                        opacity: isUnread ? 1 : 0.7,
                      }}
                    >
                      <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        background: nStyle.bg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}>
                        <Icon size={18} color={nStyle.color} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}>
                          <span style={{
                            fontSize: '13px',
                            fontWeight: isUnread ? 600 : 400,
                            color: 'var(--text-primary)',
                          }}>
                            {n.title}
                          </span>
                          <span style={{
                            fontSize: '11px',
                            color: 'var(--text-secondary)',
                            whiteSpace: 'nowrap',
                          }}>
                            {formatDateTime(n.createdAt)}
                          </span>
                        </div>
                        {n.body && (
                          <p style={{
                            margin: '4px 0 0',
                            fontSize: '12px',
                            color: 'var(--text-secondary)',
                            lineHeight: 1.4,
                          }}>
                            {n.body}
                          </p>
                        )}
                        <div style={{ marginTop: '4px', display: 'flex', gap: '6px' }}>
                          <span style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '10px',
                            fontWeight: 500,
                            color: nStyle.color,
                            background: nStyle.bg,
                          }}>
                            {n.type}
                          </span>
                          {n.channel && (
                            <span style={{
                              padding: '1px 6px',
                              borderRadius: '4px',
                              fontSize: '10px',
                              fontWeight: 500,
                              color: 'var(--text-secondary)',
                              background: 'var(--bg-secondary)',
                            }}>
                              {n.channel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Styles partagés
// ---------------------------------------------------------------------------

const thStyle = {
  padding: '10px 14px',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  textAlign: 'left',
  fontSize: '12px',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  whiteSpace: 'nowrap',
};

const tdStyle = {
  padding: '12px 14px',
  color: 'var(--text-primary)',
  fontSize: '13px',
  whiteSpace: 'nowrap',
};

const inputStyle = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid var(--border-color)',
  background: 'var(--bg-secondary)',
  color: 'var(--text-primary)',
  fontSize: '14px',
  outline: 'none',
  boxSizing: 'border-box',
  transition: 'border-color 0.15s',
};

const labelStyle = {
  display: 'block',
  fontSize: '13px',
  fontWeight: 500,
  color: 'var(--text-primary)',
  marginBottom: '6px',
};

const iconBtnStyle = {
  background: 'var(--bg-secondary)',
  border: '1px solid var(--border-color)',
  borderRadius: '8px',
  padding: '6px',
  cursor: 'pointer',
  color: 'var(--text-secondary)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  lineHeight: 1,
};