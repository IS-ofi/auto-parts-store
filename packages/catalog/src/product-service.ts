import type { ErrorFactory, ProductsRepository, Validator } from './ports.ts';
import type { Product, ProductPatch } from './types.ts';

export interface CatalogDeps {
  readonly products: ProductsRepository;
  readonly errors: ErrorFactory;
  readonly validator: Validator;
}

export interface ProductService {
  list(): Promise<Product[]>;
  create(body: unknown): Promise<Product>;
  update(rawId: unknown, body: unknown): Promise<Product>;
  remove(rawId: unknown): Promise<void>;
}

/** Поведінка 1:1 з колишнім server/services/productService.js; залежності приходять ззовні. */
export function createProductService(deps: CatalogDeps): ProductService {
  const { products, errors, validator: v } = deps;

  return {
    list: () => products.list(),

    async create(body) {
      v.object(body);
      const b = body as Record<string, unknown>;
      return products.create({
        name: v.str(b.name, 'name'),
        price: v.positiveNumber(b.price, 'price'),
        stock: b.stock === undefined ? 0 : v.nonNegativeInt(b.stock, 'stock'),
      });
    },

    async update(rawId, body) {
      const id = v.id(rawId, 'id');
      v.object(body);
      const b = body as Record<string, unknown>;
      const patch: ProductPatch = {};
      if (b.name !== undefined) patch.name = v.str(b.name, 'name');
      if (b.price !== undefined) patch.price = v.positiveNumber(b.price, 'price');
      if (b.stock !== undefined) patch.stock = v.nonNegativeInt(b.stock, 'stock');
      if (Object.keys(patch).length === 0) {
        throw errors.validation('Вкажіть хоча б одне з полів: name, price, stock');
      }
      const product = await products.update(id, patch);
      if (!product) throw errors.notFound('Товар не знайдено');
      return product;
    },

    async remove(rawId) {
      const id = v.id(rawId, 'id');
      if (!(await products.remove(id))) throw errors.notFound('Товар не знайдено');
    },
  };
}
