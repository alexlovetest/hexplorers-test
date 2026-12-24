import { useT } from '../../i18n';
// "Show code": the room's link as a QR code on a parchment card, with the code in big letters
// under it, for a friend at the same table to point their phone's camera at. Drawn as SVG from
// the client's own encoder (src/online/qr.ts), dark on a light quiet zone whatever the theme.

import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { encodeQr, qrPath } from '../../online/qr';
import { spacedCode } from '../../online/links';

export function RoomQr({ url }: { url: string }) {
  const tr = useT();
  const qr = useMemo(() => {
    try {
      return encodeQr(url);
    } catch {
      return null;
    }
  }, [url]);
  if (!qr) return <p className="page-note">{tr("This link is too long for a code: copy it instead.")}</p>;
  const side = qr.size + 8;
  return (
    <svg className="qr" viewBox={`0 0 ${side} ${side}`} shapeRendering="crispEdges" role="img" aria-label={tr("QR code for the room’s link")}>
      <rect width={side} height={side} fill="#fffaf0" />
      <path d={qrPath(qr)} fill="#2b2118" />
    </svg>
  );
}

export function QrCard({ url, code, title, onClose }: { url: string; code: string; title: string; onClose: () => void }) {
  const tr = useT();
  const card = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !card.current) return;
      const stops = [...card.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')];
      if (stops.length <= 1) {
        e.preventDefault();
        (stops[0] ?? close.current)?.focus();
        return;
      }
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      was?.focus?.({ preventScroll: true });
    };
  }, [onClose]);
  return (
    <motion.div className="qr-veil" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
      <motion.div
        ref={card}
        className="qr-card parchment"
        role="dialog"
        aria-modal="true"
        aria-label={tr.copy(title)}
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
      >
        <p className="qr-title">{tr.copy(title)}</p>
        <RoomQr url={url} />
        <b className="room-code" aria-label={tr.format('roomCodeLabel', { code: code.split('').join(' ') })}>
          {spacedCode(code)}
        </b>
        <button ref={close} className="btn ghost" onClick={onClose}>
          {tr("Done")}
        </button>
      </motion.div>
    </motion.div>
  );
}
