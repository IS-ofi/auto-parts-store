'use strict';
// Маршрути звірені з server/routes/*.js. Частки (weight) — гіпотеза про «типову роботу»:
// обґрунтуй їх у spec-task5.md. Функція викликається один раз перед тестом і підтягує реальні id.
const firstArray = (data) => {
  if (Array.isArray(data)) return data;
  return Object.values(data || {}).find(Array.isArray) || [];
};

module.exports = async function buildScenarios({ getJson }) {
  const ids = firstArray(await getJson('/api/products')).map((p) => p.id);
  if (ids.length === 0) throw new Error('Каталог порожній: спершу npm run perf:seed');
  const productId = () => ids[Math.floor(Math.random() * ids.length)];
  const USERS = Number(process.env.PERF_USERS || 2000);
  const user = () => `perf-user-${1 + Math.floor(Math.random() * USERS)}`;

  const all = [
    { name: 'catalog-list', weight: 35, method: 'GET', path: '/api/products' },
    {
      name: 'cart-get',
      weight: 15,
      method: 'GET',
      path: `/api/cart?userId=perf-user-{int:1:${USERS}}`,
    },
    {
      name: 'cart-add',
      weight: 15,
      method: 'POST',
      path: '/api/cart',
      body: () => ({ userId: user(), productId: productId(), quantity: 1 }),
    },
    {
      name: 'wishlist-get',
      weight: 5,
      method: 'GET',
      path: `/api/wishlist?userId=perf-user-{int:1:${USERS}}`,
    },
    {
      name: 'wishlist-toggle',
      weight: 5,
      method: 'POST',
      path: '/api/wishlist',
      body: () => ({ userId: user(), productId: productId() }),
    },
    {
      // Списує залишки: seed-bulk дає великий stock; інакше піде 409 INSUFFICIENT_STOCK.
      name: 'order-place',
      weight: 10,
      method: 'POST',
      path: '/api/orders',
      headers: { 'Idempotency-Key': '{uuid}' },
      body: () => ({ userId: user(), items: [{ productId: productId(), quantity: 1 }] }),
    },
    {
      name: 'orders-list',
      weight: 15,
      method: 'GET',
      path: `/api/orders?userId=perf-user-{int:1:${USERS}}`,
    },
  ];
  // PERF_SKIP=order-place,cart-add — виключити сценарії (напр. у --static: залишки seed малі).
  const skip = (process.env.PERF_SKIP || '').split(',');
  return all.filter((s) => !skip.includes(s.name));
};
