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
  frameStrokeHex: string;
  frameStrokeRgba: string;
  ambientLineRgba: string;
  sealBgRgba: string;
  sealBorderRgba: string;
  sealTextHex: string;
  wordmarkHex: string;
  borderHex: string;
  borderRgba: string;
  bracketHex: string;
  bracketRgba: string;
  badgeBgHex: string;
  badgeBgRgba: string;
  badgeTextHex: string;
  surfaceRgba: string;
  accentBarHex: string;
}

export const COVER_THEME_PRESETS: CoverThemePresetDefinition[] = [
  {
    id: 'emerald-studio',
    name: 'سبز جنگلی و برنجی گُردیه',
    description: 'زوایای معماری گُردیه با خط مویی زمردی، جزئیات برنجی و مُهر طاق ایرانی خوانا روی هر پس‌زمینه',
    swatchPrimary: '#1E4635',
    swatchAccent: '#C9A75A',
    frameStrokeHex: '#1E4635',
    frameStrokeRgba: 'rgba(30, 70, 53, 0.72)',
    ambientLineRgba: 'rgba(30, 70, 53, 0.18)',
    sealBgRgba: 'rgba(247, 243, 234, 0.90)',
    sealBorderRgba: 'rgba(30, 70, 53, 0.28)',
    sealTextHex: '#182B22',
    wordmarkHex: '#182B22',
    borderHex: '#2D6A4F',
    borderRgba: 'rgba(45, 106, 79, 0.45)',
    bracketHex: '#C9A75A',
    bracketRgba: 'rgba(201, 167, 90, 0.80)',
    badgeBgHex: '#1E4635',
    badgeBgRgba: 'rgba(30, 70, 53, 0.92)',
    badgeTextHex: '#F7F3EA',
    surfaceRgba: 'rgba(12, 26, 20, 0.88)',
    accentBarHex: '#C9A75A',
  },
  {
    id: 'botanical-dark',
    name: 'شب جنگل و زمرد',
    description: 'مُهر شیشه‌ای تیره با حاشیه زمرد روشن؛ مناسب عکس‌های تاریک، شبانه و بررسی‌های فنی',
    swatchPrimary: '#0E1D16',
    swatchAccent: '#34D399',
    frameStrokeHex: '#34D399',
    frameStrokeRgba: 'rgba(52, 211, 153, 0.68)',
    ambientLineRgba: 'rgba(52, 211, 153, 0.16)',
    sealBgRgba: 'rgba(13, 28, 21, 0.84)',
    sealBorderRgba: 'rgba(110, 231, 183, 0.36)',
    sealTextHex: '#F2EFE7',
    wordmarkHex: '#F2EFE7',
    borderHex: '#34D399',
    borderRgba: 'rgba(52, 211, 153, 0.42)',
    bracketHex: '#D8B768',
    bracketRgba: 'rgba(216, 183, 104, 0.72)',
    badgeBgHex: '#1F7A54',
    badgeBgRgba: 'rgba(31, 122, 84, 0.92)',
    badgeTextHex: '#F7F3EA',
    surfaceRgba: 'rgba(14, 29, 22, 0.88)',
    accentBarHex: '#34D399',
  },
  {
    id: 'cream-parchment',
    name: 'کاغذ کرم تحریریه',
    description: 'قاب گوشه‌دار کرم روشن (#EFE8D8) با ظرافت مجله‌ای برای تصاویر پرکنتراست و عریض',
    swatchPrimary: '#EFE8D8',
    swatchAccent: '#1E4635',
    frameStrokeHex: '#EFE8D8',
    frameStrokeRgba: 'rgba(239, 232, 216, 0.78)',
    ambientLineRgba: 'rgba(239, 232, 216, 0.22)',
    sealBgRgba: 'rgba(247, 243, 234, 0.94)',
    sealBorderRgba: 'rgba(24, 43, 34, 0.24)',
    sealTextHex: '#182B22',
    wordmarkHex: '#F7F3EA',
    borderHex: '#EFE8D8',
    borderRgba: 'rgba(239, 232, 216, 0.62)',
    bracketHex: '#C9A75A',
    bracketRgba: 'rgba(201, 167, 90, 0.78)',
    badgeBgHex: '#F7F3EA',
    badgeBgRgba: 'rgba(247, 243, 234, 0.94)',
    badgeTextHex: '#182B22',
    surfaceRgba: 'rgba(18, 32, 25, 0.84)',
    accentBarHex: '#EFE8D8',
  },
  {
    id: 'botanical-gold',
    name: 'برنجی و عتیق ویژه',
    description: 'زوایای طلایی برنجی (#D8B768) و مُهر تیره برای محصولات منتخب و مقالات شاخص',
    swatchPrimary: '#182B22',
    swatchAccent: '#D8B768',
    frameStrokeHex: '#D8B768',
    frameStrokeRgba: 'rgba(216, 183, 104, 0.76)',
    ambientLineRgba: 'rgba(216, 183, 104, 0.18)',
    sealBgRgba: 'rgba(18, 36, 27, 0.86)',
    sealBorderRgba: 'rgba(216, 183, 104, 0.45)',
    sealTextHex: '#F7E9C4',
    wordmarkHex: '#F7E9C4',
    borderHex: '#D8B768',
    borderRgba: 'rgba(216, 183, 104, 0.60)',
    bracketHex: '#F5DFA0',
    bracketRgba: 'rgba(245, 223, 160, 0.82)',
    badgeBgHex: '#182B22',
    badgeBgRgba: 'rgba(24, 43, 34, 0.92)',
    badgeTextHex: '#F5DFA0',
    surfaceRgba: 'rgba(15, 29, 22, 0.88)',
    accentBarHex: '#D8B768',
  },
];

