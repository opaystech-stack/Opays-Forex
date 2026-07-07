'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getToken } from '../lib/api';
import styles from './landing.module.css';

const FEATURES = [
  {
    icon: '🛒',
    title: 'Ventes & Stocks',
    text: 'Encaissez en moins de 10 secondes et suivez votre stock en temps réel (valorisation FIFO/CMUP).',
  },
  {
    icon: '📶',
    title: 'Hors-ligne d\'abord',
    text: 'Tout fonctionne sans Internet. Vos données se synchronisent automatiquement dès que le réseau revient.',
  },
  {
    icon: '💬',
    title: 'WhatsApp & IA',
    text: 'Facturez sur WhatsApp, dictez vos ventes à la voix et laissez l\'OCR lire vos factures.',
  },
  {
    icon: '🏪',
    title: 'Multi-boutiques',
    text: 'Pilotez plusieurs magasins, vos employés et leurs rôles depuis un seul tableau de bord.',
  },
];

const STEPS = [
  {
    title: 'Créez votre profil',
    text: 'Inscrivez-vous avec votre numéro de téléphone en quelques secondes.',
  },
  {
    title: 'Configurez vos boutiques',
    text: 'Ajoutez vos produits, vos magasins et invitez vos employés.',
  },
  {
    title: 'Vendez & synchronisez',
    text: 'Vendez même sans réseau ; la synchronisation se fait toute seule, en toute transparence.',
  },
];

interface Plan {
  name: string;
  tag?: string;
  price: string;
  period: string;
  featured?: boolean;
  features: string[];
}

const PLANS: Plan[] = [
  {
    name: 'Free',
    price: '0 $',
    period: '/ mois',
    features: [
      '1 boutique',
      '2 utilisateurs',
      'Ventes, stock & clients',
      'Factures & tableau de bord',
    ],
  },
  {
    name: 'Pro',
    tag: 'Le plus populaire',
    price: '29 $',
    period: '/ mois',
    featured: true,
    features: [
      "Jusqu'à 5 boutiques",
      "Jusqu'à 15 utilisateurs",
      'Multi-boutiques & rapports avancés',
      'Assistant IA & WhatsApp',
    ],
  },
  {
    name: 'Enterprise',
    price: '99 $',
    period: '/ mois',
    features: [
      'Boutiques & utilisateurs illimités',
      'Agents IA autonomes',
      'API publique & webhooks',
      'Services financiers (crédit, assurance)',
    ],
  },
];

