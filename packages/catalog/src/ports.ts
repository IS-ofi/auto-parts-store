import type { Product, ProductId, ProductInput, ProductPatch } from './types.ts';

/** Порт сховища. Ядро знає лише його, а не MongoDB чи in-memory реалізацію. */
export interface ProductsRepository {
  /** До `limit` товарів з `id > afterId` (або з початку), строго за зростанням `id` (keyset, без OFFSET). */
  findPage(afterId: ProductId | undefined, limit: number): Promise<Product[]>;
  create(input: ProductInput): Promise<Product>;
  update(id: ProductId, patch: ProductPatch): Promise<Product | null>;
  remove(id: ProductId): Promise<boolean>;
}

/** Фабрика доменних помилок. Застосунок передає server/errors.js (HTTP-статуси лишаються там). */
export interface ErrorFactory {
  validation(message: string): Error;
  notFound(message: string): Error;
}

/** Валідатор вхідних даних. Застосунок передає server/validation.js без змін поведінки. */
export interface Validator {
  object(value: unknown, field?: string): unknown;
  id(value: unknown, field: string): ProductId;
  str(value: unknown, field: string, options?: { max?: number }): string;
  positiveNumber(value: unknown, field: string): number;
  nonNegativeInt(value: unknown, field: string): number;
  positiveInt(value: unknown, field: string): number;
}
