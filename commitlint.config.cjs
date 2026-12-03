// .cjs: однаково працює і в commonjs-, і в ESM-пакеті (ESLint знає `module` для .cjs).
// Без extends: конфіг не залежить від пакетів, встановлених поруч (CI запускає commitlint через npx).
const TYPES = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
  'revert',
];

module.exports = {
  rules: {
    'type-empty': [2, 'never'],
    'type-enum': [2, 'always', TYPES],
    'type-case': [2, 'always', 'lower-case'],
    'subject-empty': [2, 'never'],
    'subject-full-stop': [2, 'never', '.'],
    'header-max-length': [2, 'always', 100],
  },
};
