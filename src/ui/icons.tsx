import type { IngredientId, Effect } from '../game/items';

export const WEAPON_DESC: Record<string, string> = {
  fists: '武器を持たないときの素手。壊れないが威力は低い。',
  sword: '扱いやすい標準的な剣。3連コンボが出せる。',
  axe: '重い一撃で敵をぐらつかせる戦斧。少し動きが遅くなる。',
  spear: '長いリーチで安全に突ける槍。連続攻撃が得意。',
  greatsword: '遅いが一撃が非常に重い大剣。主将クラスにも有効。',
  club: 'コボルドの骨で作られた棍棒。そこそこ丈夫。',
};

export function WeaponIcon({ id, className = 'h-8 w-8' }: { id: string | null; className?: string }) {
  const c = '#f2f6fa';
  const g = '#d9b34a';
  const w = '#a8774a';
  switch (id) {
    case 'sword':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M12 1.5l2.4 12.5L12 17l-2.4-3z" fill={c} stroke="#3a4a58" strokeWidth="0.6" />
          <rect x="7" y="15.5" width="10" height="2.2" rx="1.1" fill={g} />
          <rect x="11" y="17.7" width="2" height="4.6" rx="0.8" fill={w} />
        </svg>
      );
    case 'axe':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <rect x="11" y="4" width="2.2" height="18" rx="1" fill={w} />
          <path d="M13 3.5c4.8 1 7 4.2 7 7.6-3-1.8-5-2.4-7-2.4z" fill={c} stroke="#3a4a58" strokeWidth="0.6" />
          <path d="M11.2 4.4c-2 1.6-3 3.4-3.2 5.6 1.8-.6 3.2-1 3.2-1z" fill="#c9d3da" />
        </svg>
      );
    case 'spear':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <rect x="11.2" y="6" width="1.8" height="17" rx="0.9" fill={w} />
          <path d="M12 0.8l2.6 6L12 9 9.4 6.8z" fill={c} stroke="#3a4a58" strokeWidth="0.6" />
          <rect x="10" y="7.8" width="4" height="1.5" rx="0.7" fill={g} />
        </svg>
      );
    case 'greatsword':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M12 0.8l3.4 13.4L12 17.6l-3.4-3.4z" fill="#f0e2b8" stroke="#6b5a30" strokeWidth="0.6" />
          <rect x="4.5" y="15.2" width="15" height="2.6" rx="1.3" fill={g} />
          <rect x="10.8" y="17.8" width="2.4" height="5" rx="1" fill="#6b4a2a" />
        </svg>
      );
    case 'club':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M7.5 3c4.5-1.4 9 1 9 5.2 0 3.2-3 5.8-6.2 5.8S4 12.2 4 9.2C4 6 5.4 3.7 7.5 3z" fill="#efe6cf" stroke="#7a6a48" strokeWidth="0.6" />
          <rect x="10.6" y="13" width="2.6" height="9.5" rx="1.2" fill={w} />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M7 12V8.5a1.2 1.2 0 0 1 2.4 0V12m0-4.5a1.2 1.2 0 0 1 2.4 0V12m0-4a1.2 1.2 0 0 1 2.4 0V12m0-3a1.2 1.2 0 0 1 2.4 0v6a5 5 0 0 1-5 5h-1.2A4.6 4.6 0 0 1 6 15.5V12.8A1.4 1.4 0 0 1 7 12z" fill="#f1c7a0" stroke="#7a5a3a" strokeWidth="0.7" />
        </svg>
      );
  }
}

