import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { useT } from '../i18n';
import LangToggle from './LangToggle';

export default function LandingNavbar() {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 100);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setMobileOpen(false);
  };

  return (
    <>
      <motion.nav
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className={`fixed top-0 left-0 right-0 z-50 h-[72px] flex items-center transition-all duration-300 ${
          scrolled
            ? 'backdrop-blur-xl bg-white/90 border-b border-slate-200/80 shadow-sm'
            : 'bg-transparent'
        }`}
      >
        <div className="w-full max-w-[1200px] mx-auto px-6 lg:px-12 flex items-center justify-between">
          {/* Logo */}
          <a href="/" className="flex items-center gap-2.5 flex-shrink-0">
            <img
              src="/logo_fox-icone.webp"
              alt="Opays Forex"
              style={{ height: '36px', width: 'auto', display: 'block' }}
              onError={(e) => { e.currentTarget.src = '/logo-fox.png'; }}
            />
            <span className="font-display text-xl font-bold text-slate-900 tracking-tight">OpaysFox</span>
          </a>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-8">
            <button
              onClick={() => scrollToSection('features')}
              className="text-sm font-semibold text-slate-600 hover:text-indigo-600 transition-colors"
            >
              {t('landing.nav.features')}
            </button>
            <button
              onClick={() => scrollToSection('pricing')}
              className="text-sm font-semibold text-slate-600 hover:text-indigo-600 transition-colors"
            >
              {t('landing.nav.pricing')}
            </button>
            <button
              onClick={() => scrollToSection('cta')}
              className="text-sm font-semibold text-slate-600 hover:text-indigo-600 transition-colors"
            >
              {t('landing.nav.contact')}
            </button>
          </div>

          {/* Lang + CTA + Hamburger */}
          <div className="flex items-center gap-3.5">
            <LangToggle variant="light" className="hidden sm:inline-flex" />
            <a
              href="/login"
              className="hidden sm:inline-flex items-center px-4 py-2.5 rounded-xl text-slate-700 text-[14px] font-semibold hover:text-indigo-600 hover:bg-slate-100/80 transition-all duration-200"
            >
              {t('landing.nav.signin')}
            </a>
            <a
              href="/register"
              className="hidden sm:inline-flex items-center px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-[14px] font-bold hover:bg-indigo-700 hover:scale-[1.02] transition-all duration-200 shadow-sm"
            >
              {t('landing.nav.start')}
            </a>
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 text-slate-800"
              aria-label={t('landing.nav.menu_aria')}
            >
              <Menu size={24} />
            </button>
          </div>
        </div>
      </motion.nav>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.3, ease: [0.25, 0.46, 0.45, 0.94] }}
              className="fixed top-0 right-0 bottom-0 w-[290px] bg-white border-l border-slate-200 z-50 p-6 flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <span className="font-display text-lg font-bold text-slate-900">{t('landing.nav.menu')}</span>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
                  aria-label={t('landing.nav.close_aria')}
                >
                  <X size={22} />
                </button>
              </div>

              <div className="flex flex-col gap-4">
                <button
                  onClick={() => scrollToSection('features')}
                  className="text-left text-base font-semibold text-slate-700 hover:text-indigo-600 transition-colors py-2"
                >
                  {t('landing.nav.features')}
                </button>
                <button
                  onClick={() => scrollToSection('pricing')}
                  className="text-left text-base font-semibold text-slate-700 hover:text-indigo-600 transition-colors py-2"
                >
                  {t('landing.nav.pricing')}
                </button>
                <button
                  onClick={() => scrollToSection('cta')}
                  className="text-left text-base font-semibold text-slate-700 hover:text-indigo-600 transition-colors py-2"
                >
                  {t('landing.nav.contact')}
                </button>
              </div>

              <div className="mt-auto flex flex-col gap-3">
                <LangToggle variant="light" className="self-start" />
                <a
                  href="/login"
                  className="w-full text-center py-3 rounded-xl border border-slate-200 text-slate-800 font-semibold hover:border-indigo-600 transition-colors"
                >
                  {t('landing.nav.signin')}
                </a>
                <a
                  href="/register"
                  className="w-full text-center py-3 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 transition-colors"
                >
                  {t('landing.nav.create_account')}
                </a>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
