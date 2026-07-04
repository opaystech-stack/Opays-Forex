import { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useT } from '../i18n';
import { apiClient } from '../services/api';
import { supabase } from '../services/supabase';
import {
  Building2, Users, Settings, Shield, Mail, Calendar,
  CheckCircle2, AlertCircle, X, UserPlus, ToggleLeft, ToggleRight,
  Activity, Wallet, TrendingUp, BarChart3, Trash2, Edit3, Save, Receipt, Printer
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function AgencyAdmin() {
  const {
    currentAgency, agencyId, user, employees, invitations, customers,
    moduleStates, isModuleEnabled, setModuleEnabled,
    createInvitation, updateMemberRole, setMemberActivation,
    platformAgencies, setAgencyState, loading,
    wallets, transactions, expenses, loans, debts,
    isUsingMock, refreshData, deleteAgency,
    profilAcces, myPaymentProofs, pricingPlans,
  } = useApp();
  const t = useT();
  const navigate = useNavigate();

  const proPlan = useMemo(() => (pricingPlans || []).find(p => p.id === 'pro') || { price_monthly: 19, price_yearly: 190 }, [pricingPlans]);
  const entPlan = useMemo(() => (pricingPlans || []).find(p => p.id === 'enterprise') || { price_monthly: 49, price_yearly: 490 }, [pricingPlans]);

  const renderPlanPrice = (plan) => {
    const originalMonthly = Number(plan.price_monthly);
    const promoMonthly = plan.promo_price_monthly ? Number(plan.promo_price_monthly) : null;
    
    if (promoMonthly !== null && promoMonthly < originalMonthly) {
      return (
        <div style={{ margin: '16px 0 8px', display: 'flex', alignItems: 'baseline', gap: '8px' }}>
          <span style={{ fontSize: '28px', fontWeight: '800', color: 'var(--indigo-strong)' }}>{promoMonthly.toFixed(0)} $</span>
          <span style={{ fontSize: '16px', textDecoration: 'line-through', color: 'var(--text-muted)' }}>{originalMonthly.toFixed(0)} $</span>
          <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}> / mois</span>
        </div>
      );
    }
    return (
      <div style={{ margin: '16px 0 8px' }}>
        <span style={{ fontSize: '28px', fontWeight: '800' }}>{originalMonthly.toFixed(0)} $</span>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}> / mois</span>
      </div>
    );
  };

  const [activeTab, setActiveTab] = useState('info');
  const [viewInvoice, setViewInvoice] = useState(null);
  const [message, setMessage] = useState(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('employee');
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState('');

  const agency = currentAgency;
  const agencyEmployees = employees || [];
  const agencyInvitations = invitations || [];

  // Stats
  const totalTxns = (transactions || []).length;
  const totalVolume = (transactions || []).reduce((sum, t) => sum + (t.source_amount || 0), 0);
  const totalWallets = (wallets || []).length;
  const totalCustomers = (customers || []).length;

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    const res = await createInvitation({ email: inviteEmail.trim(), role: inviteRole });
    if (res.success) {
      setMessage({ type: 'success', text: "Invitation envoyée à " + inviteEmail });
      setInviteEmail('');
    } else {
      setMessage({ type: 'error', text: res.error || "Erreur lors de l'invitation" });
    }
  };

  const handleToggleModule = async (moduleKey) => {
    const newState = !isModuleEnabled(moduleKey);
    const res = await setModuleEnabled(moduleKey, newState);
    if (res && res.success === false) {
      setMessage({ type: 'error', text: res.error || "Erreur lors du changement de module" });
    }
  };

  const handleToggleEmployee = async (empId, currentActive) => {
    const res = await setMemberActivation(empId, !currentActive);
    if (res && res.success === false) {
      setMessage({ type: 'error', text: res.error || "Erreur lors du changement de statut" });
    }
  };

  const handleChangeRole = async (empId, newRole) => {
    const res = await updateMemberRole(empId, newRole);
    if (res && res.success === false) {
      setMessage({ type: 'error', text: res.error || "Erreur lors du changement de rôle" });
    }
  };

  const handleSaveName = async () => {
    if (!newName.trim()) return;
    setEditingName(false);

    if (isUsingMock) {
      // Mode démo : mettre à jour en localStorage
      const updated = { ...agency, name: newName.trim() };
      try {
        localStorage.setItem('forex_agency', JSON.stringify(updated));
      } catch { /* ignore */ }
      setMessage({ type: 'success', text: "Nom d'agence mis à jour (mode démo)" });
      return;
    }

    try {
      let res;
      if (apiClient) {
        // API Fastify backend
        res = await apiClient.put('/agencies/mine', { name: newName.trim() });
      } else if (supabase) {
        // Supabase backend
        const { error } = await supabase
          .from('agencies')
          .update({ name: newName.trim() })
          .eq('id', agencyId || agency.id);
        if (error) throw error;
        res = { success: true };
      }
      if (res?.success !== false) {
        setMessage({ type: 'success', text: "Nom d'agence mis à jour" });
        await refreshData();
      } else {
        setMessage({ type: 'error', text: res?.error || "Erreur lors de la mise à jour" });
      }
    } catch (err) {
      console.error('Erreur mise à jour nom agence:', err);
      setMessage({ type: 'error', text: err.message || "Erreur lors de la mise à jour" });
    }
  };

  const tabs = [
    { key: 'info', label: 'Informations', icon: Building2 },
    { key: 'employees', label: 'Employés', icon: Users },
    { key: 'modules', label: 'Modules', icon: Settings },
    { key: 'stats', label: 'Statistiques', icon: BarChart3 },
    { key: 'billing', label: 'Abonnement', icon: Wallet },
  ];

  if (!agency) {
    return (
      <div className="ofx-scrollable-page">
        <div className="ofx-screen-header">
          <div className="ofx-screen-icon"><Building2 size={28} /></div>
          <div>
            <h2 className="ofx-screen-title">Admin Agence</h2>
            <p className="ofx-screen-desc">Aucune agence active.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ofx-scrollable-page">
      <div className="ofx-screen-header">
        <div className="ofx-screen-icon"><Building2 size={28} /></div>
        <div>
          <h2 className="ofx-screen-title">{agency.name || 'Admin Agence'}</h2>
          <p className="ofx-screen-desc">Tableau de bord d'administration de l'agence</p>
        </div>
      </div>

      {message && (
        <div className={'alert ' + (message.type === 'success' ? 'alert-success' : 'alert-info')}
          style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span style={{ flex: 1 }}>{message.text}</span>
          <button type="button" onClick={() => setMessage(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="ofx-tabs" style={{ display: 'flex', gap: '4px', marginBottom: '20px', overflowX: 'auto' }}>
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button key={tab.key} type="button"
              onClick={() => setActiveTab(tab.key)}
              className={'ofx-tab ' + (activeTab === tab.key ? 'ofx-tab--active' : '')}
              style={{
                padding: '8px 16px', borderRadius: '10px', border: 'none',
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px',
                fontSize: '13px', fontWeight: '600', whiteSpace: 'nowrap',
                background: activeTab === tab.key ? 'var(--primary-blue)' : 'var(--border-color)',
                color: activeTab === tab.key ? '#fff' : 'var(--text-secondary)',
                transition: 'all 0.15s',
              }}>
              <Icon size={16} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab: Informations */}
      {activeTab === 'info' && (
        <div className="ofx-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: '700' }}>Informations de l'agence</h3>
            <button type="button" onClick={() => { setEditingName(!editingName); if (!editingName) setNewName(agency.name); }}
              className="btn btn-ghost" style={{ padding: '6px 12px', fontSize: '12px' }}>
              <Edit3 size={14} />
              <span>Modifier</span>
            </button>
          </div>

          {editingName ? (
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              <input type="text" className="form-control" value={newName}
                onChange={(e) => setNewName(e.target.value)}
                style={{ flex: 1, padding: '8px 12px', fontSize: '13px' }} />
              <button type="button" onClick={handleSaveName} className="btn btn-primary"
                style={{ padding: '8px 16px', fontSize: '12px' }}>
                <Save size={14} />
                <span>Enregistrer</span>
              </button>
              <button type="button" onClick={() => setEditingName(false)} className="btn btn-ghost"
                style={{ padding: '8px 16px', fontSize: '12px' }}>
                <X size={14} />
              </button>
            </div>
          ) : null}

          <div className="ofx-info-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="ofx-info-item" style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Nom</div>
              <div style={{ fontSize: '14px', fontWeight: '700' }}>{agency.name || '—'}</div>
            </div>
            <div className="ofx-info-item" style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Slug</div>
              <div style={{ fontSize: '14px', fontWeight: '700' }}>{agency.slug || '—'}</div>
            </div>
            <div className="ofx-info-item" style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Statut</div>
              <div style={{ fontSize: '14px', fontWeight: '700' }}>
                <span className={'badge ' + (agency.state === 'active' ? 'badge-success' : 'badge-warning')}
                  style={{ padding: '2px 10px', borderRadius: '20px', fontSize: '12px' }}>
                  {agency.state === 'active' ? 'Actif' : 'Suspendu'}
                </span>
              </div>
            </div>
            <div className="ofx-info-item" style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Créée le</div>
              <div style={{ fontSize: '14px', fontWeight: '700' }}>
                {agency.created_at ? new Date(agency.created_at).toLocaleDateString('fr-FR') : '—'}
              </div>
            </div>
            <div className="ofx-info-item" style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>ID</div>
              <div style={{ fontSize: '12px', fontWeight: '500', fontFamily: 'monospace' }}>{agency.id || '—'}</div>
            </div>
            <div className="ofx-info-item" style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Employés</div>
              <div style={{ fontSize: '14px', fontWeight: '700' }}>{agencyEmployees.length}</div>
            </div>
          </div>

          <div style={{ marginTop: '20px', padding: '16px', background: 'rgba(220,38,38,0.05)', border: '1px solid rgba(220,38,38,0.15)', borderRadius: '12px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '700', color: 'var(--color-red)', marginBottom: '8px' }}>Zone de danger</h4>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
              La suppression de l'agence est irréversible. Toutes les données associées seront perdues.
            </p>
            <button type="button" className="btn btn-danger"
              style={{ padding: '8px 16px', fontSize: '12px' }}
              onClick={async () => {
                if (window.confirm('Confirmer la suppression de l\'agence "' + agency.name + '" ?')) {
                  const res = await deleteAgency(agency.id);
                  if (res?.success) {
                    setMessage({ type: 'success', text: 'Agence supprimée' });
                  } else {
                    setMessage({ type: 'error', text: res?.error || "Erreur lors de la suppression" });
                  }
                }
              }}>
              <Trash2 size={14} />
              <span>Supprimer l'agence</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab: Employees */}
      {activeTab === 'employees' && (
        <div>
          {/* Invite form */}
          <div className="ofx-card" style={{ padding: '16px', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <UserPlus size={16} />
              <span>Inviter un employé</span>
            </h3>
            <form onSubmit={handleInvite} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input type="email" className="form-control" placeholder="Email de l'employé"
                value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)}
                required style={{ flex: '1 1 200px', padding: '8px 12px', fontSize: '13px' }} />
              <select className="form-control" value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                style={{ width: 'auto', padding: '8px 12px', fontSize: '13px' }}>
                <option value="employee">Employé</option>
                <option value="admin">Admin</option>
                <option value="supervisor">Superviseur</option>
              </select>
              <button type="submit" className="btn btn-primary"
                style={{ padding: '8px 16px', fontSize: '13px' }}>
                <UserPlus size={14} />
                <span>Inviter</span>
              </button>
            </form>
          </div>

          {/* Employees list */}
          <div className="ofx-card" style={{ padding: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '12px' }}>
              Employés ({agencyEmployees.length})
            </h3>
            {agencyEmployees.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'center', padding: '20px' }}>
                Aucun employé dans cette agence.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {agencyEmployees.map(emp => (
                  <div key={emp.id} className="ofx-employee-row"
                    style={{
                      display: 'flex', alignItems: 'center', gap: '12px',
                      padding: '12px', background: 'var(--bg-secondary)',
                      borderRadius: '10px', border: '1px solid var(--border-color)',
                    }}>
                    <div style={{
                      width: '36px', height: '36px', borderRadius: '50%',
                      background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: '#fff', fontWeight: '700', fontSize: '14px', flexShrink: 0,
                    }}>
                      {(emp.email || emp.name || '?')[0].toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>
                        {emp.name || emp.email || 'Employé'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        {emp.email || '—'}
                      </div>
                    </div>
                    <select className="form-control" value={emp.role || 'employee'}
                      onChange={(e) => handleChangeRole(emp.id, e.target.value)}
                      style={{ width: 'auto', padding: '4px 8px', fontSize: '11px' }}>
                      <option value="employee">Employé</option>
                      <option value="admin">Admin</option>
                      <option value="supervisor">Superviseur</option>
                    </select>
                    <button type="button"
                      onClick={() => handleToggleEmployee(emp.id, emp.is_active !== false)}
                      style={{
                        padding: '6px 10px', borderRadius: '8px', border: 'none',
                        cursor: 'pointer', fontSize: '11px', fontWeight: '600',
                        background: emp.is_active !== false ? 'rgba(34,197,94,0.1)' : 'rgba(220,38,38,0.1)',
                        color: emp.is_active !== false ? 'var(--color-green)' : 'var(--color-red)',
                        display: 'flex', alignItems: 'center', gap: '4px',
                      }}>
                      {emp.is_active !== false ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                      <span>{emp.is_active !== false ? 'Actif' : 'Inactif'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Invitations list */}
          {agencyInvitations.length > 0 && (
            <div className="ofx-card" style={{ padding: '16px', marginTop: '16px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '12px' }}>
                Invitations en attente ({agencyInvitations.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {agencyInvitations.map(inv => (
                  <div key={inv.id} style={{
                    display: 'flex', alignItems: 'center', gap: '12px',
                    padding: '10px 12px', background: 'rgba(245,158,11,0.05)',
                    borderRadius: '10px', border: '1px solid rgba(245,158,11,0.15)',
                  }}>
                    <Mail size={16} color="var(--color-orange)" />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: '600' }}>{inv.email}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        Rôle: {inv.role || 'employee'} — {inv.status || 'pending'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Modules */}
      {activeTab === 'modules' && (
        <div className="ofx-card" style={{ padding: '16px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '16px' }}>
            Modules de l'agence
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {Object.entries(moduleStates || {}).map(([key, enabled]) => (
              <div key={key} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '12px 14px', background: 'var(--bg-secondary)',
                borderRadius: '10px', border: '1px solid var(--border-color)',
              }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: '600', textTransform: 'capitalize' }}>
                    {key.replace(/_/g, ' ')}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {enabled ? 'Activé' : 'Désactivé'}
                  </div>
                </div>
                <button type="button"
                  onClick={() => handleToggleModule(key)}
                  className={'btn ' + (enabled ? 'btn-success' : 'btn-ghost')}
                  style={{ padding: '6px 14px', fontSize: '12px', borderRadius: '20px' }}>
                  {enabled ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                  <span>{enabled ? 'Actif' : 'Inactif'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Stats */}
      {activeTab === 'stats' && (
        <div>
          <div className="ofx-stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '12px', marginBottom: '16px' }}>
            <div className="ofx-stat-card" style={{ padding: '16px', background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <Wallet size={20} color="var(--primary-blue)" />
              <div style={{ fontSize: '24px', fontWeight: '800', marginTop: '8px' }}>{totalWallets}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Portefeuilles</div>
            </div>
            <div className="ofx-stat-card" style={{ padding: '16px', background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <Activity size={20} color="var(--color-green)" />
              <div style={{ fontSize: '24px', fontWeight: '800', marginTop: '8px' }}>{totalTxns}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Transactions</div>
            </div>
            <div className="ofx-stat-card" style={{ padding: '16px', background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <TrendingUp size={20} color="var(--color-cyan)" />
              <div style={{ fontSize: '24px', fontWeight: '800', marginTop: '8px' }}>
                {new Intl.NumberFormat('fr-FR').format(totalVolume)} USD
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Volume total</div>
            </div>
            <div className="ofx-stat-card" style={{ padding: '16px', background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <Users size={20} color="var(--color-orange)" />
              <div style={{ fontSize: '24px', fontWeight: '800', marginTop: '8px' }}>{agencyEmployees.length}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Employés</div>
            </div>
          </div>

          <div className="ofx-card" style={{ padding: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '12px' }}>Détails</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Dépenses</span>
                <span style={{ fontSize: '13px', fontWeight: '600' }}>{(expenses || []).length}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Prêts</span>
                <span style={{ fontSize: '13px', fontWeight: '600' }}>{(loans || []).length}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Dettes</span>
                <span style={{ fontSize: '13px', fontWeight: '600' }}>{(debts || []).length}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Abonnement (Billing) */}
      {activeTab === 'billing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Statut de l'abonnement */}
          <div className="ofx-card glass-card" style={{ padding: '24px', background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.05), rgba(99, 102, 241, 0.05))', border: '1px solid rgba(79, 70, 229, 0.15)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
              <div>
                <span className="badge" style={{ background: 'rgba(79, 70, 229, 0.1)', color: 'var(--indigo-strong)', padding: '6px 12px', borderRadius: '9999px', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase' }}>
                  Abonnement Actuel
                </span>
                <h3 style={{ fontSize: '22px', fontWeight: '800', marginTop: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  {profilAcces?.paidAccess ? 'Plan Pro / Premium' : (profilAcces?.trialActive ? 'Essai Gratuit (30 Jours)' : 'Plan Expiré')}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {profilAcces?.paidAccess 
                    ? `Votre abonnement est actif jusqu'au ${new Date(profilAcces.paidAccessUntil).toLocaleDateString('fr-FR')}`
                    : (profilAcces?.trialActive 
                        ? `Votre période d'essai gratuit prend fin le ${new Date(profilAcces.trialEndsAt).toLocaleDateString('fr-FR')}`
                        : "Votre accès est restreint. Veuillez souscrire à un plan pour continuer d'utiliser Opays Forex."
                      )
                  }
                </p>
              </div>
              <div>
                {(!profilAcces?.paidAccess) && (
                  <button type="button" onClick={() => navigate('/paiement?plan=pro')} className="btn btn-primary" style={{ padding: '12px 24px', borderRadius: '30px', boxShadow: '0 4px 12px rgba(79, 70, 229, 0.2)' }}>
                    Mettre à niveau maintenant
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Grille de comparaison des prix */}
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '700', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Choisissez votre forfait
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
              {/* Plan Free */}
              <div className="ofx-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', border: '1px solid var(--border-color)' }}>
                <div>
                  <h4 style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-secondary)' }}>Essai / Démo</h4>
                  <div style={{ margin: '16px 0 8px' }}>
                    <span style={{ fontSize: '28px', fontWeight: '800' }}>0 $</span>
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}> / 30 jours</span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                    Idéal pour tester les fonctionnalités de la plateforme.
                  </p>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Jusqu'à 2 employés</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Modules de base uniquement</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Support standard</li>
                  </ul>
                </div>
                <button type="button" disabled className="btn btn-outline" style={{ marginTop: '24px', width: '100%', pointerEvents: 'none', opacity: 0.6 }}>
                  Plan Actuel
                </button>
              </div>

              {/* Plan Pro */}
              <div className="ofx-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', border: '2px solid var(--indigo-strong)', boxShadow: '0 8px 30px rgba(79, 70, 229, 0.1)' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ fontSize: '16px', fontWeight: '700', color: 'var(--indigo-strong)' }}>Professionnel</h4>
                    {proPlan.promo_price_monthly && (
                      <span style={{ fontSize: '10px', background: 'rgba(22, 163, 74, 0.1)', color: 'var(--color-green)', padding: '2px 8px', borderRadius: '10px', fontWeight: '700' }}>PROMO</span>
                    )}
                    {!proPlan.promo_price_monthly && (
                      <span style={{ fontSize: '10px', background: 'rgba(79, 70, 229, 0.1)', color: 'var(--indigo-strong)', padding: '2px 8px', borderRadius: '10px', fontWeight: '700' }}>POPULAIRE</span>
                    )}
                  </div>
                  {renderPlanPrice(proPlan)}
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                    Parfait pour les agences Forex en pleine croissance.
                  </p>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Jusqu'à 10 employés</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Tous les modules premium inclus</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Support prioritaire</li>
                  </ul>
                </div>
                <button type="button" onClick={() => navigate('/paiement?plan=pro')} className="btn btn-primary" style={{ marginTop: '24px', width: '100%', background: 'var(--indigo-strong)', border: 'none' }}>
                  Passer au plan Pro
                </button>
              </div>

              {/* Plan Enterprise */}
              <div className="ofx-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', border: '1px solid var(--border-color)' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-secondary)' }}>Entreprise</h4>
                    {entPlan.promo_price_monthly && (
                      <span style={{ fontSize: '10px', background: 'rgba(22, 163, 74, 0.1)', color: 'var(--color-green)', padding: '2px 8px', borderRadius: '10px', fontWeight: '700' }}>PROMO</span>
                    )}
                  </div>
                  {renderPlanPrice(entPlan)}
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                    Pour les grands réseaux multi-agences.
                  </p>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Employés illimités</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Multi-agences connecté</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle2 size={12} color="var(--color-green)" /> Support dédié 24/7 + SLA</li>
                  </ul>
                </div>
                <button type="button" onClick={() => navigate('/paiement?plan=enterprise')} className="btn btn-outline" style={{ marginTop: '24px', width: '100%' }}>
                  Passer au plan Entreprise
                </button>
              </div>
            </div>
          </div>

          {/* Historique de facturation */}
          <div className="ofx-card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: '700', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Historique des Paiements
            </h3>
            {(!myPaymentProofs || myPaymentProofs.length === 0) ? (
              <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--text-secondary)' }}>
                Aucune facture ou preuve de paiement soumise pour le moment.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="ofx-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border-color)', fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      <th style={{ padding: '12px 8px' }}>Date</th>
                      <th style={{ padding: '12px 8px' }}>Référence</th>
                      <th style={{ padding: '12px 8px' }}>Méthode</th>
                      <th style={{ padding: '12px 8px' }}>Montant</th>
                      <th style={{ padding: '12px 8px' }}>Statut</th>
                      <th style={{ padding: '12px 8px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myPaymentProofs.map((proof) => (
                      <tr key={proof.id} style={{ borderBottom: '1px solid var(--border-color)', fontSize: '13px' }}>
                        <td style={{ padding: '12px 8px' }}>{new Date(proof.submitted_at || proof.created_at).toLocaleDateString('fr-FR')}</td>
                        <td style={{ padding: '12px 8px', fontFamily: 'monospace' }}>{proof.reference || '—'}</td>
                        <td style={{ padding: '12px 8px', textTransform: 'capitalize' }}>{(proof.mode_paiement || 'mobile_money').replace(/_/g, ' ')}</td>
                        <td style={{ padding: '12px 8px', fontWeight: '600' }}>
                          {proof.amount ? `${Number(proof.amount).toFixed(2)} ${proof.currency_code || 'USD'}` : '—'}
                        </td>
                        <td style={{ padding: '12px 8px' }}>
                          <span className={`badge badge--${proof.statut === 'validee' ? 'success' : (proof.statut === 'rejetee' ? 'danger' : 'warning')}`} style={{
                            padding: '4px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '700',
                            background: proof.statut === 'validee' ? 'rgba(34, 197, 94, 0.1)' : (proof.statut === 'rejetee' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(234, 179, 8, 0.1)'),
                            color: proof.statut === 'validee' ? 'var(--color-green)' : (proof.statut === 'rejetee' ? 'var(--color-red)' : 'var(--color-orange)')
                          }}>
                            {proof.statut === 'validee' ? 'Validée' : (proof.statut === 'rejetee' ? 'Rejetée' : 'En attente')}
                          </span>
                        </td>
                        <td style={{ padding: '12px 8px', textAlign: 'right' }}>
                          {proof.statut === 'validee' && (
                            <button type="button" onClick={() => setViewInvoice(proof)} className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: '11px', color: 'var(--indigo-strong)' }}>
                              <Receipt size={14} style={{ marginRight: '4px' }} />
                              Facture
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Facture SaaS B2B */}
      {viewInvoice && (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }} onClick={() => setViewInvoice(null)}>
          <div className="ofx-card" style={{ maxWidth: '600px', width: '100%', background: '#fff', borderRadius: '16px', padding: '32px', boxShadow: '0 20px 50px rgba(0,0,0,0.15)', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setViewInvoice(null)} style={{ position: 'absolute', top: '16px', right: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
              <X size={20} />
            </button>

            {/* Print Area */}
            <div id="saas-invoice-print-area">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid var(--border-color)', paddingBottom: '20px', marginBottom: '20px' }}>
                <div>
                  <h2 style={{ fontSize: '24px', fontWeight: '800', color: 'var(--indigo-strong)', fontFamily: 'Space Grotesk, sans-serif' }}>OPAYS FOREX</h2>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Plateforme SaaS de Gestion Forex & Trésorerie</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <h3 style={{ fontSize: '14px', fontWeight: '700', textTransform: 'uppercase' }}>Reçu de Paiement</h3>
                  <p style={{ fontSize: '12px', fontFamily: 'monospace', fontWeight: '600', color: 'var(--indigo-strong)', marginTop: '4px' }}>
                    #FAC-PP-{viewInvoice.id.slice(0, 8).toUpperCase()}
                  </p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '24px', fontSize: '13px' }}>
                <div>
                  <h4 style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '4px' }}>Facturé à :</h4>
                  <p style={{ fontWeight: '700' }}>{agency.name}</p>
                  <p style={{ color: 'var(--text-secondary)' }}>ID Agence : {agency.id.slice(0, 8).toUpperCase()}</p>
                  <p style={{ color: 'var(--text-secondary)' }}>Email : {user?.email}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <h4 style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '4px' }}>Détails du paiement :</h4>
                  <p>Date : {new Date(viewInvoice.submitted_at || viewInvoice.created_at).toLocaleDateString('fr-FR')}</p>
                  <p>Mode : <span style={{ textTransform: 'capitalize' }}>{(viewInvoice.mode_paiement || 'mobile_money').replace(/_/g, ' ')}</span></p>
                  <p>Réf : {viewInvoice.reference || 'Direct'}</p>
                </div>
              </div>

              {/* Items Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '24px', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase' }}>
                    <th style={{ padding: '8px 0' }}>Description</th>
                    <th style={{ padding: '8px 0', textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '12px 0' }}>
                      <strong>Abonnement Mensuel Opays Forex SaaS</strong><br />
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Accès illimité à tous les modules premium de l'agence</span>
                    </td>
                    <td style={{ padding: '12px 0', textAlign: 'right', fontWeight: '700' }}>
                      {viewInvoice.amount ? `${Number(viewInvoice.amount).toFixed(2)} ${viewInvoice.currency_code || 'USD'}` : '19.00 USD'}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid var(--indigo-strong)', paddingTop: '16px', fontSize: '14px' }}>
                <span style={{ fontWeight: '700' }}>Statut de la Facture :</span>
                <span style={{ color: 'var(--color-green)', fontWeight: '800', textTransform: 'uppercase', fontSize: '12px', background: 'rgba(34, 197, 94, 0.1)', padding: '6px 12px', borderRadius: '6px' }}>
                  PAYÉE & VÉRIFIÉE
                </span>
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '32px', borderTop: '1px solid var(--border-color)', paddingTop: '20px' }}>
              <button type="button" onClick={() => setViewInvoice(null)} className="btn btn-ghost" style={{ padding: '8px 16px', fontSize: '13px' }}>
                Fermer
              </button>
              <button type="button" onClick={() => window.print()} className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Printer size={14} />
                <span>Imprimer</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
