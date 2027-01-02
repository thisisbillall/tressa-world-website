import localFont from 'next/font/local';

// The site's fonts, kept in this folder so a build never depends on Google
// Fonts (that step failed on Vercel on 2 Jan 2027 and blocked the deploy). Same files Google Fonts serves for Poppins and Playfair Display.
//
// The *Ext fonts hold the characters outside basic Latin, mainly the ₹ sign.
// They come first in tailwind.config.ts, limited to those characters, and the
// browser only downloads them on pages that need one.

export const poppins = localFont({
  src: [
    { path: './poppins-latin-300.woff2', weight: '300', style: 'normal' },
    { path: './poppins-latin-400.woff2', weight: '400', style: 'normal' },
    { path: './poppins-latin-500.woff2', weight: '500', style: 'normal' },
    { path: './poppins-latin-600.woff2', weight: '600', style: 'normal' }
  ],
  variable: '--font-poppins',
  display: 'swap'
});

export const poppinsExt = localFont({
  src: [
    { path: './poppins-latin-ext-300.woff2', weight: '300', style: 'normal' },
    { path: './poppins-latin-ext-400.woff2', weight: '400', style: 'normal' },
    { path: './poppins-latin-ext-500.woff2', weight: '500', style: 'normal' },
    { path: './poppins-latin-ext-600.woff2', weight: '600', style: 'normal' }
  ],
  variable: '--font-poppins-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF'
    }
  ]
});

// One variable file covers both weights.
export const playfair = localFont({
  src: [
    { path: './playfair-latin.woff2', weight: '400', style: 'normal' },
    { path: './playfair-latin.woff2', weight: '600', style: 'normal' }
  ],
  variable: '--font-playfair',
  display: 'swap',
  adjustFontFallback: 'Times New Roman'
});

export const playfairExt = localFont({
  src: [
    { path: './playfair-latin-ext.woff2', weight: '400', style: 'normal' },
    { path: './playfair-latin-ext.woff2', weight: '600', style: 'normal' }
  ],
  variable: '--font-playfair-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF'
    }
  ]
});
