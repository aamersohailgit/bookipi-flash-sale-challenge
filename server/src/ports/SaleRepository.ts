export interface SaleConfig {
  saleId: string;
  startsAt: Date;
  endsAt: Date;
  totalStock: number;
}

export interface SaleRepository {
  /** Creates the sale if missing; never overwrites an existing sale's config. */
  upsertIfAbsent(sale: SaleConfig): Promise<SaleConfig>;
  /** Overwrites the sale's config. For reset scripts only. */
  replace(sale: SaleConfig): Promise<void>;
  get(saleId: string): Promise<SaleConfig | null>;
}
