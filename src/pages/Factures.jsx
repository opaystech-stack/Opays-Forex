import { useState, useMemo, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { useT } from '../i18n';
import {
  FileText, Plus, Search, X, Download, Edit2, CheckCircle2,
  Clock, Loader2, Save, AlertCircle, DollarSign, TrendingUp,
  Ban, Trash2, Eye,
} from 'lucide-react';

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
    case 'paid':
      return { label: 'Payée', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
    case 'pending':
      return { label: 'En attente', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' };
    case 'overdue':
      return { label: 'En retard', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' };
    case 'cancelled':
      return { label: 'Annulée', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
    default:
      return { label: status || '—', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
}

const STATUS_OPTIONS = [
  { value: '', label: 'Toutes' },
  { value: 'pending', label: 'En attente' },
  { value: 'paid', label: 'Payée' },
  { value: 'overdue', label: 'En retard' },
  { value: 'cancelled', label: 'Annulée' },
];

// ---------------------------------------------------------------------------
// Composant principal
// ---------------------------------------------------------------------------

export default function Factures() {
  const {
    invoices,
    customers,
    createInvoice,
    updateInvoice,
    deleteInvoice,
    getInvoices,
  } = useApp();
  const t = useT();

  // État local
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [formData, setFormData] = useState({
    invoice_number: '',
    customer_id: '',
    amount: '',
    currency_code: 'USD',
    due_date: '',
    status: 'pending',
    note: '',
  });
  const [formError, setFormError] = useState(null);
  const [formLoading, setFormLoading] = useState(false);

  // Filtrage
  const filteredInvoices = useMemo(() => {
    let result = Array.isArray(invoices) ? invoices : [];
    if (statusFilter) {
      result = result.filter((inv) => inv.status === statusFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((inv) => {
        const num = (inv.invoice_number || '').toLowerCase();
        const customerName = (inv.customer_name || '').toLowerCase();
        const amount = String(inv.amount || '');
        return num.includes(q) || customerName.includes(q) || amount.includes(q);
      });
    }
    return result;
  }, [invoices, searchQuery, statusFilter]);

  // Statistiques
  const stats = useMemo(() => {
    const list = Array.isArray(invoices) ? invoices : [];
    const total = list.length;
    const totalAmount = list.reduce((s, inv) => s + Number(inv.amount || 0), 0);
    const collected = list
      .filter((inv) => inv.status === 'paid')
      .reduce((s, inv) => s + Number(inv.amount || 0), 0);
    const pending = list
      .filter((inv) => inv.status === 'pending' || inv.status === 'overdue')
      .reduce((s, inv) => s + Number(inv.amount || 0), 0);
    return { total, totalAmount, collected, pending };
  }, [invoices]);

  // Trouver le nom du client
  const getCustomerName = useCallback((customerId) => {
    if (!customerId) return '—';
    const c = (Array.isArray(customers) ? customers : []).find((c) => c.id === customerId);
    return c ? c.name : 'Client inconnu';
  }, [customers]);

  // Ouvrir le détail
  const openDetail = useCallback((invoice) => {
    setSelectedInvoice(invoice);
    setShowDetail(true);
  }, []);

  // Ouvrir le formulaire d'édition
  const openEditForm = useCallback((invoice) => {
    setEditingInvoice(invoice);
    setFormData({
      invoice_number: invoice?.invoice_number || '',
      customer_id: invoice?.customer_id || '',
      amount: invoice?.amount || '',
      currency_code: invoice?.currency_code || 'USD',
      due_date: invoice?.due_date ? invoice.due_date.split('T')[0] : '',
      status: invoice?.status || 'pending',
      note: invoice?.note || '',
    });
    setFormError(null);
    setShowForm(true);
  }, []);

  // Ouvrir le formulaire d'ajout
  const openAddForm = useCallback(() => {
    setEditingInvoice(null);
    setFormData({
      invoice_number: '',
      customer_id: '',
      amount: '',
      currency_code: 'USD',
      due_date: '',
      status: 'pending',
      note: '',
    });
    setFormError(null);
    setShowForm(true);
  }, []);

  // Soumettre le formulaire
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.invoice_number.trim()) {
      setFormError('Le numéro de facture est requis');
      return;
    }
    if (!formData.amount || Number(formData.amount) <= 0) {
      setFormError('Le montant doit être un nombre positif');
      return;
    }

    setFormLoading(true);
    try {
      let res;
      if (editingInvoice) {
        res = await updateInvoice(editingInvoice.id, {
          invoice_number: formData.invoice_number.trim(),
          customer_id: formData.customer_id || null,
          amount: Number(formData.amount),
          currency_code: formData.currency_code,
          due_date: formData.due_date || null,
          status: formData.status,
          note: formData.note.trim() || null,
        });
      } else {
        res = await createInvoice({
          invoice_number: formData.invoice_number.trim(),
          customer_id: formData.customer_id || null,
          amount: Number(formData.amount),
          currency_code: formData.currency_code,
          due_date: formData.due_date || null,
          status: formData.status,
          note: formData.note.trim() || null,
        });
      }

      if (res.success) {
        setShowForm(false);
        setEditingInvoice(null);
      } else {
        setFormError(res.error || 'Une erreur est survenue');
      }
    } catch (err) {
      setFormError(err.message || 'Une erreur est survenue');
    } finally {
      setFormLoading(false);
    }
  };

  // Marquer comme payée
  const markAsPaid = useCallback(async (invoice) => {
    if (!invoice || invoice.status === 'paid') return;
    const res = await updateInvoice(invoice.id, {
      status: 'paid',
      paid_at: new Date().toISOString(),
    });
    if (res.success) {
      setSelectedInvoice((prev) =>
        prev?.id === invoice.id ? { ...prev, status: 'paid', paid_at: new Date().toISOString() } : prev
      );
    }
  }, [updateInvoice]);

  // Supprimer une facture
  const handleDelete = useCallback(async (invoice) => {
    if (!window.confirm(`Supprimer la facture ${invoice.invoice_number || ''} ?`)) return;
    const res = await deleteInvoice(invoice.id);
    if (res.success) {
      if (selectedInvoice?.id === invoice.id) {
        setShowDetail(false);
        setSelectedInvoice(null);
      }
    }
  }, [deleteInvoice, selectedInvoice]);

  // Exporter CSV
  const exportCSV = useCallback(() => {
    const headers = ['Numéro', 'Client', 'Montant', 'Devise', 'Statut', 'Date échéance', 'Date paiement', 'Date création'];
    const rows = filteredInvoices.map((inv) => [
      `"${(inv.invoice_number || '').replace(/"/g, '""')}"`,
      `"${(inv.customer_name || getCustomerName(inv.customer_id) || '').replace(/"/g, '""')}"`,
      `"${inv.amount || 0}"`,
      `"${inv.currency_code || 'USD'}"`,
      `"${inv.status || ''}"`,
      `"${inv.due_date || ''}"`,
      `"${inv.paid_at || ''}"`,
      `"${inv.created_at || ''}"`,
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `factures_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filteredInvoices, getCustomerName]);

  // =========================================================================
  // Rendu
  // =========================================================================

  return (
    <div className="ofx-scrollable-page">
      {/* En-tête */}
      <div className="ofx-screen-header">
        <div className="ofx-screen-icon"><FileText size={28} /></div>
        <div>
          <h2 className="ofx-screen-title">{'Factures & Paiements'}</h2>
          <p className="ofx-screen-desc">{'Gérez vos factures et suivez les paiements'}</p>
        </div>
      </div>

      {/* Statistiques */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
        gap: '12px',
        marginBottom: '20px',
      }}>
        {[
          { label: 'Total factures', value: stats.total, icon: FileText, color: '#6366F1' },
          { label: 'Montant total', value: `${stats.totalAmount.toLocaleString()} $`, icon: DollarSign, color: '#10B981' },
          { label: 'Encaissé', value: `${stats.collected.toLocaleString()} $`, icon: TrendingUp, color: '#10B981' },
          { label: 'En attente', value: `${stats.pending.toLocaleString()} $`, icon: Clock, color: '#F59E0B' },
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
              <p style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                {stat.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Barre d'actions */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        marginBottom: '16px',
        flexWrap: 'wrap',
      }}>
        {/* Recherche */}
        <div style={{
          flex: 1,
          minWidth: '200px',
          position: 'relative',
        }}>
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
            placeholder="Rechercher par numéro, client ou montant…"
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

        {/* Bouton Nouvelle facture */}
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
          <span>Nouvelle facture</span>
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

      {/* Filtre par statut */}
      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '16px',
        flexWrap: 'wrap',
      }}>
        {STATUS_OPTIONS.map((opt) => {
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
      </div>

      {/* Compteur */}
      <p style={{
        fontSize: '13px',
        color: 'var(--text-secondary)',
        marginBottom: '12px',
      }}>
        {filteredInvoices.length} facture{filteredInvoices.length !== 1 ? 's' : ''}
        {searchQuery && ` (filtrées sur ${(Array.isArray(invoices) ? invoices : []).length} total)`}
      </p>

      {/* Tableau des factures */}
      {filteredInvoices.length === 0 ? (
        <div className="card" style={{
          textAlign: 'center',
          padding: '40px 20px',
          color: 'var(--text-secondary)',
        }}>
          <FileText size={40} style={{ opacity: 0.3, marginBottom: '12px' }} />
          <p style={{ fontSize: '15px', fontWeight: 500, marginBottom: '4px' }}>
            {searchQuery || statusFilter ? 'Aucune facture trouvée' : 'Aucune facture'}
          </p>
          <p style={{ fontSize: '13px' }}>
            {searchQuery || statusFilter
              ? 'Essayez de modifier vos filtres'
              : 'Cliquez sur "Nouvelle facture" pour créer votre première facture'}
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
                  <th style={thStyle}>N° Facture</th>
                  <th style={thStyle}>Client</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Montant</th>
                  <th style={thStyle}>Statut</th>
                  <th style={thStyle}>Échéance</th>
                  <th style={thStyle}>Créé le</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((invoice) => {
                  const badge = statusBadge(invoice.status);
                  return (
                    <tr
                      key={invoice.id}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        transition: 'background 0.15s',
                        cursor: 'pointer',
                      }}
                      className="ofx-table-row"
                      onClick={() => openDetail(invoice)}
                    >
                      <td style={tdStyle}>
                        <span style={{ fontWeight: 500, color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                          {invoice.invoice_number || '—'}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          {invoice.customer_name || getCustomerName(invoice.customer_id)}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                        {Number(invoice.amount || 0).toLocaleString()} {invoice.currency_code || 'USD'}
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
                          color: badge.color,
                          background: badge.bg,
                        }}>
                          {badge.label}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          {formatDate(invoice.due_date)}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          {formatDate(invoice.created_at)}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetail(invoice);
                            }}
                            style={iconBtnStyle}
                            title="Voir le détail"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditForm(invoice);
                            }}
                            style={iconBtnStyle}
                            title="Modifier"
                          >
                            <Edit2 size={14} />
                          </button>
                          {invoice.status !== 'paid' && (
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                await markAsPaid(invoice);
                              }}
                              style={{ ...iconBtnStyle, color: '#10B981' }}
                              title="Marquer comme payée"
                            >
                              <CheckCircle2 size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(invoice);
                            }}
                            style={{ ...iconBtnStyle, color: '#EF4444' }}
                            title="Supprimer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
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
      {/* PANNEAU LATÉRAL DÉTAIL FACTURE                                   */}
      {/* ================================================================= */}
      {showDetail && selectedInvoice && (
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
                  <FileText size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedInvoice.invoice_number || 'Facture'}
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {selectedInvoice.customer_name || getCustomerName(selectedInvoice.customer_id)}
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
              {/* Badge statut */}
              <div style={{ marginBottom: '20px' }}>
                {(() => {
                  const badge = statusBadge(selectedInvoice.status);
                  return (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 14px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: badge.color,
                      background: badge.bg,
                    }}>
                      {badge.label}
                    </span>
                  );
                })()}
              </div>

              {/* Infos principales */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '16px',
                marginBottom: '20px',
              }}>
                <div>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' }}>Montant</p>
                  <p style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                    {Number(selectedInvoice.amount || 0).toLocaleString()} {selectedInvoice.currency_code || 'USD'}
                  </p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' }}>Client</p>
                  <p style={{ margin: 0, fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {selectedInvoice.customer_name || getCustomerName(selectedInvoice.customer_id)}
                  </p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' }}>Date d'échéance</p>
                  <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-primary)' }}>
                    {formatDate(selectedInvoice.due_date)}
                  </p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' }}>Date de création</p>
                  <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-primary)' }}>
                    {formatDateTime(selectedInvoice.created_at)}
                  </p>
                </div>
                {selectedInvoice.paid_at && (
                  <div>
                    <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' }}>Payée le</p>
                    <p style={{ margin: 0, fontSize: '14px', color: '#10B981', fontWeight: 500 }}>
                      {formatDateTime(selectedInvoice.paid_at)}
                    </p>
                  </div>
                )}
              </div>

              {/* Lignes de facture */}
              {Array.isArray(selectedInvoice.items) && selectedInvoice.items.length > 0 && (
                <div style={{ marginBottom: '20px' }}>
                  <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Lignes de facture
                  </h4>
                  <div style={{ borderRadius: '10px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-secondary)' }}>
                          <th style={{ ...thStyle, fontSize: '11px' }}>Description</th>
                          <th style={{ ...thStyle, fontSize: '11px', textAlign: 'center' }}>Qté</th>
                          <th style={{ ...thStyle, fontSize: '11px', textAlign: 'right' }}>Prix unitaire</th>
                          <th style={{ ...thStyle, fontSize: '11px', textAlign: 'right' }}>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedInvoice.items.map((item, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                            <td style={tdStyle}>{item.description || '—'}</td>
                            <td style={{ ...tdStyle, textAlign: 'center' }}>{item.quantity || 1}</td>
                            <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {Number(item.unitPrice || 0).toLocaleString()}
                            </td>
                            <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                              {Number((item.quantity || 1) * (item.unitPrice || 0)).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Note */}
              {selectedInvoice.note && (
                <div style={{ marginBottom: '20px' }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>Note</h4>
                  <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {selectedInvoice.note}
                  </p>
                </div>
              )}

              {/* Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
                {selectedInvoice.status !== 'paid' && selectedInvoice.status !== 'cancelled' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => markAsPaid(selectedInvoice)}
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
                    }}
                  >
                    <CheckCircle2 size={16} />
                    <span>Marquer comme payée</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowDetail(false);
                    openEditForm(selectedInvoice);
                  }}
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
                  }}
                >
                  <Edit2 size={16} />
                  <span>Modifier</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(selectedInvoice)}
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
                  <Trash2 size={16} />
                  <span>Supprimer</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* MODAL FORMULAIRE AJOUT / ÉDITION                                 */}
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
            width: 'min(520px, 92vw)',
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
                {editingInvoice ? 'Modifier la facture' : 'Nouvelle facture'}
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
            <form onSubmit={handleFormSubmit} style={{ padding: '20px', overflowY: 'auto' }}>
              {formError && (
                <div className="ofx-alert ofx-alert-error" style={{ marginBottom: '16px' }}>
                  <AlertCircle size={14} />
                  <span>{formError}</span>
                </div>
              )}

              <div style={{ marginBottom: '16px' }}>
                <label style={labelStyle}>
                  Numéro de facture <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <input
                  type="text"
                  value={formData.invoice_number}
                  onChange={(e) => setFormData({ ...formData, invoice_number: e.target.value })}
                  placeholder="Ex: FAC-2024-001"
                  style={inputStyle}
                  required
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={labelStyle}>Client</label>
                <select
                  value={formData.customer_id}
                  onChange={(e) => setFormData({ ...formData, customer_id: e.target.value })}
                  style={inputStyle}
                >
                  <option value="">Sélectionner un client</option>
                  {(Array.isArray(customers) ? customers : []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label style={labelStyle}>
                    Montant <span style={{ color: '#EF4444' }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    placeholder="0.00"
                    style={inputStyle}
                    required
                  />
                </div>
                <div>
                  <label style={labelStyle}>Devise</label>
                  <select
                    value={formData.currency_code}
                    onChange={(e) => setFormData({ ...formData, currency_code: e.target.value })}
                    style={inputStyle}
                  >
                    <option value="USD">USD</option>
                    <option value="CDF">CDF</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label style={labelStyle}>Date d'échéance</label>
                  <input
                    type="date"
                    value={formData.due_date}
                    onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Statut</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    style={inputStyle}
                  >
                    <option value="pending">En attente</option>
                    <option value="paid">Payée</option>
                    <option value="overdue">En retard</option>
                    <option value="cancelled">Annulée</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={labelStyle}>Note</label>
                <textarea
                  value={formData.note}
                  onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                  placeholder="Informations complémentaires…"
                  rows={3}
                  style={{
                    ...inputStyle,
                    resize: 'vertical',
                    minHeight: '60px',
                    fontFamily: 'inherit',
                  }}
                />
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
                  <span>{editingInvoice ? 'Enregistrer' : 'Créer la facture'}</span>
                </button>
              </div>
            </form>
          </div>
        </>
      )}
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
