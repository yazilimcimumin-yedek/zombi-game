import { WeaponId } from '../game/types';

export function WeaponSvg({ id, className = 'w-20 h-8' }: { id: WeaponId; className?: string }) {
  switch (id) {
    case 'm9':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M26 15h68v11H66l-5 19H43l6-19H26V15z" fill="currentColor" opacity="0.92" />
          <path d="M26 13h62v4H26v-4z" fill="currentColor" opacity="0.6" />
          <rect x="94" y="17" width="8" height="4" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'mp5':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M8 21h18v-5h56v4h24v6H82v3H68l-4 14h-9l4-14h-9l-3 12h-8l3-12H26v-2H8v-6z" fill="currentColor" opacity="0.92" />
          <rect x="44" y="10" width="16" height="6" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'm4a1':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M4 18h20v3h22v-5h38v4h30v5H84v4H70l-3 15h-8l2-15h-8l-2 11h-9l3-11H24v5H4V18z" fill="currentColor" opacity="0.92" />
          <rect x="47" y="9" width="14" height="6" fill="currentColor" opacity="0.7" />
          <rect x="74" y="11" width="4" height="5" fill="currentColor" opacity="0.8" />
        </svg>
      );
    case 'benelli':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M4 21h22l4-4h84v5H68v4H46l-4 14h-9l4-14H26v6H4V21z" fill="currentColor" opacity="0.92" />
          <rect x="66" y="23" width="38" height="3.5" fill="currentColor" opacity="0.55" />
          <rect x="52" y="18" width="14" height="5" fill="currentColor" opacity="0.65" />
        </svg>
      );
    case 'awp':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M2 20h26l6-3h32v3h52v4H66v4H51l-2 10H38l2-10H24l-2 6H2V20z" fill="currentColor" opacity="0.92" />
          <path d="M36 10h28l4-2h8v8h-8l-4-2H36v-4z" fill="currentColor" opacity="0.85" />
          <line x1="78" y1="24" x2="88" y2="38" stroke="currentColor" strokeWidth="3" opacity="0.7" />
          <line x1="88" y1="24" x2="96" y2="38" stroke="currentColor" strokeWidth="3" opacity="0.7" />
        </svg>
      );
    case 'mg4':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M4 18h20v-2h58v3h32v6H82v4H66v12H48V29h-9l-3 11h-8l3-11H24v4H4V18z" fill="currentColor" opacity="0.92" />
          <rect x="44" y="10" width="18" height="5" fill="currentColor" opacity="0.72" />
          <rect x="52" y="29" width="14" height="12" fill="currentColor" opacity="0.58" />
        </svg>
      );
    case 'ak47':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M4 20l22-3h52v4h34v4H82v3H68l4 15h-10l-4-15H46l-3 11h-9l3-11H26l-2 5H4V20z" fill="currentColor" opacity="0.92" />
          <rect x="64" y="14" width="20" height="3" fill="currentColor" opacity="0.65" />
          <rect x="108" y="16" width="3" height="5" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'vector':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M12 18h22v-3h48v4h24v6H82v4H64l-3 14h-8l2-14H42l-4 11h-8l3-11H12V18z" fill="currentColor" opacity="0.92" />
          <rect x="44" y="10" width="15" height="5" fill="currentColor" opacity="0.75" />
          <rect x="86" y="18" width="20" height="8" fill="currentColor" opacity="0.62" />
        </svg>
      );
    case 'mgl':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M4 19h26v-3h48v2h32v8H78v4H44l-3 12h-9l3-12H26v5H4V19z" fill="currentColor" opacity="0.92" />
          <circle cx="56" cy="26" r="10" fill="currentColor" opacity="0.7" />
          <rect x="82" y="26" width="6" height="10" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'plasma':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M8 17h28l6-3h48l16 4v10l-16 3H58l-4 12h-9l4-12H36l-4 8H8V17z" fill="currentColor" opacity="0.92" />
          <rect x="64" y="19" width="28" height="4" fill="#22d3ee" />
          <rect x="44" y="11" width="18" height="3" fill="#22d3ee" opacity="0.8" />
        </svg>
      );
    case 'railgun':
      return (
        <svg viewBox="0 0 120 48" fill="none" className={className} aria-hidden="true">
          <path d="M4 17h52v-3h58v5H62v3h52v4H62v4H44l-3 12h-9l3-12H22l-2 6H4V17z" fill="currentColor" opacity="0.92" />
          <rect x="58" y="21" width="58" height="2.6" fill="#22d3ee" />
          <rect x="34" y="9" width="24" height="5" fill="#22d3ee" opacity="0.75" />
        </svg>
      );
  }
}
