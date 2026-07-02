import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  Globe, MessageCircle, Mic, BarChart3, Check, 
  Menu, X, ArrowRight, Shield, Zap, Smartphone,
  TrendingUp, Users, DollarSign, Wallet
} from 'lucide-react';

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] } }
};

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.12 } }
};

const features = [
  {
    icon: Globe,
    title: 'Multi-Devises Temps Reel',
    text: 'USD, CDF, EUR et toutes les devises africaines. Taux de change automatiques, conversion instantanee et suivi de tresorerie precis.',
    color: '#4F46E5'
  },
  {
    icon: MessageCircle,
    title: 'WhatsApp Automatise',
    text: 'Capturez les transactions depuis WhatsApp. L\'IA lit les recus et les messages vocaux pour alimenter votre comptabilite sans saisie.',
    color: '#06B6D4'
  },
  {
    icon: Mic,
    title: 'IA Vocale Integree',
    text: 'Dictez vos operations en francais ou lingala. Notre IA transcrit, categorise et enregistre chaque transaction automatiquement.',
    color: '#8B5CF6'
  },
  {
    icon: BarChart3,
    title: 'Tableaux de Bord',
    text: 'Graphiques de tresorerie, rapports journaliers, export PDF. Toute votre activite en un coup d\'oeil pour des decisions eclairees.',
    color: '#F59E0B'
  }
];

