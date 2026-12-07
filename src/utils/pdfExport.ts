import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type { CanonicalProduct } from '../types';
import type { ContentBlock } from '../types/cms';

async function imageToSafeDataUrl(url?: string): Promise<string | null> {
  if (!url || typeof window === 'undefined') return null;
  if (url.startsWith('data:')) return url;
  try {
    const isSameOrigin =
      url.startsWith('/') ||
      url.startsWith(window.location.origin) ||
      url.startsWith('blob:');
    const resp = await fetch(url, {
      mode: isSameOrigin ? 'same-origin' : 'cors',
      credentials: 'omit',
    });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: Partial<CSSStyleDeclaration>,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, styles);
  if (typeof text === 'string') {
    node.textContent = text;
  }
  return node;
}

function hasVisibleNonWhitePixels(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const data = ctx.getImageData(0, 0, width, height).data;
  // Sample stride across sheet to ensure rendered PNG is not completely blank white
  const step = Math.max(1, Math.floor((width * height) / 12000));
  for (let i = 0; i < width * height; i += step) {
    const idx = i * 4;
    if (data[idx + 3] > 20 && (data[idx] < 245 || data[idx + 1] < 245 || data[idx + 2] < 245)) {
      return true;
    }
  }
  return false;
}

function findCleanPageBreakY(
  ctx: CanvasRenderingContext2D,
  width: number,
  targetY: number,
  minY: number,
  maxY: number
): number {
  const searchRadius = 48;
  const start = Math.max(minY, targetY - searchRadius);
  const end = Math.min(maxY, targetY + 12);
  if (end <= start) return targetY;

  const sampleStep = Math.max(2, Math.floor(width / 180));
  for (let y = targetY; y >= start; y--) {
    const row = ctx.getImageData(0, y, width, 1).data;
    let isBlankRow = true;
    for (let x = 20; x < width - 20; x += sampleStep) {
      const i = x * 4;
      if (row[i] < 247 || row[i + 1] < 247 || row[i + 2] < 247) {
        isBlankRow = false;
        break;
      }
    }
    if (isBlankRow) return y;
  }
  return targetY;
}

async function renderSheetToMultiPagePdf(
  sheet: HTMLElement,
  fileName: string
): Promise<boolean> {
  // Mount sheet statically inside a zero-height clipped host at (0,0).
  // NEVER put position:fixed; left:-14000px directly on `sheet`, because html-to-image
  // copies `sheet.style` onto the root inside SVG <foreignObject> and clips it off-canvas!
  const host = document.createElement('div');
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '794px',
    height: '0px',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: '-1',
  });

  Object.assign(sheet.style, {
    position: 'static',
    left: 'auto',
    top: 'auto',
    margin: '0',
    transform: 'none',
    width: '794px',
    backgroundColor: '#FFFFFF',
  });

  host.appendChild(sheet);
  document.body.appendChild(host);

  try {
    if ('fonts' in document) {
      await Promise.allSettled([
        document.fonts.load('400 14px Vazirmatn'),
        document.fonts.load('700 18px Vazirmatn'),
        document.fonts.load('800 22px Vazirmatn'),
        document.fonts.ready,
      ]);
    }

    const imgs = Array.from(sheet.querySelectorAll('img'));
    await Promise.all(
      imgs.map(async (img) => {
        if (!img.complete) {
          await new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
          });
        }
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
      })
    );

    // Allow two animation frames so layout/fonts settle completely
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

    const sheetWidth = 794;
    const sheetHeight = Math.max(420, Math.ceil(sheet.scrollHeight));

    const pngDataUrl = await toPng(sheet, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      width: sheetWidth,
      height: sheetHeight,
      style: {
        position: 'static',
        left: '0',
        top: '0',
        margin: '0',
        transform: 'none',
      },
      cacheBust: true,
    });

    const pageImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('PNG render failed'));
      img.src = pngDataUrl;
    });

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = pageImg.width;
    fullCanvas.height = pageImg.height;
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) return false;

    fullCtx.fillStyle = '#ffffff';
    fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
    fullCtx.drawImage(pageImg, 0, 0);

    if (!hasVisibleNonWhitePixels(fullCtx, fullCanvas.width, fullCanvas.height)) {
      throw new Error('Rendered PDF canvas was empty');
    }

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageW = 210;
    const pageH = 297;
    const margin = 10;
    const contentW = pageW - margin * 2; // 190mm
    const contentH = pageH - margin * 2; // 277mm

    const pxPerMm = fullCanvas.width / contentW;
    const pageSlicePx = Math.max(240, Math.floor(contentH * pxPerMm));

    let offsetY = 0;
    let pageIdx = 0;

    while (offsetY < fullCanvas.height - 4) {
      const idealEndY = Math.min(fullCanvas.height, offsetY + pageSlicePx);
      const breakY =
        idealEndY < fullCanvas.height
          ? findCleanPageBreakY(
              fullCtx,
              fullCanvas.width,
              idealEndY,
              offsetY + Math.floor(pageSlicePx * 0.65),
              fullCanvas.height
            )
          : fullCanvas.height;

      const sliceH = Math.max(1, breakY - offsetY);
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = fullCanvas.width;
      sliceCanvas.height = sliceH;
      const ctx = sliceCanvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        fullCanvas,
        0,
        offsetY,
        fullCanvas.width,
        sliceH,
        0,
        0,
        fullCanvas.width,
        sliceH
      );

      if (pageIdx > 0) pdf.addPage();
      const sliceMmH = sliceH / pxPerMm;
      pdf.addImage(
        sliceCanvas.toDataURL('image/png'),
        'PNG',
        margin,
        margin,
        contentW,
        sliceMmH,
        undefined,
        'FAST'
      );

      offsetY = breakY;
      pageIdx += 1;
    }

    const safeFile = fileName.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || 'gordiyeh-export';
    pdf.save(`${safeFile}.pdf`);
    return true;
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

