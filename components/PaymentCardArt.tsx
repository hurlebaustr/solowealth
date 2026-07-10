import React, { useId } from 'react';

/**
 * Miniature card faces for the payment method picker. Each one is a stylized
 * look-alike of the physical card (colors and layout only, no brand logos):
 *  - Debit    → Associated Bank debit (green face, Mastercard-style discs)
 *  - Chase    → Chase Freedom Unlimited (deep blue gradient, Visa bar)
 *  - Discover → Discover it (white face, big orange circle off the right edge)
 *  - Amazon   → Amazon Prime Visa (near-black navy, orange smile arrow)
 *  - Citi     → Citi Custom Cash (silver-white face, blue wordmark, red arc)
 */

interface PaymentCardArtProps {
  method: string;
  className?: string;
}

export const PaymentCardArt = ({ method, className }: PaymentCardArtProps) => {
  const uid = useId().replace(/:/g, '');
  const clipId = `${uid}-clip`;
  const gradId = `${uid}-grad`;

  const chip = (
    <rect x="4" y="10.5" width="5.5" height="4.2" rx="1" fill="#e7c56a" stroke="rgba(0,0,0,0.25)" strokeWidth="0.4" />
  );

  const numberDots = (fill: string) => (
    <g fill={fill}>
      <circle cx="5.5" cy="19.5" r="0.9" />
      <circle cx="8.5" cy="19.5" r="0.9" />
      <circle cx="11.5" cy="19.5" r="0.9" />
      <circle cx="14.5" cy="19.5" r="0.9" />
    </g>
  );

  let face: React.ReactNode;

  switch (method) {
    case 'Debit': // Associated Bank debit
      face = (
        <>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#22a75d" />
              <stop offset="1" stopColor="#0a6b3d" />
            </linearGradient>
          </defs>
          <rect width="40" height="26" rx="3" fill={`url(#${gradId})`} />
          <g clipPath={`url(#${clipId})`}>
            <path d="M-2 21 Q 14 13 42 18 L 42 28 L -2 28 Z" fill="rgba(255,255,255,0.14)" />
          </g>
          <rect x="4" y="4" width="13" height="2.2" rx="1.1" fill="#ffffff" opacity="0.92" />
          {chip}
          {numberDots('rgba(255,255,255,0.75)')}
          <circle cx="31.5" cy="20" r="2.6" fill="#eb001b" opacity="0.95" />
          <circle cx="34.7" cy="20" r="2.6" fill="#f79e1b" opacity="0.95" />
        </>
      );
      break;

    case 'Chase': // Chase Freedom Unlimited
      face = (
        <>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#2e83d6" />
              <stop offset="1" stopColor="#0b3a6f" />
            </linearGradient>
          </defs>
          <rect width="40" height="26" rx="3" fill={`url(#${gradId})`} />
          <rect x="4" y="4" width="11" height="2.2" rx="1.1" fill="#ffffff" opacity="0.92" />
          <circle cx="34" cy="5.5" r="2.1" fill="none" stroke="#ffffff" strokeWidth="0.9" opacity="0.85" />
          {chip}
          {numberDots('rgba(255,255,255,0.75)')}
          <rect x="29" y="18.5" width="7.5" height="2.6" rx="0.8" fill="#ffffff" opacity="0.9" />
        </>
      );
      break;

    case 'Discover': // Discover it
      face = (
        <>
          <rect x="0.4" y="0.4" width="39.2" height="25.2" rx="3" fill="#f8fafc" stroke="#c3cdd9" strokeWidth="0.8" />
          <g clipPath={`url(#${clipId})`}>
            <circle cx="40" cy="13" r="9.5" fill="#ff6000" />
          </g>
          <rect x="4" y="4" width="12" height="2.2" rx="1.1" fill="#64748b" opacity="0.85" />
          <circle cx="17.5" cy="5.1" r="1.3" fill="#ff6000" />
          {chip}
          {numberDots('#94a3b8')}
        </>
      );
      break;

    case 'Amazon': // Amazon Prime Visa
      face = (
        <>
          <rect width="40" height="26" rx="3" fill="#131c2b" />
          <rect x="4" y="4" width="12" height="2.2" rx="1.1" fill="#ffffff" opacity="0.92" />
          <path d="M13 16.2 Q 21 20.6 28.6 15.8" stroke="#ff9900" strokeWidth="1.7" fill="none" strokeLinecap="round" />
          <path d="M29.6 13.9 L 30.3 17 L 27.3 16.7 Z" fill="#ff9900" />
          {chip}
          {numberDots('rgba(255,255,255,0.7)')}
          <rect x="29" y="18.5" width="7.5" height="2.6" rx="0.8" fill="#ffffff" opacity="0.9" />
        </>
      );
      break;

    case 'Citi': // Citi Custom Cash
    default:
      face = (
        <>
          <rect x="0.4" y="0.4" width="39.2" height="25.2" rx="3" fill="#f1f5f9" stroke="#c3cdd9" strokeWidth="0.8" />
          <rect x="4" y="5" width="8.5" height="2.4" rx="1.2" fill="#0d6cb8" />
          <path d="M4.6 4.4 Q 8.2 1.6 11.9 4.4" stroke="#e11d2e" strokeWidth="1.1" fill="none" strokeLinecap="round" />
          <rect x="4" y="8.6" width="10" height="1.4" rx="0.7" fill="#94a3b8" opacity="0.7" />
          {chip}
          {numberDots('#94a3b8')}
          <rect x="29" y="18.5" width="7.5" height="2.6" rx="0.8" fill="#1a4fa0" opacity="0.9" />
        </>
      );
      break;
  }

  return (
    <svg viewBox="0 0 40 26" className={className} role="img" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clipId}>
          <rect width="40" height="26" rx="3" />
        </clipPath>
      </defs>
      {face}
    </svg>
  );
};
