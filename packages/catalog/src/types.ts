/** Публічні типи контракту. Лише дані: жодних імпортів драйвера БД чи HTTP. */
export type ProductId = string;

export interface Product {
  readonly id: ProductId;
  readonly name: string;
  readonly price: number;
  readonly stock: number;
}

export interface ProductInput {
  name: string;
  price: number;
  stock: number;
}

export type ProductPatch = Partial<ProductInput>;