const plans = [
  {
    name: 'Starter',
    price: '$5',
    period: '/mois',
    desc: 'Pour demarrer avec une agence',
    features: [
      '1 agence',
      '500 transactions/mois',
      'USD, CDF, EUR',
      'Rapports PDF',
      'Support email'
    ],
    popular: false,
    cta: 'Commencer'
  },
  {
    name: 'Pro',
    price: '$10',
    period: '/mois',
    desc: 'Pour les agences actives',
    features: [
      'Agences illimitees',
      'Transactions illimitees',
      'IA Vocale 🤖',
      'Relances WhatsApp 📲',
      'Rapports avances',
      'Support prioritaire 24/7'
    ],
    popular: true,
    cta: 'Essai Gratuit'
  },
  {
    name: 'Enterprise',
    price: '$50',
    period: '/mois',
    desc: 'Pour les grandes structures',
    features: [
      'Tout du plan Pro',
      'API sur mesure',
      'Base de connaissance IA',
      'Agent dedie',
      'SLA garanti',
      'Formation equipe'
    ],
    popular: false,
    cta: 'Nous Contacter'
  }
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="landing-root">
      {/* Navigation */}
      <nav className="landing-nav">
        <Link to="/" className="landing-logo">
          <img src="/logo_fox-icone.png" alt="" style={{ height: '32px', width: 'auto' }} />
          <span>OpaysFox</span>
        </Link>

        <div className="landing-nav-links">
          <a href="#features">Fonctionnalites</a>
          <a href="#pricing">Tarifs</a>
          <a href="#contact">Contact</a>
        </div>

        <div className="landing-nav-actions">
          <Link to="/login" className="landing-btn landing-btn-ghost">Connexion</Link>
          <Link to="/register" className="landing-btn landing-btn-primary">
            Essai Gratuit <ArrowRight size={16} />
          </Link>
          <button className="landing-mobile-toggle" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>

      {mobileMenuOpen && (
        <div className="landing-mobile-menu">
          <a href="#features" onClick={() => setMobileMenuOpen(false)}>Fonctionnalites</a>
          <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Tarifs</a>
          <a href="#contact" onClick={() => setMobileMenuOpen(false)}>Contact</a>
          <Link to="/login" onClick={() => setMobileMenuOpen(false)}>Connexion</Link>
          <Link to="/register" onClick={() => setMobileMenuOpen(false)} className="landing-btn landing-btn-primary">Essai Gratuit</Link>
        </div>
      )}

      {/* ===== HERO ===== */}
      <section className="landing-hero">
        <div className="landing-hero-bg" />
        <div className="landing-hero-content">
          <motion.div initial="hidden" animate="visible" variants={stagger}>
            <motion.div variants={fadeUp} className="landing-badge">
              <Zap size={14} />
              Lancement Officiel
            </motion.div>

            <motion.h1 variants={fadeUp}>
              Votre <span className="gradient-text">Forex</span> et{' '}
              <span className="gradient-text">Mobile Money</span>
              <br />en un seul logiciel
            </motion.h1>

            <motion.p variants={fadeUp}>
              La plateforme tout-en-un pour les agents de change et Mobile Money.
              Suivi de tresorerie, IA vocale, relances WhatsApp automatisees.
            </motion.p>

            <motion.div variants={fadeUp} className="landing-hero-actions">
              <Link to="/register" className="landing-btn landing-btn-primary landing-btn-lg">
                Essai Gratuit 7 Jours <ArrowRight size={18} />
              </Link>
              <a href="#features" className="landing-btn landing-btn-outline landing-btn-lg">
                Decouvrir
              </a>
            </motion.div>

            <motion.div variants={fadeUp} className="landing-hero-stats">
              <div className="stat">
                <span className="stat-number">4</span>
                <span className="stat-label">Devises</span>
              </div>
              <div className="stat">
                <span className="stat-number">3</span>
                <span className="stat-label">Agents IA</span>
              </div>
              <div className="stat">
                <span className="stat-number">100%</span>
                <span className="stat-label">Souverain</span>
              </div>
            </motion.div>
          </motion.div>

          {/* Mockup */}
          <motion.div
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.8 }}
            className="landing-hero-mockup"
          >
            <div className="mockup-frame">
              <div className="mockup-header">
                <div className="mockup-dots">
                  <span /><span /><span />
                </div>
                <div className="mockup-url">fox.opays.io</div>
              </div>
              <div className="mockup-screen">
                <div className="mockup-sidebar">
                  <div className="mockup-logo" />
                  <div className="mockup-nav-item active" />
                  <div className="mockup-nav-item" />
                  <div className="mockup-nav-item" />
                  <div className="mockup-nav-item" />
                </div>
                <div className="mockup-content">
                  <div className="mockup-kpi-row">
                    <div className="mockup-kpi" />
                    <div className="mockup-kpi" />
                    <div className="mockup-kpi" />
                    <div className="mockup-kpi" />
                  </div>
                  <div className="mockup-chart" />
                  <div className="mockup-table">
                    <div className="mockup-table-row" />
                    <div className="mockup-table-row" />
                    <div className="mockup-table-row" />
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ===== FEATURES ===== */}
      <section id="features" className="landing-section landing-features">
        <div className="landing-section-header">
          <span className="section-eyebrow">Fonctionnalites</span>
          <h2>Tout ce qu'il faut pour gerer votre tresorerie</h2>
          <p>Des outils concus pour les agents Mobile Money et bureaux de change africains.</p>
        </div>

        <motion.div
          className="landing-features-grid"
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-80px' }}
          variants={stagger}
        >
          {features.map((f) => (
            <motion.div key={f.title} variants={fadeUp} className="feature-card">
              <div className="feature-icon" style={{ background: f.color + '15', color: f.color }}>
                <f.icon size={24} />
              </div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* ===== PRICING ===== */}
      <section id="pricing" className="landing-section landing-pricing">
        <div className="landing-section-header">
          <span className="section-eyebrow">Tarifs</span>
          <h2>Des prix simples, sans surprise</h2>
          <p>Changez ou annulez a tout moment. 7 jours d'essai gratuit.</p>
        </div>

        <motion.div
          className="landing-pricing-grid"
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-80px' }}
          variants={stagger}
        >
          {plans.map((plan) => (
            <motion.div
              key={plan.name}
              variants={fadeUp}
              className={'pricing-card' + (plan.popular ? ' popular' : '')}
            >
              {plan.popular && <div className="pricing-badge">RECOMMANDE</div>}
              <h3>{plan.name}</h3>
              <div className="pricing-price">
                <span className="price">{plan.price}</span>
                <span className="period">{plan.period}</span>
              </div>
              <p className="pricing-desc">{plan.desc}</p>
              <ul className="pricing-features">
                {plan.features.map((feat) => (
                  <li key={feat}>
                    <Check size={16} className="check-icon" />
                    {feat}
                  </li>
                ))}
              </ul>
              <Link
                to={plan.name === 'Enterprise' ? '/contact' : '/register'}
                className={'pricing-cta' + (plan.popular ? ' primary' : ' outline')}
              >
                {plan.cta}
              </Link>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* ===== CTA ===== */}
      <section id="contact" className="landing-cta-section">
        <div className="landing-cta-bg" />
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="landing-cta-content"
        >
          <h2>Pret a automatiser votre tresorerie ?</h2>
          <p>Rejoignez les agences qui gerent leur Mobile Money et Forex avec OpaysFox.</p>
          <Link to="/register" className="landing-btn landing-btn-primary landing-btn-lg">
            Demarrer Gratuitement <ArrowRight size={18} />
          </Link>
        </motion.div>
      </section>

      {/* ===== FOOTER ===== */}
      <footer className="landing-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <img src="/logo_fox-icone.png" alt="" style={{ height: '32px', width: 'auto' }} />
            <p>L'efficience par l'IA, sans dependre d'infrastructures que vous ne controliez pas.</p>
          </div>
          <div className="footer-links">
            <h4>Produit</h4>
            <a href="#features">Fonctionnalites</a>
            <a href="#pricing">Tarifs</a>
            <a href="https://www.opays.io/" target="_blank">Opays Tech</a>
          </div>
          <div className="footer-links">
            <h4>Contact</h4>
            <a href="mailto:opaystech@gmail.com">opaystech@gmail.com</a>
            <a href="https://wa.me/243983819398" target="_blank">WhatsApp</a>
          </div>
        </div>
        <div className="footer-bottom">
          <p>&copy; {new Date().getFullYear()} OpaysFox. Tous droits reserves.</p>
        </div>
      </footer>
    </div>
  );
}
