import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import * as XLSX from 'xlsx';
import { CanonicalProduct, Currency, ProductAiSourceMode } from '../types';
import { formatCurrency, formatPercent } from '../utils/formatters';
import { VirtualList } from './VirtualList';
import { scoreRankMathProduct } from './admin/WpRankMathPanel';
import { MediaPickerModal } from './admin/cms/MediaPickerModal';
import {
  Sparkles,
  HelpCircle,
  RefreshCw,
  CheckCircle2,
  EyeOff,
  Truck,
  ShieldCheck,
  Search,
  Zap,
  Building2,
  X,
  RotateCcw,
  ArrowUpDown,
  Edit3,
  Check,
  Plus,
  Save,
  Package,
  Table2,
  LayoutGrid,
  TrendingUp,
  FileSpreadsheet,
  Download,
  Upload,
  Image as ImageIcon,
  Film,
  Trash2,
  Star,
} from 'lucide-react';

interface CatalogBrainViewProps {
  products: CanonicalProduct[];
  currency: Currency;
  onExplainProduct: (product: CanonicalProduct) => void;
  onSwitchSupplierOffer: (productId: string, offerId: string) => void;
  onToggleKillList: (productId: string) => void;
  onRepriceProduct: (productId: string, newPrice: number) => void;
  onAddProduct?: (product: CanonicalProduct) => void;
  onUpdateProduct?: (product: CanonicalProduct) => void;
  onApproveProduct?: (productId: string, reviewNote: string) => Promise<boolean>;
  onBulkImportProducts?: (imported: CanonicalProduct[]) => void;
  onRefreshState?: () => void;
}

const STORAGE_KEY = 'commerce_os_catalog_filters';

function getInitialFilters() {
  if (typeof window !== 'undefined') {
    const urlParams = new URLSearchParams(window.location.search);
    const q = urlParams.get('q');
    const status = urlParams.get('status') as 'ALL' | 'PUBLISHED' | 'UNPUBLISHED' | 'KILL_LIST' | 'WINNERS' | null;
    const supplier = urlParams.get('supplier');
    const sort = urlParams.get('sort') as 'WINNER_SCORE' | 'MARGIN' | 'PRICE_ASC' | 'PRICE_DESC' | null;

    if (q !== null || status !== null || supplier !== null || sort !== null) {
      return {
        searchTerm: q || '',
        statusFilter:
          status === 'PUBLISHED' || status === 'UNPUBLISHED' || status === 'KILL_LIST' || status === 'WINNERS' ? status : 'ALL',
        selectedSupplierId: supplier || 'ALL',
        sortBy:
          sort === 'WINNER_SCORE' || sort === 'MARGIN' || sort === 'PRICE_ASC' || sort === 'PRICE_DESC'
            ? sort
            : 'WINNER_SCORE',
      };
    }

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          searchTerm: typeof parsed.searchTerm === 'string' ? parsed.searchTerm : '',
          statusFilter: parsed.statusFilter || 'ALL',
          selectedSupplierId: parsed.selectedSupplierId || 'ALL',
          sortBy: parsed.sortBy || 'WINNER_SCORE',
        };
      }
    } catch {
      // ignore parse error
    }
  }

  return {
    searchTerm: '',
    statusFilter: 'ALL' as const,
    selectedSupplierId: 'ALL',
    sortBy: 'WINNER_SCORE' as const,
  };
}

function slugifyEn(input: string, fallback: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return cleaned || fallback;
}

