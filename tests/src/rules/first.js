import { test, getTSParsers, testVersion, parsers } from '../utils';
import fs from 'fs';
import path from 'path';

import { RuleTester, withoutAutofixOutput } from '../rule-tester';

const ruleTester = new RuleTester();
const rule = require('rules/first');

ruleTester.run('first', rule, {
  valid: [].concat(
    test({
      code: "import { x } from './foo'; import { y } from './bar';\
            export { x, y }",
    }),
    test({ code: "import { x } from 'foo'; import { y } from './bar'" }),
    test({ code: "import { x } from './foo'; import { y } from 'bar'" }),
    test({
      code: "import { x } from './foo'; import { y } from 'bar'",
      options: ['disable-absolute-first'],
    }),
    test({
      code: "'use directive';\
            import { x } from 'foo';",
    }),
    test({
      code: "const foo = require('foo');\
             const bar = require('./bar').bar;\
             const { baz } = require('baz');\
             require('side-effect');\
             const x = 1;",
      options: [{ includeRequires: true }],
    }),
    test({
      code: "'use directive';\
            const foo = require('foo');\
            const x = 1;",
      options: [{ includeRequires: true }],
    }),
    test({
      code: "const x = 1;\
             const foo = require('foo');",
    }),
    test({
      code: "const x = 1;\
             const foo = require('foo');",
      options: [{ includeRequires: false }],
    }),
    test({
      code: 'const x = 1;\
             const foo = require(foo);',
      options: [{ includeRequires: true }],
    }),
    test({
      code: "const x = 1;\
             function foo() { const bar = require('bar'); }",
      options: [{ includeRequires: true }],
    }),
    testVersion('>= 7', () => ({
      // issue #2210
      code: String(fs.readFileSync(path.join(__dirname, '../../files/component.html'))),
      parser: parsers.ANGULAR,
    })),
  ),
  invalid: [
    withoutAutofixOutput(test({
      code: "const x = 1;\
             const foo = require('foo');",
      options: [{ includeRequires: true }],
      errors: [{
        message: 'Require in body of module; reorder to top.',
      }],
    })),
    withoutAutofixOutput(test({
      code: "const x = 1;\
             const bar = require('./bar').bar;",
      options: [{ includeRequires: true }],
      errors: [{
        message: 'Require in body of module; reorder to top.',
      }],
    })),
    withoutAutofixOutput(test({
      code: "const x = 1;\
             require('foo');",
      options: [{ includeRequires: true }],
      errors: [{
        message: 'Require in body of module; reorder to top.',
      }],
    })),
    withoutAutofixOutput(test({
      code: "const x = 1;\
             const foo = require('foo');\
             const bar = require('bar');",
      options: ['absolute-first', { includeRequires: true }],
      errors: [
        { message: 'Require in body of module; reorder to top.' },
        { message: 'Require in body of module; reorder to top.' },
      ],
    })),
    test({
      code: "import { x } from './foo';\
              export { x };\
              import { y } from './bar';",
      errors: 1,
      output: "import { x } from './foo';\
              import { y } from './bar';\
              export { x };",
    }),
    test({
      code: "import { x } from './foo';\
              export { x };\
              import { y } from './bar';\
              import { z } from './baz';",
      errors: 2,
      output: "import { x } from './foo';\
              import { y } from './bar';\
              import { z } from './baz';\
              export { x };",
    }),
    test({
      code: "import { x } from './foo'; import { y } from 'bar'",
      options: ['absolute-first'],
      errors: 1,
    }),
    test({
      code: "import { x } from 'foo';\
              'use directive';\
              import { y } from 'bar';",
      errors: 1,
      output: "import { x } from 'foo';\
              import { y } from 'bar';\
              'use directive';",
    }),
    test({
      code: "var a = 1;\
              import { y } from './bar';\
              if (true) { x() };\
              import { x } from './foo';\
              import { z } from './baz';",
      errors: 3,
      output: "import { y } from './bar';\
              var a = 1;\
              if (true) { x() };\
              import { x } from './foo';\
              import { z } from './baz';",
    }),
    test({
      code: "if (true) { console.log(1) }import a from 'b'",
      errors: 1,
      output: "import a from 'b'\nif (true) { console.log(1) }",
    }),
  ],
});

context('TypeScript', function () {
  getTSParsers()
    .forEach((parser) => {
      const parserConfig = {
        parser,
        settings: {
          'import/parsers': { [parser]: ['.ts'] },
          'import/resolver': { 'eslint-import-resolver-typescript': true },
        },
      };

      ruleTester.run('order', rule, {
        valid: [
          test({
            code: `
              import y = require('bar');
              import { x } from 'foo';
              import z = require('baz');
            `,
            ...parserConfig,
          }),
        ],
        invalid: [
          test({
            code: `
              import { x } from './foo';
              import y = require('bar');
            `,
            options: ['absolute-first'],
            ...parserConfig,
            errors: [
              {
                message: 'Absolute imports should come before relative imports.',
              },
            ],
          }),
        ],
      });
    });
});
