import type { ErrorFactory, ProductsRepository, Validator } from './ports.ts';
import type { ListQuery, Product, ProductId, ProductPage, ProductPatch } from './types.ts';

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;
const CURSOR_PREFIX = 'v1:'; // версія формату курсора; клієнт лише повертає його назад

export interface CatalogDeps {
  readonly products: ProductsRepository;
  readonly errors: ErrorFactory;
  readonly validator: Validator;
}

export interface ProductService {
  list(query?: ListQuery): Promise<ProductPage>;
  create(body: unknown): Promise<Product>;
  update(rawId: unknown, body: unknown): Promise<Product>;
  remove(rawId: unknown): Promise<void>;
}

/** Поведінка 1:1 з колишнім server/services/productService.js; залежності приходять ззовні. */
export function createProductService(deps: CatalogDeps): ProductService {
  const { products, errors, validator: v } = deps;

  function parseLimit(raw: unknown): number {
    if (raw === undefined || raw === null || raw === '') return DEFAULT_LIMIT;
    const limit = v.positiveInt(raw, 'limit');
    if (limit > MAX_LIMIT)
      throw errors.validation(`Поле limit має бути не більшим за ${MAX_LIMIT}`);
    return limit;
  }

  function parseCursor(raw: unknown): ProductId | undefined {
    if (raw === undefined || raw === null || raw === '') return undefined;
    if (typeof raw !== 'string') throw errors.validation('Некоректний cursor');
    let decoded: string;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      throw errors.validation('Некоректний cursor');
    }
    if (!decoded.startsWith(CURSOR_PREFIX)) throw errors.validation('Некоректний cursor');
    return v.id(decoded.slice(CURSOR_PREFIX.length), 'cursor');
  }

  return {
    async list(query = {}) {
      const limit = parseLimit(query.limit);
      const afterId = parseCursor(query.cursor);
      // Беремо на один більше: так без зайвого COUNT відомо, чи є наступна сторінка.
      const rows = await products.findPage(afterId, limit + 1);
      const items = rows.slice(0, limit);
      const last = items[items.length - 1];
      return {
        items,
        nextCursor:
          rows.length > limit && last ? encodeURIComponent(CURSOR_PREFIX + last.id) : null,
      };
    },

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