export const CatalogBrainView: React.FC<CatalogBrainViewProps> = ({
  products,
  currency,
  onExplainProduct,
  onSwitchSupplierOffer,
  onToggleKillList,
  onRepriceProduct,
  onAddProduct,
  onUpdateProduct,
  onApproveProduct,
  onBulkImportProducts,
  onRefreshState,
}) => {
  const initial = useMemo(() => getInitialFilters(), []);
  const [searchTerm, setSearchTerm] = useState(initial.searchTerm);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'UNPUBLISHED' | 'KILL_LIST' | 'WINNERS'>(
    initial.statusFilter
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(initial.selectedSupplierId);
  const [sortBy, setSortBy] = useState<'WINNER_SCORE' | 'MARGIN' | 'PRICE_ASC' | 'PRICE_DESC'>(
    initial.sortBy
  );
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(products[0]?.id || null);
  const [inspectorTab, setInspectorTab] = useState<'general' | 'shipping' | 'media' | 'inventory' | 'honesty' | 'seo' | 'ai_source'>('general');

  // Inline repricing state
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const [tempPrice, setTempPrice] = useState<number>(0);

  // Full WooCommerce field editing draft for selected product
  const [editDraft, setEditDraft] = useState<{
    title: string;
    category: string;
    slug: string;
    warranty: string;
    description: string;
    suitableFor: string;
    notSuitableFor: string;
    seoTitle: string;
    seoDescription: string;
    isFeatured: boolean;
    image: string;
    gallery: string[];
    videoUrls: string[];
    aiSourceMode: ProductAiSourceMode;
    aiSourceTitle: string;
    aiSourceUrl: string;
    aiSourceDocumentText: string;
    aiStrictMode: boolean;
    shippingEnabled: boolean;
    shippingWeightGrams: string;
    shippingLengthCm: string;
    shippingWidthCm: string;
    shippingHeightCm: string;
  } | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [publicationApprovalNote, setPublicationApprovalNote] = useState('');
  const [approvingProductId, setApprovingProductId] = useState<string | null>(null);
  const [shippingProfileError, setShippingProfileError] = useState<string | null>(null);
  const [manualVideoInput, setManualVideoInput] = useState('');
  const [adBudgetDraft, setAdBudgetDraft] = useState<number>(500000);
  const [maxPriceCapDraft, setMaxPriceCapDraft] = useState<number>(15);
  const [maxAdCapDraft, setMaxAdCapDraft] = useState<number>(35);
  const [surgeSavingId, setSurgeSavingId] = useState<string | null>(null);
  const [surgeProposalLoadingId, setSurgeProposalLoadingId] = useState<string | null>(null);
  const [surgeFeedback, setSurgeFeedback] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);

  // WordPress Media Picker Modal State
  const [mediaPickerState, setMediaPickerState] = useState<{
    open: boolean;
    target: 'edit_primary' | 'edit_gallery' | 'edit_videos' | 'new_primary' | 'new_gallery' | 'new_videos';
    mode: 'single' | 'multi';
    mediaFilter: 'image' | 'video';
  } | null>(null);

  // Excel Import State
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [excelImportPreview, setExcelImportPreview] = useState<{
    filename: string;
    rows: Record<string, any>[];
  } | null>(null);
  const [excelImporting, setExcelImporting] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);

  // Add New Product Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newCategory, setNewCategory] = useState('کالای دیجیتال');
  const [newRetailPrice, setNewRetailPrice] = useState(1450000);
  const [newBaseCost, setNewBaseCost] = useState(980000);
  const [newStock, setNewStock] = useState(25);
  const [newSupplierName, setNewSupplierName] = useState('تأمین مرکزی تهران');
  const [newImage, setNewImage] = useState('/assets/gordiyeh-logo.webp');
  const [newGallery, setNewGallery] = useState<string[]>([]);
  const [newVideoUrls, setNewVideoUrls] = useState<string[]>([]);
  const [newVideoDraft, setNewVideoDraft] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newNotSuitable, setNewNotSuitable] = useState('');
  const [newSeoTitle, setNewSeoTitle] = useState('');
  const [newSeoDesc, setNewSeoDesc] = useState('');
  const [newShippingEnabled, setNewShippingEnabled] = useState(false);
  const [newShippingWeightGrams, setNewShippingWeightGrams] = useState('');
  const [newShippingLengthCm, setNewShippingLengthCm] = useState('');
  const [newShippingWidthCm, setNewShippingWidthCm] = useState('');
  const [newShippingHeightCm, setNewShippingHeightCm] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const addProductDialogRef = useModalAccessibility<HTMLFormElement>(isAddModalOpen, () => setIsAddModalOpen(false));
  const excelPreviewDialogRef = useModalAccessibility<HTMLDivElement>(Boolean(excelImportPreview), () => {
    if (!excelImporting) setExcelImportPreview(null);
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ searchTerm, statusFilter, selectedSupplierId, sortBy })
      );
    } catch {
      // ignore storage quota errors
    }

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (searchTerm) url.searchParams.set('q', searchTerm);
      else url.searchParams.delete('q');

      if (statusFilter !== 'ALL') url.searchParams.set('status', statusFilter);
      else url.searchParams.delete('status');

      if (selectedSupplierId !== 'ALL') url.searchParams.set('supplier', selectedSupplierId);
      else url.searchParams.delete('supplier');

      if (sortBy !== 'WINNER_SCORE') url.searchParams.set('sort', sortBy);
      else url.searchParams.delete('sort');

      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, [searchTerm, statusFilter, selectedSupplierId, sortBy]);

  const categoriesList = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  }, [products]);

  const suppliersList = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    products.forEach((p) => {
      p.supplierOffers.forEach((o) => {
        const existing = map.get(o.supplierId) || { id: o.supplierId, name: o.supplierName, count: 0 };
        existing.count += 1;
        map.set(o.supplierId, existing);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        const query = searchTerm.trim().toLowerCase();
        if (query) {
          const matchesTitle = p.title.toLowerCase().includes(query);
          const matchesSku = p.sku.toLowerCase().includes(query);
          const matchesCategory = p.category.toLowerCase().includes(query);
          const matchesSupplier = p.supplierOffers.some((o) =>
            o.supplierName.toLowerCase().includes(query)
          );
          if (!matchesTitle && !matchesSku && !matchesCategory && !matchesSupplier) {
            return false;
          }
        }

        if (statusFilter === 'PUBLISHED' && p.status !== 'PUBLISHED') return false;
        if (statusFilter === 'UNPUBLISHED' && p.status !== 'UNPUBLISHED') return false;
        if (statusFilter === 'KILL_LIST' && p.status !== 'KILL_LIST') return false;
        if (statusFilter === 'WINNERS' && p.winnerScore <= 85) return false;

        if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;

        if (selectedSupplierId !== 'ALL') {
          const hasSupplierOffer = p.supplierOffers.some((o) => o.supplierId === selectedSupplierId);
          if (!hasSupplierOffer) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'WINNER_SCORE') return b.winnerScore - a.winnerScore;
        if (sortBy === 'MARGIN') return b.dna.currentMarginPercent - a.dna.currentMarginPercent;
        if (sortBy === 'PRICE_ASC') return a.retailPrice - b.retailPrice;
        if (sortBy === 'PRICE_DESC') return b.retailPrice - a.retailPrice;
        return 0;
      });
  }, [products, searchTerm, statusFilter, categoryFilter, selectedSupplierId, sortBy]);

  const selectedProduct = useMemo(() => {
    return filteredProducts.find((p) => p.id === selectedProductId) || filteredProducts[0] || null;
  }, [filteredProducts, selectedProductId]);

  useEffect(() => {
    if (!selectedProduct) {
      setEditDraft(null);
      return;
    }
    setIsEditingPrice(false);
    setSurgeFeedback(null);
    setPublicationApprovalNote('');
    setAdBudgetDraft(selectedProduct.adBudgetDaily ?? 500000);
    setMaxPriceCapDraft(selectedProduct.autoSurgeMaxPricePercent ?? 15);
    setMaxAdCapDraft(selectedProduct.autoSurgeMaxAdPercent ?? 35);
    setEditDraft({
      title: selectedProduct.title || '',
      category: selectedProduct.category || '',
      slug: selectedProduct.slug || '',
      warranty: selectedProduct.warranty || '',
      description: selectedProduct.description || '',
      suitableFor: selectedProduct.suitableFor || '',
      notSuitableFor: selectedProduct.notSuitableFor || '',
      seoTitle: selectedProduct.seoTitle || '',
      seoDescription: selectedProduct.seoDescription || '',
      isFeatured: Boolean(selectedProduct.isFeatured),
      image: selectedProduct.image || '',
      gallery: Array.isArray(selectedProduct.gallery) ? selectedProduct.gallery : [],
      videoUrls: Array.isArray(selectedProduct.videoUrls) ? selectedProduct.videoUrls : [],
      aiSourceMode: selectedProduct.aiSource?.sourceMode || 'PRODUCT_CARD',
      aiSourceTitle: selectedProduct.aiSource?.sourceTitle || '',
      aiSourceUrl: selectedProduct.aiSource?.sourceUrl || '',
      aiSourceDocumentText: selectedProduct.aiSource?.sourceDocumentText || '',
      aiStrictMode: selectedProduct.aiSource?.strictMode !== false,
      shippingEnabled: selectedProduct.shippingProfile?.enabled === true,
      shippingWeightGrams: selectedProduct.shippingProfile?.weightGrams != null ? String(selectedProduct.shippingProfile.weightGrams) : '',
      shippingLengthCm: selectedProduct.shippingProfile?.lengthCm != null ? String(selectedProduct.shippingProfile.lengthCm) : '',
      shippingWidthCm: selectedProduct.shippingProfile?.widthCm != null ? String(selectedProduct.shippingProfile.widthCm) : '',
      shippingHeightCm: selectedProduct.shippingProfile?.heightCm != null ? String(selectedProduct.shippingProfile.heightCm) : '',
    });
    setShippingProfileError(null);
  }, [selectedProduct?.id]);

  const hasActiveFilters =
    searchTerm !== '' ||
    statusFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    selectedSupplierId !== 'ALL' ||
    sortBy !== 'WINNER_SCORE';

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
    setSelectedSupplierId('ALL');
    setSortBy('WINNER_SCORE');
  };

  const handleStartRepricing = () => {
    if (selectedProduct) {
      setTempPrice(selectedProduct.retailPrice);
      setIsEditingPrice(true);
    }
  };

  const handleSavePrice = () => {
    if (selectedProduct && tempPrice > 0) {
      onRepriceProduct(selectedProduct.id, tempPrice);
      setIsEditingPrice(false);
      setSaveNotice('قیمت کالا بروزرسانی و ذخیره شد.');
      setTimeout(() => setSaveNotice(null), 2500);
    }
  };

  const handleSaveAutoSurgePolicy = async (
    product: CanonicalProduct,
    nextMode: 'REQUIRE_APPROVAL' | 'AUTO_APPLY',
    withPolicyInputs = false
  ) => {
    if (surgeSavingId) return;
    setSurgeSavingId(product.id);
    setSurgeFeedback(null);
    try {
      const res = await fetch(`/api/v1/admin/products/${encodeURIComponent(product.id)}/auto-surge-policy`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autoSurgeMode: nextMode,
          ...(withPolicyInputs
            ? {
                adBudgetDaily: adBudgetDraft,
                autoSurgeMaxPricePercent: maxPriceCapDraft,
                autoSurgeMaxAdPercent: maxAdCapDraft,
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSurgeFeedback({ kind: 'error', text: data?.error || 'ذخیره سیاست محصول ناموفق بود.' });
        return;
      }
      if (data.product) onUpdateProduct?.(data.product);
      onRefreshState?.();
      setSurgeFeedback({
        kind: 'success',
        text:
          nextMode === 'AUTO_APPLY'
            ? `کالا روی «افزایش خودکار بدون نیاز به تأیید» قرار گرفت.`
            : `کالا روی «نیازمند تأیید ناظر انسانی» قرار گرفت.`,
      });
    } catch {
      setSurgeFeedback({ kind: 'error', text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setSurgeSavingId(null);
    }
  };

  const handleTriggerSurgeProposal = async (
    product: CanonicalProduct,
    signalType: 'COMPETITOR_OUT_OF_STOCK' | 'DEMAND_SPIKE'
  ) => {
    if (surgeProposalLoadingId) return;
    setSurgeProposalLoadingId(product.id);
    setSurgeFeedback(null);
    try {
      const res = await fetch(`/api/v1/admin/products/${encodeURIComponent(product.id)}/surge-proposal`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signalType }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSurgeFeedback({ kind: 'error', text: data?.error || 'اجرای پیشنهاد افزایش قیمت و تبلیغ ناموفق بود.' });
        return;
      }
      if (data.executionMode === 'AUTO_APPLIED' && data.product) {
        onUpdateProduct?.(data.product);
        setAdBudgetDraft(data.product.adBudgetDaily ?? adBudgetDraft);
        setSurgeFeedback({
          kind: 'success',
          text: `افزایش خودکار (+${data.priceIncreasePercent}٪ قیمت، +${data.adIncreasePercent}٪ تبلیغ) بدون نیاز به تأیید اعمال شد.`,
        });
      } else {
        setSurgeFeedback({
          kind: 'info',
          text: `پیشنهاد افزایش (+${data.priceIncreasePercent}٪ قیمت و +${data.adIncreasePercent}٪ بودجه تبلیغ) به «صف تأیید ناظر» ارسال شد تا با نظر مدیر تایید یا ویرایش شود.`,
        });
      }
      onRefreshState?.();
    } catch {
      setSurgeFeedback({ kind: 'error', text: 'خطا در ارتباط با سرور هنگام ارزیابی افزایش.' });
    } finally {
      setSurgeProposalLoadingId(null);
    }
  };

  const handleSaveWooChanges = () => {
    if (!selectedProduct || !editDraft) return;
    const shippingValues = {
      weightGrams: Number(editDraft.shippingWeightGrams),
      lengthCm: Number(editDraft.shippingLengthCm),
      widthCm: Number(editDraft.shippingWidthCm),
      heightCm: Number(editDraft.shippingHeightCm),
    };
    const hasValidShippingValues = Object.values(shippingValues).every(
      (value) => Number.isSafeInteger(value) && value > 0
    );
    if (editDraft.shippingEnabled && !hasValidShippingValues) {
      setShippingProfileError('برای فعال‌کردن اطلاعات ارسال، وزن و هر سه بُعد باید عدد صحیح بزرگ‌تر از صفر باشند.');
      setInspectorTab('shipping');
      return;
    }
    setShippingProfileError(null);
    const updated: CanonicalProduct = {
      ...selectedProduct,
      title: editDraft.title.trim() || selectedProduct.title,
      category: editDraft.category.trim() || selectedProduct.category,
      slug: editDraft.slug.trim() || selectedProduct.slug,
      warranty: editDraft.warranty.trim(),
      description: editDraft.description.trim(),
      suitableFor: editDraft.suitableFor.trim(),
      notSuitableFor: editDraft.notSuitableFor.trim(),
      seoTitle: editDraft.seoTitle.trim(),
      seoDescription: editDraft.seoDescription.trim(),
      isFeatured: editDraft.isFeatured,
      image: editDraft.image.trim() || selectedProduct.image,
      gallery: editDraft.gallery.filter(Boolean),
      videoUrls: editDraft.videoUrls.filter(Boolean),
      shippingProfile: {
        enabled: editDraft.shippingEnabled,
        ...(Number.isSafeInteger(shippingValues.weightGrams) && shippingValues.weightGrams > 0 ? { weightGrams: shippingValues.weightGrams } : {}),
        ...(Number.isSafeInteger(shippingValues.lengthCm) && shippingValues.lengthCm > 0 ? { lengthCm: shippingValues.lengthCm } : {}),
        ...(Number.isSafeInteger(shippingValues.widthCm) && shippingValues.widthCm > 0 ? { widthCm: shippingValues.widthCm } : {}),
        ...(Number.isSafeInteger(shippingValues.heightCm) && shippingValues.heightCm > 0 ? { heightCm: shippingValues.heightCm } : {}),
      },
      aiSource: {
        sourceMode: editDraft.aiSourceMode,
        sourceTitle: editDraft.aiSourceTitle.trim() || undefined,
        sourceUrl: editDraft.aiSourceUrl.trim() || undefined,
        sourceDocumentText: editDraft.aiSourceDocumentText.trim() || undefined,
        strictMode: editDraft.aiStrictMode,
        updatedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    };
    onUpdateProduct?.(updated);
    setSaveNotice('تغییرات محصول و اطلاعات فیزیکی ارسال ذخیره شد.');
    setTimeout(() => setSaveNotice(null), 3000);
  };

  const handleExportExcel = () => {
    const rows = filteredProducts.map((p) => {
      const activeOffer = p.supplierOffers.find((o) => o.id === p.selectedOfferId) || p.supplierOffers[0];
      return {
        id: p.id,
        'کد کالا': p.sku,
        'عنوان': p.title,
        'عنوان انگلیسی': p.titleEn,
        'اسلاگ': p.slug || '',
        'دسته': p.category,
        'برند': p.brandFa || p.brand || '',
        'قیمت فروش': p.retailPrice,
        'قیمت خرید': p.baseCost,
        'قیمت خط‌خورده': p.originalPrice || '',
        'موجودی': activeOffer?.stock ?? 0,
        'پروفایل ارسال فعال': p.shippingProfile?.enabled ? 'بله' : 'خیر',
        'وزن محصول (گرم)': p.shippingProfile?.weightGrams ?? '',
        'طول محصول (سانتی‌متر)': p.shippingProfile?.lengthCm ?? '',
        'عرض محصول (سانتی‌متر)': p.shippingProfile?.widthCm ?? '',
        'ارتفاع محصول (سانتی‌متر)': p.shippingProfile?.heightCm ?? '',
        'وضعیت': p.status,
        'ضمانت': p.warranty || '',
        'تصویر اصلی': p.image,
        'گالری تصاویر': (p.gallery || []).join(' | '),
        'ویدیوها': (p.videoUrls || []).join(' | '),
        'مناسب برای': p.suitableFor || '',
        'نامناسب برای': p.notSuitableFor || '',
        'توضیحات': p.description || '',
      };
    });
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Products');
    XLSX.writeFile(workbook, `gordiyeh-catalog-${new Date().toISOString().slice(0, 10)}.xlsx`);
    setSaveNotice(`${rows.length} محصول در فایل اکسل دانلود شد.`);
    setTimeout(() => setSaveNotice(null), 3000);
  };

  const handleDownloadExcelTemplate = () => {
    const sample = [
      {
        'کد کالا': 'GRD-SAMPLE-01',
        'عنوان': 'پاوربانک مگ‌سیف ۱۰ هزار میلی‌آمپر نمونه',
        'عنوان انگلیسی': 'MagSafe PowerBank 10000mAh',
        'اسلاگ': 'magsafe-powerbank-sample',
        'دسته': 'کالای دیجیتال',
        'برند': 'گُردیه',
        'قیمت فروش': 1680000,
        'قیمت خرید': 1180000,
        'قیمت خط‌خورده': 1950000,
        'موجودی': 20,
        'وضعیت': 'PUBLISHED',
        'ضمانت': '۷ روز مهلت تست و تعویض شفاف گُردیه',
        'تصویر اصلی': '/assets/gordiyeh-logo.webp',
        'گالری تصاویر': '',
        'ویدیوها': '',
        'مناسب برای': 'شارژ سریع بی‌سیم گوشی در سفر و مسیر روزانه',
        'نامناسب برای': 'افرادی که به خروجی لپ‌تاپ بالای ۶۵ وات نیاز دارند',
        'توضیحات': 'توضیح صادقانه محصول برای ثبت سریع با اکسل.',
      },
    ];
    const worksheet = XLSX.utils.json_to_sheet(sample);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');
    XLSX.writeFile(workbook, 'gordiyeh-products-template.xlsx');
  };

  const handleExcelFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelError(null);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setExcelError('فایل اکسل هیچ شیت معتبری ندارد.');
        return;
      }
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[firstSheet], { defval: '' });
      if (!rows.length) {
        setExcelError('فایل انتخاب‌شده خالی است.');
        return;
      }
      setExcelImportPreview({ filename: file.name, rows });
    } catch {
      setExcelError('خواندن فایل اکسل ناموفق بود؛ لطفاً فرمت .xlsx یا .csv استاندارد انتخاب کنید.');
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!excelImportPreview || excelImportPreview.rows.length === 0) return;
    setExcelImporting(true);
    setExcelError(null);
    try {
      const res = await fetch('/api/v1/admin/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: excelImportPreview.rows }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setExcelError(data.error || 'ورود محصولات با خطا مواجه شد.');
        return;
      }
      if (Array.isArray(data.products)) {
        onBulkImportProducts?.(data.products);
      }
      setExcelImportPreview(null);
      setSaveNotice(
        `ورود اکسل انجام شد: ${data.createdCount || 0} محصول جدید و ${data.updatedCount || 0} محصول به‌روزرسانی شد.`
      );
      setTimeout(() => setSaveNotice(null), 4000);
    } catch {
      setExcelError('ارتباط با سرور برای ذخیره اکسل برقرار نشد.');
    } finally {
      setExcelImporting(false);
    }
  };

  const handleCreateProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const cleanTitle = newTitle.trim();
    if (cleanTitle.length < 3) {
      setAddError('لطفاً نام محصول را حداقل با ۳ کاراکتر وارد کنید.');
      return;
    }
    if (newRetailPrice <= 0 || newBaseCost <= 0) {
      setAddError('قیمت فروش و قیمت خرید باید بزرگ‌تر از صفر باشند.');
      return;
    }
    const newShippingValues = {
      weightGrams: Number(newShippingWeightGrams),
      lengthCm: Number(newShippingLengthCm),
      widthCm: Number(newShippingWidthCm),
      heightCm: Number(newShippingHeightCm),
    };
    if (newShippingEnabled && !Object.values(newShippingValues).every((value) => Number.isSafeInteger(value) && value > 0)) {
      setAddError('برای فعال‌کردن پروفایل ارسال، وزن و هر سه بُعد باید عدد صحیح بزرگ‌تر از صفر باشند.');
      return;
    }

    const id = `prod_${Date.now()}`;
    const offerId = `off_${Date.now()}`;
    const skuVal = (newSku.trim() || `GRD-${String(Date.now()).slice(-4)}`).toUpperCase();
    const slugVal = slugifyEn(newSlug || newTitleEn, `product-${String(Date.now()).slice(-5)}`);
    const marginPct = Math.round(((newRetailPrice - newBaseCost) / newRetailPrice) * 1000) / 10;

    const created: CanonicalProduct = {
      id,
      slug: slugVal,
      updatedAt: new Date().toISOString(),
      title: cleanTitle,
      titleEn: newTitleEn.trim() || slugVal.replace(/-/g, ' '),
      description: newDescription.trim() || `${cleanTitle} با تضمین اصالت و تست سلامت پیش از ارسال`,
      sku: skuVal,
      category: newCategory.trim() || 'کالای دیجیتال',
      image: newImage.trim() || '/assets/gordiyeh-logo.webp',
      gallery: newGallery.filter(Boolean),
      videoUrls: newVideoUrls.filter(Boolean),
      shippingProfile: {
        enabled: newShippingEnabled,
        ...(Number.isSafeInteger(newShippingValues.weightGrams) && newShippingValues.weightGrams > 0 ? { weightGrams: newShippingValues.weightGrams } : {}),
        ...(Number.isSafeInteger(newShippingValues.lengthCm) && newShippingValues.lengthCm > 0 ? { lengthCm: newShippingValues.lengthCm } : {}),
        ...(Number.isSafeInteger(newShippingValues.widthCm) && newShippingValues.widthCm > 0 ? { widthCm: newShippingValues.widthCm } : {}),
        ...(Number.isSafeInteger(newShippingValues.heightCm) && newShippingValues.heightCm > 0 ? { heightCm: newShippingValues.heightCm } : {}),
      },
      retailPrice: Number(newRetailPrice),
      baseCost: Number(newBaseCost),
      targetMargin: 28,
      minMargin: 18,
      status: 'PUBLISHED',
      winnerScore: marginPct >= 25 ? 88 : 74,
      confidenceScore: 84,
      rating: 4.8,
      ratingCount: 1,
      warranty: '۷ روز مهلت تست فنی گُردیه',
      seoTitle: newSeoTitle.trim() || `${cleanTitle} | گُردیه`,
      seoDescription: newSeoDesc.trim() || `${cleanTitle} همراه با شفافیت کاربرد و ارسال سریع از فروشگاه گُردیه.`,
      notSuitableFor: newNotSuitable.trim() || 'موارد غیرمرتبط با مشخصات استاندارد کالا',
      keyFeatures: ['تست پیش از ارسال', 'شفافیت کامل مشخصات'],
      evidence: ['افزوده‌شده از پنل ووکامرس محصولات'],
      supplierOffers: [
        {
          id: offerId,
          supplierId: 'sup_direct',
          supplierName: newSupplierName.trim() || 'تأمین مرکزی تهران',
          offerPrice: Number(newBaseCost),
          stock: Math.max(0, Number(newStock)),
          leadTimeHours: 24,
          reliabilityScore: 92,
          fulfillmentRate: 96,
          dispatchTimeHours: 24,
          returnRate: 1.5,
          complaintRate: 0.8,
          isActive: true,
        },
      ],
      selectedOfferId: offerId,
      dna: {
        demandScore: 76,
        competitionDensity: 'MEDIUM',
        priceElasticity: -1.3,
        currentMarginPercent: marginPct,
        supplierReliability: 92,
        returnRiskScore: 15,
        deliveryQuality: 92,
        seasonalityTrend: 'STABLE',
        customerSegment: 'عمومی',
        eventAffinity: { yalda: 55, nowruz: 65, blackFriday: 70, valentine: 45 },
      },
      isFeatured: false,
      totalSold30d: 0,
      marketMedianPrice: Math.round(Number(newRetailPrice) * 1.07),
    };

    onAddProduct?.(created);
    setSelectedProductId(created.id);
    setIsAddModalOpen(false);
    setNewTitle('');
    setNewTitleEn('');
    setNewSku('');
    setNewSlug('');
    setNewGallery([]);
    setNewVideoUrls([]);
    setNewVideoDraft('');
    setNewDescription('');
    setNewNotSuitable('');
    setNewSeoTitle('');
    setNewSeoDesc('');
    setNewShippingEnabled(false);
    setNewShippingWeightGrams('');
    setNewShippingLengthCm('');
    setNewShippingWidthCm('');
    setNewShippingHeightCm('');
    setSaveNotice(`محصول «${created.title}» با موفقیت به کاتالوگ ووکامرس اضافه شد.`);
    setTimeout(() => setSaveNotice(null), 3500);
  };

  return (
    <div className="space-y-4 text-right font-sans">
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleExcelFilePicked}
        className="hidden"
      />

      {/* WooCommerce Products Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-xl font-black text-[var(--text-main)]">محصولات (ووکامرس)</h1>
            {onAddProduct && (
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن محصول جدید</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-semibold text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>خروجی اکسل (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-semibold text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>ورودی اکسل (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadExcelTemplate}
              className="px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>فایل نمونه</span>
            </button>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            مدیریت موجودی انبار، گالری تصاویر و ویدیو، ورود/خروج گروهی اکسل و سئوی رنک مث
          </p>
        </div>

        {/* View Toggle & Quick Metrics */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center rounded border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>جدول ووکامرس</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>نمای کارتی</span>
            </button>
          </div>
        </div>
      </div>

      {excelError && (
        <div className="px-4 py-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center justify-between gap-2">
          <span>{excelError}</span>
          <button type="button" onClick={() => setExcelError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {saveNotice && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* WordPress/WooCommerce Inline Filter Strip + Search Toolbar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 text-[var(--text-muted)]">
            {[
              { id: 'ALL' as const, label: 'همه', count: products.length },
              {
                id: 'UNPUBLISHED' as const,
                label: 'در انتظار تأیید',
                count: products.filter((p) => p.status === 'UNPUBLISHED').length,
              },
              {
                id: 'PUBLISHED' as const,
                label: 'منتشرشده',
                count: products.filter((p) => p.status === 'PUBLISHED').length,
              },
              {
                id: 'KILL_LIST' as const,
                label: 'متوقف‌شده',
                count: products.filter((p) => p.status === 'KILL_LIST').length,
              },
              {
                id: 'WINNERS' as const,
                label: 'وینر (پرفروش)',
                count: products.filter((p) => p.winnerScore > 85).length,
              },
            ].map((item, idx) => (
              <React.Fragment key={item.id}>
                {idx > 0 && <span className="text-[var(--border-color)]">|</span>}
                <button
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                    statusFilter === item.id
                      ? 'font-bold text-[var(--text-main)] underline underline-offset-4'
                      : 'hover:text-[var(--text-main)]'
                  }`}
                >
                  {item.label}{' '}
                  <span className="font-mono tabular-nums text-[11px] opacity-80">({item.count})</span>
                </button>
              </React.Fragment>
            ))}
          </div>

          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
            نمایش <strong className="text-[var(--text-main)]">{filteredProducts.length}</strong> از {products.length} محصول
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center text-xs">
          <div className="md:col-span-4 relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-3 top-2.5" />
            <input
              type="text"
              placeholder="جستجو در نام محصول، کد SKU یا تأمین‌کننده..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded pr-9 pl-8 py-1.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-active)]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute left-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                aria-label="پاک کردن جستجو"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)]"
            >
              <option value="ALL">همه دسته‌بندی‌ها ({categoriesList.length})</option>
              {categoriesList.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)]"
            >
              <option value="ALL">همه تأمین‌کنندگان ({suppliersList.length})</option>
              {suppliersList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.count})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-center gap-1.5">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-main)]"
            >
              <option value="WINNER_SCORE">امتیاز وینر</option>
              <option value="MARGIN">حاشیه سود</option>
              <option value="PRICE_ASC">ارزان‌ترین</option>
              <option value="PRICE_DESC">گران‌ترین</option>
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="پاک‌سازی فیلترها"
                className="p-1.5 rounded border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Split: WooCommerce List Table / Cards + Right Tabbed Product Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7">
          {viewMode === 'table' ? (
            <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-color)] text-[11px] font-bold text-[var(--text-muted)]">
                      <th className="py-2.5 px-3 w-12 text-center">تصویر</th>
                      <th className="py-2.5 px-3">نام محصول</th>
                      <th className="py-2.5 px-3">موجودی</th>
                      <th className="py-2.5 px-3">قیمت</th>
                      <th className="py-2.5 px-3">دسته</th>
                      <th className="py-2.5 px-3">سود و تأمین</th>
                      <th className="py-2.5 px-3 text-center">سئو</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[var(--text-muted)]">
                          هیچ محصولی مطابق این فیلتر یافت نشد.
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((p) => {
                        const isSelected = selectedProduct?.id === p.id;
                        const activeOffer =
                          p.supplierOffers.find((o) => o.id === p.selectedOfferId) || p.supplierOffers[0];
                        const stockCount = activeOffer?.stock ?? 0;
                        const rm = scoreRankMathProduct(p);
                        const isKill = p.status === 'KILL_LIST';

                        return (
                          <tr
                            key={p.id}
                            className={`group transition-colors ${
                              isSelected
                                ? 'bg-[var(--accent-soft)]/50'
                                : 'hover:bg-[var(--bg-main)]'
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center align-top">
                              <img
                                src={p.image}
                                alt={p.title}
                                loading="lazy"
                                className="w-10 h-10 rounded object-cover border border-[var(--border-color)] bg-[var(--bg-main)] mx-auto"
                              />
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              <button
                                type="button"
                                aria-pressed={isSelected}
                                aria-label={`انتخاب محصول ${p.title} در کاتالوگ`}
                                onClick={() => setSelectedProductId(p.id)}
                                className="text-right font-bold text-[var(--text-main)] leading-snug hover:text-[var(--accent-text)] focus-visible:underline cursor-pointer"
                              >
                                {p.title}
                              </button>
                              <div className="text-[11px] text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="font-mono">{p.sku}</span>
                                {p.winnerScore > 85 && !isKill && (
                                  <>
                                    <span>·</span>
                                    <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                      وینر {p.winnerScore}
                                    </span>
                                  </>
                                )}
                                {isKill && (
                                  <>
                                    <span>·</span>
                                    <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                      متوقف‌شده
                                    </span>
                                  </>
                                )}
                              </div>
                              {/* Classic WordPress row action links */}
                              <div
                                className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] opacity-85 group-hover:opacity-100"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedProductId(p.id);
                                    setInspectorTab('general');
                                  }}
                                  className="text-[var(--accent-text)] hover:underline cursor-pointer"
                                >
                                  ویرایش
                                </button>
                                <span className="text-[var(--border-color)]">|</span>
                                <button
                                  type="button"
                                  onClick={() => onExplainProduct(p)}
                                  className="text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                                >
                                  منطق و آمار
                                </button>
                                <span className="text-[var(--border-color)]">|</span>
                                <button
                                  type="button"
                                  onClick={() => onToggleKillList(p.id)}
                                  className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                                >
                                  {isKill ? 'بازگردانی به ویترین' : 'توقف فروش'}
                                </button>
                                <span className="text-[var(--border-color)]">|</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSaveAutoSurgePolicy(
                                      p,
                                      p.autoSurgeMode === 'AUTO_APPLY' ? 'REQUIRE_APPROVAL' : 'AUTO_APPLY'
                                    )
                                  }
                                  className={`font-bold hover:underline cursor-pointer ${
                                    p.autoSurgeMode === 'AUTO_APPLY'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                  title="کلیک برای جابه‌جایی بین افزایش خودکار و نیاز به تأیید ناظر"
                                >
                                  {p.autoSurgeMode === 'AUTO_APPLY' ? 'رشد: خودکار' : 'رشد: تایید ناظر'}
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top whitespace-nowrap">
                              <span
                                className={`font-semibold tabular-nums ${
                                  stockCount <= 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : stockCount < 10
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {stockCount <= 0 ? 'ناموجود' : `موجود (${stockCount})`}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 align-top whitespace-nowrap font-bold tabular-nums text-[var(--text-main)]">
                              {formatCurrency(p.retailPrice, currency)}
                            </td>
                            <td className="py-2.5 px-3 align-top text-[var(--text-secondary)]">
                              {p.category}
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              <div className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {formatPercent(p.dna.currentMarginPercent)}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[120px]">
                                {activeOffer?.supplierName || '—'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top text-center">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-mono text-[11px] font-bold tabular-nums ${
                                  rm.score >= 80
                                    ? 'border-emerald-500/35 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10'
                                    : rm.score >= 55
                                    ? 'border-amber-500/35 text-amber-700 dark:text-amber-300 bg-amber-500/10'
                                    : 'border-rose-500/35 text-rose-700 dark:text-rose-300 bg-rose-500/10'
                                }`}
                              >
                                {rm.score}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <VirtualList<CanonicalProduct>
              items={filteredProducts}
              itemHeight={126}
              containerHeight={680}
              overscan={4}
              className="pr-1"
              emptyPlaceholder={
                <div className="p-8 text-center bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg space-y-3">
                  <Search className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
                  <p className="text-xs sm:text-sm font-semibold text-[var(--text-main)]">
                    هیچ کالایی با فیلترهای انتخابی یافت نشد.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-4 py-2 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold"
                  >
                    بازنشانی فیلترها
                  </button>
                </div>
              }
              renderItem={(p) => {
                const isSelected = selectedProduct?.id === p.id;
                const isKill = p.status === 'KILL_LIST';
                const activeOffer = p.supplierOffers.find((o) => o.id === p.selectedOfferId) || p.supplierOffers[0];

                return (
                  <button
                    type="button"
                    key={p.id}
                    aria-pressed={isSelected}
                    aria-label={`انتخاب محصول ${p.title} در کاتالوگ`}
                    onClick={() => setSelectedProductId(p.id)}
                    className={`w-full text-right p-3.5 rounded-lg border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]/50 border-[var(--border-active)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={p.image}
                        alt={p.title}
                        loading="lazy"
                        className="w-12 h-12 rounded object-cover bg-[var(--bg-card)] border border-[var(--border-color)] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                          <span className="font-mono">{p.sku}</span>
                          <span>{isKill ? 'متوقف‌شده' : p.winnerScore > 85 ? `وینر ${p.winnerScore}` : p.category}</span>
                        </div>
                        <h3 className="text-xs font-bold text-[var(--text-main)] line-clamp-1 mt-0.5">{p.title}</h3>
                        <div className="flex items-center justify-between mt-2 text-xs tabular-nums">
                          <span className="font-bold text-[var(--text-main)]">{formatCurrency(p.retailPrice, currency)}</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            مارجین {formatPercent(p.dna.currentMarginPercent)} · {activeOffer?.supplierName || '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              }}
            />
          )}
        </div>

        {/* Right Column: WooCommerce Tabbed Product Editor & DNA Panel */}
        <div className="xl:col-span-5">
          {selectedProduct ? (
            <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
              {/* Product Editor Header */}
              <div className="p-4 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-[var(--text-muted)] font-mono flex items-center gap-2 flex-wrap">
                    <span>{selectedProduct.sku}</span>
                    <span>·</span>
                    <span>{selectedProduct.category}</span>
                    <span>·</span>
                    <span className={
                      selectedProduct.status === 'PUBLISHED'
                        ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                        : selectedProduct.status === 'UNPUBLISHED'
                        ? 'text-amber-700 dark:text-amber-400 font-bold'
                        : 'text-rose-600 dark:text-rose-400 font-bold'
                    }>
                      {selectedProduct.status === 'PUBLISHED'
                        ? 'منتشرشده'
                        : selectedProduct.status === 'UNPUBLISHED'
                        ? 'پیش‌نویس · منتظر تأیید مدیر'
                        : 'متوقف در Kill List'}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-[var(--text-main)] mt-1">{selectedProduct.title}</h2>
                </div>

                <button
                  type="button"
                  onClick={() => onExplainProduct(selectedProduct)}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>چرا؟</span>
                </button>
              </div>

              {/* WooCommerce Product Data Tabs */}
              <div className="grid grid-cols-7 border-b border-[var(--border-color)] bg-[var(--bg-main)] text-[11px] font-bold">
                {[
                  { id: 'general' as const, label: 'قیمت و شرح' },
                  { id: 'shipping' as const, label: 'اطلاعات ارسال' },
                  { id: 'media' as const, label: 'گالری و ویدیو' },
                  { id: 'inventory' as const, label: 'انبار و تأمین' },
                  { id: 'honesty' as const, label: 'صداقت' },
                  { id: 'ai_source' as const, label: 'سورس AI' },
                  { id: 'seo' as const, label: 'سئو' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setInspectorTab(t.id)}
                    className={`py-2.5 px-1 text-center border-b-2 transition-colors cursor-pointer truncate ${
                      inspectorTab === t.id
                        ? 'border-[var(--accent-primary)] text-[var(--text-main)] bg-[var(--bg-surface)]'
                        : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="p-4 space-y-4 text-xs">
                {inspectorTab === 'general' && editDraft && (
                  <>
                    {/* Price Metric Row */}
                    <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                      <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
                        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                          <span>قیمت فروش عادی</span>
                          <button
                            type="button"
                            onClick={handleStartRepricing}
                            className="text-[var(--accent-text)] hover:underline cursor-pointer flex items-center gap-0.5"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>ویرایش</span>
                          </button>
                        </div>
                        <div className="text-sm font-bold text-[var(--text-main)] mt-1">
                          {formatCurrency(selectedProduct.retailPrice, currency)}
                        </div>
                      </div>
                      <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
                        <span className="text-[11px] text-[var(--text-muted)] block">خرید / حاشیه سود</span>
                        <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                          {formatPercent(selectedProduct.dna.currentMarginPercent)}
                          <span className="text-[11px] text-[var(--text-muted)] font-normal mr-1">
                            ({formatCurrency(selectedProduct.baseCost, currency)})
                          </span>
                        </div>
                      </div>
                    </div>

                    {isEditingPrice && (
                      <div className="p-3 rounded bg-[var(--accent-soft)]/50 border border-[var(--border-active)] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[var(--accent-text)]">تغییر سریع قیمت فروش</span>
                          <button type="button" onClick={() => setIsEditingPrice(false)} className="cursor-pointer">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            value={tempPrice}
                            onChange={(e) => setTempPrice(Number(e.target.value))}
                            className="flex-1 bg-[var(--bg-main)] border border-[var(--border-active)] rounded px-2.5 py-1.5 font-mono font-bold text-xs text-[var(--text-main)]"
                          />
                          <button
                            type="button"
                            onClick={handleSavePrice}
                            className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>ثبت قیمت</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">نام محصول در فروشگاه</label>
                        <input
                          type="text"
                          value={editDraft.title}
                          onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                          className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">دسته‌بندی</label>
                          <input
                            type="text"
                            value={editDraft.category}
                            onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}
                            className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">ضمانت / مهلت تست</label>
                          <input
                            type="text"
                            value={editDraft.warranty}
                            onChange={(e) => setEditDraft({ ...editDraft, warranty: e.target.value })}
                            className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">معرفی کوتاه محصول</label>
                        <textarea
                          rows={2}
                          value={editDraft.description}
                          onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                          className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                        />
                      </div>

                      <label className="flex items-center gap-2 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={editDraft.isFeatured}
                          onChange={(e) => setEditDraft({ ...editDraft, isFeatured: e.target.checked })}
                        />
                        <span>نمایش در جایگاه کالاهای ویژه صفحه اول</span>
                      </label>

                      {/* Per-Product Price & Ad Budget Auto-Surge Policy Box */}
                      <div className="mt-3 p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-xs text-[var(--text-main)] flex items-center gap-1.5">
                            <TrendingUp className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                            <span>کنترل افزایش خودکار قیمت و بودجه تبلیغ</span>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              selectedProduct.autoSurgeMode === 'AUTO_APPLY'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {selectedProduct.autoSurgeMode === 'AUTO_APPLY'
                              ? 'حالت فعلی: خودکار بدون تأیید'
                              : 'حالت فعلی: نیازمند تأیید ناظر'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={surgeSavingId === selectedProduct.id}
                            onClick={() => void handleSaveAutoSurgePolicy(selectedProduct, 'REQUIRE_APPROVAL', true)}
                            className={`py-2 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              (selectedProduct.autoSurgeMode || 'REQUIRE_APPROVAL') === 'REQUIRE_APPROVAL'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)]'
                            }`}
                          >
                            نیازمند تأیید کاربر انسانی
                          </button>
                          <button
                            type="button"
                            disabled={surgeSavingId === selectedProduct.id}
                            onClick={() => void handleSaveAutoSurgePolicy(selectedProduct, 'AUTO_APPLY', true)}
                            className={`py-2 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              selectedProduct.autoSurgeMode === 'AUTO_APPLY'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)]'
                            }`}
                          >
                            افزایش خودکار بدون نیاز به تأیید
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 tabular-nums">
                          <div>
                            <label className="block text-[10px] text-[var(--text-muted)] mb-1">بودجه تبلیغ روزانه (تومان)</label>
                            <input
                              type="number"
                              min={0}
                              step={50000}
                              value={adBudgetDraft}
                              onChange={(e) => setAdBudgetDraft(Number(e.target.value || 0))}
                              className="w-full px-2 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-[var(--text-muted)] mb-1">سقف رشد قیمت (٪)</label>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={maxPriceCapDraft}
                              onChange={(e) => setMaxPriceCapDraft(Number(e.target.value || 15))}
                              className="w-full px-2 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-[var(--text-muted)] mb-1">سقف رشد تبلیغ (٪)</label>
                            <input
                              type="number"
                              min={5}
                              max={100}
                              value={maxAdCapDraft}
                              onChange={(e) => setMaxAdCapDraft(Number(e.target.value || 35))}
                              className="w-full px-2 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-mono"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={surgeSavingId === selectedProduct.id}
                            onClick={() =>
                              void handleSaveAutoSurgePolicy(
                                selectedProduct,
                                selectedProduct.autoSurgeMode || 'REQUIRE_APPROVAL',
                                true
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] font-bold cursor-pointer"
                          >
                            ذخیره بودجه و سقف‌ها
                          </button>

                          <button
                            type="button"
                            disabled={surgeProposalLoadingId === selectedProduct.id}
                            onClick={() => void handleTriggerSurgeProposal(selectedProduct, 'COMPETITOR_OUT_OF_STOCK')}
                            className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <Zap className="w-3 h-3" />
                            <span>
                              {surgeProposalLoadingId === selectedProduct.id
                                ? 'در حال محاسبه...'
                                : 'اعمال/پیشنهاد افزایش (اتمام موجودی رقیب)'}
                            </span>
                          </button>
                        </div>

                        {surgeFeedback && (
                          <div
                            className={`p-2 rounded-lg text-[11px] font-medium ${
                              surgeFeedback.kind === 'error'
                                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                : surgeFeedback.kind === 'success'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {surgeFeedback.text}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {inspectorTab === 'shipping' && editDraft && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-bold text-[var(--text-main)]">پروفایل فیزیکی مرسوله</div>
                          <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-6">
                            وزن و ابعاد واقعی خود محصول را ثبت کن. خاموش‌کردن این گزینه اطلاعات را نگه می‌دارد اما از نرخ‌گیری تاپین استفاده نمی‌کند.
                          </p>
                        </div>
                        <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editDraft.shippingEnabled}
                            onChange={(e) => setEditDraft({ ...editDraft, shippingEnabled: e.target.checked })}
                          />
                          <span className="font-bold">{editDraft.shippingEnabled ? 'فعال' : 'غیرفعال'}</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[10px] text-[var(--text-muted)] mb-1">وزن محصول (گرم)</label>
                          <input
                            type="number" min="1" step="1" inputMode="numeric"
                            value={editDraft.shippingWeightGrams}
                            onChange={(e) => setEditDraft({ ...editDraft, shippingWeightGrams: e.target.value })}
                            placeholder="مثلاً 850"
                            className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[var(--text-muted)] mb-1">طول (سانتی‌متر)</label>
                          <input
                            type="number" min="1" step="1" inputMode="numeric"
                            value={editDraft.shippingLengthCm}
                            onChange={(e) => setEditDraft({ ...editDraft, shippingLengthCm: e.target.value })}
                            placeholder="طول"
                            className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[var(--text-muted)] mb-1">عرض (سانتی‌متر)</label>
                          <input
                            type="number" min="1" step="1" inputMode="numeric"
                            value={editDraft.shippingWidthCm}
                            onChange={(e) => setEditDraft({ ...editDraft, shippingWidthCm: e.target.value })}
                            placeholder="عرض"
                            className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[var(--text-muted)] mb-1">ارتفاع (سانتی‌متر)</label>
                          <input
                            type="number" min="1" step="1" inputMode="numeric"
                            value={editDraft.shippingHeightCm}
                            onChange={(e) => setEditDraft({ ...editDraft, shippingHeightCm: e.target.value })}
                            placeholder="ارتفاع"
                            className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-xs"
                          />
                        </div>
                      </div>
                      {shippingProfileError && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">{shippingProfileError}</p>
                      )}
                      <p className="text-[10px] text-[var(--text-muted)] leading-5">
                        این مقادیر، ابعاد محصول هستند نه ابعاد نهایی کارتن مرسوله. ابعاد بسته‌بندی باید از گزینهٔ بسته‌بندی زندهٔ شرکت حمل یا اطلاعات واقعی آماده‌سازی مرسوله گرفته شود.
                      </p>
                    </div>
                  </div>
                )}

                {inspectorTab === 'media' && editDraft && (
                  <div className="space-y-4">
                    {/* Primary Image */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>تصویر شاخص (اصلی)</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setMediaPickerState({
                              open: true,
                              target: 'edit_primary',
                              mode: 'single',
                              mediaFilter: 'image',
                            })
                          }
                          className="px-2.5 py-1 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold text-[11px] cursor-pointer whitespace-nowrap"
                        >
                          انتخاب از کتابخانه رسانه
                        </button>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <img
                          src={editDraft.image || '/assets/gordiyeh-logo.webp'}
                          alt={editDraft.title}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-lg object-cover border border-[var(--border-color)] bg-[var(--bg-main)] shrink-0"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={editDraft.image}
                          onChange={(e) => setEditDraft({ ...editDraft, image: e.target.value })}
                          placeholder="https://... یا /uploads/..."
                          className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)]"
                        />
                      </div>
                    </div>

                    {/* Multi-Image Gallery */}
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[var(--text-main)]">
                          گالری تصاویر محصول ({editDraft.gallery.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setMediaPickerState({
                              open: true,
                              target: 'edit_gallery',
                              mode: 'multi',
                              mediaFilter: 'image',
                            })
                          }
                          className="px-2.5 py-1 rounded bg-[var(--accent-primary)] text-[#F7F3EA] font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" />
                          <span>افزودن چند تصویر</span>
                        </button>
                      </div>

                      {editDraft.gallery.length === 0 ? (
                        <p className="text-[11px] text-[var(--text-muted)] p-3 rounded bg-[var(--bg-main)] border border-dashed border-[var(--border-color)]">
                          هنوز تصویر اضافه‌ای برای گالری این محصول ثبت نشده است.
                        </p>
                      ) : (
                        <div className="grid grid-cols-3 gap-2">
                          {editDraft.gallery.map((gUrl, idx) => (
                            <div
                              key={`${gUrl}-${idx}`}
                              className="relative group rounded-lg overflow-hidden border border-[var(--border-color)] bg-[var(--bg-main)] aspect-square"
                            >
                              <img
                                src={gUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                                <button
                                  type="button"
                                  title="تنظیم به عنوان تصویر اصلی"
                                  onClick={() =>
                                    setEditDraft({
                                      ...editDraft,
                                      image: gUrl,
                                    })
                                  }
                                  className="p-1 rounded bg-black/70 text-[#F7F3EA] hover:bg-[var(--accent-primary)] cursor-pointer"
                                >
                                  <Star className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="حذف از گالری"
                                  onClick={() =>
                                    setEditDraft({
                                      ...editDraft,
                                      gallery: editDraft.gallery.filter((_, i) => i !== idx),
                                    })
                                  }
                                  className="p-1 rounded bg-rose-600/90 text-white hover:bg-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Multi-Video Section */}
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                          <Film className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>ویدیوهای معرفی و تست ({editDraft.videoUrls.length})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setMediaPickerState({
                              open: true,
                              target: 'edit_videos',
                              mode: 'multi',
                              mediaFilter: 'video',
                            })
                          }
                          className="px-2.5 py-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" />
                          <span>انتخاب / آپلود ویدیو</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={manualVideoInput}
                          onChange={(e) => setManualVideoInput(e.target.value)}
                          placeholder="لینک یوتیوب / آپارات / MP4 یا کد iframe..."
                          className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const raw = manualVideoInput.trim();
                            if (!raw) return;
                            const iframeMatch = raw.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
                            const val = (iframeMatch?.[1] || raw).trim();
                            if (!val) return;
                            setEditDraft({
                              ...editDraft,
                              videoUrls: Array.from(new Set([...editDraft.videoUrls, val])),
                            });
                            setManualVideoInput('');
                          }}
                          className="px-2.5 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          افزودن
                        </button>
                      </div>

                      {editDraft.videoUrls.length > 0 && (
                        <div className="space-y-1.5">
                          {editDraft.videoUrls.map((vUrl, idx) => (
                            <div
                              key={`${vUrl}-${idx}`}
                              className="p-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span dir="ltr" className="font-mono truncate text-[var(--text-main)]">
                                {vUrl}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditDraft({
                                    ...editDraft,
                                    videoUrls: editDraft.videoUrls.filter((_, i) => i !== idx),
                                  })
                                }
                                className="text-rose-600 dark:text-rose-400 hover:underline shrink-0 cursor-pointer"
                              >
                                حذف
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {inspectorTab === 'inventory' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        تأمین‌کنندگان متصل ({selectedProduct.supplierOffers.length})
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">حداقل سود مجاز: {selectedProduct.minMargin}٪</span>
                    </div>

                    <div className="space-y-2">
                      {selectedProduct.supplierOffers.map((offer) => {
                        const isSelectedOffer = selectedProduct.selectedOfferId === offer.id;
                        return (
                          <div
                            key={offer.id}
                            className={`p-3 rounded border ${
                              isSelectedOffer
                                ? 'bg-[var(--accent-soft)]/45 border-[var(--border-active)]'
                                : 'bg-[var(--bg-main)] border-[var(--border-color)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[var(--text-main)]">{offer.supplierName}</span>
                              {isSelectedOffer ? (
                                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                  تأمین‌کننده فعال
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onSwitchSupplierOffer(selectedProduct.id, offer.id)}
                                  className="px-2.5 py-1 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>سوئیچ آفر</span>
                                </button>
                              )}
                            </div>
                            <div className="grid grid-cols-3 gap-2 mt-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                              <div>خرید: <strong className="text-[var(--text-main)]">{formatCurrency(offer.offerPrice, currency)}</strong></div>
                              <div>موجودی: <strong className="text-[var(--text-main)]">{offer.stock} عدد</strong></div>
                              <div>ارسال: <strong className="text-[var(--text-main)]">{offer.dispatchTimeHours} ساعت</strong></div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                      <div className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-teal-600" />
                        شاخص‌های تقاضا (Product DNA)
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                        <div>تقاضا: <strong>{selectedProduct.dna.demandScore}/100</strong></div>
                        <div>یلدا: <strong>{selectedProduct.dna.eventAffinity.yalda}٪</strong></div>
                        <div>نوروز: <strong>{selectedProduct.dna.eventAffinity.nowruz}٪</strong></div>
                      </div>
                    </div>
                  </div>
                )}

                {inspectorTab === 'honesty' && editDraft && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[var(--text-main)] mb-1">
                        مناسب برای چه کسانی است؟ (Suitable For)
                      </label>
                      <textarea
                        rows={3}
                        value={editDraft.suitableFor}
                        onChange={(e) => setEditDraft({ ...editDraft, suitableFor: e.target.value })}
                        placeholder="شرح دقیق موقعیت‌هایی که این گجت بهترین کارایی را دارد..."
                        className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[var(--text-main)] mb-1">
                        برای چه کسی مناسب نیست؟ (محدودیت صادقانه)
                      </label>
                      <textarea
                        rows={3}
                        value={editDraft.notSuitableFor}
                        onChange={(e) => setEditDraft({ ...editDraft, notSuitableFor: e.target.value })}
                        placeholder="برای مثال: برای فضاهای با نور مستقیم آفتاب مناسب نیست..."
                        className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                      />
                    </div>
                  </div>
                )}

                {inspectorTab === 'seo' && editDraft && (() => {
                  const rm = scoreRankMathProduct({
                    ...selectedProduct,
                    slug: editDraft.slug,
                    seoTitle: editDraft.seoTitle,
                    seoDescription: editDraft.seoDescription,
                    notSuitableFor: editDraft.notSuitableFor,
                  });
                  return (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
                        <span className="font-bold flex items-center gap-1.5">
                          <TrendingUp className="w-4 h-4 text-[var(--accent-text)]" />
                          امتیاز رنک مث محصول
                        </span>
                        <span className="font-mono font-bold tabular-nums text-sm">{rm.score} / ۱۰۰</span>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">نامک یکتا (Slug انگلیسی)</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={editDraft.slug}
                          onChange={(e) => setEditDraft({ ...editDraft, slug: e.target.value })}
                          className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-mono text-[var(--text-main)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">عنوان سئو (Title Tag)</label>
                        <input
                          type="text"
                          value={editDraft.seoTitle}
                          onChange={(e) => setEditDraft({ ...editDraft, seoTitle: e.target.value })}
                          placeholder={editDraft.title}
                          className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">توضیحات متا (Meta Description)</label>
                        <textarea
                          rows={2}
                          value={editDraft.seoDescription}
                          onChange={(e) => setEditDraft({ ...editDraft, seoDescription: e.target.value })}
                          className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                        />
                      </div>
                      {rm.issues.length > 0 && (
                        <ul className="space-y-1 text-[11px] text-amber-700 dark:text-amber-300">
                          {rm.issues.map((iss, i) => (
                            <li key={i}>• {iss}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}

                {inspectorTab === 'ai_source' && editDraft && (
                  <div className="space-y-3">
                    <div className="p-2.5 rounded bg-[var(--accent-soft)]/50 border border-[var(--border-active)]/40 text-[11px] text-[var(--text-main)] leading-relaxed flex items-start gap-2">
                      <Sparkles className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                      <span>
                        برای جلوگیری از پاسخ‌های تصادفی یا حدسی، منبع دقیق پاسخگویی دستیار هوشمند برای همین محصول را انتخاب کنید.
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[var(--text-main)] mb-1">
                        نوع منبع پاسخگویی AI برای این کالا
                      </label>
                      <select
                        value={editDraft.aiSourceMode}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            aiSourceMode: e.target.value as ProductAiSourceMode,
                          })
                        }
                        className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-main)]"
                      >
                        <option value="PRODUCT_CARD">کارت کامل محصول، مشخصات فنی و جعبه‌ی تست (پیش‌فرض)</option>
                        <option value="WEB_REVIEWS_AND_CARD">کارت محصول + تحلیل نقدهای معتبر وب و دیجی‌کالا</option>
                        <option value="PRODUCT_CARD_AND_URL">کارت محصول + لینک مرجع اختصاصی سازنده/بررسی</option>
                        <option value="CUSTOM_TEXT">فقط منبع متنی / دیتاشیت اختصاصی همین کالا</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                        عنوان نمایشی منبع (نمایش برای کاربر در چت)
                      </label>
                      <input
                        type="text"
                        value={editDraft.aiSourceTitle}
                        onChange={(e) => setEditDraft({ ...editDraft, aiSourceTitle: e.target.value })}
                        placeholder="مثلاً: دیتاشیت رسمی شرکت سازنده یا دفترچه فارسی گُردیه"
                        className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                        لینک مرجع اختصاصی محصول (اختیاری)
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={editDraft.aiSourceUrl}
                        onChange={(e) => setEditDraft({ ...editDraft, aiSourceUrl: e.target.value })}
                        placeholder="https://..."
                        className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-mono text-[var(--text-main)]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[var(--text-main)] mb-1">
                        متن مرجع / دیتاشیت و نکات قطعی پاسخگویی AI
                      </label>
                      <textarea
                        rows={4}
                        value={editDraft.aiSourceDocumentText}
                        onChange={(e) => setEditDraft({ ...editDraft, aiSourceDocumentText: e.target.value })}
                        placeholder="نکات فنی دقیق، متعلقات جعبه، ظرفیت واقعی باتری یا پاسخ پرسش‌های پرتکرار این کالا که هوش مصنوعی باید دقیقاً از روی آن جواب دهد..."
                        className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)] leading-relaxed"
                      />
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={editDraft.aiStrictMode}
                        onChange={(e) => setEditDraft({ ...editDraft, aiStrictMode: e.target.checked })}
                      />
                      <span className="font-semibold text-[var(--text-main)]">
                        حالت سخت‌گیرانه: اگر نکته‌ای در سورس نبود، AI حدس نزند و پاسخ تصادفی ندهد
                      </span>
                    </label>
                  </div>
                )}

                {/* Footer Save, Manual Publication Approval & Kill-List Controls */}
                <div className="pt-3 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
                  {selectedProduct.status === 'UNPUBLISHED' && onApproveProduct && (
                    <div className="w-full rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
                      <p className="text-[11px] text-[var(--text-muted)] leading-6">
                        این محصول فقط پیش‌نویس کاتالوگ است و در سایت عمومی نمایش داده نمی‌شود. پیش از انتشار، عنوان و توضیحات، قیمت، آفر انتخاب‌شده و موجودی را دستی بررسی کن.
                      </p>
                      <label className="block text-[11px] font-bold text-[var(--text-main)]">
                        یادداشت تأیید مدیر (الزامی)
                        <textarea
                          rows={2}
                          value={publicationApprovalNote}
                          onChange={(event) => setPublicationApprovalNote(event.target.value)}
                          placeholder="مثلاً قیمت روز، موجودی و شرایط تأمین با فروشنده بررسی شد."
                          className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs leading-6"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={approvingProductId === selectedProduct.id || publicationApprovalNote.trim().length < 4}
                        onClick={async () => {
                          if (approvingProductId || publicationApprovalNote.trim().length < 4) return;
                          setApprovingProductId(selectedProduct.id);
                          const approved = await onApproveProduct(selectedProduct.id, publicationApprovalNote.trim());
                          setApprovingProductId(null);
                          if (approved) {
                            setPublicationApprovalNote('');
                            setStatusFilter('ALL');
                            setSaveNotice('تأیید دستی ثبت شد و محصول در فروشگاه منتشر شد.');
                          } else {
                            setSaveNotice('تأیید و انتشار انجام نشد؛ وضعیت محصول و مجوز حساب را بررسی کن.');
                          }
                        }}
                        className="w-full px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {approvingProductId === selectedProduct.id ? 'در حال ثبت تأیید...' : 'تأیید دستی و انتشار در فروشگاه'}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleKillList(selectedProduct.id)}
                    className={`px-3 py-1.5 rounded border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      selectedProduct.status === 'KILL_LIST'
                        ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/40 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>{
                      selectedProduct.status === 'KILL_LIST'
                        ? 'انتشار مجدد'
                        : selectedProduct.status === 'UNPUBLISHED'
                        ? 'رد پیش‌نویس و توقف'
                        : 'توقف فروش'
                    }</span>
                  </button>

                  {onUpdateProduct && editDraft && (
                    <button
                      type="button"
                      onClick={handleSaveWooChanges}
                      className="px-4 py-1.5 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>ذخیره محصول</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-10 text-center bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg text-xs text-[var(--text-muted)]">
              <Package className="w-8 h-8 mx-auto mb-2 opacity-60" />
              یک محصول را از جدول انتخاب کنید تا جزئیات ووکامرس آن باز شود.
            </div>
          )}
        </div>
      </div>

      {/* Add New WooCommerce Product Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 overflow-y-auto"
          onClick={() => setIsAddModalOpen(false)}
        >
          <form
            ref={addProductDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="افزودن محصول جدید به کاتالوگ ووکامرس"
            onSubmit={handleCreateProductSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-5 space-y-4 text-xs shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <h3 className="text-sm font-bold text-[var(--text-main)]">افزودن محصول جدید (ووکامرس)</h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {addError && (
              <div className="p-2.5 rounded border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 font-bold">
                {addError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">نام محصول *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثلاً: اسپرسوساز همراه شارژی گُردیه مدل Compact"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">عنوان انگلیسی (اختیاری)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={newTitleEn}
                  onChange={(e) => setNewTitleEn(e.target.value)}
                  placeholder="Portable Espresso Maker"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">نامک پیوند یکتا (Slug)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="portable-espresso-maker"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">کد انبار (SKU)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  placeholder="GRD-ESP-01"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">دسته‌بندی</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                >
                  <option value="کالای دیجیتال">کالای دیجیتال</option>
                  <option value="لوازم خانگی هوشمند">لوازم خانگی هوشمند</option>
                  <option value="سفر و کمپینگ">سفر و کمپینگ</option>
                  <option value="زیبایی و سلامت">زیبایی و سلامت</option>
                </select>
              </div>

              <div>
                <label className="block font-bold mb-1">قیمت فروش (تومان) *</label>
                <input
                  type="number"
                  required
                  min={1000}
                  value={newRetailPrice}
                  onChange={(e) => setNewRetailPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono tabular-nums text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">قیمت خرید عمده (تومان) *</label>
                <input
                  type="number"
                  required
                  min={1000}
                  value={newBaseCost}
                  onChange={(e) => setNewBaseCost(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono tabular-nums text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">موجودی اولیه انبار</label>
                <input
                  type="number"
                  min={0}
                  value={newStock}
                  onChange={(e) => setNewStock(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono tabular-nums text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">نام تأمین‌کننده اولیه</label>
                <input
                  type="text"
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div className="sm:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-bold">تصویر اصلی محصول</label>
                  <button
                    type="button"
                    onClick={() =>
                      setMediaPickerState({
                        open: true,
                        target: 'new_primary',
                        mode: 'single',
                        mediaFilter: 'image',
                      })
                    }
                    className="text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    انتخاب از کتابخانه رسانه
                  </button>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={newImage}
                  onChange={(e) => setNewImage(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[var(--text-main)]"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block font-bold">گالری تصاویر ({newGallery.length})</label>
                  <button
                    type="button"
                    onClick={() =>
                      setMediaPickerState({
                        open: true,
                        target: 'new_gallery',
                        mode: 'multi',
                        mediaFilter: 'image',
                      })
                    }
                    className="text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    + افزودن چند تصویر
                  </button>
                </div>
                {newGallery.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {newGallery.map((g, idx) => (
                      <div key={idx} className="relative w-12 h-12 rounded border border-[var(--border-color)] overflow-hidden">
                        <img src={g} alt="" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setNewGallery((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-0 right-0 bg-rose-600 text-white p-0.5 text-[9px]"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block font-bold">ویدیوهای محصول ({newVideoUrls.length})</label>
                  <button
                    type="button"
                    onClick={() =>
                      setMediaPickerState({
                        open: true,
                        target: 'new_videos',
                        mode: 'multi',
                        mediaFilter: 'video',
                      })
                    }
                    className="text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    + انتخاب / آپلود ویدیو
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    value={newVideoDraft}
                    onChange={(e) => setNewVideoDraft(e.target.value)}
                    placeholder="لینک یوتیوب / آپارات / MP4 یا کد iframe..."
                    className="flex-1 px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[var(--text-main)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const raw = newVideoDraft.trim();
                      if (!raw) return;
                      const iframeMatch = raw.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
                      const v = (iframeMatch?.[1] || raw).trim();
                      if (!v) return;
                      setNewVideoUrls((prev) => Array.from(new Set([...prev, v])));
                      setNewVideoDraft('');
                    }}
                    className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-bold cursor-pointer"
                  >
                    افزودن
                  </button>
                </div>
                {newVideoUrls.length > 0 && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {newVideoUrls.length} ویدیو متصل شد
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">توضیح محصول</label>
                <textarea
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="توضیح روشن درباره کارکرد اصلی محصول..."
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">برای چه کسی مناسب نیست؟ (صداقت گُردیه)</label>
                <input
                  type="text"
                  value={newNotSuitable}
                  onChange={(e) => setNewNotSuitable(e.target.value)}
                  placeholder="محدودیت کاربرد واقعی برای کاهش مرجوعی..."
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div className="sm:col-span-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold">اطلاعات فیزیکی ارسال</div>
                    <p className="text-[10px] text-[var(--text-muted)] mt-1 leading-5">وزن و ابعاد واقعی خود محصول را ثبت کن؛ در صورت خاموش‌بودن، داده‌ها ذخیره می‌شوند اما در نرخ‌گیری لحاظ نمی‌شوند.</p>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                    <input type="checkbox" checked={newShippingEnabled} onChange={(e) => setNewShippingEnabled(e.target.checked)} />
                    <span className="font-bold">{newShippingEnabled ? 'فعال' : 'غیرفعال'}</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] mb-1">وزن (گرم)</label>
                    <input type="number" min="1" step="1" value={newShippingWeightGrams} onChange={(e) => setNewShippingWeightGrams(e.target.value)} placeholder="مثلاً 850" className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] mb-1">طول (سانتی‌متر)</label>
                    <input type="number" min="1" step="1" value={newShippingLengthCm} onChange={(e) => setNewShippingLengthCm(e.target.value)} placeholder="طول" className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] mb-1">عرض (سانتی‌متر)</label>
                    <input type="number" min="1" step="1" value={newShippingWidthCm} onChange={(e) => setNewShippingWidthCm(e.target.value)} placeholder="عرض" className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] mb-1">ارتفاع (سانتی‌متر)</label>
                    <input type="number" min="1" step="1" value={newShippingHeightCm} onChange={(e) => setNewShippingHeightCm(e.target.value)} placeholder="ارتفاع" className="w-full px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">عنوان سئو (Rank Math)</label>
                <input
                  type="text"
                  value={newSeoTitle}
                  onChange={(e) => setNewSeoTitle(e.target.value)}
                  placeholder="اختیاری"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">توضیحات متا (Rank Math)</label>
                <input
                  type="text"
                  value={newSeoDesc}
                  onChange={(e) => setNewSeoDesc(e.target.value)}
                  placeholder="اختیاری"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="px-4 py-2 rounded border border-[var(--border-color)] text-[var(--text-muted)] font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>ثبت و انتشار محصول</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Excel Import Preview Modal */}
      {excelImportPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 overflow-y-auto"
          onClick={() => !excelImporting && setExcelImportPreview(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            ref={excelPreviewDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`پیش‌نمایش ورود اکسل: ${excelImportPreview?.filename || ''}`}
            className="w-full max-w-3xl rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-5 space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-[var(--text-main)]">
                  پیش‌نمایش ورود اکسل: {excelImportPreview.filename}
                </h3>
              </div>
              <button
                type="button"
                disabled={excelImporting}
                onClick={() => setExcelImportPreview(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[var(--text-secondary)]">
              تعداد <strong className="text-[var(--text-main)] tabular-nums">{excelImportPreview.rows.length}</strong> ردیف از فایل اکسل خوانده شد. محصولات دارای ID یا SKU یکسان به‌روزرسانی و موارد جدید اضافه می‌شوند.
            </p>

            <div className="overflow-x-auto max-h-64 rounded-lg border border-[var(--border-color)]">
              <table className="w-full text-right text-[11px] border-collapse">
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] sticky top-0">
                  <tr>
                    <th className="py-2 px-2.5">ردیف</th>
                    <th className="py-2 px-2.5">کد SKU</th>
                    <th className="py-2 px-2.5">عنوان</th>
                    <th className="py-2 px-2.5">دسته</th>
                    <th className="py-2 px-2.5">قیمت فروش</th>
                    <th className="py-2 px-2.5">موجودی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {excelImportPreview.rows.slice(0, 12).map((row, i) => (
                    <tr key={i} className="bg-[var(--bg-main)]">
                      <td className="py-2 px-2.5 tabular-nums">{i + 1}</td>
                      <td className="py-2 px-2.5 font-mono">{row.sku || row['کد کالا'] || 'خودکار'}</td>
                      <td className="py-2 px-2.5 font-bold text-[var(--text-main)]">
                        {row.title || row['عنوان'] || <span className="text-rose-500">بدون عنوان</span>}
                      </td>
                      <td className="py-2 px-2.5">{row.category || row['دسته'] || 'کالای دیجیتال'}</td>
                      <td className="py-2 px-2.5 tabular-nums">{row.retailPrice ?? row['قیمت فروش'] ?? 0}</td>
                      <td className="py-2 px-2.5 tabular-nums">{row.stock ?? row['موجودی'] ?? 10}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
              <button
                type="button"
                disabled={excelImporting}
                onClick={() => setExcelImportPreview(null)}
                className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-[var(--text-main)] cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={excelImporting}
                onClick={handleConfirmExcelImport}
                className="px-5 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {excelImporting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{excelImporting ? 'در حال ثبت در کاتالوگ...' : 'تایید و ثبت نهایی'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WordPress-style Media Picker Modal */}
      {mediaPickerState?.open && (
        <MediaPickerModal
          isOpen={mediaPickerState.open}
          onClose={() => setMediaPickerState(null)}
          mode={mediaPickerState.mode}
          mediaFilter={mediaPickerState.mediaFilter}
          initialSelected={
            mediaPickerState.target === 'edit_primary' && editDraft?.image
              ? [editDraft.image]
              : mediaPickerState.target === 'edit_gallery' && editDraft
              ? editDraft.gallery
              : mediaPickerState.target === 'edit_videos' && editDraft
              ? editDraft.videoUrls
              : mediaPickerState.target === 'new_primary' && newImage
              ? [newImage]
              : mediaPickerState.target === 'new_gallery'
              ? newGallery
              : mediaPickerState.target === 'new_videos'
              ? newVideoUrls
              : []
          }
          onSelect={(urls) => {
            if (!urls.length) return;
            if (mediaPickerState.target === 'edit_primary' && editDraft) {
              setEditDraft({ ...editDraft, image: urls[0] });
            } else if (mediaPickerState.target === 'edit_gallery' && editDraft) {
              setEditDraft({
                ...editDraft,
                gallery: Array.from(new Set([...editDraft.gallery, ...urls])),
              });
            } else if (mediaPickerState.target === 'edit_videos' && editDraft) {
              setEditDraft({
                ...editDraft,
                videoUrls: Array.from(new Set([...editDraft.videoUrls, ...urls])),
              });
            } else if (mediaPickerState.target === 'new_primary') {
              setNewImage(urls[0]);
            } else if (mediaPickerState.target === 'new_gallery') {
              setNewGallery((prev) => Array.from(new Set([...prev, ...urls])));
            } else if (mediaPickerState.target === 'new_videos') {
              setNewVideoUrls((prev) => Array.from(new Set([...prev, ...urls])));
            }
          }}
        />
      )}
    </div>
  );
};
