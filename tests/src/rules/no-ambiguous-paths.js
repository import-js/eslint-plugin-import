import { test, testFilePath, testVersion } from '../utils';
import { RuleTester } from '../rule-tester';

const ruleTester = new RuleTester();
const rule = require('rules/no-ambiguous-paths');

// Both bar.js and bar/index.js exist.
const error = 'Ambiguous import "./bar". Use "./bar.js" for the file or "./bar/" for the directory.';

ruleTester.run('no-ambiguous-paths', rule, {
  valid: [
    test({ code: 'import "./bar.js"' }),
    test({ code: 'import "./bar/"' }),
    test({ code: 'import "./bar/index"' }),
    test({ code: 'import "./color"' }), // file only
    test({ code: 'import "./test-module"' }), // directory only
    test({ code: 'import "./missing"' }),
    test({
      code: 'import "./bar"',
      settings: { 'import/resolver': { node: { extensions: ['.jsx'] } } },
    }),
    test({
      // Both "./bar" and "./bar/" resolve to bar.jsx.
      code: 'import "./bar"',
      settings: { 'import/resolver': './foo-bar-resolver-v2' },
    }),
    test({ code: 'import "lodash"' }),
    test({ code: 'require("./bar")' }),
    test({ code: 'import "./bar"', options: [{ ignore: ['bar$'] }] }),
  ],
  invalid: [].concat(
    test({ code: 'import value from "./bar"', errors: [error] }),
    testVersion('>= 7', () => ({
      code: 'import("./bar")',
      parserOptions: { ecmaVersion: 2020 },
      errors: [error],
    })),
    test({ code: 'export * from "./bar"', settings: { 'import/resolver': 'webpack' }, errors: [error] }),
    test({ code: 'define(["./bar"], function () {})', options: [{ amd: true }], errors: [error] }),
    test({ code: 'require("./bar")', options: [{ commonjs: true }], errors: [error] }),
    test({
      code: 'import "./bar";\nrequire(`./bar`)',
      options: [{ esmodule: false, commonjs: true }],
      errors: [{ message: error, line: 2, column: 9 }],
    }),
    test({
      code: 'import "../bar"',
      filename: testFilePath('deep/main.js'),
      errors: ['Ambiguous import "../bar". Use "../bar.js" for the file or "../bar/" for the directory.'],
    }),
    test({
      code: 'import "./bar"',
      settings: { 'import/resolver': { node: { extensions: ['.json', '.js'] } } },
      errors: ['Ambiguous import "./bar". Use "./bar.json" for the file or "./bar/" for the directory.'],
    }),
  ),
});
