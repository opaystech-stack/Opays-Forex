import { useState, useMemo, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { useT } from '../i18n';
import {
  Users, Plus, Search, X, Download, Edit2, Phone, Mail,
  Clock, Loader2, Save, AlertCircle,
  CheckCircle2, FileText, CreditCard, Tv,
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

function kycBadge(status) {
  if (!status || status === 'pending') {
    return { label: 'En attente', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' };
  }
  if (status === 'verified') {
    return { label: 'Vérifié', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
  }
  if (status === 'rejected') {
    return { label: 'Rejeté', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' };
  }
  return { label: status, color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
}

// ---------------------------------------------------------------------------
// Composant principal
// ---------------------------------------------------------------------------

export default function Clients() {
  const {
    customers,
    transactions,
    loans,
    subscriptions,
    createCustomer,
    updateCustomer,
    getCustomerHistory,
    getCustomerReminders,
  } = useApp();
  const t = useT();

  // État local
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showCustomerCard, setShowCustomerCard] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [formData, setFormData] = useState({ name: '', phone: '', email: '', notes: '' });
  const [formError, setFormError] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [detailTab, setDetailTab] = useState('transactions'); // 'transactions' | 'loans' | 'subscriptions'

  // Filtrage
  const filteredCustomers = useMemo(() => {
    if (!Array.isArray(customers)) return [];
    if (!searchQuery.trim()) return customers;
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      const name = (c.name || '').toLowerCase();
      const phone = (c.phone || '').toLowerCase();
      const email = (c.email || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || email.includes(q);
    });
  }, [customers, searchQuery]);

  // Ouvrir le détail client
  const openCustomerDetail = useCallback((customer) => {
    setSelectedCustomer(customer);
    setShowCustomerCard(true);
    setDetailTab('transactions');
  }, []);

  // Ouvrir le formulaire d'édition
  const openEditForm = useCallback((customer) => {
    setEditingCustomer(customer);
    setFormData({
      name: customer?.name || '',
      phone: customer?.phone || '',
      email: customer?.email || '',
      notes: customer?.notes || '',
    });
    setFormError(null);
    setShowForm(true);
  }, []);

  // Ouvrir le formulaire d'ajout
  const openAddForm = useCallback(() => {
    setEditingCustomer(null);
    setFormData({ name: '', phone: '', email: '', notes: '' });
    setFormError(null);
    setShowForm(true);
  }, []);

  // Soumettre le formulaire
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.name.trim()) {
      setFormError('Le nom du client est requis');
      return;
    }

    setFormLoading(true);
    try {
      let res;
      if (editingCustomer) {
        res = await updateCustomer(editingCustomer.id, {
          name: formData.name.trim(),
          phone: formData.phone.trim() || null,
          email: formData.email.trim() || null,
          notes: formData.notes.trim() || null,
        });
      } else {
        res = await createCustomer({
          name: formData.name.trim(),
          phone: formData.phone.trim() || null,
          email: formData.email.trim() || null,
          notes: formData.notes.trim() || null,
        });
      }

      if (res.success) {
        setShowForm(false);
        setEditingCustomer(null);
      } else {
        setFormError(res.error || 'Une erreur est survenue');
      }
    } catch (err) {
      setFormError(err.message || 'Une erreur est survenue');
    } finally {
      setFormLoading(false);
    }
  };

  // Exporter CSV
  const exportCSV = useCallback(() => {
    const headers = ['Nom', 'Téléphone', 'Email', 'Statut KYC', 'Date création'];
    const rows = (Array.isArray(customers) ? customers : []).map((c) => [
      `"${(c.name || '').replace(/"/g, '""')}"`,
      `"${(c.phone || '').replace(/"/g, '""')}"`,
      `"${(c.email || '').replace(/"/g, '""')}"`,
      `"${(c.kyc_status || 'pending')}"`,
      `"${c.created_at || ''}"`,
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clients_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [customers]);

  // Données du client sélectionné pour CustomerCard
  const selectedCustomerHistory = selectedCustomer
    ? getCustomerHistory(selectedCustomer.id)
    : { operations: [], total: 0 };

  // Prêts du client sélectionné
  const customerLoans = useMemo(() => {
    if (!selectedCustomer) return [];
    return (Array.isArray(loans) ? loans : []).filter(
      (l) => l.customer_id === selectedCustomer.id
    );
  }, [selectedCustomer, loans]);

  // Abonnements du client sélectionné
  const customerSubscriptions = useMemo(() => {
    if (!selectedCustomer) return [];
    return (Array.isArray(subscriptions) ? subscriptions : []).filter(
      (s) => s.customer_id === selectedCustomer.id
    );
  }, [selectedCustomer, subscriptions]);

  // Rappels du client
  const customerReminders = selectedCustomer
    ? (typeof getCustomerReminders === 'function'
        ? getCustomerReminders(selectedCustomer.id)
        : [])
    : [];

  // =========================================================================
  // Rendu
  // =========================================================================

  return (
    <div className="ofx-scrollable-page">
      {/* En-tête */}
      <div className="ofx-screen-header">
        <div className="ofx-screen-icon"><Users size={28} /></div>
        <div>
          <h2 className="ofx-screen-title">{'Clients'}</h2>
          <p className="ofx-screen-desc">{'Gérez votre fichier client et consultez l\'historique'}</p>
        </div>
      </div>

      {/* Barre d'actions */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        marginBottom: '20px',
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
            placeholder="Rechercher par nom, téléphone ou email…"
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

        {/* Bouton Ajouter */}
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
          <span>Nouveau client</span>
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

      {/* Compteur */}
      <p style={{
        fontSize: '13px',
        color: 'var(--text-secondary)',
        marginBottom: '12px',
      }}>
        {filteredCustomers.length} client{filteredCustomers.length !== 1 ? 's' : ''}
        {searchQuery && ` (filtrés sur ${(Array.isArray(customers) ? customers : []).length} total)`}
      </p>

      {/* Tableau des clients */}
      {filteredCustomers.length === 0 ? (
        <div className="card" style={{
          textAlign: 'center',
          padding: '40px 20px',
          color: 'var(--text-secondary)',
        }}>
          <Users size={40} style={{ opacity: 0.3, marginBottom: '12px' }} />
          <p style={{ fontSize: '15px', fontWeight: 500, marginBottom: '4px' }}>
            {searchQuery ? 'Aucun client trouvé' : 'Aucun client'}
          </p>
          <p style={{ fontSize: '13px' }}>
            {searchQuery
              ? 'Essayez de modifier votre recherche'
              : 'Cliquez sur "Nouveau client" pour ajouter votre premier client'}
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
                  <th style={thStyle}>Client</th>
                  <th style={thStyle}>Téléphone</th>
                  <th style={thStyle}>Email</th>
                  <th style={thStyle}>Statut KYC</th>
                  <th style={thStyle}>Créé le</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((customer) => {
                  const kyc = kycBadge(customer.kyc_status);
                  return (
                    <tr
                      key={customer.id}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        transition: 'background 0.15s',
                        cursor: 'pointer',
                      }}
                      className="ofx-table-row"
                      onClick={() => openCustomerDetail(customer)}
                    >
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'var(--indigo-soft)',
                            color: 'var(--indigo-strong)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            fontSize: '14px',
                            fontWeight: 600,
                          }}>
                            {(customer.name || '?')[0].toUpperCase()}
                          </div>
                          <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                            {customer.name || 'Sans nom'}
                          </span>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          {customer.phone || '—'}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          {customer.email || '—'}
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
                          color: kyc.color,
                          background: kyc.bg,
                        }}>
                          {kyc.label}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                          {formatDate(customer.created_at)}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditForm(customer);
                          }}
                          style={{
                            background: 'none',
                            border: '1px solid var(--border-color)',
                            borderRadius: '8px',
                            padding: '6px 10px',
                            cursor: 'pointer',
                            color: 'var(--text-secondary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '12px',
                          }}
                          title="Modifier"
                        >
                          <Edit2 size={14} />
                          <span>Modifier</span>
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
      {/* MODAL DÉTAIL CLIENT (CustomerCard + infos supplémentaires)        */}
      {/* ================================================================= */}
      {showCustomerCard && selectedCustomer && (
        <>
          {/* Backdrop */}
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.4)',
              zIndex: 998,
            }}
            onClick={() => setShowCustomerCard(false)}
          />

          {/* Panneau latéral de détail */}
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
            {/* Header du panneau */}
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
                  borderRadius: '50%',
                  background: 'var(--indigo-soft)',
                  color: 'var(--indigo-strong)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '16px',
                  fontWeight: 600,
                }}>
                  {(selectedCustomer.name || '?')[0].toUpperCase()}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedCustomer.name || 'Sans nom'}
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {selectedCustomer.phone || '—'}
                    {selectedCustomer.email ? ` · ${selectedCustomer.email}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomerCard(false)}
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

            {/* Onglets de détail */}
            <div style={{
              display: 'flex',
              borderBottom: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
            }}>
              {[
                { id: 'transactions', label: 'Transactions', icon: FileText },
                { id: 'loans', label: 'Prêts', icon: CreditCard },
                { id: 'subscriptions', label: 'Abonnements', icon: Tv },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = detailTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailTab(tab.id)}
                    style={{
                      flex: 1,
                      padding: '10px 8px',
                      border: 'none',
                      borderBottom: isActive ? '2px solid var(--indigo-strong)' : '2px solid transparent',
                      background: 'transparent',
                      color: isActive ? 'var(--indigo-strong)' : 'var(--text-secondary)',
                      fontWeight: isActive ? 600 : 400,
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      transition: 'all 0.15s',
                    }}
                  >
                    <Icon size={14} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Contenu scrollable */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
              {/* Onglet Transactions */}
              {detailTab === 'transactions' && (
                <div>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '12px',
                  }}>
                    <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      Historique des transactions
                    </h4>
                    <span style={{
                      fontSize: '18px',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {selectedCustomerHistory.total}
                    </span>
                  </div>

                  {selectedCustomerHistory.operations.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center', padding: '20px 0' }}>
                      Aucune transaction pour ce client
                    </p>
                  ) : (
                    <div style={{ borderRadius: '10px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                        <thead>
                          <tr style={{ background: 'var(--bg-secondary)' }}>
                            <th style={{ ...thStyle, fontSize: '11px' }}>Date</th>
                            <th style={{ ...thStyle, fontSize: '11px', textAlign: 'right' }}>Montant</th>
                            <th style={{ ...thStyle, fontSize: '11px' }}>Type</th>
                            <th style={{ ...thStyle, fontSize: '11px' }}>Note</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedCustomerHistory.operations.map((op, idx) => (
                            <tr key={op.id || idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                              <td style={tdStyle}>{formatDateTime(op.timestamp || op.created_at)}</td>
                              <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                {op.source_amount != null
                                  ? `${Number(op.source_amount).toLocaleString()} ${op.source_currency || ''}`
                                  : '—'}
                              </td>
                              <td style={tdStyle}>
                                <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
                                  {op.type || op.transaction_type || '—'}
                                </span>
                              </td>
                              <td style={tdStyle}>
                                <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
                                  {op.note || '—'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Rappels / Relances */}
                  {customerReminders.length > 0 && (
                    <>
                      <h4 style={{ margin: '20px 0 12px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        Historique des relances
                      </h4>
                      <div style={{ borderRadius: '10px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                          <thead>
                            <tr style={{ background: 'var(--bg-secondary)' }}>
                              <th style={{ ...thStyle, fontSize: '11px' }}>Date</th>
                              <th style={{ ...thStyle, fontSize: '11px' }}>Contenu</th>
                              <th style={{ ...thStyle, fontSize: '11px' }}>Statut</th>
                            </tr>
                          </thead>
                          <tbody>
                            {customerReminders.map((rem, idx) => (
                              <tr key={rem.id || idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                <td style={tdStyle}>{formatDateTime(rem.created_at)}</td>
                                <td style={tdStyle}>
                                  <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
                                    {(rem.content || '').substring(0, 60)}{(rem.content || '').length > 60 ? '…' : ''}
                                  </span>
                                </td>
                                <td style={tdStyle}>
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    fontSize: '12px',
                                    color: rem.status === 'sent' ? '#10B981' : rem.status === 'failed' ? '#EF4444' : '#F59E0B',
                                  }}>
                                    {rem.status === 'sent' ? <CheckCircle2 size={12} /> : rem.status === 'failed' ? <AlertCircle size={12} /> : <Clock size={12} />}
                                    {rem.status || '—'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Onglet Prêts */}
              {detailTab === 'loans' && (
                <div>
                  <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Prêts ({customerLoans.length})
                  </h4>
                  {customerLoans.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center', padding: '20px 0' }}>
                      Aucun prêt pour ce client
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {customerLoans.map((loan) => (
                        <div
                          key={loan.id}
                          className="card"
                          style={{
                            padding: '14px 16px',
                            borderLeft: `4px solid ${
                              loan.status === 'paid' ? '#10B981'
                              : loan.status === 'pending' ? '#F59E0B'
                              : '#EF4444'
                            }`,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div>
                              <p style={{ margin: 0, fontWeight: 600, fontSize: '15px', color: 'var(--text-primary)' }}>
                                {Number(loan.amount).toLocaleString()} {loan.currency || 'USD'}
                              </p>
                              <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                                {loan.note || '—'}
                              </p>
                            </div>
                            <span style={{
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 500,
                              color: loan.status === 'paid' ? '#10B981'
                                : loan.status === 'pending' ? '#F59E0B'
                                : '#EF4444',
                              background: loan.status === 'paid' ? 'rgba(16,185,129,0.1)'
                                : loan.status === 'pending' ? 'rgba(245,158,11,0.1)'
                                : 'rgba(239,68,68,0.1)',
                            }}>
                              {loan.status === 'paid' ? 'Remboursé'
                                : loan.status === 'pending' ? 'En cours'
                                : loan.status || '—'}
                            </span>
                          </div>
                          {loan.due_date && (
                            <p style={{ margin: '8px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                              Échéance : {formatDate(loan.due_date)}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Onglet Abonnements */}
              {detailTab === 'subscriptions' && (
                <div>
                  <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Abonnements ({customerSubscriptions.length})
                  </h4>
                  {customerSubscriptions.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center', padding: '20px 0' }}>
                      Aucun abonnement pour ce client
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {customerSubscriptions.map((sub) => (
                        <div key={sub.id} className="card" style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div>
                              <p style={{ margin: 0, fontWeight: 600, fontSize: '15px', color: 'var(--text-primary)' }}>
                                {sub.provider || sub.service || 'Service'}
                              </p>
                              <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                                {sub.plan || sub.type || '—'}
                                {sub.amount ? ` · ${Number(sub.amount).toLocaleString()} ${sub.currency || ''}` : ''}
                              </p>
                            </div>
                            <span style={{
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 500,
                              color: sub.status === 'active' ? '#10B981'
                                : sub.status === 'expired' ? '#EF4444'
                                : '#F59E0B',
                              background: sub.status === 'active' ? 'rgba(16,185,129,0.1)'
                                : sub.status === 'expired' ? 'rgba(239,68,68,0.1)'
                                : 'rgba(245,158,11,0.1)',
                            }}>
                              {sub.status === 'active' ? 'Actif'
                                : sub.status === 'expired' ? 'Expiré'
                                : sub.status || '—'}
                            </span>
                          </div>
                          {sub.renewal_date && (
                            <p style={{ margin: '8px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                              Prochain renouvellement : {formatDate(sub.renewal_date)}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bouton d'édition en bas du panneau */}
              <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowCustomerCard(false);
                    openEditForm(selectedCustomer);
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
                  <span>Modifier ce client</span>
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
                {editingCustomer ? 'Modifier le client' : 'Nouveau client'}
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
                <label style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  marginBottom: '6px',
                }}>
                  Nom du client <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ex: Jean Kabamba"
                  style={inputStyle}
                  required
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  marginBottom: '6px',
                }}>
                  Téléphone
                </label>
                <div style={{ position: 'relative' }}>
                  <Phone size={16} style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-secondary)',
                    pointerEvents: 'none',
                  }} />
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+243XXXXXXXXX"
                    style={{ ...inputStyle, paddingLeft: '36px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  marginBottom: '6px',
                }}>
                  Email
                </label>
                <div style={{ position: 'relative' }}>
                  <Mail size={16} style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-secondary)',
                    pointerEvents: 'none',
                  }} />
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="client@exemple.com"
                    style={{ ...inputStyle, paddingLeft: '36px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  marginBottom: '6px',
                }}>
                  Notes
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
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
                  <span>{editingCustomer ? 'Enregistrer' : 'Créer le client'}</span>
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