function buildBrandHeader(
  logoDataUrl: string | null,
  kicker: string,
  dateLabel: string
): HTMLElement {
  const banner = el('div', {
    background: 'linear-gradient(135deg, #122B20 0%, #1E4635 100%)',
    color: '#F7F3EA',
    borderRadius: '14px',
    padding: '16px 20px',
    marginBottom: '22px',
    borderBottom: '3px solid #C9A75A',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '16px',
  });

  const right = el('div', {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  });

  if (logoDataUrl) {
    const logo = document.createElement('img');
    logo.src = logoDataUrl;
    Object.assign(logo.style, {
      height: '42px',
      width: 'auto',
      objectFit: 'contain',
    });
    right.appendChild(logo);
  }

  const brandTexts = el('div', { display: 'flex', flexDirection: 'column', gap: '3px' });
  brandTexts.appendChild(
    el('span', { fontSize: '16.5px', fontWeight: '800', color: '#F7F3EA' }, 'فروشگاه و مجله تخصصی گُردیه')
  );
  brandTexts.appendChild(el('span', { fontSize: '11px', color: '#D1E7DC' }, kicker));
  right.appendChild(brandTexts);

  const left = el(
    'div',
    {
      fontSize: '11px',
      color: '#F3E3B6',
      textAlign: 'left',
      fontWeight: '600',
      padding: '6px 12px',
      borderRadius: '8px',
      border: '1px solid rgba(201, 167, 90, 0.4)',
      backgroundColor: 'rgba(11, 26, 19, 0.35)',
    },
    dateLabel
  );

  banner.appendChild(right);
  banner.appendChild(left);
  return banner;
}