export function IngredientIcon({ id, className = 'h-8 w-8' }: { id: IngredientId; className?: string }) {
  switch (id) {
    case 'apple':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M12 6.5c-3-2-8 0-7 6 .8 4.8 4 8 7 8s6.2-3.2 7-8c1-6-4-8-7-6z" fill="#e0443d" stroke="#7a1c18" strokeWidth="0.7" />
          <path d="M12 6.5c0-2 .6-3.2 1.8-4" stroke="#6b4a2a" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          <path d="M13.2 4.2c2-.8 3.6-.2 4.3 1-1.8 1-3.4.8-4.3-1z" fill="#58b84a" />
          <ellipse cx="8.6" cy="10" rx="1.6" ry="2.4" fill="#fff" opacity="0.35" />
        </svg>
      );
    case 'meat':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M6 9.5c1-3.6 6.4-5 10-2.6 3.2 2.2 3.6 6.4 1 9.2-2.4 2.6-6.6 3-9.2 1-2.8-2-3-5-1.8-7.6z" fill="#c4603a" stroke="#6a2e16" strokeWidth="0.7" />
          <path d="M16.5 7l3.6-3.6" stroke="#efe6cf" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="20.6" cy="3.2" r="1.6" fill="#efe6cf" />
          <circle cx="21.6" cy="4.8" r="1.4" fill="#efe6cf" />
          <ellipse cx="10.5" cy="10.5" rx="2.4" ry="1.5" fill="#fff" opacity="0.25" />
        </svg>
      );
    case 'mushroom':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M9.4 12.5h5.2l.6 7.2a1.2 1.2 0 0 1-1.2 1.3h-4a1.2 1.2 0 0 1-1.2-1.3z" fill="#efe6cf" stroke="#8a7a58" strokeWidth="0.6" />
          <path d="M3 12.2C3 6.6 7 3 12 3s9 3.6 9 9.2c0 .4-.3.7-.7.7H3.7c-.4 0-.7-.3-.7-.7z" fill="#d1803c" stroke="#6a3a14" strokeWidth="0.7" />
          <circle cx="8" cy="8.5" r="1.3" fill="#fff4d8" />
          <circle cx="14.5" cy="7" r="1.5" fill="#fff4d8" />
          <circle cx="17" cy="10.5" r="1" fill="#fff4d8" />
        </svg>
      );
    case 'herb':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M12 22V10" stroke="#3a8a34" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M12 14c-4 0-6.5-2.4-6.8-6 4 0 6.5 2 6.8 6z" fill="#62c452" stroke="#2f6a28" strokeWidth="0.6" />
          <path d="M12 12c0-4 2.2-6.6 6.4-7 .2 4-2.2 6.6-6.4 7z" fill="#7bd965" stroke="#2f6a28" strokeWidth="0.6" />
          <path d="M12 18c3.4-.2 5.6-1.8 6.4-4.6-3.4-.2-5.8 1.2-6.4 4.6z" fill="#58b84a" stroke="#2f6a28" strokeWidth="0.6" />
          <circle cx="12" cy="8.5" r="1.5" fill="#ffe27a" />
        </svg>
      );
    case 'pepper':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <path d="M7 5c6-2 12 2 11 8-.8 4.6-5 8.6-9 8-2-.3-3-2-2.4-4C7.4 14.6 6.4 8 7 5z" fill="#e0443a" stroke="#7a1c10" strokeWidth="0.7" />
          <path d="M8 5.5c-1-1.8 0-3.6 2-4.4" stroke="#3d8a2f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M10 12c.4 3 1.6 5.4 3.4 6.6" stroke="#ffb0a0" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.8" />
        </svg>
      );
    case 'iceberry':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <circle cx="12" cy="14" r="7.5" fill="#5ac8e8" stroke="#1a6a8a" strokeWidth="0.8" />
          <path d="M12 6.5V2M9.5 8L6.8 5M14.5 8l2.7-3" stroke="#bfeaff" strokeWidth="1.7" strokeLinecap="round" />
          <ellipse cx="9.4" cy="11.4" rx="1.8" ry="2.6" fill="#fff" opacity="0.45" />
          <path d="M12 17l1.6 2.4L12 21l-1.6-1.6z" fill="#dff6ff" />
        </svg>
      );
    case 'honey':
      return (
        <svg viewBox="0 0 24 24" className={className}>
          <rect x="6" y="9" width="12" height="12" rx="3.4" fill="#f4b83a" stroke="#8a5a10" strokeWidth="0.8" />
          <rect x="7.4" y="5.6" width="9.2" height="3.6" rx="1.3" fill="#8a5a30" stroke="#4a2e14" strokeWidth="0.6" />
          <path d="M12 9v4.2a1.6 1.6 0 0 0 3.2 0V9z" fill="#ffd877" opacity="0.8" />
          <ellipse cx="9" cy="14" rx="1.1" ry="2.6" fill="#fff" opacity="0.35" />
        </svg>
      );
  }
}

