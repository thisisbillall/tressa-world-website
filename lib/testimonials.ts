import google from './googleReviews.json';
import { noDashes } from './noDashes';

export type Testimonial = {
  id: string;
  name: string;
  role: string;     // short line under the name, e.g. "Dinner at Soul"
  quote: string;    // about 135 characters fit on the card's 5 lines
  rating: number;   // 1 to 5
  url?: string;     // the review itself on Google; the card links to it
  avatar?: string;  // image URL; initials are shown without one
};

// PLACEHOLDERS, not real reviews. Only shown in local development, and only
// until `npm run reviews` has saved real ones.
const SAMPLE_TESTIMONIALS: Testimonial[] = [
  { id: 't1', name: 'Aarav M.', role: 'Evening at The Sky', rating: 5, quote: 'The lights, the breeze, the music. We came for one drink and stayed until the city went quiet.' },
  { id: 't2', name: 'Ishita K.', role: 'Family dinner at Soul', rating: 5, quote: 'Three generations at one table and everyone found a favourite. It felt like being hosted at home.' },
  { id: 't3', name: 'Rohan D.', role: 'Night at Unwind', rating: 5, quote: 'Beautifully made cocktails and a team that remembers your name. Our Friday ritual now.' },
  { id: 't4', name: 'Meera S.', role: 'Stay at Aura Suites', rating: 5, quote: 'The suite was calm, warm and thoughtful in every detail. We left already planning the next stay.' },
  { id: 't5', name: 'Kabir P.', role: 'Anniversary at The Sky', rating: 5, quote: 'They turned a simple dinner into a memory. The little touches made the whole evening ours.' },
  { id: 't6', name: 'Ananya R.', role: 'Birthday at Soul', rating: 5, quote: 'Generous food, gentle service and a table nobody wanted to leave. Just perfect.' },
  { id: 't7', name: 'Dev T.', role: 'Weekend at Aura Suites', rating: 5, quote: 'Dinner upstairs, a quiet suite after. It is the easiest way to slow down without leaving Pune.' },
  { id: 't8', name: 'Sara N.', role: 'Evening at Unwind', rating: 5, quote: 'Soft lighting, good conversation and no rush at all. It stays with you long after you go.' },
  { id: 't9', name: 'Nikhil B.', role: 'Team dinner at Soul', rating: 5, quote: 'We booked for an hour and stayed for three. Every plate that came out started a new conversation.' },
  { id: 't10', name: 'Tara V.', role: 'Sunset at The Sky', rating: 5, quote: 'Golden hour up here is something else. Warm people, lovely food and a view to sit with.' }
];

const real = (google.reviews as Testimonial[]).map((r) => ({ ...r, quote: noDashes(r.quote) }));

// Every review on the Google listing, as of the last monthly fetch.
export const GOOGLE_RATING = real.length ? { rating: google.rating, total: google.total } : null;

// Without real reviews the live site hides the section rather than show made-up ones.
export const TESTIMONIALS: Testimonial[] =
  real.length || process.env.NODE_ENV === 'production' ? real : SAMPLE_TESTIMONIALS;
