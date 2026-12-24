import { test, SYNTAX_CASES, getTSParsers, parsers } from '../utils';

import { RuleTester } from '../rule-tester';

const ruleTester = new RuleTester();
const rule = require('rules/no-deprecated');

ruleTester.run('no-deprecated', rule, {
  valid: [
    test({ code: "import { x } from './fake' " }),
    test({ code: "import bar from './bar'" }),

    test({ code: "import { fine } from './deprecated'" }),
    test({ code: "import { _undocumented } from './deprecated'" }),

    test({
      code: "import { fn } from './deprecated'",
      settings: { 'import/docstyle': ['tomdoc'] },
    }),

    test({
      code: "import { fine } from './tomdoc-deprecated'",
      settings: { 'import/docstyle': ['tomdoc'] },
    }),
    test({
      code: "import { _undocumented } from './tomdoc-deprecated'",
      settings: { 'import/docstyle': ['tomdoc'] },
    }),

    // naked namespace is fine
    test({ code: "import * as depd from './deprecated'" }),
    test({ code: "import * as depd from './deprecated'; console.log(depd.fine())" }),
    test({ code: "import { deepDep } from './deep-deprecated'" }),
    test({ code: "import { deepDep } from './deep-deprecated'; console.log(deepDep.fine())" }),

    // redefined
    test({
      code: "import { deepDep } from './deep-deprecated'; function x(deepDep) { console.log(deepDep.MY_TERRIBLE_ACTION) }",
    }),

    ...SYNTAX_CASES,
  ],
  invalid: [

    // reports on parse errors even without specifiers
    test({ code: "import './malformed.js'", errors: 1 }),

    test({
      code: "import { fn } from './deprecated'",
      errors: ["Deprecated: please use 'x' instead."],
    }),

    test({
      code: "import TerribleClass from './deprecated'",
      errors: ['Deprecated: this is awful, use NotAsBadClass.'],
    }),

    // default export via identifier reference to a locally-deprecated binding
    test({
      code: "import Button from './deprecated-default-indirect'",
      errors: ['Deprecated: Use the new one'],
    }),

    test({
      code: "import { MY_TERRIBLE_ACTION } from './deprecated'",
      errors: ['Deprecated: please stop sending/handling this action type.'],
    }),

    test({
      code: "import { fn } from './deprecated'",
      settings: { 'import/docstyle': ['jsdoc', 'tomdoc'] },
      errors: ["Deprecated: please use 'x' instead."],
    }),

    test({
      code: "import { fn } from './tomdoc-deprecated'",
      settings: { 'import/docstyle': ['tomdoc'] },
      errors: ['Deprecated: This function is terrible.'],
    }),

    test({
      code: "import TerribleClass from './tomdoc-deprecated'",
      settings: { 'import/docstyle': ['tomdoc'] },
      errors: ['Deprecated: this is awful, use NotAsBadClass.'],
    }),

    test({
      code: "import { MY_TERRIBLE_ACTION } from './tomdoc-deprecated'",
      settings: { 'import/docstyle': ['tomdoc'] },
      errors: ['Deprecated: Please stop sending/handling this action type.'],
    }),

    // ignore redeclares
    test({
      code: "import { MY_TERRIBLE_ACTION } from './deprecated'; function shadow(MY_TERRIBLE_ACTION) { console.log(MY_TERRIBLE_ACTION); }",
      errors: ['Deprecated: please stop sending/handling this action type.'],
    }),

    // ignore non-deprecateds
    test({
      code: "import { MY_TERRIBLE_ACTION, fine } from './deprecated'; console.log(fine)",
      errors: ['Deprecated: please stop sending/handling this action type.'],
    }),

    // reflag on subsequent usages
    test({
      code: "import { MY_TERRIBLE_ACTION } from './deprecated'; console.log(MY_TERRIBLE_ACTION)",
      errors: [
        { type: 'ImportSpecifier', message: 'Deprecated: please stop sending/handling this action type.' },
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),

    // don't flag other members
    test({
      code: "import { MY_TERRIBLE_ACTION } from './deprecated'; console.log(someOther.MY_TERRIBLE_ACTION)",
      errors: [
        { type: 'ImportSpecifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),

    // flag it even with members
    test({
      code: "import { MY_TERRIBLE_ACTION } from './deprecated'; console.log(MY_TERRIBLE_ACTION.whatever())",
      errors: [
        { type: 'ImportSpecifier', message: 'Deprecated: please stop sending/handling this action type.' },
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),

    // works for function calls too
    test({
      code: "import { MY_TERRIBLE_ACTION } from './deprecated'; console.log(MY_TERRIBLE_ACTION(this, is, the, worst))",
      errors: [
        { type: 'ImportSpecifier', message: 'Deprecated: please stop sending/handling this action type.' },
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),

    // deprecated full module
    test({
      code: "import Thing from './deprecated-file'",
      errors: [
        { type: 'ImportDeclaration', message: 'Deprecated: this module is the worst.' },
      ],
    }),

    // don't flag as part of other member expressions
    test({
      code: "import Thing from './deprecated-file'; console.log(other.Thing)",
      errors: [
        { type: 'ImportDeclaration', message: 'Deprecated: this module is the worst.' },
      ],
    }),

    // namespace following
    test({
      code: "import * as depd from './deprecated'; console.log(depd.MY_TERRIBLE_ACTION)",
      errors: [
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),
    test({
      code: "import * as deep from './deep-deprecated'; console.log(deep.deepDep.MY_TERRIBLE_ACTION)",
      errors: [
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),
    test({
      code: "import { deepDep } from './deep-deprecated'; console.log(deepDep.MY_TERRIBLE_ACTION)",
      errors: [
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),
    test({
      code: "import { deepDep } from './deep-deprecated'; function x(deepNDep) { console.log(deepDep.MY_TERRIBLE_ACTION) }",
      errors: [
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),
  ],
});

ruleTester.run('no-deprecated: hoisting', rule, {
  valid: [

    test({
      code: "function x(deepDep) { console.log(deepDep.MY_TERRIBLE_ACTION) } import { deepDep } from './deep-deprecated'",
    }),

  ],

  invalid: [

    test({
      code: "console.log(MY_TERRIBLE_ACTION); import { MY_TERRIBLE_ACTION } from './deprecated'",
      errors: [
        { type: 'Identifier', message: 'Deprecated: please stop sending/handling this action type.' },
        { type: 'ImportSpecifier', message: 'Deprecated: please stop sending/handling this action type.' },
      ],
    }),

  ],
});

describe('TypeScript', function () {
  getTSParsers().forEach((parser) => {
    const parserConfig = {
      parser,
      settings: {
        'import/parsers': { [parser]: ['.ts'] },
        'import/resolver': { 'eslint-import-resolver-typescript': true },
      },
    };

    ruleTester.run(parser, rule, {
      valid: [
        test({
          code: 'import * as hasDeprecated from \'./ts-deprecated.ts\'',
          ...parserConfig,
        }),
        test({
          code: 'import { NotDeprecatedSandwichClass } from \'./ts-deprecated.ts\'',
          ...parserConfig,
        }),
        test({
          code: `
            import someDeprecatedDefault, { someDeprecated } from './ts-deprecated-overloads';
            import * as overloads from './ts-deprecated-overloads';
            console.log(someDeprecatedDefault([]), someDeprecated([]), overloads.someDeprecated([]));
          `,
          ...parserConfig,
        }),
        test({
          code: `
            import someDeprecated, { someDeprecatedMember } from './ts-deprecated-overloads-export-assign';
            console.log(someDeprecated([]), someDeprecatedMember([]));
          `,
          ...parserConfig,
        }),
      ],
      invalid: [].concat(
        test({
          code: 'import { foo } from \'./ts-deprecated.ts\'; console.log(foo())',
          errors: [
            { type: 'ImportSpecifier', message: 'Deprecated: don\'t use this!' },
            { type: 'Identifier', message: 'Deprecated: don\'t use this!' },
          ],
          ...parserConfig,
        }),
        test({
          code: 'import { deprecatedImplementation } from \'./ts-deprecated.ts\'',
          errors: [
            { type: 'ImportSpecifier', message: 'Deprecated: don\'t use any overload of this!' },
          ],
          ...parserConfig,
        }),
        test({
          code: 'import { DeprecatedClass } from \'./ts-deprecated.ts\'',
          errors: [
            { type: 'ImportSpecifier', message: 'Deprecated: don\'t use this class!' },
          ],
          ...parserConfig,
        }),
        test({
          code: 'import DeprecatedDefaultClass from \'./ts-deprecated.ts\'',
          errors: [
            { type: 'ImportDefaultSpecifier', message: 'Deprecated: don\'t use this default class!' },
          ],
          ...parserConfig,
        }),
        test({
          code: 'import { DeprecatedBetweenClass } from \'./ts-deprecated.ts\'',
          errors: [
            { type: 'ImportSpecifier', message: 'Deprecated: don\'t use this between class!' },
          ],
          ...parserConfig,
        }),
        test({
          code: 'import { allDeprecatedMember } from \'./ts-deprecated-overloads-export-assign\'; console.log(allDeprecatedMember(1))',
          errors: [
            { type: 'ImportSpecifier', message: 'Deprecated: don\'t use the last overload!' },
            { type: 'Identifier', message: 'Deprecated: don\'t use the last overload!' },
          ],
          ...parserConfig,
        }),
        // the old parser has another type for functions without a body, which is not seen as an export
        parser === parsers.TS_OLD ? [] : test({
          code: 'import { allDeprecated } from \'./ts-deprecated-overloads\'; console.log(allDeprecated(1))',
          errors: [
            { type: 'ImportSpecifier', message: 'Deprecated: don\'t use the last overload!' },
            { type: 'Identifier', message: 'Deprecated: don\'t use the last overload!' },
          ],
          ...parserConfig,
        }),
      ),
    });
  });
});
