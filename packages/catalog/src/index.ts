// Єдина точка входу публічного контракту.
export { createProductService } from './product-service.ts';
export type { CatalogDeps, ProductService } from './product-service.ts';
export type { ErrorFactory, ProductsRepository, Validator } from './ports.ts';
export type { Product, ProductId, ProductInput, ProductPatch } from './types.ts';
