import { useState, useMemo, useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { useT } from '../i18n';
import {
  BarChart3, TrendingUp, TrendingDown, DollarSign, Layers,
  Users, Download, Printer, CalendarDays, ArrowUpRight,
  FileText, PieChart, Share2, ShieldCheck,
} from 'lucide-react';
import { sumDailyProfit, sumMonthlyProfit } from '../utils/finance';
import { formatDate } from '../utils/format';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const dateOffsetISO = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return d.toISOString().split('T')[0];
};

const formatUSD = (value) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD' }).format(value);

const formatShortDate = (iso) => {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};

// ---------------------------------------------------------------------------
// KpiDelta réutilisable
// ---------------------------------------------------------------------------

const KpiDelta = ({ value, note }) => {
  if (value == null) return null;
  const up = value >= 0;
  return (
    <div className={`kpi-delta ${up ? 'up' : 'down'}`}>
      {up ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
      {`${up ? '+' : ''}${value.toFixed(0)}%`}
      <span className="kpi-delta__note">{note}</span>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Graphique courbe SVG (Transactions / Profits par jour)
// ---------------------------------------------------------------------------

function LineChartSVG({ points, color = '#6366f1', gradientId = 'lineFill' }) {
  const width = 400;
  const height = 200;
  const padX = 20;
  const padY = 20;
  const values = points.map((p) => p.value);
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const range = max - min || 1;
  const stepX = points.length > 1 ? (width - padX * 2) / (points.length - 1) : 0;

  const coords = points.map((p, i) => {
    const x = padX + i * stepX;
    const y = height - padY - ((p.value - min) / range) * (height - padY * 2);
    return { x, y, ...p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = coords.length
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`
    : '';

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }} preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={`${color}47`} />
          <stop offset="50%" stopColor={`${color}1F`} />
          <stop offset="100%" stopColor={`${color}00`} />
        </linearGradient>
      </defs>
      {[0.33, 0.66].map((g) => (
        <line key={g} x1={padX} x2={width - padX} y1={padY + g * (height - padY * 2)} y2={padY + g * (height - padY * 2)} stroke="var(--border-color)" strokeWidth="1" />
      ))}
      {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
      {linePath && <path d={linePath} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
      {coords.map((c, i) => (
        <circle key={i} cx={c.x} cy={c.y} r="3" fill="#FFFFFF" stroke={color} strokeWidth="2" />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Graphique barres SVG (Volume par jour)
// ---------------------------------------------------------------------------

function BarChartSVG({ points, barColor = '#6366f1' }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <div className="barchart">
      {points.map((p, i) => {
        const h = Math.max(2, (p.value / max) * 100);
        return (
          <div key={i} className="barchart__col">
            <div className="barchart__track">
              <div className="barchart__fill" style={{ height: `${h}%`, backgroundColor: barColor }} />
            </div>
            <span className="barchart__label">{p.label}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Donut chart SVG (Répartition par devise)
// ---------------------------------------------------------------------------

const DONUT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#84cc16'];

function DonutChart({ slices, size = 180 }) {
  const total = slices.reduce((s, sl) => s + sl.value, 0) || 1;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 16;
  let cumulative = 0;

  const arcs = slices.map((sl, i) => {
    const pct = sl.value / total;
    const startAngle = (cumulative / total) * 360;
    cumulative += sl.value;
    const endAngle = (cumulative / total) * 360;

    const startRad = ((startAngle - 90) * Math.PI) / 180;
    const endRad = ((endAngle - 90) * Math.PI) / 180;

    const x1 = cx + radius * Math.cos(startRad);
    const y1 = cy + radius * Math.sin(startRad);
    const x2 = cx + radius * Math.cos(endRad);
    const y2 = cy + radius * Math.sin(endRad);

    const largeArc = pct > 0.5 ? 1 : 0;

    return (
      <path
        key={i}
        d={`M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`}
        fill={DONUT_COLORS[i % DONUT_COLORS.length]}
        stroke="var(--card-bg)"
        strokeWidth="1.5"
      />
    );
  });

  return (
    <svg viewBox={`0 0 ${size} ${size}`} style={{ width: '100%', maxWidth: size, height: 'auto', display: 'block', margin: '0 auto' }}>
      {arcs}
      <circle cx={cx} cy={cy} r={radius * 0.55} fill="var(--card-bg)" />
      <text x={cx} y={cy - 4} textAnchor="middle" fill="var(--text-primary)" fontSize="16" fontWeight="700" fontFamily="inherit">
        {formatUSD(total)}
      </text>
      <text x={cx} y={cy + 14} textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontWeight="500" fontFamily="inherit">
        Total
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Composant principal
// ---------------------------------------------------------------------------

export default function Rapports() {
  const t = useT();
  const { transactions, wallets, customers, convertToUSD, expenses, rates } = useApp();

  const [period, setPeriod] = useState('30'); // '7' | '30' | '90' | 'custom'
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const reportRef = useRef(null);

  // Nombre de jours selon la période sélectionnée
  const periodDays = period === '7' ? 7 : period === '30' ? 30 : period === '90' ? 90 : 0;
  const isCustom = period === 'custom';

  // Date de début de la période
  const startDateISO = useMemo(() => {
    if (isCustom && customFrom) return customFrom;
    if (periodDays > 0) return dateOffsetISO(periodDays - 1);
    return dateOffsetISO(29); // fallback
  }, [period, periodDays, customFrom, isCustom]);

  const endDateISO = useMemo(() => {
    if (isCustom && customTo) return customTo;
    return dateOffsetISO(0);
  }, [period, customTo, isCustom]);

  // Transactions complétées dans la période
  const completedTxns = useMemo(() =>
    (transactions || []).filter((tx) => tx.status === 'completed'),
  [transactions]);

  const periodTxns = useMemo(() =>
    completedTxns.filter((tx) => {
      if (!tx.timestamp) return false;
      const d = tx.timestamp.slice(0, 10);
      return d >= startDateISO && d <= endDateISO;
    }),
  [completedTxns, startDateISO, endDateISO]);

  // KPIs globaux
  const totalTransactions = periodTxns.length;
  const totalVolumeUSD = useMemo(() =>
    periodTxns.reduce((acc, tx) => {
      const wallet = wallets.find((w) => w.id === tx.source_wallet_id);
      const cur = wallet?.currency || 'USD';
      return acc + convertToUSD(tx.source_amount, cur, rates);
    }, 0),
  [periodTxns, wallets, convertToUSD, rates]);

  const totalProfitUSD = useMemo(() =>
    periodTxns.reduce((acc, tx) => acc + (Number(tx.profit_usd) || 0), 0),
  [periodTxns]);

  const activeClients = useMemo(() => {
    const clientIds = new Set();
    (customers || []).forEach((c) => {
      const hasTxn = periodTxns.some(
        (tx) => tx.customer_id === c.id || tx.client_id === c.id
      );
      if (hasTxn) clientIds.add(c.id);
    });
    return clientIds.size;
  }, [periodTxns, customers]);

  // Variation des KPIs vs période précédente (même durée)
  const prevStartISO = useMemo(() => {
    const duration = isCustom
      ? Math.round(
          (new Date(endDateISO).getTime() - new Date(startDateISO).getTime()) /
            (1000 * 60 * 60 * 24)
        )
      : periodDays;
    const d = new Date(startDateISO);
    d.setDate(d.getDate() - duration);
    return d.toISOString().split('T')[0];
  }, [startDateISO, endDateISO, periodDays, isCustom]);

  const prevTxns = useMemo(() =>
    completedTxns.filter((tx) => {
      if (!tx.timestamp) return false;
      const d = tx.timestamp.slice(0, 10);
      return d >= prevStartISO && d < startDateISO;
    }),
  [completedTxns, prevStartISO, startDateISO]);

  const prevVolumeUSD = prevTxns.reduce((acc, tx) => {
    const wallet = wallets.find((w) => w.id === tx.source_wallet_id);
    const cur = wallet?.currency || 'USD';
    return acc + convertToUSD(tx.source_amount, cur, rates);
  }, 0);

  const prevProfitUSD = prevTxns.reduce((acc, tx) => acc + (Number(tx.profit_usd) || 0), 0);

  const deltaVolume = prevVolumeUSD ? ((totalVolumeUSD - prevVolumeUSD) / Math.abs(prevVolumeUSD)) * 100 : null;
  const deltaProfit = prevProfitUSD ? ((totalProfitUSD - prevProfitUSD) / Math.abs(prevProfitUSD)) * 100 : null;

  // Graphique : Transactions par jour
  const txnPerDayPoints = useMemo(() => {
    if (!periodTxns.length && !isCustom) {
      const days = periodDays || 30;
      return Array.from({ length: days }).map((_, i) => {
        const iso = dateOffsetISO(i);
        return { label: formatShortDate(iso), value: 0 };
      }).reverse();
    }
    const dayMap = {};
    periodTxns.forEach((tx) => {
      if (!tx.timestamp) return;
      const d = tx.timestamp.slice(0, 10);
      dayMap[d] = (dayMap[d] || 0) + 1;
    });
    const days = Math.max(
      periodDays || 30,
      Math.ceil(
        (new Date(endDateISO).getTime() - new Date(startDateISO).getTime()) /
          (1000 * 60 * 60 * 24)
      ) + 1
    );
    return Array.from({ length: days }).map((_, i) => {
      const d = new Date(startDateISO);
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().split('T')[0];
      return { label: formatShortDate(iso), value: dayMap[iso] || 0 };
    });
  }, [periodTxns, periodDays, startDateISO, endDateISO, isCustom]);

  // Graphique : Profits par jour
  const profitPerDayPoints = useMemo(() => {
    const dayMap = {};
    periodTxns.forEach((tx) => {
      if (!tx.timestamp) return;
      const d = tx.timestamp.slice(0, 10);
      dayMap[d] = (dayMap[d] || 0) + (Number(tx.profit_usd) || 0);
    });
    const days = Math.max(
      periodDays || 30,
      Math.ceil(
        (new Date(endDateISO).getTime() - new Date(startDateISO).getTime()) /
          (1000 * 60 * 60 * 24)
      ) + 1
    );
    return Array.from({ length: days }).map((_, i) => {
      const d = new Date(startDateISO);
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().split('T')[0];
      return { label: formatShortDate(iso), value: dayMap[iso] || 0 };
    });
  }, [periodTxns, startDateISO, endDateISO, periodDays, isCustom]);

  // Répartition par devise
  const currencyBreakdown = useMemo(() => {
    const map = {};
    periodTxns.forEach((tx) => {
      const wallet = wallets.find((w) => w.id === tx.source_wallet_id);
      const cur = wallet?.currency || 'USD';
      const val = convertToUSD(tx.source_amount, cur, rates);
      map[cur] = (map[cur] || 0) + val;
    });
    return Object.entries(map)
      .map(([currency, value]) => ({ currency, value }))
      .sort((a, b) => b.value - a.value);
  }, [periodTxns, wallets, convertToUSD, rates]);

  // Top 10 clients par volume
  const topClients = useMemo(() => {
    const clientMap = {};
    periodTxns.forEach((tx) => {
      const clientId = tx.customer_id || tx.client_id;
      if (!clientId) return;
      const wallet = wallets.find((w) => w.id === tx.source_wallet_id);
      const cur = wallet?.currency || 'USD';
      const val = convertToUSD(tx.source_amount, cur, rates);
      clientMap[clientId] = (clientMap[clientId] || 0) + val;
    });
    const clientLookup = {};
    (customers || []).forEach((c) => {
      clientLookup[c.id] = c.name || 'Client inconnu';
    });
    return Object.entries(clientMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([id, volume], i) => ({
        rank: i + 1,
        name: clientLookup[id] || 'Client #' + id.slice(0, 8),
        volume,
        txCount: periodTxns.filter((tx) => (tx.customer_id || tx.client_id) === id).length,
      }));
  }, [periodTxns, wallets, convertToUSD, rates, customers]);

  // --- Export CSV -----------------------------------------------------------

  const exportCSV = useCallback(() => {
    const rows = [
      ['Période', `${formatDate(startDateISO)} - ${formatDate(endDateISO)}`],
      [],
      ['Indicateur', 'Valeur'],
      ['Total transactions', totalTransactions],
      ['Volume total USD', totalVolumeUSD.toFixed(2)],
      ['Profit total USD', totalProfitUSD.toFixed(2)],
      ['Clients actifs', activeClients],
      [],
      ['Date', 'Transactions', 'Profits USD'],
    ];
    txnPerDayPoints.forEach((p, i) => {
      rows.push([p.label, p.value.toString(), profitPerDayPoints[i]?.value.toFixed(2) || '0.00']);
    });
    rows.push([]);
    rows.push(['Rang', 'Client', 'Volume USD', 'Transactions']);
    topClients.forEach((c) => {
      rows.push([c.rank.toString(), c.name, c.volume.toFixed(2), c.txCount.toString()]);
    });
    rows.push([]);
    rows.push(['Devise', 'Volume USD']);
    currencyBreakdown.forEach((c) => {
      rows.push([c.currency, c.value.toFixed(2)]);
    });

    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rapport_${startDateISO}_${endDateISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [startDateISO, endDateISO, totalTransactions, totalVolumeUSD, totalProfitUSD, activeClients, txnPerDayPoints, profitPerDayPoints, topClients, currencyBreakdown]);

  // --- Export PDF (window.print) --------------------------------------------

  const exportPDF = useCallback(() => {
    window.print();
  }, []);

  // --- Période sélecteur ----------------------------------------------------

  const renderPeriodSelector = () => (
    <div className="card" style={{ padding: '16px 20px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <CalendarDays size={18} style={{ color: 'var(--text-secondary)' }} />
        <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-secondary)' }}>
          Période
        </span>
        {['7', '30', '90'].map((p) => (
          <button
            key={p}
            className="dash-chip dash-chip--btn"
            onClick={() => setPeriod(p)}
            style={{
              padding: '6px 16px',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
              border: period === p ? '2px solid var(--indigo-strong)' : '1px solid var(--border-color)',
              background: period === p ? 'var(--indigo-soft)' : 'transparent',
              color: period === p ? 'var(--indigo-strong)' : 'var(--text-primary)',
            }}
          >
            {p} jours
          </button>
        ))}
        <button
          className="dash-chip dash-chip--btn"
          onClick={() => setPeriod('custom')}
          style={{
            padding: '6px 16px',
            borderRadius: '20px',
            fontSize: '13px',
            fontWeight: '600',
            cursor: 'pointer',
            border: period === 'custom' ? '2px solid var(--indigo-strong)' : '1px solid var(--border-color)',
            background: period === 'custom' ? 'var(--indigo-soft)' : 'transparent',
            color: period === 'custom' ? 'var(--indigo-strong)' : 'var(--text-primary)',
          }}
        >
          Personnalisé
        </button>
        {isCustom && (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginLeft: '4px' }}>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              style={{
                padding: '5px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--card-bg)',
                color: 'var(--text-primary)',
                fontSize: '13px',
              }}
            />
            <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>→</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              style={{
                padding: '5px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--card-bg)',
                color: 'var(--text-primary)',
                fontSize: '13px',
              }}
            />
          </div>
        )}
      </div>
    </div>
  );

  // --- Cartes KPI -----------------------------------------------------------

  const renderKPIs = () => (
    <div className="kpi-grid">
      <div className="kpi-card">
        <div className="kpi-card__head">
          <span className="kpi-icon"><BarChart3 size={17} /></span>
          <span className="kpi-label">Transactions</span>
        </div>
        <div className="kpi-value">{totalTransactions}</div>
      </div>
      <div className="kpi-card">
        <div className="kpi-card__head">
          <span className="kpi-icon"><Layers size={17} /></span>
          <span className="kpi-label">Volume total</span>
        </div>
        <div className="kpi-value">{formatUSD(totalVolumeUSD)}</div>
        <KpiDelta value={deltaVolume} note="vs période préc." />
      </div>
      <div className="kpi-card">
        <div className="kpi-card__head">
          <span className="kpi-icon"><DollarSign size={17} /></span>
          <span className="kpi-label">Profit total</span>
        </div>
        <div className="kpi-value" style={{ color: totalProfitUSD >= 0 ? 'var(--color-green)' : 'var(--color-red)' }}>
          {formatUSD(totalProfitUSD)}
        </div>
        <KpiDelta value={deltaProfit} note="vs période préc." />
      </div>
      <div className="kpi-card">
        <div className="kpi-card__head">
          <span className="kpi-icon"><Users size={17} /></span>
          <span className="kpi-label">Clients actifs</span>
        </div>
        <div className="kpi-value">{activeClients}</div>
      </div>
    </div>
  );

  // --- Graphiques -----------------------------------------------------------

  const renderCharts = () => (
    <div className="dash-charts-row">
      <div className="card" style={{ marginBottom: 0 }}>
        <div className="dash-section-head">
          <div>
            <h3 className="dash-section-title">Transactions par jour</h3>
            <span className="chart-card-value">{totalTransactions} total</span>
          </div>
        </div>
        <BarChartSVG points={txnPerDayPoints} barColor="#6366f1" />
      </div>
      <div className="card" style={{ marginBottom: 0 }}>
        <div className="dash-section-head">
          <div>
            <h3 className="dash-section-title">Profits par jour</h3>
            <span className="chart-card-value" style={{ color: totalProfitUSD >= 0 ? 'var(--color-green)' : 'var(--color-red)' }}>
              {formatUSD(totalProfitUSD)}
            </span>
          </div>
        </div>
        <LineChartSVG points={profitPerDayPoints} color={totalProfitUSD >= 0 ? '#10b981' : '#ef4444'} gradientId="profitFill" />
      </div>
    </div>
  );

  // --- Répartition par devise (donut + légende) ----------------------------

  const renderCurrencyPie = () => (
    <div className="card" style={{ marginBottom: '20px' }}>
      <div className="dash-section-head">
        <div>
          <h3 className="dash-section-title">Répartition par devise</h3>
          <span className="chart-card-value">{currencyBreakdown.length} devises</span>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
        <div style={{ flex: '0 0 auto', width: '180px' }}>
          <DonutChart slices={currencyBreakdown.map((c) => ({ value: c.value }))} />
        </div>
        <div style={{ flex: 1, minWidth: '160px' }}>
          {currencyBreakdown.map((c, i) => {
            const pct = totalVolumeUSD ? ((c.value / totalVolumeUSD) * 100).toFixed(1) : '0.0';
            return (
              <div key={c.currency} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 0', borderBottom: i < currencyBreakdown.length - 1 ? '1px solid var(--border-color)' : 'none' }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '3px', background: DONUT_COLORS[i % DONUT_COLORS.length], flexShrink: 0 }} />
                <span style={{ flex: 1, fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>{c.currency}</span>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{pct}%</span>
                <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{formatUSD(c.value)}</span>
              </div>
            );
          })}
          {currencyBreakdown.length === 0 && (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'center', padding: '20px 0' }}>
              Aucune transaction dans cette période
            </p>
          )}
        </div>
      </div>
    </div>
  );

  // --- Top 10 clients -------------------------------------------------------

  const renderTopClients = () => (
    <div className="card" style={{ marginBottom: '20px' }}>
      <div className="dash-section-head">
        <div>
          <h3 className="dash-section-title">Top 10 clients</h3>
          <span className="chart-card-value">Par volume de transactions</span>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
              <th style={{ textAlign: 'left', padding: '8px 10px', color: 'var(--text-secondary)', fontWeight: '600' }}>#</th>
              <th style={{ textAlign: 'left', padding: '8px 10px', color: 'var(--text-secondary)', fontWeight: '600' }}>Client</th>
              <th style={{ textAlign: 'right', padding: '8px 10px', color: 'var(--text-secondary)', fontWeight: '600' }}>Volume USD</th>
              <th style={{ textAlign: 'right', padding: '8px 10px', color: 'var(--text-secondary)', fontWeight: '600' }}>Transactions</th>
            </tr>
          </thead>
          <tbody>
            {topClients.map((c) => (
              <tr key={c.rank} style={{ borderBottom: '1px solid var(--border-color)' }}>
                <td style={{ padding: '10px', color: 'var(--text-secondary)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', background: 'var(--indigo-soft)', color: 'var(--indigo-strong)', fontWeight: '700', fontSize: '12px' }}>{c.rank}</span>
                </td>
                <td style={{ padding: '10px', fontWeight: '600', color: 'var(--text-primary)' }}>{c.name}</td>
                <td style={{ padding: '10px', textAlign: 'right', fontWeight: '600', fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
                  {formatUSD(c.volume)}
                </td>
                <td style={{ padding: '10px', textAlign: 'right', color: 'var(--text-secondary)' }}>{c.txCount}</td>
              </tr>
            ))}
            {topClients.length === 0 && (
              <tr>
                <td colSpan={4} style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  Aucune transaction client dans cette période
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  // --- Module Clôture Journalière (Rapport Z) -------------------------------
  const renderDailyZReport = () => {
    const todayISO = new Date().toISOString().slice(0, 10);
    const todayTxns = completedTxns.filter((tx) => tx.timestamp && tx.timestamp.slice(0, 10) === todayISO);
    const todayVolumeUSD = todayTxns.reduce((acc, tx) => {
      const wallet = wallets.find((w) => w.id === tx.source_wallet_id);
      const cur = wallet?.currency || 'USD';
      return acc + convertToUSD(tx.source_amount, cur, rates);
    }, 0);
    const todayGrossProfit = todayTxns.reduce((acc, tx) => acc + (Number(tx.profit_usd) || 0), 0);
    const todayExpensesUSD = (expenses || [])
      .filter((e) => e.timestamp && e.timestamp.slice(0, 10) === todayISO)
      .reduce((acc, e) => {
        const wallet = wallets.find((w) => w.id === e.wallet_id);
        const cur = wallet?.currency || 'USD';
        return acc + convertToUSD(e.amount, cur, rates);
      }, 0);
    const todayNetProfit = todayGrossProfit - todayExpensesUSD;

    const generateZReportWhatsApp = () => {
      const lines = [
        `📊 *OPAYSFOX — RAPPORT Z / CLÔTURE DU JOUR*`,
        `📅 Date : ${new Date().toLocaleDateString('fr-FR')} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
        `🏛️ Agence : ${currentAgency?.name || 'Agence OpaysFox'}`,
        `---------------------------------`,
        `📈 *ACTIVITÉ DU JOUR*`,
        `• Opérations complétées : ${todayTxns.length}`,
        `• Volume traité : ${formatUSD(todayVolumeUSD)}`,
        `• Commissions brutes : ${formatUSD(todayGrossProfit)}`,
        `• Dépenses du jour : -${formatUSD(todayExpensesUSD)}`,
        `• *Bénéfice net d'exploitation* : *${formatUSD(todayNetProfit)}*`,
        `---------------------------------`,
        `💼 *SOLDES ACTUELS EN CAISSE*`,
      ];
      wallets.forEach((w) => {
        lines.push(`• ${w.name} : ${Number(w.balance).toLocaleString()} ${w.currency}`);
      });
      lines.push(`---------------------------------`);
      lines.push(`✅ *Clôture de poste validée.*`);
      return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    };

    return (
      <div className="card" style={{ background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.05) 0%, rgba(16, 185, 129, 0.05) 100%)', border: '1px solid var(--indigo-soft)', marginBottom: '20px', borderRadius: '12px', padding: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={18} color="var(--indigo-strong)" />
              Clôture de Caisse Journalière (Rapport Z)
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Synthèse d'exploitation en temps réel pour le gérant & la direction
            </span>
          </div>
          <a
            href={generateZReportWhatsApp()}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
            style={{ backgroundColor: '#25D366', borderColor: '#25D366', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 12px', textDecoration: 'none' }}
          >
            <Share2 size={14} />
            <span>Partager Rapport Z (WhatsApp)</span>
          </a>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
          <div style={{ padding: '10px', background: 'var(--card-bg, #FFFFFF)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Opérations</div>
            <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>{todayTxns.length}</div>
          </div>
          <div style={{ padding: '10px', background: 'var(--card-bg, #FFFFFF)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Volume du Jour</div>
            <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>{formatUSD(todayVolumeUSD)}</div>
          </div>
          <div style={{ padding: '10px', background: 'var(--card-bg, #FFFFFF)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Commissions</div>
            <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--color-green)', marginTop: '2px' }}>{formatUSD(todayGrossProfit)}</div>
          </div>
          <div style={{ padding: '10px', background: 'var(--card-bg, #FFFFFF)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Dépenses Jour</div>
            <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--color-red)', marginTop: '2px' }}>-{formatUSD(todayExpensesUSD)}</div>
          </div>
          <div style={{ padding: '10px', background: 'var(--card-bg, #FFFFFF)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Bénéfice Net</div>
            <div style={{ fontSize: '16px', fontWeight: '700', color: todayNetProfit >= 0 ? 'var(--color-green)' : 'var(--color-red)', marginTop: '2px' }}>{formatUSD(todayNetProfit)}</div>
          </div>
        </div>
      </div>
    );
  };

  // --- Boutons d'export -----------------------------------------------------

  const renderExports = () => (
    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '24px' }}>
      <button
        className="btn btn-primary"
        onClick={exportCSV}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
      >
        <Download size={18} />
        Exporter CSV
      </button>
      <button
        className="btn btn-secondary"
        onClick={exportPDF}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
      >
        <Printer size={18} />
        Exporter PDF
      </button>
    </div>
  );

  // =========================================================================
  // Rendu final
  // =========================================================================

  return (
    <div className="ofx-scrollable-page" style={{ padding: '4px 0 100px' }}>
      {/* En-tête */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <h2 className="screen-title" style={{ margin: 0 }}>
            <BarChart3 size={22} style={{ verticalAlign: 'middle', marginRight: '8px', color: 'var(--indigo-strong)' }} />
            Rapports & Exports
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Période : {formatDate(startDateISO)} → {formatDate(endDateISO)}
          </p>
        </div>
      </div>

      <div ref={reportRef} className="rapports-content">
        {/* Sélecteur de période */}
        {renderPeriodSelector()}

        {/* Clôture de caisse quotidienne (Rapport Z) */}
        {renderDailyZReport()}

        {/* Cartes KPI */}
        {renderKPIs()}

        {/* Graphiques */}
        {renderCharts()}

        {/* Répartition par devise */}
        {renderCurrencyPie()}

        {/* Top clients */}
        {renderTopClients()}

        {/* Exports */}
        {renderExports()}
      </div>

      {/* Styles print */}
      <style>{`
        @media print {
          body { background: white !important; color: black !important; }
          .navbar-tabs-container, .app-header, .sidebar-logo, .settings-fab,
          .clients-fab, .voice-agent-btn, .navbar-tab, .floating-spheres,
          .mock-badge, .sidebar-user-btn {
            display: none !important;
          }
          .card { break-inside: avoid; border: 1px solid #ddd !important; box-shadow: none !important; }
          .kpi-card { break-inside: avoid; }
          .rapports-content { max-width: 100%; }
          .ofx-scrollable-page { padding: 0 !important; }
          .ofx-btn { display: none !important; }
        }
      `}</style>
    </div>
  );
}