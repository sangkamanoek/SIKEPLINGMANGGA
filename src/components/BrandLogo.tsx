import React, { useState } from 'react';
import { APP_LOGO_LOCAL, APP_LOGO_FALLBACK } from '../constants/branding';

export interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  alt?: string;
}

const SIZE_MAP: Record<NonNullable<BrandLogoProps['size']>, { px: number; cls: string }> = {
  xs: { px: 28, cls: 'w-7 h-7' },
  sm: { px: 36, cls: 'w-9 h-9' },
  md: { px: 44, cls: 'w-11 h-11' },
  lg: { px: 64, cls: 'w-16 h-16' },
  xl: { px: 88, cls: 'w-20 h-20 sm:w-22 sm:h-22' },
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  className = '',
  alt = 'Logo Pemerintah Kota Medan',
}) => {
  const [srcIndex, setSrcIndex] = useState(0);
  const sources = [APP_LOGO_LOCAL, APP_LOGO_FALLBACK];
  const { px, cls } = SIZE_MAP[size];

  if (srcIndex >= sources.length) {
    return (
      <div className={`p-0.5 inline-flex items-center justify-center shrink-0 overflow-hidden ${cls} ${className}`}>
        <svg
          viewBox="0 0 64 64"
          width={px}
          height={px}
          className="w-full h-full object-contain scale-105"
          role="img"
          aria-label={alt}
        >
          <rect width="64" height="64" rx="14" fill="#F0FDFA" stroke="#0F766E" strokeWidth="2.5" />
          <path
            d="M32 12L48 19V33C48 43 41 50 32 53C23 50 16 43 16 33V19L32 12Z"
            fill="#0F766E"
          />
          <path d="M32 19L41 23V32C41 38 37 43 32 45C27 43 23 38 23 32V23L32 19Z" fill="#D97706" />
          <circle cx="32" cy="31" r="4" fill="#FFFFFF" />
        </svg>
      </div>
    );
  }

  return (
    <div className={`p-0.5 inline-flex items-center justify-center shrink-0 overflow-hidden ${cls} ${className}`}>
      <img
        src={sources[srcIndex]}
        width={px}
        height={px}
        alt={alt}
        decoding="async"
        {...({ fetchpriority: 'high' } as Record<string, string>)}
        onError={() => setSrcIndex((prev) => prev + 1)}
        className="w-full h-full object-contain scale-105"
      />
    </div>
  );
};
