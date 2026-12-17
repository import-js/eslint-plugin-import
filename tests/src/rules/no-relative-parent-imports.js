import { RuleTester } from '../rule-tester';
import rule from 'rules/no-relative-parent-imports';
import { parsers, test as _test, testFilePath } from '../utils';

const test = (def) => _test(Object.assign(def, {
  filename: testFilePath('./internal-modules/plugins/plugin2/index.js'),
  parser: parsers.BABEL_OLD,
}));

const workspace = {
  filename: testFilePath('monorepo/packages/nested-package/index.js'),
  settings: {
    'import/resolver': { node: { paths: [testFilePath('monorepo/packages'), testFilePath('.')] } },
    'import/internal-regex': '^internal-',
    'import/external-module-folders': ['node_modules', 'packages'],
  },
};

const ruleTester = new RuleTester();

ruleTester.run('no-relative-parent-imports', rule, {
  valid: [
    _test({
      ...workspace,
      code: 'import { foo } from "internal-utils"',
    }),
    test({
      code: 'import foo from "./internal.js"',
    }),
    test({
      code: 'import foo from "./app/index.js"',
    }),
    test({
      code: 'import foo from "package"',
    }),
    test({
      code: 'require("./internal.js")',
      options: [{ commonjs: true }],
    }),
    test({
      code: 'require("./app/index.js")',
      options: [{ commonjs: true }],
    }),
    test({
      code: 'require("package")',
      options: [{ commonjs: true }],
    }),
    test({
      code: 'import("./internal.js")',
    }),
    test({
      code: 'import("./app/index.js")',
    }),
    test({
      code: 'import(".")',
    }),
    test({
      code: 'import("path")',
    }),
    test({
      code: 'import("package")',
    }),
    test({
      code: 'import("@scope/package")',
    }),
  ],

  invalid: [
    // Both the package check and path resolution must share one resolver error.
    _test({
      ...workspace,
      settings: { ...workspace.settings, 'import/resolver': 'doesnt-exist' },
      code: 'import "../internal-utils"',
      errors: ['Resolve error: unable to load resolver "doesnt-exist".'],
    }),
    _test({
      ...workspace,
      code: 'import { foo } from "../internal-utils"',
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `../internal-utils` or consider making `../internal-utils` a package.',
        line: 1,
        column: 21,
      }],
    }),
    _test({
      ...workspace,
      code: 'import "internal-modules/test.js"',
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `internal-modules/test.js` or consider making `internal-modules/test.js` a package.',
        line: 1,
        column: 8,
      }],
    }),
    test({
      code: 'import foo from "../plugin.js"',
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `../plugin.js` or consider making `../plugin.js` a package.',
        line: 1,
        column: 17,
      }],
    }),
    test({
      code: 'require("../plugin.js")',
      options: [{ commonjs: true }],
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `../plugin.js` or consider making `../plugin.js` a package.',
        line: 1,
        column: 9,
      }],
    }),
    test({
      code: 'import("../plugin.js")',
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `../plugin.js` or consider making `../plugin.js` a package.',
        line: 1,
        column: 8,
      }],
    }),
    test({
      code: 'import foo from "./../plugin.js"',
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `./../plugin.js` or consider making `./../plugin.js` a package.',
        line: 1,
        column: 17,
      }],
    }),
    test({
      code: 'import foo from "../../api/service"',
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `../../api/service` or consider making `../../api/service` a package.',
        line: 1,
        column: 17,
      }],
    }),
    test({
      code: 'import("../../api/service")',
      errors: [{
        message: 'Relative imports from parent directories are not allowed. Please either pass what you\'re importing through at runtime (dependency injection), move `index.js` to same directory as `../../api/service` or consider making `../../api/service` a package.',
        line: 1,
        column: 8,
      }],
    }),
  ],
});
