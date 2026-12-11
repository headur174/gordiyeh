import React from 'react';
import type { CoverFrameVariant, CoverThemePreset } from '../../types/cms';

export type { CoverFrameVariant, CoverThemePreset };

export interface CoverStyleDefinition {
  id: CoverFrameVariant;
  name: string;
  badge: string;
  description: string;
}

export interface CoverThemePresetDefinition {
  id: CoverThemePreset;
  name: string;
  description: string;
  swatchPrimary: string;
  swatchAccent: string;
  /** Primary inset frame stroke color on editorial photography */
  photoLineRgba: string;
  /** Secondary subtle inner accent color */
  photoInnerLineRgba: string;
  /** Text color for top-right wordmark on photography */
  photoTextHex: string;
  /** Subtle top-right & bottom-left corner atmospheric scrim for clean readability */
  photoCornerScrimRgba: string;
  /** Primary inset frame stroke color on light/studio product backgrounds */
  studioLineRgba: string;
  /** Text color used on light/studio product backgrounds */
  studioTextHex: string;
  /** Crisp vertical architectural jewel accent bar */
  accentBarHex: string;
}

export const COVER_THEME_PRESETS: CoverThemePresetDefinition[] = [
  {
    id: 'emerald-studio',
    name: 'سبز گُردیه و برنجی',
    description: 'قاب گالری باز گُردیه با امضای بالایی، نشان زمردین پایین و خط ظریف برنجی',
    swatchPrimary: '#1E4635',
    swatchAccent: '#C9A75A',
    photoLineRgba: 'rgba(216, 183, 104, 0.72)',
    photoInnerLineRgba: 'rgba(110, 231, 183, 0.42)',
    photoTextHex: '#F7F3EA',
    photoCornerScrimRgba: 'rgba(9, 20, 14, 0.48)',
    studioLineRgba: 'rgba(30, 70, 53, 0.34)',
    studioTextHex: '#183528',
    accentBarHex: '#D8B768',
  },
  {
    id: 'botanical-dark',
    name: 'زمرد روشن و شب',
    description: 'قاب گالری زمردی درخشان برای عکس‌های شب، گجت‌های تیره و بررسی‌های فنی',
    swatchPrimary: '#0E1D16',
    swatchAccent: '#34D399',
    photoLineRgba: 'rgba(110, 231, 183, 0.68)',
    photoInnerLineRgba: 'rgba(52, 211, 153, 0.36)',
    photoTextHex: '#ECFDF5',
    photoCornerScrimRgba: 'rgba(8, 18, 13, 0.54)',
    studioLineRgba: 'rgba(21, 94, 66, 0.38)',
    studioTextHex: '#123828',
    accentBarHex: '#34D399',
  },
  {
    id: 'cream-parchment',
    name: 'عاجی مینیمال مجله',
    description: 'ظرافت عاجی آرام مخصوص مقاله‌های تحریریه و عکس‌های فضای روشن',
    swatchPrimary: '#EFE8D8',
    swatchAccent: '#1E4635',
    photoLineRgba: 'rgba(247, 243, 234, 0.72)',
    photoInnerLineRgba: 'rgba(201, 167, 90, 0.42)',
    photoTextHex: '#F7F3EA',
    photoCornerScrimRgba: 'rgba(12, 22, 17, 0.44)',
    studioLineRgba: 'rgba(74, 88, 79, 0.32)',
    studioTextHex: '#1E2D25',
    accentBarHex: '#EFE8D8',
  },
  {
    id: 'botanical-gold',
    name: 'طلایی برنجی گالری',
    description: 'قاب طلایی برنجی مجلسی برای محصولات ویژه و راهنماهای شاخص',
    swatchPrimary: '#182B22',
    swatchAccent: '#D8B768',
    photoLineRgba: 'rgba(226, 195, 122, 0.78)',
    photoInnerLineRgba: 'rgba(226, 195, 122, 0.38)',
    photoTextHex: '#F8EED3',
    photoCornerScrimRgba: 'rgba(10, 18, 14, 0.50)',
    studioLineRgba: 'rgba(161, 125, 48, 0.40)',
    studioTextHex: '#5C4313',
    accentBarHex: '#D8B768',
  },
];

export function resolveCoverThemePreset(preset?: CoverThemePreset): CoverThemePresetDefinition {
  return COVER_THEME_PRESETS.find((p) => p.id === preset) || COVER_THEME_PRESETS[0];
}

