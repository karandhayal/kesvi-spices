import { useLocation } from 'react-router';
import { MessageCircle } from 'lucide-react';

// Pages with their own bottom bar or a task in progress, where a floating button gets in the way.
const HIDE = [/^\/admin/, /^\/contact/, /^\/distributors/, /^\/checkout/, /^\/cart/, /^\/login/, /^\/order-placed/, /^\/products\/[^/]+/];

/** A round WhatsApp button in the corner: the way many customers prefer to ask before buying. */
export function WhatsAppButton({ number }) {
  const { pathname } = useLocation();
  if (!number || HIDE.some((re) => re.test(pathname))) return null;
  const href = `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent('नमस्ते, मुझे परोसा के बारे में पूछना है।')}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-4 right-4 z-40 inline-flex h-14 items-center gap-2 rounded-full bg-dhania px-4 font-bold text-chuna shadow-float hover:brightness-110 md:bottom-6 md:right-6"
      aria-label="Ask us on WhatsApp"
    >
      <MessageCircle size={24} strokeWidth={2} aria-hidden />
      <span lang="hi" className="deva hidden sm:inline">WhatsApp पर पूछें</span>
    </a>
  );
}
