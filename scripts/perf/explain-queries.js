'use strict';
// Запити, які реально виконують репозиторії (server/repositories/mongo/*) у сценаріях scenarios.js.
const { ObjectId } = require('mongodb');

const someIds = [
  '000000000000000000000001',
  '000000000000000000000002',
  '000000000000000000000003',
];

module.exports = [
  {
    name: 'products.list (весь каталог)',
    usedBy: 'GET /api/products',
    collection: 'products',
    filter: {},
  },
  {
    name: 'products.findByIds',
    usedBy: 'orderService.placeOrder',
    collection: 'products',
    filter: { _id: { $in: someIds.map((id) => new ObjectId(id)) } },
  },
  {
    name: 'products: умовне списання залишку',
    usedBy: 'orderRepository.place (stockFilter)',
    collection: 'products',
    filter: { _id: new ObjectId(someIds[0]), stock: { $gte: 1 } },
  },
  {
    name: 'orders.listByUserId',
    usedBy: 'GET /api/orders',
    collection: 'orders',
    filter: { userId: 'perf-user-1' },
    sort: { createdAt: -1 },
  },
  {
    name: 'orders: перевірка ідемпотентності',
    usedBy: 'orderRepository.place',
    collection: 'orders',
    filter: { userId: 'perf-user-1', idempotencyKey: 'k' },
  },
  {
    name: 'carts.getByUserId',
    usedBy: 'GET /api/cart',
    collection: 'carts',
    filter: { userId: 'perf-user-1' },
  },
  {
    name: 'wishlists.getByUserId',
    usedBy: 'GET /api/wishlist',
    collection: 'wishlists',
    filter: { userId: 'perf-user-1' },
  },
  {
    name: 'users.findByEmail',
    usedBy: 'POST /api/auth/login',
    collection: 'users',
    filter: { email: 'a@b.c' },
  },
];
