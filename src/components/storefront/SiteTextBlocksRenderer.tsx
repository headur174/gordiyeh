import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { SiteConfig, SiteTextBlock, SiteTextSlot, sanitizeSiteConfigUrl } from '../../utils/cmsStore';

interface SiteTextBlocksRendererProps {
  config?: SiteConfig;
  slot: SiteTextSlot;
  onNavigateUrl?: (url: string) => void;
  className?: string;
}

export const SiteTextBlocksRenderer: React.FC<SiteTextBlocksRendererProps> = ({
  config,
  slot,
  onNavigateUrl,
  className = '',
}) => {
  const blocks: SiteTextBlock[] = Array.isArray(config?.sectionTextBlocks)
    ? config.sectionTextBlocks
        .filter((b) => b && b.enabled !== false && b.slot === slot && (b.title?.trim() || b.body?.trim()))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : [];

  if (blocks.length === 0) return null;

  const handleCtaClick = (e: React.MouseEvent, rawUrl: string) => {
    const safeUrl = sanitizeSiteConfigUrl(rawUrl);
    if (!safeUrl) {
      e.preventDefault();
      return;
    }
    if (safeUrl.startsWith('/') && onNavigateUrl) {
      e.preventDefault();
      onNavigateUrl(safeUrl);
    }
  };

  return (
    <div className={`space-y-4 ${className}`} dir="rtl">
      {blocks.map((block) => {
        const safeCtaUrl = block.ctaUrl ? sanitizeSiteConfigUrl(block.ctaUrl) : '';
        const isExternal = safeCtaUrl.startsWith('http://') || safeCtaUrl.startsWith('https://');
        const paragraphs = String(block.body || '')
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean);

        return (
          <section
            key={block.id}
            className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-5 sm:p-6 text-right"
          >
            {block.eyebrow && block.eyebrow.trim() !== '' && (
              <div className="text-[11px] font-semibold tracking-wide text-[var(--accent-text)] mb-1.5">
                {block.eyebrow}
              </div>
            )}
            {block.title && block.title.trim() !== '' && (
              <h3 className="text-base sm:text-lg font-extrabold text-[var(--text-main)] leading-snug">
                {block.title}
              </h3>
            )}
            {paragraphs.length > 0 && (
              <div className="mt-2.5 space-y-2 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                {paragraphs.map((para, idx) => (
                  <p key={idx} className="whitespace-pre-line">
                    {para}
                  </p>
                ))}
              </div>
            )}
            {block.ctaLabel && block.ctaLabel.trim() !== '' && safeCtaUrl && (
              <div className="mt-4">
                <a
                  href={safeCtaUrl}
                  onClick={(e) => handleCtaClick(e, safeCtaUrl)}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-active)] hover:bg-[var(--accent-primary)] hover:text-[#F7F3EA] transition-colors whitespace-nowrap"
                >
                  <span>{block.ctaLabel}</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
