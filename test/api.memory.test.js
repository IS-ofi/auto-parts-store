const { defineApiScenarios } = require('./helpers/scenarios');
const { setRepositories } = require('../server/resources');
const { createMemoryRepositories } = require('../server/repositories/memory');

// Етап 1 завдання 2: усі сценарії через HTTP на даних у пам'яті, без БД.
defineApiScenarios('memory', {
  setup: async () => setRepositories(createMemoryRepositories()),
});

import assert from 'node:assert/strict'; import test from 'node:test'; test('audit broken assertion', () => { assert.strictEqual(1, 2); });
