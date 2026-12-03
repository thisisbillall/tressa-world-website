'use client';
import { motion } from 'framer-motion';
import { useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import { useSiteContent } from '@/lib/siteContent';

export default function FAQ() {
  const [content] = useSiteContent();
  const [open, setOpen] = useState<string | null>(null);

  if (!content.faqs.length) return null;

  return (
    <section id="faq" className="py-20 md:py-28 px-5 sm:px-6 md:px-[8%] bg-white overflow-hidden">
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 1 }}
        className="text-center mb-10 md:mb-12"
      >
        <p className="text-[10px] sm:text-[11px] tracking-[0.4em] sm:tracking-[0.5em] uppercase text-maroon mb-4">Questions</p>
        <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl font-light text-ink">Good to Know</h2>
      </motion.div>

      <div className="max-w-3xl mx-auto divide-y divide-maroon/10">
        {content.faqs.map((f, i) => {
          const isOpen = open === f.id;
          return (
            <motion.div
              key={f.id}
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: i * 0.05 }}
            >
              <button
                onClick={() => setOpen(isOpen ? null : f.id)}
                className="w-full flex items-center justify-between py-5 text-left group"
                aria-expanded={isOpen}
                aria-controls={`faq-a-${f.id}`}
              >
                <span className="text-ink font-medium group-hover:text-maroon transition-colors text-sm md:text-base pr-4">{f.q}</span>
                <span className="w-8 h-8 flex-shrink-0 flex items-center justify-center border border-maroon/20 group-hover:border-gold group-hover:text-gold text-maroon transition-colors">
                  {isOpen ? <Minus size={14} /> : <Plus size={14} />}
                </span>
              </button>
              {/* Always in the HTML (collapsed when closed), so search and AI
                  crawlers that don't run JavaScript still read every answer. */}
              <motion.div
                id={`faq-a-${f.id}`}
                initial={false}
                animate={isOpen ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
                transition={{ duration: 0.35, ease: [0.25, 0.46, 0.45, 0.94] }}
                className="overflow-hidden"
                aria-hidden={!isOpen}
              >
                <p className="pb-5 text-sm text-muted leading-relaxed pr-4 sm:pr-12">{f.a}</p>
              </motion.div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