export default function LandingPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    // Visiteur connecté → redirection vers son tableau de bord.
    if (getToken()) {
      router.replace('/dashboard');
      return;
    }
    setChecking(false);
  }, [router]);

  if (checking) {
    return null;
  }

  return (
    <div className={styles.page}>
      {/* Navbar */}
      <header className={styles.nav}>
        <div className={styles.brand}>
          Opays<span>Biz</span>
        </div>
        <nav className={styles.navLinks}>
          <a href="#features">Fonctionnalités</a>
          <a href="#how">Comment ça marche</a>
          <a href="#pricing">Tarifs</a>
          <Link href="/developers">Développeurs</Link>
        </nav>
        <div className={styles.navActions}>
          <Link href="/login" className={styles.btnGhost}>
            Se connecter
          </Link>
          <Link href="/register" className={styles.btnPrimary}>
            Essayer gratuitement
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className={styles.hero}>
        <div className={styles.heroBlob} aria-hidden="true" />
        <div>
          <span className={styles.badge}>★ Nouveau · Gestion commerciale intelligente</span>
          <h1 className={styles.heroTitle}>
            Gérez votre commerce <em>aussi simplement qu&apos;un message WhatsApp</em>
          </h1>
          <p className={styles.heroSubtitle}>
            OpaysBiz est le SaaS de gestion commerciale <strong>offline-first</strong> et{' '}
            <strong>connecté à l&apos;IA</strong> pour les commerçants d&apos;Afrique. Parlez.
            Vendez. Gérez. OpaysBiz s&apos;occupe du reste.
          </p>
          <div className={styles.heroCtas}>
            <Link href="/register" className={`${styles.btnPrimary} ${styles.btnLg}`}>
              Essayer gratuitement
            </Link>
            <a href="#how" className={`${styles.btnGhost} ${styles.btnLg}`}>
              Voir la démo
            </a>
          </div>
          <div className={styles.heroStats}>
            <div className={styles.heroStat}>
              <strong>100%</strong>
              <span>Hors-ligne</span>
            </div>
            <div className={styles.heroStat}>
              <strong>&lt; 10 s</strong>
              <span>Pour une vente</span>
            </div>
            <div className={styles.heroStat}>
              <strong>+80%</strong>
              <span>De saisie en moins</span>
            </div>
          </div>
        </div>

        {/* Mockup téléphone (interface mobile) */}
        <div className={styles.phoneWrap}>
          <div className={styles.phone}>
            <div className={styles.phoneNotch} />
            <div className={styles.phoneScreen}>
              <div className={styles.phoneTop}>
                <small>Boutique Demo · aujourd&apos;hui</small>
                <h4>Tableau de bord</h4>
              </div>
              <div className={styles.phoneKpi}>
                <b>1 250,00 $</b>
                <span>Ventes du jour</span>
              </div>
              <div className={styles.phoneRow}>
                <span>Tissu wax (6 yards)</span>
                <span>+25,00 $</span>
              </div>
              <div className={styles.phoneRow}>
                <span>Collier en perles</span>
                <span>+45,00 $</span>
              </div>
              <div className={styles.phoneRow}>
                <span>Sac brodé</span>
                <span>+80,00 $</span>
              </div>
              <div className={styles.phoneRow}>
                <span>Synchronisation</span>
                <span>✓ à jour</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Fonctionnalités */}
      <section id="features" className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>Fonctionnalités</span>
          <h2 className={styles.sectionTitle}>Tout votre commerce, dans votre poche</h2>
          <p className={styles.sectionLead}>
            Une plateforme pensée pour les réalités du terrain : réseau intermittent, batterie
            limitée, et besoin d&apos;aller vite.
          </p>
        </div>
        <div className={styles.features}>
          {FEATURES.map((f) => (
            <article key={f.title} className={styles.featureCard}>
              <div className={styles.featureIcon} aria-hidden="true">
                {f.icon}
              </div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Comment ça marche */}
      <section id="how" className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>Comment ça marche</span>
          <h2 className={styles.sectionTitle}>Démarrez en trois étapes</h2>
        </div>
        <div className={styles.howGrid}>
          <div className={styles.steps}>
            {STEPS.map((s, i) => (
              <div key={s.title} className={styles.step}>
                <div className={styles.stepNum}>{i + 1}</div>
                <div>
                  <h4>{s.title}</h4>
                  <p>{s.text}</p>
                </div>
              </div>
            ))}
          </div>
          <div className={styles.videoCard}>
            <div className={styles.videoPlaceholder}>
              <span>Démo interactive — disponible prochainement</span>
            </div>
          </div>
        </div>
      </section>

      {/* Tarifs */}
      <section id="pricing" className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>Tarifs</span>
          <h2 className={styles.sectionTitle}>Un plan pour chaque étape</h2>
          <p className={styles.sectionLead}>
            Commencez gratuitement, passez à la vitesse supérieure quand vous grandissez.
          </p>
        </div>
        <div className={styles.pricing}>
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`${styles.priceCard} ${plan.featured ? styles.priceFeatured : ''}`}
            >
              {plan.tag && <span className={styles.priceTag}>{plan.tag}</span>}
              <h3 className={styles.priceName}>{plan.name}</h3>
              <p className={styles.priceAmount}>
                {plan.price} <small>{plan.period}</small>
              </p>
              <ul className={styles.priceList}>
                {plan.features.map((feat) => (
                  <li key={feat}>{feat}</li>
                ))}
              </ul>
              <Link
                href="/register"
                className={plan.featured ? styles.btnGhost : styles.btnPrimary}
                style={plan.featured ? { background: '#fff', color: 'var(--opb-primary)' } : undefined}
              >
                Choisir {plan.name}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Développeurs / Intégrations */}
      <section id="developers" className={`${styles.section} ${styles.sectionAlt}`}>
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>Développeurs</span>
          <h2 className={styles.sectionTitle}>Intégrations &amp; automatisation</h2>
          <p className={styles.sectionLead}>
            Connectez vos outils existants (sites e-commerce, ERP, logiciels comptables) et
            automatisez vos flux grâce à nos clés d&apos;API sécurisées et nos webhooks sortants.
          </p>
        </div>
        <div className={styles.devGrid}>
          <div>
            <ul className={styles.devList}>
              <li>
                <span className={styles.devDot} aria-hidden="true">
                  🔑
                </span>
                <div>
                  <strong>Clés d&apos;API sécurisées</strong>
                  <p>
                    Générez et révoquez des clés (hachées en base) pour authentifier vos
                    intégrations machine en toute sécurité.
                  </p>
                </div>
              </li>
              <li>
                <span className={styles.devDot} aria-hidden="true">
                  🔔
                </span>
                <div>
                  <strong>Webhooks sortants</strong>
                  <p>
                    Recevez les événements clés en temps réel (vente créée, stock bas) sur vos
                    propres systèmes, avec livraisons tracées.
                  </p>
                </div>
              </li>
              <li>
                <span className={styles.devDot} aria-hidden="true">
                  📚
                </span>
                <div>
                  <strong>API REST documentée (OpenAPI)</strong>
                  <p>
                    Une API claire et versionnée, documentée via Swagger, pour brancher
                    OpaysBiz à votre écosystème.
                  </p>
                </div>
              </li>
            </ul>
            <div style={{ marginTop: 26 }}>
              <Link href="/developers" className={styles.btnPrimary}>
                Accéder à l&apos;espace développeurs
              </Link>
            </div>
          </div>

          <div className={styles.codeCard}>
            <div className={styles.codeBar}>
              <i className={styles.codeDotR} />
              <i className={styles.codeDotY} />
              <i className={styles.codeDotG} />
              <span>Enregistrer une vente via l&apos;API</span>
            </div>
            <pre className={styles.codeBlock}>
              <code>
                <span className={styles.cmt}># Créer une vente avec votre clé d&apos;API</span>
                {'\n'}
                <span className={styles.tok}>curl</span> -X POST
                https://api.opays.io/api/v1/sales {'\\'}
                {'\n  '}-H <span className={styles.str}>&quot;x-api-key: opb_live_••••••&quot;</span> {'\\'}
                {'\n  '}-H <span className={styles.str}>&quot;Content-Type: application/json&quot;</span> {'\\'}
                {'\n  '}-d <span className={styles.str}>&apos;{'{'} &quot;currency&quot;: &quot;USD&quot;,
                &quot;lines&quot;: [{'{'} &quot;productId&quot;: &quot;prd_123&quot;,
                &quot;quantity&quot;: 2, &quot;unitPriceMinor&quot;: 2500 {'}'}] {'}'}&apos;</span>
              </code>
            </pre>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <div className={styles.brand} style={{ color: '#fff' }}>
              Opays<span>Biz</span>
            </div>
            <p>Parlez. Vendez. Gérez. OpaysBiz s&apos;occupe du reste.</p>
          </div>
          <div className={styles.footerCol}>
            <h5>Produit</h5>
            <a href="#features">Fonctionnalités</a>
            <a href="#pricing">Tarifs</a>
            <Link href="/login">Se connecter</Link>
          </div>
          <div className={styles.footerCol}>
            <h5>Entreprise</h5>
            <a href="#how">Comment ça marche</a>
            <span className={styles.footerSoon}>À propos — bientôt</span>
            <span className={styles.footerSoon}>Contact — bientôt</span>
          </div>
          <div className={styles.footerCol}>
            <h5>Légal</h5>
            <span className={styles.footerSoon}>Conditions d&apos;utilisation — bientôt</span>
            <span className={styles.footerSoon}>Confidentialité — bientôt</span>
            <span className={styles.footerSoon}>Mentions légales — bientôt</span>
          </div>
        </div>
        <div className={styles.footerBottom}>
          © {new Date().getFullYear()} OpaysBiz · opays.io — Tous droits réservés.
        </div>
      </footer>
    </div>
  );
}
