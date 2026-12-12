import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProductService } from '../src/index.ts';
import type { ErrorFactory, Product, ProductsRepository, Validator } from '../src/index.ts';

const errors: ErrorFactory = {
  validation: (m) => Object.assign(new Error(m), { code: 'VALIDATION_ERROR' }),
  notFound: (m) => Object.assign(new Error(m), { code: 'NOT_FOUND' }),
};
const validator: Validator = {
  object: (x) => {
    if (typeof x !== 'object' || x === null) throw errors.validation('object');
    return x;
  },
  id: (x) => String(x),
  str: (x, field) => {
    if (typeof x !== 'string' || x.trim() === '') throw errors.validation(field);
    return x;
  },
  positiveNumber: (x, field) => {
    if (typeof x !== 'number' || x <= 0) throw errors.validation(field);
    return x;
  },
  nonNegativeInt: (x, field) => {
    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0) throw errors.validation(field);
    return x;
  },
};

function fakeRepo(): ProductsRepository {
  const rows: Product[] = [];
  return {
    list: async () => [...rows],
    create: async (input) => {
      const product = { id: String(rows.length + 1), ...input };
      rows.push(product);
      return product;
    },
    update: async (id, patch) => {
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) return null;
      const next = { ...rows[i]!, ...patch };
      rows[i] = next;
      return next;
    },
    remove: async (id) => {
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    },
  };
}

const make = () => createProductService({ products: fakeRepo(), errors, validator });

test('працює з підставним сховищем без БД і без HTTP (DI)', async () => {
  const svc = make();
  const created = await svc.create({ name: 'Фільтр', price: 10 });
  assert.deepEqual(created, { id: '1', name: 'Фільтр', price: 10, stock: 0 });
  assert.equal((await svc.list()).length, 1);
});

test('update без полів → validation; відсутній товар → notFound', async () => {
  const svc = make();
  await assert.rejects(() => svc.update('1', {}), { code: 'VALIDATION_ERROR' });
  await assert.rejects(() => svc.update('9', { name: 'x' }), { code: 'NOT_FOUND' });
});

test('remove відсутнього товару → notFound, наявного — видаляє', async () => {
  const svc = make();
  await svc.create({ name: 'A', price: 1 });
  await svc.remove('1');
  await assert.rejects(() => svc.remove('1'), { code: 'NOT_FOUND' });
});

test('помилки створює інжектована фабрика, не ядро', async () => {
  await assert.rejects(() => make().create({ name: 'x', price: -1 }), {
    code: 'VALIDATION_ERROR',
  });
});
