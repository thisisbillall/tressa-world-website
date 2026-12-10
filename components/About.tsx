'use client';
import { motion } from 'framer-motion';
import Image from 'next/image';
import { useSiteContent } from '@/lib/siteContent';

export default function About() {
  const [content] = useSiteContent();
  const { about } = content;
  return (
    <section id="about" className="py-20 md:py-32 px-6 md:px-[8%] overflow-hidden">
      <div className="grid md:grid-cols-2 gap-12 md:gap-24 items-center max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, x: -40 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 1, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="will-change-transform"
        >
          <p className="text-[11px] tracking-[0.5em] uppercase text-maroon mb-6">{about.label}</p>
          <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl font-light leading-tight text-ink mb-8">
            {about.title}
          </h2>
          <p className="text-sm md:text-[15px] leading-loose text-muted font-light mb-6 text-justify">{about.p1}</p>
          <p className="text-sm md:text-[15px] leading-loose text-muted font-light text-justify">{about.p2}</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 40 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 1, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="relative h-[340px] sm:h-[420px] md:h-[520px] group will-change-transform"
        >
          <div className="absolute inset-0 overflow-hidden">
            <Image
              src="/images/venues/sky/tressa-sky-04.webp"
              alt="TRESSA Sky rooftop lounge in Pune, with its sculpted face wall and hanging-garden chandelier"
              fill
              quality={85}
              priority
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover img-enhance transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
            <div className="absolute bottom-6 left-6 sm:bottom-8 sm:left-8 text-cream z-10 pr-4">
              <p className="text-[10px] tracking-[0.3em] uppercase opacity-80">Est. 2026</p>
              <p className="font-serif text-xl sm:text-2xl mt-2">Hospitality, reimagined.</p>
            </div>
          </div>
          {/* gold corner brackets sit just outside the photo */}
          <div className="absolute -top-3 -left-3 sm:-top-4 sm:-left-4 w-16 h-16 sm:w-24 sm:h-24 border-t border-l border-gold group-hover:-top-5 group-hover:-left-5 sm:group-hover:-top-6 sm:group-hover:-left-6 transition-all duration-500 z-10 pointer-events-none" />
          <div className="absolute -bottom-3 -right-3 sm:-bottom-4 sm:-right-4 w-16 h-16 sm:w-24 sm:h-24 border-b border-r border-gold group-hover:-bottom-5 group-hover:-right-5 sm:group-hover:-bottom-6 sm:group-hover:-right-6 transition-all duration-500 z-10 pointer-events-none" />
        </motion.div>
      </div>
    </section>
  );
}
