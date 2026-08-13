import { motion } from 'framer-motion';
import { Coins, Share2, EyeOff, Bot, ShieldCheck, RefreshCw } from 'lucide-react';
import { useT } from '../i18n';

const featureIcons = [Coins, Share2, EyeOff, Bot, ShieldCheck, RefreshCw];

const containerVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.1,
    },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 30 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.5,
      ease: [0.25, 0.46, 0.45, 0.94],
    },
  },
};

export default function Features() {
  const t = useT();
  const items = t('landing.features.items');
  const features = (Array.isArray(items) ? items : []).map((item, i) => ({
    ...item,
    icon: featureIcons[i] || Coins,
  }));

  return (
    <section
      id="features"
      className="relative py-24 lg:py-32 scroll-mt-[72px] bg-slate-50/70 border-t border-slate-200/60"
    >
      <div className="max-w-[1200px] mx-auto px-6 lg:px-12">
        {/* Section Header */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6 }}
          className="text-center max-w-[700px] mx-auto"
        >
          <span className="text-[13px] font-bold tracking-[0.12em] text-indigo-700 uppercase bg-indigo-50 px-3.5 py-1.5 rounded-full border border-indigo-200">
            {t('landing.features.eyebrow')}
          </span>
          <h2 className="mt-4 font-display text-3xl sm:text-4xl lg:text-[40px] font-extrabold text-slate-900 leading-tight tracking-tight">
            {t('landing.features.title')}
          </h2>
          <p className="mt-4 text-base text-slate-600 leading-relaxed font-normal">
            {t('landing.features.subtitle')}
          </p>
        </motion.div>

        {/* Feature Grid (3 Colonnes - Mode Clair) */}
        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.1 }}
          className="mt-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {features.map((feature) => (
            <motion.div
              key={feature.title}
              variants={cardVariants}
              whileHover={{
                y: -5,
                borderColor: 'rgba(99, 102, 241, 0.4)',
                boxShadow: '0 16px 32px rgba(15, 23, 42, 0.08)',
              }}
              className="p-8 rounded-3xl bg-white border border-slate-200 shadow-sm transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                <div className="w-13 h-13 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mb-6 text-indigo-600">
                  <feature.icon size={26} />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 leading-snug">
                  {feature.title}
                </h3>
                <p className="mt-3 text-[14px] text-slate-600 leading-relaxed font-normal">
                  {feature.description}
                </p>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}


