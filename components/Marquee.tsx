'use client';
import { useSiteContent } from '@/lib/siteContent';

export default function Marquee() {
  const [content] = useSiteContent();
  const words = content.marquee;
  if (!words.length) return null;
  const loop = [...words, ...words];
  return (
    // The strip sits right under the dark hero, where a line on the section's
    // own top edge can't be seen; the white gap above puts the top line on
    // white, like the bottom one.
    <section className="bg-white pt-3 md:pt-4 overflow-hidden">
      <div className="py-3 md:py-4 border-y border-maroon/10 overflow-hidden">
        <div className="flex gap-5 sm:gap-8 md:gap-10 animate-marquee whitespace-nowrap">
          {loop.map((w, i) => (
            <span key={i} className="font-serif text-lg sm:text-xl md:text-[28px] font-light text-maroon/80 flex items-center gap-5 sm:gap-8 md:gap-10">
              {w}
              <span className="w-1.5 h-1.5 bg-gold rotate-45 inline-block" />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
