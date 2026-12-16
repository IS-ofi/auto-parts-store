// Єдина точка входу публічного контракту.
export { createProductService, DEFAULT_LIMIT, MAX_LIMIT } from './product-service.ts';
export type { CatalogDeps, ProductService } from './product-service.ts';
export type { ErrorFactory, ProductsRepository, Validator } from './ports.ts';
export type {
  ListQuery,
  Product,
  ProductId,
  ProductInput,
  ProductPage,
  ProductPatch,
} from './types.ts';