export const COVER_FRAME_STYLES: CoverStyleDefinition[] = [
  {
    id: 'editorial',
    name: 'گالری باز گُردیه',
    badge: 'اصلی',
    description: 'خط قاب گشوده با امضای گُردیه در بالا راست و نشان اصالت در پایین چپ',
  },
  {
    id: 'minimal',
    name: 'استودیوی خالص محصول',
    badge: 'محصولات',
    description: 'نمایش تمام‌قد شفاف کالا با امضای ظریف برند و کمترین حاشیه مزاحم',
  },
  {
    id: 'spotlight',
    name: 'تحریریه با تیتر پایین',
    badge: 'مقاله',
    description: 'قاب گالری همراه با گرادیان نرم پایین و تیتر خوانای وزیرمتن',
  },
  {
    id: 'emerald-badge',
    name: 'زاویه‌گیر مهندسی گالری',
    badge: 'شاخص',
    description: 'قاب گشوده همراه با پخ‌های ظریف زاویه‌دار در گوشه‌های متقارن',
  },
  {
    id: 'split-banner',
    name: 'دوستونی مجله',
    badge: 'مجله',
    description: 'پنل تایپوگرافی تحریریه در سمت راست و تصویر تمیز در سمت چپ',
  },
  {
    id: 'reference-clean',
    name: 'ویترین استودیویی',
    badge: 'ویترین',
    description: 'کارت معلق محصول روی پس‌زمینه محو طبیعی همراه با قاب و امضا',
  },
];

export interface GordiyehCoverFrameProps {
  imageUrl: string;
  alt: string;
  category?: string;
  title?: string;
  subtitle?: string;
  watermarkText?: string;
  enabled?: boolean;
  variant?: CoverFrameVariant;
  themePreset?: CoverThemePreset;
  showWatermark?: boolean;
  showDecorations?: boolean;
  showTitleOverlay?: boolean;
  compact?: boolean;
  objectFit?: 'cover' | 'contain';
  imageClassName?: string;
  aspectClassName?: string;
  className?: string;
  onImageError?: React.ReactEventHandler<HTMLImageElement>;
  children?: React.ReactNode;
}

