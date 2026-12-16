// Composition root каталогу: єдине місце, де ядро (packages/catalog) зв'язується з реалізаціями.
const { createProductService } = require('../../packages/catalog');
const { repos } = require('../resources');
const errors = require('../errors');
const validator = require('../validation');

// repos() доступні лише після initResources() (старт сервера/тестів), а цей модуль підключається
// раніше. Тому репозиторій делегує виклики ліниво, у момент запиту (див. adr13).
const products = {
  findPage: (afterId, limit) => repos().products.findPage(afterId, limit),
  create: (input) => repos().products.create(input),
  update: (id, patch) => repos().products.update(id, patch),
  remove: (id) => repos().products.remove(id),
};

module.exports = createProductService({ products, errors, validator });
