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
  const header = el('div', {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottom: '2px solid #1E4635',
    paddingBottom: '14px',
    marginBottom: '20px',
  });

  const left = el('div', {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  });

  if (logoDataUrl) {
    const logo = document.createElement('img');
    logo.src = logoDataUrl;
    Object.assign(logo.style, {
      height: '40px',
      width: 'auto',
      objectFit: 'contain',
    });
    left.appendChild(logo);
  }

  const brandTexts = el('div', { display: 'flex', flexDirection: 'column', gap: '2px' });
  brandTexts.appendChild(
    el('span', { fontSize: '16px', fontWeight: '800', color: '#1E4635' }, 'فروشگاه و مجله تخصصی گُردیه')
  );
  brandTexts.appendChild(el('span', { fontSize: '11px', color: '#4B5563' }, kicker));
  left.appendChild(brandTexts);

  const right = el('div', { fontSize: '11px', color: '#4B5563', textAlign: 'left' }, dateLabel);

  header.appendChild(left);
  header.appendChild(right);
  return header;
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
    padding: '38px 42px',
    backgroundColor: '#FFFFFF',
    color: '#111827',
    fontFamily: 'Vazirmatn, Tahoma, sans-serif',
    direction: 'rtl',
    textAlign: 'right',
    boxSizing: 'border-box',
    lineHeight: '1.85',
  });

  sheet.appendChild(
    buildBrandHeader(
      logoDataUrl,
      `${article.category || 'مجله تخصصی گُردیه'} • نویسنده: ${article.author || 'تحریریه گُردیه'}`,
      `تاریخ انتشار: ${article.publishedAt || new Date().toLocaleDateString('fa-IR')}`
    )
  );

  sheet.appendChild(
    el(
      'h1',
      {
        fontSize: '23px',
        fontWeight: '800',
        color: '#0F291E',
        lineHeight: '1.5',
        margin: '0 0 12px 0',
      },
      article.title
    )
  );

  if (article.excerpt) {
    sheet.appendChild(
      el(
        'p',
        {
          fontSize: '13.5px',
          color: '#374151',
          backgroundColor: '#F3F6F4',
          borderRight: '3px solid #1E4635',
          padding: '10px 14px',
          borderRadius: '8px',
          margin: '0 0 18px 0',
        },
        article.excerpt
      )
    );
  }

  if (coverDataUrl) {
    const coverWrap = el('div', {
      position: 'relative',
      borderRadius: '14px',
      overflow: 'hidden',
      marginBottom: '20px',
      border: '1px solid #D1DDD6',
    });
    const coverImg = document.createElement('img');
    coverImg.src = coverDataUrl;
    Object.assign(coverImg.style, {
      width: '100%',
      height: 'auto',
      maxHeight: '340px',
      objectFit: 'cover',
      display: 'block',
    });
    coverWrap.appendChild(coverImg);
    sheet.appendChild(coverWrap);
  }

  if (Array.isArray(article.blocks) && article.blocks.length > 0) {
    for (const block of article.blocks) {
      if (block.type === 'heading') {
        sheet.appendChild(
          el(
            'h2',
            {
              fontSize: block.level === 2 ? '17px' : '15px',
              fontWeight: '800',
              color: '#1E4635',
              margin: '18px 0 8px 0',
              paddingBottom: '4px',
              borderBottom: block.level === 2 ? '1px solid #E5E7EB' : 'none',
            },
            block.text
          )
        );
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
          margin: '8px 0 14px 0',
          paddingRight: '20px',
          fontSize: '13px',
          color: '#1F2937',
        });
        for (const item of block.items) {
          listNode.appendChild(el('li', { marginBottom: '5px' }, item));
        }
        sheet.appendChild(listNode);
      } else if (block.type === 'image' && block.url) {
        const imgData = inlineImageDataMap.get(block.url);
        if (imgData) {
          const fig = el('div', {
            margin: '14px 0 18px 0',
            borderRadius: '12px',
            overflow: 'hidden',
            border: '1px solid #D9E2DC',
            backgroundColor: '#F9FAF9',
          });
          const img = document.createElement('img');
          img.src = imgData;
          Object.assign(img.style, {
            width: '100%',
            height: 'auto',
            maxHeight: '320px',
            objectFit: 'cover',
            display: 'block',
          });
          fig.appendChild(img);
          if (block.caption) {
            fig.appendChild(
              el(
                'div',
                {
                  fontSize: '11.5px',
                  color: '#4B5563',
                  textAlign: 'center',
                  padding: '6px 10px',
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
            backgroundColor: '#F6F9F7',
            margin: '14px 0',
          });
          if (pImgData) {
            const pImg = document.createElement('img');
            pImg.src = pImgData;
            Object.assign(pImg.style, {
              width: '84px',
              height: '64px',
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
          backgroundColor: '#F7F5EE',
          border: '1px solid #D6D3C9',
          borderRight: '4px solid #1E4635',
          borderRadius: '10px',
          padding: '10px 14px',
          margin: '12px 0',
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

  sheet.appendChild(
    el(
      'div',
      {
        marginTop: '24px',
        paddingTop: '12px',
        borderTop: '1px solid #E5E7EB',
        fontSize: '11px',
        color: '#6B7280',
        display: 'flex',
        justifyContent: 'space-between',
      },
      `منتشرشده در مجله تخصصی گُردیه · کد پیگیری مقاله: ${article.slug}`
    )
  );

  return renderSheetToMultiPagePdf(sheet, `gordiyeh-article-${article.slug}`);
}

export async function exportProductToPdf(product: CanonicalProduct): Promise<boolean> {
  const [logoDataUrl, productImgDataUrl] = await Promise.all([
    imageToSafeDataUrl('/assets/gordiyeh-logo-emblem.webp?v=7'),
    imageToSafeDataUrl(product.image),
  ]);

  const sheet = el('div', {
    width: '794px',
    padding: '38px 42px',
    backgroundColor: '#FFFFFF',
    color: '#111827',
    fontFamily: 'Vazirmatn, Tahoma, sans-serif',
    direction: 'rtl',
    textAlign: 'right',
    boxSizing: 'border-box',
    lineHeight: '1.8',
  });

  sheet.appendChild(
    buildBrandHeader(
      logoDataUrl,
      `شناسنامه فنی محصول • دسته: ${product.category} • کد: ${product.sku}`,
      `تاریخ چاپ: ${new Date().toLocaleDateString('fa-IR')}`
    )
  );

  const heroRow = el('div', {
    display: 'flex',
    gap: '20px',
    alignItems: 'center',
    marginBottom: '20px',
    padding: '16px',
    borderRadius: '14px',
    border: '1px solid #D5E0D9',
    backgroundColor: '#F8FAF8',
  });

  if (productImgDataUrl) {
    const imgWrap = el('div', {
      width: '220px',
      height: '165px',
      backgroundColor: '#FFFFFF',
      borderRadius: '12px',
      border: '1.5px solid #1E4635',
      overflow: 'hidden',
      flexShrink: '0',
    });
    const img = document.createElement('img');
    img.src = productImgDataUrl;
    Object.assign(img.style, {
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      display: 'block',
    });
    imgWrap.appendChild(img);
    heroRow.appendChild(imgWrap);
  }

  const infoCol = el('div', { flex: '1', minWidth: '0' });
  infoCol.appendChild(
    el(
      'div',
      { fontSize: '12px', fontWeight: '700', color: '#1E4635', marginBottom: '4px' },
      `${product.brandFa || product.brand || 'گُردیه'} | ${product.category}`
    )
  );
  infoCol.appendChild(
    el(
      'h1',
      { fontSize: '19.5px', fontWeight: '800', color: '#0F291E', margin: '0 0 6px 0', lineHeight: '1.45' },
      product.title
    )
  );
  if (product.titleEn) {
    infoCol.appendChild(
      el(
        'div',
        { fontSize: '11.5px', color: '#6B7280', marginBottom: '8px', direction: 'ltr', textAlign: 'right' },
        product.titleEn
      )
    );
  }

  const priceRow = el('div', { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' });
  priceRow.appendChild(
    el(
      'span',
      { fontSize: '15px', fontWeight: '800', color: '#1E4635' },
      `قیمت فروش: ${(product.retailPrice || 0).toLocaleString('fa-IR')} تومان`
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

  if (product.keyFeatures && product.keyFeatures.length > 0) {
    sheet.appendChild(
      el('h2', { fontSize: '15px', fontWeight: '800', color: '#1E4635', margin: '14px 0 8px 0' }, 'ویژگی‌های کلیدی')
    );
    const ul = el('ul', { paddingRight: '18px', margin: '0 0 14px 0', fontSize: '12.5px', color: '#1F2937' });
    for (const feat of product.keyFeatures) {
      ul.appendChild(el('li', { marginBottom: '4px' }, feat));
    }
    sheet.appendChild(ul);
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
        borderRadius: '10px',
        padding: '10px 12px',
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
        borderRadius: '10px',
        padding: '10px 12px',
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
      backgroundColor: '#F9FAFB',
      border: '1px solid #E5E7EB',
      borderRadius: '10px',
      padding: '12px 14px',
      marginBottom: '16px',
      fontSize: '12px',
    });
    revBox.appendChild(
      el('div', { fontWeight: '800', color: '#1E4635', marginBottom: '4px', fontSize: '13px' }, 'بررسی تخصصی گُردیه')
    );
    revBox.appendChild(el('div', { color: '#1F2937', lineHeight: '1.8' }, product.expertReview.summary));
    sheet.appendChild(revBox);
  }

  if (product.specs && product.specs.length > 0) {
    sheet.appendChild(
      el('h2', { fontSize: '15px', fontWeight: '800', color: '#1E4635', margin: '16px 0 8px 0' }, 'جدول مشخصات فنی')
    );
    for (const grp of product.specs) {
      sheet.appendChild(
        el('div', { fontSize: '12.5px', fontWeight: '800', color: '#111827', margin: '10px 0 4px 0' }, grp.group)
      );
      const table = el('div', {
        border: '1px solid #E5E7EB',
        borderRadius: '10px',
        overflow: 'hidden',
        marginBottom: '10px',
      });
      grp.items.forEach((item, idx) => {
        const row = el('div', {
          display: 'grid',
          gridTemplateColumns: '1fr 2fr',
          gap: '10px',
          padding: '7px 12px',
          fontSize: '12px',
          backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#F9FAFB',
          borderBottom: idx < grp.items.length - 1 ? '1px solid #E5E7EB' : 'none',
        });
        row.appendChild(el('span', { fontWeight: '700', color: '#4B5563' }, item.title || item.key || ''));
        row.appendChild(el('span', { color: '#111827' }, item.value));
        table.appendChild(row);
      });
      sheet.appendChild(table);
    }
  }

  const warrantyText =
    product.testExchangeBox?.testWindow || product.warranty || '۷ روز مهلت تست سلامت فنی و اصالت کالا';
  const footerBox = el('div', {
    marginTop: '20px',
    padding: '12px 14px',
    borderRadius: '10px',
    backgroundColor: '#F3F6F4',
    borderRight: '4px solid #1E4635',
    fontSize: '11.5px',
    color: '#1F2937',
  });
  footerBox.appendChild(el('div', { fontWeight: '800', color: '#1E4635' }, `ضمانت و مهلت تست: ${warrantyText}`));
  footerBox.appendChild(
    el('div', { color: '#4B5563', marginTop: '4px' }, 'فروشگاه اینترنتی گُردیه · مشاوره مستقیم پیش از خرید: ۰۹۹۸۱۰۶۲۱۰')
  );
  sheet.appendChild(footerBox);

  return renderSheetToMultiPagePdf(sheet, `gordiyeh-product-${product.sku || product.id}`);
}