export const GordiyehCoverFrame: React.FC<GordiyehCoverFrameProps> = ({
  imageUrl,
  alt,
  category,
  title,
  subtitle,
  watermarkText = 'گُردیه',
  enabled = true,
  variant = 'editorial',
  themePreset = 'emerald-studio',
  showWatermark = true,
  showDecorations = true,
  showTitleOverlay,
  compact = false,
  objectFit = 'cover',
  imageClassName = '',
  aspectClassName = 'aspect-[16/9]',
  className = '',
  onImageError,
  children,
}) => {
  const theme = resolveCoverThemePreset(themePreset);

  const effectiveShowTitle =
    typeof showTitleOverlay === 'boolean'
      ? showTitleOverlay
      : !compact && (variant === 'spotlight' || variant === 'split-banner');

  const isStudioLight = variant === 'minimal' || objectFit === 'contain';
  const strokeColor = isStudioLight ? theme.studioLineRgba : theme.photoLineRgba;
  const wordmarkColor = isStudioLight ? theme.studioTextHex : theme.photoTextHex;

  const fitClass = objectFit === 'contain' ? 'object-contain p-3 sm:p-5' : 'object-cover';
  const sizeClass = aspectClassName ? 'w-full h-full block' : 'w-full h-auto block';

  if (!enabled) {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl bg-[var(--bg-card)] ${aspectClassName} ${className}`}
      >
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={onImageError}
          className={`${sizeClass} ${fitClass} ${imageClassName}`}
        />
        {children}
      </div>
    );
  }

  /**
   * Signature Open Gallery Frame (Gordiyeh Original):
   * - Two crisp rounded L-frame arcs meeting cleanly at top-left and bottom-right corners,
   *   gradually opening to leave negative-space breathing room for:
   *   1) Top-Right: Crisp `Vazirmatn` wordmark "گُردیه" + delicate gold vertical accent rule.
   *   2) Bottom-Left: Unboxed Gordiyeh botanical emblem.
   * - Zero heavy pill containers, zero closed wireframe cages, zero blurred dark blobs.
   */
  const renderSignatureGalleryOverlay = () => {
    const showArcFrame = showDecorations && variant !== 'minimal';
    const shouldRenderSignature = showWatermark && !(compact && variant === 'minimal');

    if (!showArcFrame && !shouldRenderSignature) return null;

    const insetClass = compact ? 'inset-2' : 'inset-3 sm:inset-3.5';
    const topRightGap = compact ? '2.5rem' : '3.35rem';
    const topRightSideGap = compact ? '2.35rem' : '3.15rem';
    const bottomLeftGap = compact ? '4.75rem' : '6.25rem';
    const bottomLeftSideGap = compact ? '2.1rem' : '2.75rem';
    const radiusPx = compact ? 10 : 14;

    return (
      <>
        {/* Measured corner readability scrims on photography (never muddy) */}
        {shouldRenderSignature && !isStudioLight && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 w-28 h-24 z-[7]"
              style={{
                background: `radial-gradient(ellipse at top right, ${theme.photoCornerScrimRgba} 0%, transparent 70%)`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 w-44 h-20 z-[7]"
              style={{
                background: `radial-gradient(ellipse at bottom left, ${theme.photoCornerScrimRgba} 0%, transparent 72%)`,
              }}
            />
          </>
        )}

        {/* Open Gallery Frame Arcs (Top-Left Arc + Bottom-Right Arc with clean fade-outs) */}
        {showArcFrame && (
          <div aria-hidden="true" className={`pointer-events-none absolute ${insetClass} z-[8]`}>
            {/* Top hairline fading before top-right wordmark */}
            <div
              className="absolute top-0 left-0 h-[1.5px]"
              style={{
                left: `${radiusPx}px`,
                right: shouldRenderSignature ? topRightGap : `${radiusPx}px`,
                background: `linear-gradient(to left, transparent 0%, ${strokeColor} 18%, ${strokeColor} 100%)`,
              }}
            />
            {/* Top-left rounded joint */}
            <div
              className="absolute top-0 left-0"
              style={{
                width: `${radiusPx}px`,
                height: `${radiusPx}px`,
                borderTop: `1.5px solid ${strokeColor}`,
                borderLeft: `1.5px solid ${strokeColor}`,
                borderTopLeftRadius: `${radiusPx}px`,
              }}
            />
            {/* Left hairline fading above bottom-left emblem */}
            <div
              className="absolute left-0 w-[1.5px]"
              style={{
                top: `${radiusPx}px`,
                bottom: shouldRenderSignature ? bottomLeftSideGap : `${radiusPx}px`,
                background: `linear-gradient(to top, transparent 0%, ${strokeColor} 20%, ${strokeColor} 100%)`,
              }}
            />

            {/* Bottom hairline fading before bottom-left emblem */}
            <div
              className="absolute bottom-0 h-[1.5px]"
              style={{
                right: `${radiusPx}px`,
                left: shouldRenderSignature ? bottomLeftGap : `${radiusPx}px`,
                background: `linear-gradient(to right, transparent 0%, ${strokeColor} 20%, ${strokeColor} 100%)`,
              }}
            />
            {/* Bottom-right rounded joint */}
            <div
              className="absolute bottom-0 right-0"
              style={{
                width: `${radiusPx}px`,
                height: `${radiusPx}px`,
                borderBottom: `1.5px solid ${strokeColor}`,
                borderRight: `1.5px solid ${strokeColor}`,
                borderBottomRightRadius: `${radiusPx}px`,
              }}
            />
            {/* Right hairline fading below top-right wordmark */}
            <div
              className="absolute right-0 w-[1.5px]"
              style={{
                bottom: `${radiusPx}px`,
                top: shouldRenderSignature ? topRightSideGap : `${radiusPx}px`,
                background: `linear-gradient(to bottom, transparent 0%, ${strokeColor} 20%, ${strokeColor} 100%)`,
              }}
            />

            {/* Subtle architectural brass micro-ticks on symmetric corners for emerald-badge */}
            {variant === 'emerald-badge' && (
              <>
                <span
                  className="absolute top-1.5 left-1.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: theme.accentBarHex }}
                />
                <span
                  className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: theme.accentBarHex }}
                />
              </>
            )}
          </div>
        )}

        {/* Top-Right Signature Anchor: Unboxed Gordiyeh Botanical Emblem */}
        {shouldRenderSignature && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute z-10 select-none flex items-center justify-center ${
              compact ? 'top-1.5 right-2' : 'top-2 sm:top-2.5 right-2.5 sm:right-3'
            }`}
          >
            <img
              src="/assets/gordiyeh-logo-emblem.webp?v=7"
              alt="گُردیه"
              width={48}
              height={48}
              decoding="async"
              className={`${
                compact ? 'h-5' : 'h-6 sm:h-7'
              } w-auto object-contain shrink-0 ${
                isStudioLight
                  ? 'drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
                  : 'drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]'
              }`}
            />
          </div>
        )}

        {/* Bottom-Left Signature Anchor: Clean Vazirmatn Wordmark + Accent Rule */}
        {shouldRenderSignature && watermarkText && (
          <div
            aria-hidden="true"
            dir="rtl"
            className={`pointer-events-none absolute z-10 flex items-center select-none font-['Vazirmatn',sans-serif] ${
              compact ? 'bottom-[5px] left-2.5 gap-1.5' : 'bottom-2 sm:bottom-2.5 left-3.5 sm:left-4 gap-2'
            }`}
          >
            <span
              className={`${
                compact ? 'text-[11px]' : 'text-[13px] sm:text-sm'
              } font-extrabold tracking-tight leading-none whitespace-nowrap`}
              style={{
                color: wordmarkColor,
                textShadow: isStudioLight
                  ? '0 1px 4px rgba(255,255,255,0.92)'
                  : '0 1px 8px rgba(0,0,0,0.8)',
              }}
            >
              {watermarkText}
            </span>
            {showDecorations && (
              <span
                className={`${compact ? 'w-[2px] h-3' : 'w-[2.5px] h-4'} rounded-full shrink-0`}
                style={{ backgroundColor: theme.accentBarHex }}
              />
            )}
          </div>
        )}
      </>
    );
  };

  // Split-banner editorial layout
  if (variant === 'split-banner') {
    return (
      <div
        dir="rtl"
        className={`relative overflow-hidden rounded-2xl bg-[#122019] grid grid-cols-12 font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`}
      >
        <div className="col-span-5 relative flex flex-col justify-between p-4 sm:p-7 bg-gradient-to-b from-[#162B21] via-[#111E18] to-[#0B1510] text-[#F7F3EA] border-l border-white/10">
          <div className="relative z-10 flex items-center justify-between gap-2">
            {showWatermark && (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold tracking-tight text-[#F7F3EA]">
                <img
                  src="/assets/gordiyeh-logo-emblem.webp?v=7"
                  alt="گُردیه"
                  width={36}
                  height={36}
                  decoding="async"
                  className="h-5 w-auto object-contain"
                />
                <span>{watermarkText}</span>
              </span>
            )}
            {category && (
              <span className="text-[10px] sm:text-[11px] font-medium text-[#A7D7C0] whitespace-nowrap">
                {category}
              </span>
            )}
          </div>

          <div className="relative z-10 space-y-2.5 my-auto py-2">
            {showDecorations && (
              <div
                className="w-8 h-[2px] opacity-85 rounded-full"
                style={{ backgroundColor: theme.accentBarHex }}
              />
            )}
            {title && (
              <p className="text-sm sm:text-lg lg:text-xl font-bold leading-[1.65] line-clamp-3 text-[#F7F3EA]">
                {title}
              </p>
            )}
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-[#CFDCD4] line-clamp-2 leading-[1.75]">
                {subtitle}
              </p>
            )}
          </div>

          <div className="relative z-10 flex items-center justify-between text-[10px] tracking-widest text-[#A7D7C0]/75 font-mono">
            <span>GORDIYEH</span>
          </div>
        </div>

        <div className="col-span-7 relative overflow-hidden bg-[#182B22]">
          <img
            src={imageUrl}
            alt={alt}
            width={800}
            height={600}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={onImageError}
            className={`${sizeClass} ${fitClass} ${imageClassName}`}
          />
        </div>
        {children}
      </div>
    );
  }

  // Reference-clean elevated studio showcase frame
  if (variant === 'reference-clean') {
    return (
      <div
        dir="rtl"
        className={`relative overflow-hidden rounded-2xl bg-[#111E18] font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`}
      >
        <img
          src={imageUrl}
          alt=""
          width={800}
          height={600}
          decoding="async"
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-45"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0F1E17]/75 via-[#152B21]/60 to-[#09120E]/85"
        />

        <div className="absolute inset-x-8 sm:inset-x-12 top-9 bottom-9 flex items-center justify-center">
          <div className="relative h-full w-full max-w-[80%] rounded-2xl overflow-hidden bg-white shadow-2xl flex items-center justify-center p-2.5">
            <img
              src={imageUrl}
              alt={alt}
              width={800}
              height={600}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={onImageError}
              className={`max-w-full max-h-full object-contain rounded-lg ${imageClassName}`}
            />
          </div>
        </div>

        {renderSignatureGalleryOverlay()}

        {effectiveShowTitle && title && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-6 sm:px-8 pb-5 sm:pb-7 pt-10 bg-gradient-to-t from-[#09120E]/90 via-[#09120E]/45 to-transparent">
            <div className="max-w-2xl space-y-1.5 pr-2">
              <div
                className="w-8 h-[2px] rounded-full opacity-90"
                style={{ backgroundColor: theme.accentBarHex }}
              />
              <p className="text-sm sm:text-lg font-bold text-[#F7F3EA] line-clamp-2 leading-[1.6]">
                {title}
              </p>
            </div>
          </div>
        )}
        {children}
      </div>
    );
  }

  // Standard clean full-bleed variants: editorial | minimal | spotlight | emerald-badge
  return (
    <div
      dir="rtl"
      className={`relative overflow-hidden rounded-2xl bg-[var(--bg-card)] font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`}
    >
      <img
        src={imageUrl}
        alt={alt}
        width={800}
        height={600}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={onImageError}
        className={`${sizeClass} ${fitClass} ${imageClassName}`}
      />

      {effectiveShowTitle && title && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#09120E]/90 via-[#09120E]/45 to-transparent z-[6]"
        />
      )}

      {renderSignatureGalleryOverlay()}

      {effectiveShowTitle && title && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-6 sm:px-8 pb-5 sm:pb-7 pt-10 pl-14">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-2.5">
              <span
                className="w-6 h-[2px] rounded-full shrink-0"
                style={{ backgroundColor: theme.accentBarHex }}
              />
              {category && (
                <span className="inline-block text-xs font-medium text-[#D1FAE5]">
                  {category}
                </span>
              )}
            </div>
            <p className="text-base sm:text-xl font-bold text-[#F7F3EA] line-clamp-2 leading-[1.65] drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]">
              {title}
            </p>
            {subtitle && (
              <p className="text-xs sm:text-[13px] text-[#DCE6E0] line-clamp-1 leading-[1.7]">
                {subtitle}
              </p>
            )}
          </div>
        </div>
      )}

      {children}
    </div>
  );
};

async function ensureCanvasVazirmatnLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('500 24px Vazirmatn'),
      document.fonts.load('600 24px Vazirmatn'),
      document.fonts.load('800 36px Vazirmatn'),
    ]);
    await document.fonts.ready;
  } catch {
    // graceful fallback
  }
}

async function loadCanvasSafeImage(
  src: string,
  useReferenceProxy = true
): Promise<HTMLImageElement> {
  const loadEl = (url: string, withCors: boolean): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      if (withCors) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });

  const isLocal =
    src.startsWith('/') ||
    src.startsWith('data:') ||
    src.startsWith('blob:') ||
    (typeof window !== 'undefined' && src.startsWith(window.location.origin));

  if (isLocal) {
    return loadEl(src, false);
  }

  if (useReferenceProxy) {
    const res = await fetch('/api/admin/media/fetch-reference', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: src }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.dataUrl) {
        return loadEl(json.dataUrl, false);
      }
    } else {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || 'دریافت تصویر از سایت مرجع ناموفق بود.');
    }
  }

  return loadEl(src, true);
}

function wrapRtlLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let trimmed = rest;
        while (trimmed.length > 4 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1).trim();
        }
        lines.push(trimmed.length < rest.length ? `${trimmed}...` : rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export interface RenderCoverDesignOptions {
  imageUrl: string;
  category?: string;
  title?: string;
  subtitle?: string;
  watermarkText?: string;
  variant?: CoverFrameVariant;
  themePreset?: CoverThemePreset;
  showWatermark?: boolean;
  showDecorations?: boolean;
  showTitleOverlay?: boolean;
  aspectRatio?: '16:9' | '1:1';
  objectFit?: 'cover' | 'contain';
  useReferenceProxy?: boolean;
  outputFormat?: 'png' | 'webp';
}

export async function renderCoverDesignToBlob(
  options: RenderCoverDesignOptions
): Promise<{ ok: boolean; blob?: Blob; dataUrl?: string; error?: string }> {
  const {
    imageUrl,
    category = '',
    title = '',
    subtitle = '',
    watermarkText = 'گُردیه',
    variant = 'editorial',
    themePreset = 'emerald-studio',
    showWatermark = true,
    showDecorations = true,
    showTitleOverlay,
    aspectRatio = '16:9',
    objectFit = 'cover',
    useReferenceProxy = true,
    outputFormat = 'png',
  } = options;

  const theme = resolveCoverThemePreset(themePreset);

  if (!imageUrl) {
    return { ok: false, error: 'آدرس تصویر مشخص نشده است.' };
  }

  const effectiveShowTitle =
    typeof showTitleOverlay === 'boolean'
      ? showTitleOverlay
      : variant === 'spotlight' || variant === 'split-banner';

  const isStudioLight = variant === 'minimal' || objectFit === 'contain';
  const strokeColor = isStudioLight ? theme.studioLineRgba : theme.photoLineRgba;
  const wordmarkColor = isStudioLight ? theme.studioTextHex : theme.photoTextHex;

  try {
    await ensureCanvasVazirmatnLoaded();

    const [coverImg, emblemImg] = await Promise.all([
      loadCanvasSafeImage(imageUrl, useReferenceProxy),
      loadCanvasSafeImage('/assets/gordiyeh-logo-emblem.webp?v=7', false).catch(() => null),
    ]);

    const width = aspectRatio === '1:1' ? 1080 : 1200;
    const height = aspectRatio === '1:1' ? 1080 : 675;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { ok: false, error: 'مرورگر امکان رندر گرافیکی ندارد.' };

    const drawImageFitted = (
      img: HTMLImageElement,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
      fit: 'cover' | 'contain' = objectFit
    ) => {
      if (fit === 'contain') {
        const pad = Math.round(Math.min(dw, dh) * 0.06);
        const availW = dw - pad * 2;
        const availH = dh - pad * 2;
        const scale = Math.min(availW / img.width, availH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(dx, dy, dw, dh);
        ctx.drawImage(
          img,
          dx + (dw - drawW) / 2,
          dy + (dh - drawH) / 2,
          drawW,
          drawH
        );
        return;
      }

      const imgRatio = img.width / img.height;
      const boxRatio = dw / dh;
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;
      if (imgRatio > boxRatio) {
        sw = img.height * boxRatio;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / boxRatio;
        sy = (img.height - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    };

    const drawSignatureGalleryFrame = (frameX: number, frameY: number, frameW: number, frameH: number) => {
      const wmText = showWatermark ? watermarkText.trim() || 'گُردیه' : '';

      ctx.save();
      if (showWatermark && !isStudioLight) {
        // Subtle radial corner scrims behind top-right emblem & bottom-left wordmark
        const trGrad = ctx.createRadialGradient(
          frameX + frameW,
          frameY,
          10,
          frameX + frameW,
          frameY,
          200
        );
        trGrad.addColorStop(0, theme.photoCornerScrimRgba);
        trGrad.addColorStop(1, 'rgba(9, 20, 14, 0)');
        ctx.fillStyle = trGrad;
        ctx.fillRect(frameX + frameW - 220, frameY, 220, 180);

        const blGrad = ctx.createRadialGradient(
          frameX,
          frameY + frameH,
          10,
          frameX,
          frameY + frameH,
          240
        );
        blGrad.addColorStop(0, theme.photoCornerScrimRgba);
        blGrad.addColorStop(1, 'rgba(9, 20, 14, 0)');
        ctx.fillStyle = blGrad;
        ctx.fillRect(frameX, frameY + frameH - 150, 260, 150);
      }

      // Open gallery inset frame arcs (Top-Left + Bottom-Right joints opening gracefully for emblem & wordmark)
      if (showDecorations && variant !== 'minimal') {
        const m = 28;
        const r = 20;
        const trGap = showWatermark ? 115 : r;
        const trSideGap = showWatermark ? 110 : r;
        const blGap = showWatermark ? 185 : r;
        const blSideGap = showWatermark ? 78 : r;

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';

        // Top-left L arc
        ctx.beginPath();
        ctx.moveTo(frameX + frameW - m - trGap, frameY + m);
        ctx.lineTo(frameX + m + r, frameY + m);
        ctx.quadraticCurveTo(frameX + m, frameY + m, frameX + m, frameY + m + r);
        ctx.lineTo(frameX + m, frameY + frameH - m - blSideGap);
        ctx.stroke();

        // Bottom-right L arc
        ctx.beginPath();
        ctx.moveTo(frameX + m + blGap, frameY + frameH - m);
        ctx.lineTo(frameX + frameW - m - r, frameY + frameH - m);
        ctx.quadraticCurveTo(frameX + frameW - m, frameY + frameH - m, frameX + frameW - m, frameY + frameH - m - r);
        ctx.lineTo(frameX + frameW - m, frameY + m + trSideGap);
        ctx.stroke();

        if (variant === 'emerald-badge') {
          ctx.fillStyle = theme.accentBarHex;
          ctx.beginPath();
          ctx.arc(frameX + m + 12, frameY + m + 12, 4, 0, Math.PI * 2);
          ctx.arc(frameX + frameW - m - 12, frameY + frameH - m - 12, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Top-Right Unboxed Gordiyeh Emblem
      if (showWatermark && emblemImg) {
        const embH = 62;
        const embW = Math.round(embH * (emblemImg.width / emblemImg.height));
        ctx.save();
        ctx.shadowColor = isStudioLight ? 'rgba(255, 255, 255, 0.85)' : 'rgba(0, 0, 0, 0.6)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 2;
        ctx.drawImage(emblemImg, frameX + frameW - 28 - embW, frameY + 26, embW, embH);
        ctx.restore();
      }

      // Bottom-Left Wordmark + Accent Rule
      if (showWatermark && wmText) {
        const anchorLeft = frameX + 34;
        const anchorY = frameY + frameH - 34;
        let cursorX = anchorLeft;

        if (showDecorations) {
          ctx.fillStyle = theme.accentBarHex;
          roundRectPath(ctx, cursorX, anchorY - 12, 4, 24, 2);
          ctx.fill();
          cursorX += 14;
        }

        ctx.save();
        ctx.fillStyle = wordmarkColor;
        ctx.font = '800 26px Vazirmatn, sans-serif';
        ctx.direction = 'rtl';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = isStudioLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(0, 0, 0, 0.78)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 1;
        ctx.fillText(wmText, cursorX, anchorY + 1);
        ctx.restore();
      }

      ctx.restore();
    };

    if (variant === 'split-banner') {
      const panelW = Math.round(width * 0.42);
      const imgW = width - panelW;
      drawImageFitted(coverImg, 0, 0, imgW, height);

      const bgGrad = ctx.createLinearGradient(imgW, 0, width, height);
      bgGrad.addColorStop(0, '#162B21');
      bgGrad.addColorStop(1, '#0C1712');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(imgW, 0, panelW, height);

      if (effectiveShowTitle && title) {
        ctx.save();
        if (showDecorations) {
          ctx.fillStyle = theme.accentBarHex;
          ctx.fillRect(width - 104, Math.round(height * 0.31), 60, 3);
        }
        ctx.font = '700 36px Vazirmatn, sans-serif';
        ctx.fillStyle = '#F7F3EA';
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        const lines = wrapRtlLines(ctx, title, panelW - 88, 4);
        const startY = Math.round(height * 0.36);
        lines.forEach((line, idx) => {
          ctx.fillText(line, width - 44, startY + idx * 54);
        });
        if (subtitle) {
          ctx.font = '500 20px Vazirmatn, sans-serif';
          ctx.fillStyle = '#C5DBD0';
          ctx.fillText(subtitle.slice(0, 48), width - 44, startY + lines.length * 54 + 20);
        }
        ctx.restore();
      }
    } else if (variant === 'reference-clean') {
      ctx.save();
      ctx.filter = 'blur(30px) brightness(0.45)';
      drawImageFitted(coverImg, -40, -40, width + 80, height + 80, 'cover');
      ctx.restore();

      const overlayGrad = ctx.createLinearGradient(0, 0, width, height);
      overlayGrad.addColorStop(0, 'rgba(15, 30, 23, 0.72)');
      overlayGrad.addColorStop(1, 'rgba(9, 18, 14, 0.88)');
      ctx.fillStyle = overlayGrad;
      ctx.fillRect(0, 0, width, height);

      const cardW = Math.round(width * 0.66);
      const cardH = Math.round(height * (effectiveShowTitle && title ? 0.60 : 0.68));
      const cardX = (width - cardW) / 2;
      const cardY = Math.round((height - cardH) * 0.44);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 34;
      ctx.shadowOffsetY = 14;
      roundRectPath(ctx, cardX, cardY, cardW, cardH, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();

      const pad = 22;
      const scale = Math.min((cardW - pad * 2) / coverImg.width, (cardH - pad * 2) / coverImg.height);
      const drawW = coverImg.width * scale;
      const drawH = coverImg.height * scale;
      ctx.drawImage(
        coverImg,
        cardX + (cardW - drawW) / 2,
        cardY + (cardH - drawH) / 2,
        drawW,
        drawH
      );

      drawSignatureGalleryFrame(0, 0, width, height);

      if (effectiveShowTitle && title) {
        const scrim = ctx.createLinearGradient(0, height - 180, 0, height);
        scrim.addColorStop(0, 'rgba(9, 18, 14, 0)');
        scrim.addColorStop(1, 'rgba(9, 18, 14, 0.90)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, height - 180, width, 180);

        ctx.save();
        ctx.font = '700 32px Vazirmatn, sans-serif';
        ctx.fillStyle = '#F7F3EA';
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = wrapRtlLines(ctx, title, width - 240, 1);
        ctx.fillText(lines[0] || title, width / 2, height - 68);
        ctx.restore();
      }
    } else {
      drawImageFitted(coverImg, 0, 0, width, height);

      if (effectiveShowTitle && title) {
        const botScrim = ctx.createLinearGradient(0, Math.round(height * 0.52), 0, height);
        botScrim.addColorStop(0, 'rgba(9, 18, 14, 0)');
        botScrim.addColorStop(1, 'rgba(9, 18, 14, 0.88)');
        ctx.fillStyle = botScrim;
        ctx.fillRect(0, Math.round(height * 0.52), width, Math.round(height * 0.48));
      }

      drawSignatureGalleryFrame(0, 0, width, height);

      if (effectiveShowTitle && title) {
        ctx.save();
        const titleFontPx = aspectRatio === '1:1' ? 34 : 36;
        ctx.font = `700 ${titleFontPx}px Vazirmatn, sans-serif`;
        const lines = wrapRtlLines(ctx, title, width - 260, 2);
        const lineHeight = Math.round(titleFontPx * 1.55);
        const totalTextH = lines.length * lineHeight + (category ? 34 : 10);
        const baseY = height - totalTextH - 60;

        ctx.fillStyle = theme.accentBarHex;
        ctx.fillRect(width - 122, baseY + 10, 44, 3);

        if (category) {
          ctx.font = '500 20px Vazirmatn, sans-serif';
          ctx.fillStyle = '#D1FAE5';
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillText(category, width - 138, baseY);
        }

        ctx.font = `700 ${titleFontPx}px Vazirmatn, sans-serif`;
        ctx.fillStyle = '#F7F3EA';
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 2;
        const textStartY = baseY + (category ? 34 : 16);
        lines.forEach((line, idx) => {
          ctx.fillText(line, width - 78, textStartY + idx * lineHeight);
        });
        ctx.restore();
      }
    }

    const mime = outputFormat === 'webp' ? 'image/webp' : 'image/png';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mime, 0.94)
    );
    if (!blob) {
      return { ok: false, error: 'خروجی تصویر از بوم مرورگر ساخته نشد.' };
    }
    const dataUrl = canvas.toDataURL(mime, 0.94);
    return { ok: true, blob, dataUrl };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'تصویر خارجی قابل پردازش نبود؛ آدرس عکس را بررسی کنید.',
    };
  }
}

export async function exportCoverWithFrameToPng(options: {
  imageUrl: string;
  category?: string;
  title?: string;
  subtitle?: string;
  watermarkText?: string;
  variant?: CoverFrameVariant;
  themePreset?: CoverThemePreset;
  showWatermark?: boolean;
  showDecorations?: boolean;
  showTitleOverlay?: boolean;
  aspectRatio?: '16:9' | '1:1';
  objectFit?: 'cover' | 'contain';
}): Promise<{ ok: boolean; error?: string }> {
  const rendered = await renderCoverDesignToBlob({
    ...options,
    useReferenceProxy: true,
    outputFormat: 'png',
  });
  if (!rendered.ok || !rendered.dataUrl) {
    return { ok: false, error: rendered.error || 'خطا در خروجی تصویر کاور.' };
  }

  const link = document.createElement('a');
  link.href = rendered.dataUrl;
  link.download = `gordiyeh-cover-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return { ok: true };
}