export function resolveCoverThemePreset(preset?: CoverThemePreset): CoverThemePresetDefinition {
  return COVER_THEME_PRESETS.find((p) => p.id === preset) || COVER_THEME_PRESETS[0];
}

export const COVER_FRAME_STYLES: CoverStyleDefinition[] = [
  {
    id: 'editorial',
    name: 'قاب گالری طاق گُردیه',
    badge: 'اصلی',
    description: 'زوایای معماری گُردیه با خط برنجی ظریف و مُهر طاق ایرانی بالا؛ تمیز روی هر تصویر',
  },
  {
    id: 'minimal',
    name: 'مُهر مینیمال محصول',
    badge: 'محصولات',
    description: 'گوشه‌های باز ظریف و مُهر کوچک گُردیه بدون مزاحمت برای پس‌زمینه سفید و عکس کالا',
  },
  {
    id: 'spotlight',
    name: 'تیتر تحریریه پایین',
    badge: 'مقاله',
    description: 'قاب گالری گُردیه + تایپوگرافی استاندارد وزیرمتن با گرادیان نرم پایین عکس',
  },
  {
    id: 'emerald-badge',
    name: 'قاب دوبل معماری',
    badge: 'شاخص',
    description: 'خطوط دوبل زمردی و برنجی در چهار گوشه تصویر با مُهر هویت گُردیه',
  },
  {
    id: 'split-banner',
    name: 'دوستونی تحریریه',
    badge: 'مجله',
    description: 'ستون متن تحریریه در سمت راست و تصویر با قاب اختصاصی گُردیه در سمت چپ',
  },
  {
    id: 'reference-clean',
    name: 'ویترین مرجع تمیز',
    badge: 'سایت مرجع',
    description: 'کادر محصول وسط‌چین روی پس‌زمینه محو طبیعی همراه با قاب گالری گُردیه',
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

  const fitClass = objectFit === 'contain' ? 'object-contain p-3 sm:p-5' : 'object-cover';
  const sizeClass = aspectClassName ? 'w-full h-full' : 'w-full h-auto';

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
   * Original Gordiyeh Architectural Gallery Frame:
   * - Open mitered L-corner finials with subtle antique-brass secondary accent
   * - Feather-light ambient inner line (1px low opacity) so subjects breathe naturally
   * - Single unified miniature Iranian Arch Seal (Emblem + crisp Vazirmatn wordmark)
   *   on an adaptive frosted plate with crisp contrast on white cutouts AND dark photos.
   */
  const renderArchitecturalGalleryOverlay = (extraInset = false) => {
    if (!showDecorations && !showWatermark) return null;

    const insetCls = compact
      ? 'inset-[7px] sm:inset-[9px]'
      : extraInset
      ? 'inset-[12px] sm:inset-[18px]'
      : 'inset-[10px] sm:inset-[14px]';

    const armLen = compact ? '16px' : '24px';
    const cornerRadius = compact ? '8px' : '11px';
    const isDouble = variant === 'emerald-badge' && !compact;

    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute ${insetCls} z-10 select-none font-['Vazirmatn',sans-serif]`}
      >
        {/* Subtle ambient 1px boundary on non-minimal variants */}
        {showDecorations && variant !== 'minimal' && (
          <div
            className="absolute inset-[2px]"
            style={{
              borderRadius: cornerRadius,
              border: `1px solid ${theme.ambientLineRgba}`,
            }}
          />
        )}

        {/* Four open architectural gallery corner brackets */}
        {showDecorations && (
          <>
            {/* Top-Right Corner */}
            <span
              className="absolute top-0 right-0"
              style={{
                width: armLen,
                height: armLen,
                borderTop: `1.75px solid ${theme.frameStrokeRgba}`,
                borderRight: `1.75px solid ${theme.frameStrokeRgba}`,
                borderTopRightRadius: cornerRadius,
              }}
            />
            {/* Top-Left Corner */}
            <span
              className="absolute top-0 left-0"
              style={{
                width: armLen,
                height: armLen,
                borderTop: `1.75px solid ${theme.frameStrokeRgba}`,
                borderLeft: `1.75px solid ${theme.frameStrokeRgba}`,
                borderTopLeftRadius: cornerRadius,
              }}
            />
            {/* Bottom-Right Corner */}
            <span
              className="absolute bottom-0 right-0"
              style={{
                width: armLen,
                height: armLen,
                borderBottom: `1.75px solid ${theme.frameStrokeRgba}`,
                borderRight: `1.75px solid ${theme.frameStrokeRgba}`,
                borderBottomRightRadius: cornerRadius,
              }}
            />
            {/* Bottom-Left Corner */}
            <span
              className="absolute bottom-0 left-0"
              style={{
                width: armLen,
                height: armLen,
                borderBottom: `1.75px solid ${theme.frameStrokeRgba}`,
                borderLeft: `1.75px solid ${theme.frameStrokeRgba}`,
                borderBottomLeftRadius: cornerRadius,
              }}
            />

            {/* Brass/gold delicate miter diamond accents on diagonal corners */}
            {!compact && (
              <>
                <span
                  className="absolute -top-[3px] -left-[3px] w-[5px] h-[5px] rotate-45"
                  style={{ backgroundColor: theme.bracketHex }}
                />
                <span
                  className="absolute -bottom-[3px] -right-[3px] w-[5px] h-[5px] rotate-45"
                  style={{ backgroundColor: theme.bracketHex }}
                />
              </>
            )}

            {/* Double architectural inlay corners for emerald-badge */}
            {isDouble && (
              <>
                <span
                  className="absolute top-[5px] right-[5px] w-3.5 h-3.5 rounded-tr-[7px]"
                  style={{
                    borderTop: `1px solid ${theme.bracketRgba}`,
                    borderRight: `1px solid ${theme.bracketRgba}`,
                  }}
                />
                <span
                  className="absolute bottom-[5px] left-[5px] w-3.5 h-3.5 rounded-bl-[7px]"
                  style={{
                    borderBottom: `1px solid ${theme.bracketRgba}`,
                    borderLeft: `1px solid ${theme.bracketRgba}`,
                  }}
                />
              </>
            )}
          </>
        )}

        {/* Original Gordiyeh Arch Medallion Seal (Top-Right inside corner) */}
        {showWatermark && (
          <div
            dir="rtl"
            className={`absolute ${
              compact ? 'top-1.5 right-1.5 px-2 py-0.5 gap-1.5' : 'top-2.5 right-2.5 px-2.5 py-1 gap-2'
            } rounded-xl backdrop-blur-md flex items-center shadow-xs`}
            style={{
              backgroundColor: theme.sealBgRgba,
              border: `1px solid ${theme.sealBorderRgba}`,
            }}
          >
            {/* Miniature Iranian Arch Emblem Cradle */}
            <span
              className={`${
                compact ? 'w-4 h-[18px]' : 'w-5 h-[22px]'
              } rounded-t-full rounded-b-[3px] flex items-end justify-center overflow-hidden shrink-0`}
              style={{
                background: 'linear-gradient(180deg, rgba(45,106,79,0.16) 0%, rgba(30,70,53,0.08) 100%)',
                border: `1px solid ${theme.sealBorderRgba}`,
              }}
            >
              <img
                src="/assets/gordiyeh-logo-emblem.webp?v=7"
                alt="گُردیه"
                className="w-[88%] h-[88%] object-contain"
              />
            </span>

            {/* Crisp Brand Wordmark */}
            {watermarkText && (
              <span
                className={`${
                  compact ? 'text-[10.5px] font-bold' : 'text-xs font-bold'
                } leading-none tracking-tight whitespace-nowrap`}
                style={{ color: theme.sealTextHex }}
              >
                {watermarkText}
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  // Split-banner editorial layout
  if (variant === 'split-banner') {
    return (
      <div
        dir="rtl"
        className={`relative overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[#122019] grid grid-cols-12 font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`}
      >
        <div className="col-span-5 relative flex flex-col justify-between p-4 sm:p-7 bg-gradient-to-b from-[#162B21] via-[#111E18] to-[#0B1510] text-[#F7F3EA]">
          <div className="relative z-10 flex items-center justify-between gap-2">
            {showWatermark && (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold tracking-tight text-[#F7F3EA]">
                <img
                  src="/assets/gordiyeh-logo-emblem.webp?v=7"
                  alt="گُردیه"
                  className="w-5 h-5 object-contain"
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
                className="w-10 h-[2.5px] rounded-full"
                style={{ backgroundColor: theme.bracketHex }}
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

          <div className="relative z-10 flex items-center justify-between text-[10px] text-[#A7D7C0]/80">
            <span>GORDIYEH.IR</span>
            <span className="w-1.5 h-1.5 rotate-45 inline-block" style={{ backgroundColor: theme.bracketHex }} />
          </div>
        </div>

        <div className="col-span-7 relative overflow-hidden bg-[#182B22]">
          <img
            src={imageUrl}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={onImageError}
            className={`${sizeClass} ${fitClass} ${imageClassName}`}
          />
          {renderArchitecturalGalleryOverlay(true)}
        </div>
        {children}
      </div>
    );
  }

  // Reference-clean smart blurred showcase frame for product reference-site cutouts
  if (variant === 'reference-clean') {
    return (
      <div
        dir="rtl"
        className={`relative overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[#111E18] font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`}
      >
        <img
          src={imageUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-40"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0F1E17]/80 via-[#152B21]/65 to-[#09120E]/88"
        />

        <div className="absolute inset-x-7 sm:inset-x-12 top-8 bottom-9 sm:top-10 sm:bottom-11 flex items-center justify-center">
          <div className="relative h-full w-full max-w-[80%] rounded-xl overflow-hidden bg-white/95 shadow-2xl flex items-center justify-center p-2.5">
            <img
              src={imageUrl}
              alt={alt}
              referrerPolicy="no-referrer"
              onError={onImageError}
              className={`max-w-full max-h-full object-contain rounded-lg ${imageClassName}`}
            />
          </div>
        </div>

        {renderArchitecturalGalleryOverlay(false)}

        {effectiveShowTitle && title && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-6 sm:px-9 pb-5 sm:pb-7 pt-10 bg-gradient-to-t from-[#09120E]/92 via-[#09120E]/50 to-transparent">
            <div className="flex items-stretch gap-3 max-w-2xl">
              <span
                className="w-1 rounded-full shrink-0"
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

  // Standard full-bleed variants: editorial | minimal | spotlight | emerald-badge
  return (
    <div
      dir="rtl"
      className={`relative overflow-hidden rounded-2xl bg-[var(--bg-card)] font-['Vazirmatn',sans-serif] ${aspectClassName} ${className}`}
    >
      <img
        src={imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={onImageError}
        className={`${sizeClass} ${fitClass} ${imageClassName}`}
      />

      {effectiveShowTitle && title && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#09120E]/88 via-[#09120E]/42 to-transparent"
        />
      )}

      {/* Original Gordiyeh Architectural Gallery Frame & Arch Seal */}
      {renderArchitecturalGalleryOverlay(false)}

      {/* Clean Editorial Title Typography Overlay (when explicitly enabled or spotlight mode) */}
      {effectiveShowTitle && title && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-6 sm:px-9 pb-5 sm:pb-7 pt-10">
          <div className="flex items-stretch gap-3 max-w-3xl">
            <span
              className="w-1 rounded-full shrink-0"
              style={{ backgroundColor: theme.accentBarHex }}
            />
            <div className="space-y-1 min-w-0">
              {category && (
                <span className="inline-block text-[11px] sm:text-xs font-medium text-[#D1FAE5]">
                  {category}
                </span>
              )}
              <p className="text-sm sm:text-lg font-bold text-[#F7F3EA] line-clamp-2 leading-[1.65] drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]">
                {title}
              </p>
              {subtitle && (
                <p className="text-xs text-[#DCE6E0] line-clamp-1 leading-[1.7]">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {children}
    </div>
  );
};

/**
 * Ensures Vazirmatn font weights are loaded before rendering Canvas typography.
 */
async function ensureCanvasVazirmatnLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('500 24px Vazirmatn'),
      document.fonts.load('700 36px Vazirmatn'),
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
        ctx.fillStyle = '#F7F3EA';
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

    const drawArchitecturalGalleryOverlay = (frameX: number, frameY: number, frameW: number, frameH: number) => {
      const inset = 28;
      const rx = frameX + inset;
      const ry = frameY + inset;
      const rw = frameW - inset * 2;
      const rh = frameH - inset * 2;
      const arm = 54;
      const rad = 18;

      if (showDecorations) {
        ctx.save();
        if (variant !== 'minimal') {
          roundRectPath(ctx, rx + 3, ry + 3, rw - 6, rh - 6, rad);
          ctx.strokeStyle = theme.ambientLineRgba;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.strokeStyle = theme.frameStrokeRgba;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';

        // Top-Left corner bracket
        ctx.beginPath();
        ctx.moveTo(rx, ry + arm);
        ctx.lineTo(rx, ry + rad);
        ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
        ctx.lineTo(rx + arm, ry);
        ctx.stroke();

        // Top-Right corner bracket
        ctx.beginPath();
        ctx.moveTo(rx + rw - arm, ry);
        ctx.lineTo(rx + rw - rad, ry);
        ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
        ctx.lineTo(rx + rw, ry + arm);
        ctx.stroke();

        // Bottom-Right corner bracket
        ctx.beginPath();
        ctx.moveTo(rx + rw, ry + rh - arm);
        ctx.lineTo(rx + rw, ry + rh - rad);
        ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
        ctx.lineTo(rx + rw - arm, ry + rh);
        ctx.stroke();

        // Bottom-Left corner bracket
        ctx.beginPath();
        ctx.moveTo(rx + arm, ry + rh);
        ctx.lineTo(rx + rad, ry + rh);
        ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
        ctx.lineTo(rx, ry + rh - arm);
        ctx.stroke();

        // Brass geometric diamond finials at top-left and bottom-right diagonals
        const drawDiamond = (cx: number, cy: number, r: number) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = theme.bracketHex;
          ctx.fillRect(-r, -r, r * 2, r * 2);
          ctx.restore();
        };
        drawDiamond(rx, ry, 5);
        drawDiamond(rx + rw, ry + rh, 5);

        if (variant === 'emerald-badge') {
          ctx.strokeStyle = theme.bracketRgba;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(rx + rw - 34, ry + 10);
          ctx.lineTo(rx + rw - 10, ry + 10);
          ctx.lineTo(rx + rw - 10, ry + 34);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(rx + 10, ry + rh - 34);
          ctx.lineTo(rx + 10, ry + rh - 10);
          ctx.lineTo(rx + 34, ry + rh - 10);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Unified Miniature Iranian Arch Seal at Top-Right inside corner
      if (showWatermark) {
        const wmText = watermarkText.trim() || 'گُردیه';
        ctx.save();
        ctx.font = '700 22px Vazirmatn, sans-serif';
        const textWidth = wmText ? ctx.measureText(wmText).width : 0;
        const archW = 34;
        const archH = 38;
        const padX = 16;
        const gap = wmText ? 12 : 0;
        const badgeW = padX * 2 + archW + gap + textWidth;
        const badgeH = 54;
        const bx = rx + rw - badgeW - 18;
        const by = ry + 18;

        ctx.shadowColor = 'rgba(0, 0, 0, 0.16)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;
        roundRectPath(ctx, bx, by, badgeW, badgeH, 16);
        ctx.fillStyle = theme.sealBgRgba;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = theme.sealBorderRgba;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Arch cradle on right side of badge (RTL)
        const ax = bx + badgeW - padX - archW;
        const ay = by + (badgeH - archH) / 2;
        ctx.beginPath();
        ctx.moveTo(ax, ay + archH - 4);
        ctx.lineTo(ax, ay + archW / 2);
        ctx.arc(ax + archW / 2, ay + archW / 2, archW / 2, Math.PI, 0, false);
        ctx.lineTo(ax + archW, ay + archH - 4);
        ctx.closePath();
        ctx.fillStyle = 'rgba(45, 106, 79, 0.14)';
        ctx.fill();
        ctx.strokeStyle = theme.sealBorderRgba;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (emblemImg) {
          ctx.drawImage(emblemImg, ax + 3, ay + 5, archW - 6, archH - 8);
        }

        if (wmText) {
          ctx.fillStyle = theme.sealTextHex;
          ctx.direction = 'rtl';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(wmText, bx + padX, by + badgeH / 2 + 1);
        }
        ctx.restore();
      }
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

      drawArchitecturalGalleryOverlay(0, 0, imgW, height);

      if (effectiveShowTitle && title) {
        ctx.save();
        if (showDecorations) {
          ctx.fillStyle = theme.bracketHex;
          ctx.fillRect(width - 120, Math.round(height * 0.31), 76, 4);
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

      drawArchitecturalGalleryOverlay(0, 0, width, height);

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
      // Full-bleed cover / product render
      drawImageFitted(coverImg, 0, 0, width, height);

      if (effectiveShowTitle && title) {
        const botScrim = ctx.createLinearGradient(0, Math.round(height * 0.52), 0, height);
        botScrim.addColorStop(0, 'rgba(9, 18, 14, 0)');
        botScrim.addColorStop(1, 'rgba(9, 18, 14, 0.88)');
        ctx.fillStyle = botScrim;
        ctx.fillRect(0, Math.round(height * 0.52), width, Math.round(height * 0.48));
      }

      drawArchitecturalGalleryOverlay(0, 0, width, height);

      if (effectiveShowTitle && title) {
        ctx.save();
        const titleFontPx = aspectRatio === '1:1' ? 34 : 36;
        ctx.font = `700 ${titleFontPx}px Vazirmatn, sans-serif`;
        const lines = wrapRtlLines(ctx, title, width - 220, 2);
        const lineHeight = Math.round(titleFontPx * 1.55);
        const totalTextH = lines.length * lineHeight + (category ? 32 : 0);
        const baseY = height - totalTextH - 56;

        ctx.fillStyle = theme.accentBarHex;
        ctx.fillRect(width - 66, baseY + 4, 4, totalTextH);

        if (category) {
          ctx.font = '500 20px Vazirmatn, sans-serif';
          ctx.fillStyle = '#D1FAE5';
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillText(category, width - 86, baseY);
        }

        ctx.font = `700 ${titleFontPx}px Vazirmatn, sans-serif`;
        ctx.fillStyle = '#F7F3EA';
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 2;
        const textStartY = baseY + (category ? 32 : 0);
        lines.forEach((line, idx) => {
          ctx.fillText(line, width - 86, textStartY + idx * lineHeight);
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
