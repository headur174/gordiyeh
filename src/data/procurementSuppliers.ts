// Shared client TypeScript definitions only (actual supplier phone directory is served strictly behind admin auth)

export interface SourcedSupplierOffer {
  row: number;
  productName: string;
  productCategory: string;
  supplierName: string;
  phone: string;
  website?: string;
}

export interface PortedProductItem {
  id: string;
  title: string;
  titleEn: string;
  sku: string;
  category: string;
  subCategory: string;
  brand: string;
  brandFa: string;
  retailPrice: number;
  originalPrice?: number;
  discountPercent?: number;
  winnerScore: number;
  marginPercent: number;
  riskScore: number;
  image: string;
  description: string;
  rating: number;
  ratingCount: number;
  suppliers: Array<{
    name: string;
    phone: string;
    website?: string;
  }>;
}
