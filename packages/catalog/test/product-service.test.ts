import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProductService, DEFAULT_LIMIT, MAX_LIMIT } from '../src/index.ts';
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
  id: (x, field) => {
    if (typeof x !== 'string' || !/^[0-9a-f]{4}$/.test(x)) throw errors.validation(field);
    return x;
  },
  positiveInt: (x, field) => {
    const n = typeof x === 'string' && x.trim() !== '' ? Number(x) : x;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) throw errors.validation(field);
    return n;
  },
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
    findPage: async (afterId, limit) =>
      rows
        .filter((r) => afterId === undefined || r.id > afterId)
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .slice(0, limit),
    create: async (input) => {
      const product = { id: String(rows.length + 1).padStart(4, '0'), ...input };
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
  assert.deepEqual(created, { id: '0001', name: 'Фільтр', price: 10, stock: 0 });
  assert.equal((await svc.list()).items.length, 1);
});

test('update без полів → validation; відсутній товар → notFound', async () => {
  const svc = make();
  await assert.rejects(() => svc.update('0001', {}), { code: 'VALIDATION_ERROR' });
  await assert.rejects(() => svc.update('0009', { name: 'x' }), { code: 'NOT_FOUND' });
});

test('remove відсутнього товару → notFound, наявного — видаляє', async () => {
  const svc = make();
  await svc.create({ name: 'A', price: 1 });
  await svc.remove('0001');
  await assert.rejects(() => svc.remove('0001'), { code: 'NOT_FOUND' });
});

test('помилки створює інжектована фабрика, не ядро', async () => {
  await assert.rejects(() => make().create({ name: 'x', price: -1 }), {
    code: 'VALIDATION_ERROR',
  });
});

async function seeded(count: number) {
  const repo = fakeRepo();
  const calls: Array<{ afterId: string | undefined; limit: number }> = [];
  const spy: ProductsRepository = {
    ...repo,
    findPage: (afterId, limit) => {
      calls.push({ afterId, limit });
      return repo.findPage(afterId, limit);
    },
  };
  const svc = createProductService({ products: spy, errors, validator });
  for (let i = 0; i < count; i++) await svc.create({ name: `P${i}`, price: 1 });
  return { svc, calls };
}

test('list: обхід за nextCursor дає всі елементи один раз у порядку id; остання сторінка → null', async () => {
  const { svc } = await seeded(7);
  const seen: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const page = await svc.list({ limit: 3, cursor });
    seen.push(...page.items.map((p) => p.id));
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor);
  assert.equal(pages, 3);
  assert.deepEqual(seen, ['0001', '0002', '0003', '0004', '0005', '0006', '0007']);
});

test('list: рівно limit елементів → nextCursor null (без зайвої порожньої сторінки)', async () => {
  const { svc } = await seeded(3);
  const page = await svc.list({ limit: 3 });
  assert.equal(page.items.length, 3);
  assert.equal(page.nextCursor, null);
});

test('list: до сховища йде limit+1 і afterId курсора; без параметрів — DEFAULT_LIMIT', async () => {
  const { svc, calls } = await seeded(10);
  await svc.list();
  assert.deepEqual(calls[0], { afterId: undefined, limit: DEFAULT_LIMIT + 1 });
  const first = await svc.list({ limit: '4' }); // рядок із query приймається
  await svc.list({ limit: 4, cursor: first.nextCursor });
  assert.deepEqual(calls[2], { afterId: '0004', limit: 5 });
});

test('list: некоректні limit/cursor → VALIDATION_ERROR (400), межа MAX_LIMIT приймається', async () => {
  const { svc } = await seeded(1);
  for (const limit of [0, -1, 1.5, 'abc', MAX_LIMIT + 1]) {
    await assert.rejects(svc.list({ limit }), { code: 'VALIDATION_ERROR' }, `limit=${limit}`);
  }
  assert.equal((await svc.list({ limit: MAX_LIMIT })).items.length, 1);
  for (const cursor of [
    '%%%',
    'abc',
    encodeURIComponent('v1:zzzz'),
    encodeURIComponent('v2:0001'),
    5,
  ]) {
    await assert.rejects(svc.list({ cursor }), { code: 'VALIDATION_ERROR' }, `cursor=${cursor}`);
  }
});
