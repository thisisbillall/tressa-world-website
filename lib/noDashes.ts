// The site never shows long dashes (— or –). Copy in the code is written
// without them; text that arrives from elsewhere (the database, the management
// app, the chatbot) passes through this before it is shown.
//   "3:00 PM – 7:00 PM" -> "3:00 PM to 7:00 PM"
//   "5–7", "Sun–Thu"     -> "5-7", "Sun-Thu"
//   "a nook — on offer"  -> "a nook, on offer"
export function noDashes(text: string): string {
  return text
    .replace(/^[ \t]*[—–][ \t]*/gm, '')
    .replace(/(\d|AM|PM|am|pm)\s+[—–]\s+(?=\d)/g, '$1 to ')
    .replace(/(\w)–(\w)/g, '$1-$2')
    .replace(/\s*[—–]\s*/g, ', ');
}