function buildGordiyehFramedPhoto(
  imageDataUrl: string,
  logoDataUrl: string | null,
  styles: { width: string; height?: string; maxHeight?: string; borderRadius?: string }
): HTMLElement {
  const wrap = el('div', {
    position: 'relative',
    width: styles.width,
    height: styles.height || 'auto',
    borderRadius: styles.borderRadius || '14px',
    overflow: 'hidden',
    backgroundColor: '#122019',
    border: '1px solid #C8D6CE',
    flexShrink: '0',
  });

  const img = document.createElement('img');
  img.src = imageDataUrl;
  Object.assign(img.style, {
    width: '100%',
    height: styles.height ? '100%' : 'auto',
    maxHeight: styles.maxHeight || 'none',
    objectFit: 'cover',
    display: 'block',
  });
  wrap.appendChild(img);

  // Open signature L-frame hairline inside PDF cover image
  const frame = el('div', {
    position: 'absolute',
    top: '9px',
    left: '9px',
    right: '9px',
    bottom: '9px',
    borderRadius: '9px',
    border: '1px solid rgba(216, 183, 104, 0.65)',
    pointerEvents: 'none',
  });
  wrap.appendChild(frame);

  // Top-right emblem
  if (logoDataUrl) {
    const embWrap = el('div', {
      position: 'absolute',
      top: '10px',
      right: '11px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    });
    const emb = document.createElement('img');
    emb.src = logoDataUrl;
    Object.assign(emb.style, {
      height: '24px',
      width: 'auto',
      objectFit: 'contain',
    });
    embWrap.appendChild(emb);
    wrap.appendChild(embWrap);
  }

  // Bottom-left wordmark + brass rule
  const wmWrap = el('div', {
    position: 'absolute',
    bottom: '10px',
    left: '12px',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    backgroundColor: 'rgba(11, 26, 19, 0.55)',
    padding: '2px 8px',
    borderRadius: '6px',
  });
  wmWrap.appendChild(
    el('span', { fontSize: '11px', fontWeight: '800', color: '#F7F3EA' }, 'گُردیه')
  );
  wmWrap.appendChild(
    el('span', { width: '2px', height: '12px', backgroundColor: '#D8B768', borderRadius: '2px' })
  );
  wrap.appendChild(wmWrap);

  return wrap;
}

export interface ArticlePdfPayload {
  title: string;
  slug: string;
  excerpt?: string;
  content?: string;
  author?: string;
  category?: string;
  publishedAt?: string;
  readingTimeMinutes?: number;
  coverImage?: string;
  blocks?: ContentBlock[];
  products?: Record<string, CanonicalProduct>;
}

export async function exportArticleToPdf(article: ArticlePdfPayload): Promise<boolean> {
  const inlineImageUrls = new Set<string>();
  const productMap = article.products || {};

  if (Array.isArray(article.blocks)) {
    for (const blk of article.blocks) {
      if (blk.type === 'image' && blk.url) {
        inlineImageUrls.add(blk.url);
      } else if (blk.type === 'product_card' && blk.productId && productMap[blk.productId]?.image) {
        inlineImageUrls.add(productMap[blk.productId].image);
      }
    }
  }

  const [logoDataUrl, coverDataUrl, ...resolvedInlineEntries] = await Promise.all([
    imageToSafeDataUrl('/assets/gordiyeh-logo-emblem.webp?v=7'),
    imageToSafeDataUrl(article.coverImage),
    ...Array.from(inlineImageUrls).map(async (url) => [url, await imageToSafeDataUrl(url)] as const),
  ]);

  const inlineImageDataMap = new Map<string, string | null>(resolvedInlineEntries);

  const sheet = el('div', {
    width: '794px',
    padding: '32px 38px',
    backgroundColor: '#FFFFFF',
    color: '#111827',
    fontFamily: 'Vazirmatn, Tahoma, sans-serif',
    direction: 'rtl',
    textAlign: 'right',
    boxSizing: 'border-box',
    lineHeight: '1.85',
    borderTop: '5px solid #1E4635',
  });

  sheet.appendChild(
    buildBrandHeader(
      logoDataUrl,
      `${article.category || 'مجله تخصصی گُردیه'} • ${article.author || 'تحریریه گُردیه'}`,
      `انتشار: ${article.publishedAt || new Date().toLocaleDateString('fa-IR')}`
    )
  );

  sheet.appendChild(
    el(
      'h1',
      {
        fontSize: '22px',
        fontWeight: '800',
        color: '#0F291E',
        lineHeight: '1.5',
        margin: '0 0 12px 0',
      },
      article.title
    )
  );

  // Clean Metadata Strip
  const metaStrip = el('div', {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '10px',
    marginBottom: '16px',
  });
  [
    { label: 'دسته‌بندی', value: article.category || 'راهنمای خرید' },
    { label: 'نویسنده', value: article.author || 'تحریریه گُردیه' },
    {
      label: 'زمان مطالعه',
      value: article.readingTimeMinutes ? `${article.readingTimeMinutes.toLocaleString('fa-IR')} دقیقه` : '۵ دقیقه',
    },
  ].forEach((m) => {
    const cell = el('div', {
      backgroundColor: '#F6F8F7',
      border: '1px solid #DCE5DF',
      borderRadius: '10px',
      padding: '8px 12px',
    });
    cell.appendChild(el('div', { fontSize: '10px', color: '#6B7280', fontWeight: '600' }, m.label));
    cell.appendChild(el('div', { fontSize: '12px', color: '#1E4635', fontWeight: '800' }, m.value));
    metaStrip.appendChild(cell);
  });
  sheet.appendChild(metaStrip);

  if (article.excerpt) {
    sheet.appendChild(
      el(
        'p',
        {
          fontSize: '13.5px',
          color: '#1F2937',
          backgroundColor: '#FBF9F4',
          border: '1px solid #E8DFC8',
          borderRight: '4px solid #C9A75A',
          padding: '12px 16px',
          borderRadius: '10px',
          margin: '0 0 18px 0',
        },
        article.excerpt
      )
    );
  }

  if (coverDataUrl) {
    const framedCover = buildGordiyehFramedPhoto(coverDataUrl, logoDataUrl, {
      width: '100%',
      maxHeight: '340px',
      borderRadius: '14px',
    });
    framedCover.style.marginBottom = '22px';
    sheet.appendChild(framedCover);
  }

  if (Array.isArray(article.blocks) && article.blocks.length > 0) {
    for (const block of article.blocks) {
      if (block.type === 'heading') {
        const headingWrap = el('div', {
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          margin: '20px 0 8px 0',
          paddingBottom: '5px',
          borderBottom: block.level === 2 ? '1.5px solid #DCE5DF' : 'none',
        });
        headingWrap.appendChild(
          el('span', {
            width: '4px',
            height: block.level === 2 ? '18px' : '14px',
            backgroundColor: '#C9A75A',
            borderRadius: '2px',
            flexShrink: '0',
          })
        );
        headingWrap.appendChild(
          el(
            'h2',
            {
              fontSize: block.level === 2 ? '17px' : '15px',
              fontWeight: '800',
              color: '#1E4635',
              margin: '0',
            },
            block.text
          )
        );
        sheet.appendChild(headingWrap);
      } else if (block.type === 'paragraph') {
        const plain = String(block.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (plain) {
          sheet.appendChild(
            el(
              'p',
              {
                fontSize: '13.5px',
                color: '#1F2937',
                margin: '0 0 11px 0',
              },
              plain
            )
          );
        }
      } else if (block.type === 'list' && Array.isArray(block.items)) {
        const listNode = el(block.ordered ? 'ol' : 'ul', {
          margin: '8px 0 16px 0',
          paddingRight: '20px',
          fontSize: '13px',
          color: '#1F2937',
          backgroundColor: '#F9FBFA',
          border: '1px solid #E5ECE8',
          borderRadius: '10px',
          padding: '10px 26px 10px 14px',
        });
        for (const item of block.items) {
          listNode.appendChild(el('li', { marginBottom: '5px' }, item));
        }
        sheet.appendChild(listNode);
      } else if (block.type === 'image' && block.url) {
        const imgData = inlineImageDataMap.get(block.url);
        if (imgData) {
          const fig = el('div', {
            margin: '16px 0 20px 0',
            borderRadius: '12px',
            overflow: 'hidden',
            border: '1px solid #D9E2DC',
            backgroundColor: '#F9FAF9',
          });
          fig.appendChild(
            buildGordiyehFramedPhoto(imgData, logoDataUrl, {
              width: '100%',
              maxHeight: '320px',
              borderRadius: '0px',
            })
          );
          if (block.caption) {
            fig.appendChild(
              el(
                'div',
                {
                  fontSize: '11.5px',
                  color: '#4B5563',
                  textAlign: 'center',
                  padding: '8px 12px',
                },
                block.caption
              )
            );
          }
          sheet.appendChild(fig);
        }
      } else if (block.type === 'product_card' && block.productId) {
        const prod = productMap[block.productId];
        if (prod) {
          const pImgData = inlineImageDataMap.get(prod.image) || null;
          const card = el('div', {
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            padding: '12px 14px',
            borderRadius: '12px',
            border: '1px solid #C8D9CE',
            borderRight: '4px solid #1E4635',
            backgroundColor: '#F6F9F7',
            margin: '14px 0',
          });
          if (pImgData) {
            const pImg = document.createElement('img');
            pImg.src = pImgData;
            Object.assign(pImg.style, {
              width: '92px',
              height: '69px',
              objectFit: 'cover',
              borderRadius: '8px',
              flexShrink: '0',
            });
            card.appendChild(pImg);
          }
          const pInfo = el('div', { flex: '1', minWidth: '0' });
          pInfo.appendChild(
            el('div', { fontSize: '11px', fontWeight: '700', color: '#1E4635' }, `محصول مرتبط • ${prod.brandFa || prod.brand || 'گُردیه'}`)
          );
          pInfo.appendChild(
            el('div', { fontSize: '13.5px', fontWeight: '800', color: '#111827', margin: '2px 0' }, prod.title)
          );
          pInfo.appendChild(
            el('div', { fontSize: '12.5px', fontWeight: '700', color: '#1E4635' }, `${(prod.retailPrice || 0).toLocaleString('fa-IR')} تومان`)
          );
          card.appendChild(pInfo);
          sheet.appendChild(card);
        }
      } else if (block.type === 'callout') {
        const box = el('div', {
          backgroundColor: '#FBF9F4',
          border: '1px solid #E5DCC4',
          borderRight: '4px solid #1E4635',
          borderRadius: '10px',
          padding: '12px 14px',
          margin: '14px 0',
          fontSize: '13px',
        });
        if (block.title) {
          box.appendChild(el('div', { fontWeight: '800', color: '#1E4635', marginBottom: '4px' }, block.title));
        }
        box.appendChild(el('div', { color: '#1F2937' }, block.text));
        sheet.appendChild(box);
      }
    }
  } else if (article.content) {
    const paragraphs = article.content.split(/\n+/).filter(Boolean);
    for (const p of paragraphs) {
      sheet.appendChild(
        el('p', { fontSize: '13.5px', color: '#1F2937', margin: '0 0 10px 0' }, p)
      );
    }
  }

  const footer = el('div', {
    marginTop: '24px',
    padding: '12px 16px',
    borderRadius: '10px',
    backgroundColor: '#F3F6F4',
    borderTop: '2px solid #1E4635',
    fontSize: '11px',
    color: '#374151',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  });
  footer.appendChild(el('span', { fontWeight: '700', color: '#1E4635' }, 'منتشرشده در مجله تخصصی گُردیه'));
  footer.appendChild(el('span', {}, `شناسه مقاله: ${article.slug} · پشتیبانی: ۰۹۹۸۱۰۶۲۱۰`));
  sheet.appendChild(footer);

  return renderSheetToMultiPagePdf(sheet, `gordiyeh-article-${article.slug}`);
}

export async function exportProductToPdf(product: CanonicalProduct): Promise<boolean> {
  const [logoDataUrl, productImgDataUrl] = await Promise.all([
    imageToSafeDataUrl('/assets/gordiyeh-logo-emblem.webp?v=7'),
    imageToSafeDataUrl(product.image),
  ]);

  const sheet = el('div', {
    width: '794px',
    padding: '32px 38px',
    backgroundColor: '#FFFFFF',
    color: '#111827',
    fontFamily: 'Vazirmatn, Tahoma, sans-serif',
    direction: 'rtl',
    textAlign: 'right',
    boxSizing: 'border-box',
    lineHeight: '1.8',
    borderTop: '5px solid #1E4635',
  });

  sheet.appendChild(
    buildBrandHeader(
      logoDataUrl,
      `شناسنامه فنی و راهنمای خرید • ${product.brandFa || product.brand || 'گُردیه'}`,
      `کد کالا: ${product.sku}`
    )
  );

  // Executive Hero Split Card with Gordiyeh-Framed Photo
  const heroRow = el('div', {
    display: 'flex',
    gap: '20px',
    alignItems: 'center',
    marginBottom: '18px',
    padding: '16px',
    borderRadius: '14px',
    border: '1px solid #CFDCD4',
    backgroundColor: '#F6F9F7',
  });

  if (productImgDataUrl) {
    heroRow.appendChild(
      buildGordiyehFramedPhoto(productImgDataUrl, logoDataUrl, {
        width: '240px',
        height: '180px',
        borderRadius: '12px',
      })
    );
  }

  const infoCol = el('div', { flex: '1', minWidth: '0' });
  infoCol.appendChild(
    el(
      'div',
      { fontSize: '11.5px', fontWeight: '700', color: '#1E4635', marginBottom: '4px' },
      `${product.brandFa || product.brand || 'گُردیه'} · ${product.category}`
    )
  );
  infoCol.appendChild(
    el(
      'h1',
      { fontSize: '19px', fontWeight: '800', color: '#0F291E', margin: '0 0 6px 0', lineHeight: '1.45' },
      product.title
    )
  );
  if (product.titleEn) {
    infoCol.appendChild(
      el(
        'div',
        { fontSize: '11px', color: '#6B7280', marginBottom: '10px', direction: 'ltr', textAlign: 'right' },
        product.titleEn
      )
    );
  }

  const priceRow = el('div', {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '10px',
    padding: '8px 12px',
    backgroundColor: '#FFFFFF',
    border: '1px solid #D5E2DA',
    borderRadius: '10px',
  });
  priceRow.appendChild(
    el(
      'span',
      { fontSize: '15.5px', fontWeight: '800', color: '#1E4635' },
      `${(product.retailPrice || 0).toLocaleString('fa-IR')} تومان`
    )
  );
  if (product.originalPrice && product.originalPrice > product.retailPrice) {
    priceRow.appendChild(
      el(
        'span',
        { fontSize: '12px', color: '#9CA3AF', textDecoration: 'line-through' },
        `${product.originalPrice.toLocaleString('fa-IR')} تومان`
      )
    );
  }
  infoCol.appendChild(priceRow);

  if (product.description) {
    infoCol.appendChild(
      el('p', { fontSize: '12.5px', color: '#374151', margin: '0', lineHeight: '1.8' }, product.description)
    );
  }
  heroRow.appendChild(infoCol);
  sheet.appendChild(heroRow);

  // Structured 3-Cell Summary Strip
  const summaryStrip = el('div', {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '10px',
    marginBottom: '18px',
  });
  const warrantyText =
    product.testExchangeBox?.testWindow || product.warranty || '۷ روز مهلت تست سلامت فنی و اصالت کالا';
  [
    { label: 'شناسه فنی (SKU)', value: product.sku || product.id },
    { label: 'ضمانت و اصالت', value: warrantyText },
    {
      label: 'امتیاز و رضایت',
      value: product.rating ? `${product.rating.toLocaleString('fa-IR')} از ۵` : 'تأیید کارشناسی گُردیه',
    },
  ].forEach((cellData) => {
    const cell = el('div', {
      padding: '10px 12px',
      borderRadius: '10px',
      backgroundColor: '#FBF9F4',
      border: '1px solid #E8DFC8',
    });
    cell.appendChild(el('div', { fontSize: '10px', fontWeight: '700', color: '#8A6C26' }, cellData.label));
    cell.appendChild(el('div', { fontSize: '12px', fontWeight: '800', color: '#111827', marginTop: '2px' }, cellData.value));
    summaryStrip.appendChild(cell);
  });
  sheet.appendChild(summaryStrip);

  if (product.keyFeatures && product.keyFeatures.length > 0) {
    const fTitle = el('div', { display: 'flex', alignItems: 'center', gap: '8px', margin: '14px 0 10px 0' });
    fTitle.appendChild(el('span', { width: '4px', height: '16px', backgroundColor: '#C9A75A', borderRadius: '2px' }));
    fTitle.appendChild(el('h2', { fontSize: '15px', fontWeight: '800', color: '#1E4635', margin: '0' }, 'ویژگی‌های کلیدی محصول'));
    sheet.appendChild(fTitle);

    const featGrid = el('div', {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: '8px',
      marginBottom: '18px',
    });
    product.keyFeatures.forEach((feat, idx) => {
      const fItem = el('div', {
        display: 'flex',
        alignItems: 'flex-start',
        gap: '8px',
        padding: '8px 10px',
        borderRadius: '10px',
        backgroundColor: '#F8FAF8',
        border: '1px solid #E1EAE5',
        fontSize: '12px',
        color: '#1F2937',
      });
      fItem.appendChild(
        el(
          'span',
          {
            fontSize: '11px',
            fontWeight: '800',
            color: '#1E4635',
            backgroundColor: '#E3EFE8',
            borderRadius: '6px',
            padding: '1px 6px',
            flexShrink: '0',
          },
          String(idx + 1)
        )
      );
      fItem.appendChild(el('span', {}, feat));
      featGrid.appendChild(fItem);
    });
    sheet.appendChild(featGrid);
  }

  if (product.suitableFor || product.notSuitableFor) {
    const honestyGrid = el('div', {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: '12px',
      marginBottom: '18px',
    });
    if (product.suitableFor) {
      const box = el('div', {
        backgroundColor: '#ECFDF5',
        border: '1px solid #A7F3D0',
        borderRight: '4px solid #059669',
        borderRadius: '10px',
        padding: '11px 13px',
        fontSize: '12px',
      });
      box.appendChild(el('div', { fontWeight: '800', color: '#065F46', marginBottom: '4px' }, 'برای چه کسی مناسب است؟'));
      box.appendChild(el('div', { color: '#1F2937' }, product.suitableFor));
      honestyGrid.appendChild(box);
    }
    if (product.notSuitableFor) {
      const box = el('div', {
        backgroundColor: '#FEF2F2',
        border: '1px solid #FECACA',
        borderRight: '4px solid #DC2626',
        borderRadius: '10px',
        padding: '11px 13px',
        fontSize: '12px',
      });
      box.appendChild(el('div', { fontWeight: '800', color: '#991B1B', marginBottom: '4px' }, 'برای چه کسی مناسب نیست؟'));
      box.appendChild(el('div', { color: '#1F2937' }, product.notSuitableFor));
      honestyGrid.appendChild(box);
    }
    sheet.appendChild(honestyGrid);
  }

  if (product.expertReview?.summary) {
    const revBox = el('div', {
      backgroundColor: '#FBF9F4',
      border: '1px solid #E5DCC4',
      borderRight: '4px solid #1E4635',
      borderRadius: '12px',
      padding: '12px 15px',
      marginBottom: '18px',
      fontSize: '12.5px',
    });
    revBox.appendChild(
      el('div', { fontWeight: '800', color: '#1E4635', marginBottom: '4px', fontSize: '13.5px' }, 'تحلیل و جمع‌بندی تخصصی گُردیه')
    );
    revBox.appendChild(el('div', { color: '#1F2937', lineHeight: '1.85' }, product.expertReview.summary));
    sheet.appendChild(revBox);
  }

  if (product.specs && product.specs.length > 0) {
    const sTitle = el('div', { display: 'flex', alignItems: 'center', gap: '8px', margin: '16px 0 10px 0' });
    sTitle.appendChild(el('span', { width: '4px', height: '16px', backgroundColor: '#C9A75A', borderRadius: '2px' }));
    sTitle.appendChild(el('h2', { fontSize: '15px', fontWeight: '800', color: '#1E4635', margin: '0' }, 'جدول مشخصات فنی'));
    sheet.appendChild(sTitle);

    for (const grp of product.specs) {
      const table = el('div', {
        border: '1px solid #CFDCD4',
        borderRadius: '10px',
        overflow: 'hidden',
        marginBottom: '12px',
      });
      table.appendChild(
        el(
          'div',
          {
            backgroundColor: '#1E4635',
            color: '#F7F3EA',
            fontSize: '12px',
            fontWeight: '800',
            padding: '7px 12px',
          },
          grp.group
        )
      );
      grp.items.forEach((item, idx) => {
        const row = el('div', {
          display: 'grid',
          gridTemplateColumns: '1fr 2fr',
          gap: '10px',
          padding: '8px 12px',
          fontSize: '12px',
          backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#F6F9F7',
          borderBottom: idx < grp.items.length - 1 ? '1px solid #E5ECE8' : 'none',
        });
        row.appendChild(el('span', { fontWeight: '700', color: '#374151' }, item.title || item.key || ''));
        row.appendChild(el('span', { color: '#111827' }, item.value));
        table.appendChild(row);
      });
      sheet.appendChild(table);
    }
  }

  const footerBox = el('div', {
    marginTop: '20px',
    padding: '13px 16px',
    borderRadius: '12px',
    backgroundColor: '#122B20',
    color: '#F7F3EA',
    borderTop: '2.5px solid #C9A75A',
    fontSize: '11.5px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  });
  footerBox.appendChild(
    el('div', { fontWeight: '700', color: '#F3E3B6' }, `ضمانت و مهلت تست: ${warrantyText}`)
  );
  footerBox.appendChild(
    el('div', { color: '#D1E7DC' }, 'فروشگاه اینترنتی گُردیه · مشاوره خرید: ۰۹۹۸۱۰۶۲۱۰')
  );
  sheet.appendChild(footerBox);

  return renderSheetToMultiPagePdf(sheet, `gordiyeh-product-${product.sku || product.id}`);
}