export function DishIcon({ color = '#ffd277', className = 'h-8 w-8' }: { color?: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className}>
      <path d="M3 12h18a9 9 0 0 1-18 0z" fill="#d8cdb6" stroke="#6a5c40" strokeWidth="0.7" />
      <ellipse cx="12" cy="12" rx="9" ry="2.6" fill={color} stroke="#6a5c40" strokeWidth="0.7" />
      <path d="M8 8.5c-1-1.4 1-2.2 0-3.6M12 8c-1-1.4 1-2.2 0-3.6M16 8.5c-1-1.4 1-2.2 0-3.6" stroke="#fff" strokeWidth="1.1" fill="none" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

export function EffectIcon({ effect, className = 'h-5 w-5' }: { effect: Effect; className?: string }) {
  if (effect === 'attack')
    return (
      <svg viewBox="0 0 24 24" className={className}>
        <path d="M12 2l2 9-2 3-2-3z" fill="#ffb38a" />
        <path d="M5 19l7-4 7 4" stroke="#ff8a5c" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (effect === 'warm')
    return (
      <svg viewBox="0 0 24 24" className={className}>
        <path d="M12 3s5 5.6 5 10a5 5 0 0 1-10 0c0-4.4 5-10 5-10z" fill="#ffb35c" stroke="#8a4a10" strokeWidth="0.8" />
        <path d="M12 10s2.2 2.6 2.2 4.4a2.2 2.2 0 0 1-4.4 0C9.8 12.6 12 10 12 10z" fill="#ffe0a8" />
      </svg>
    );
  if (effect === 'cool')
    return (
      <svg viewBox="0 0 24 24" className={className}>
        <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" stroke="#7ad8ff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2.4" fill="#dff6ff" />
      </svg>
    );
  if (effect === 'stamina')
    return (
      <svg viewBox="0 0 24 24" className={className}>
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="#8be84f" strokeWidth="2.6" />
        <path d="M13 6l-4 7h3l-1 5 4-7h-3z" fill="#d6f56a" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={className}>
      <path d="M3 15c3 0 4-3 7-3s3 3 6 3M3 10c3 0 4-3 7-3s3 3 6 3" stroke="#6fd8ff" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M17 6l4 4-4 4" stroke="#6fd8ff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function HeartIcon({ fill = 1, size = 24 }: { fill?: number; size?: number }) {
  const path = 'M12 21s-9-6.2-9-12A5 5 0 0 1 12 6a5 5 0 0 1 9 3c0 5.8-9 12-9 12z';
  return (
    <span className="relative inline-block" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="absolute inset-0">
        <path d={path} fill="#2a1a22" stroke="#0d0709" strokeWidth="1.2" />
      </svg>
      <svg viewBox="0 0 24 24" className="absolute inset-0" style={{ clipPath: `inset(0 ${(1 - fill) * 100}% 0 0)` }}>
        <path d={path} fill="#ff5465" stroke="#ffc1c8" strokeWidth="0.8" />
        <ellipse cx="8.2" cy="9.5" rx="2" ry="1.3" fill="#fff" opacity="0.5" />
      </svg>
    </span>
  );
}

export function PinGlyph({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size}>
      <path d="M12 22s-7-7.2-7-12a7 7 0 0 1 14 0c0 4.8-7 12-7 12z" fill={color} stroke="#0b1218" strokeWidth="1.2" />
      <circle cx="12" cy="10" r="2.6" fill="#fff" />
    </svg>
  );
}
