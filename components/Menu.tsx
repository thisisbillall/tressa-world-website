'use client';
import { motion } from 'framer-motion';
import Image from 'next/image';
import { useSiteContent } from '@/lib/siteContent';

export default function Menu() {
  const [content] = useSiteContent();
  const items = content.menu.flatMap((c) => c.items);

  return (
    <section
      id="menu"
      className="relative overflow-hidden bg-[#1a0810] text-cream py-20 md:py-30 px-5 sm:px-6 md:px-[8%]"
    >
      {/* Static ambient glow — no scroll-bound transforms. blur-[120px] +
          translateY per frame was a guaranteed framerate cliff on phones. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08]"
      >
        <div className="absolute -top-20 -left-20 w-[520px] h-[520px] rounded-full bg-gold blur-[120px]" />
        <div className="absolute -bottom-20 -right-20 w-[520px] h-[520px] rounded-full bg-maroon blur-[120px]" />
      </div>

      {/* ----- Header ----- */}
      <motion.header
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 1, ease: [0.25, 0.46, 0.45, 0.94] }}
        className="relative max-w-7xl mx-auto text-center mb-16 md:mb-20"
      >
        <p className="text-[10px] tracking-[0.4em] sm:tracking-[0.6em] uppercase text-gold mb-5">Culinary</p>
        <h2 className="font-serif text-3xl sm:text-4xl md:text-6xl font-light leading-[1.05]">
          The
          <span className="text-gold"> Curated </span>
          Menus
        </h2>
        <div className="mx-auto mt-8 flex items-center justify-center gap-3 text-gold/70">
          <span className="h-px w-10 bg-gold/50" />
          <span className="h-1.5 w-1.5 rotate-45 bg-gold" />
          <span className="h-px w-10 bg-gold/50" />
        </div>
      </motion.header>

      {/* ----- Menu grid ----- */}
      <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8 max-w-[1400px] mx-auto">
        {items.map((item, i) => (
          <motion.article
            key={item.id}
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: i * 0.05, ease: [0.25, 0.46, 0.45, 0.94] }}
            whileHover={{ y: -6, transition: { duration: 0.35, delay: 0 } }}
            // Only colours transition in CSS: a CSS transition on transform/
            // opacity fights framer-motion's fade-in and makes the cards
            // flicker. No backdrop-blur either, it repaints badly while the
            // card's opacity animates.
            className="group relative rounded-xl bg-white/[0.035] border border-cream/10 flex flex-col transition-colors duration-500 hover:border-gold/50 hover:bg-white/[0.06]"
          >
            {item.img && (
              <div className="relative h-64 sm:h-72 overflow-hidden rounded-t-[11px]">
                <Image
                  src={item.img}
                  alt={item.name}
                  fill
                  quality={80}
                  sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="object-cover img-enhance transition-transform duration-[1100ms] ease-out group-hover:scale-[1.07]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1a0810] via-[#1a0810]/20 via-25% to-transparent to-50%" />
                <span className="absolute top-4 left-4 text-[9px] tracking-[0.4em] uppercase text-cream bg-black/55 px-2.5 py-1 border border-gold/40">
                  Signature
                </span>
              </div>
            )}

            <div className="relative flex-1 px-5 pt-3 pb-4 sm:px-6 sm:pb-5">
              <h3 className="font-serif text-base sm:text-lg md:text-[19px] font-medium text-cream leading-snug break-words">
                {item.name}
              </h3>

              <p className="mt-1.5 text-[13px] leading-relaxed text-cream/60 font-light">
                {item.desc}
              </p>

              <div className="mt-3 flex items-center gap-2 text-gold/80 transition-opacity duration-500 opacity-60 group-hover:opacity-100">
                <span className="h-px w-5 bg-gold/70 transition-all duration-500 group-hover:w-10" />
                <span className="text-[9px] tracking-[0.4em] uppercase">Chef&apos;s Pick</span>
              </div>
            </div>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
