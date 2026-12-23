import { getTSParsers, parsers, test, tsVersionSatisfies, typescriptEslintParserSatisfies } from '../utils';

import { RuleTester } from '../rule-tester';
import rule from 'rules/exports-last';

const ruleTester = new RuleTester();

const error = (type) => ({
  message: 'Export statements should appear at the end of the file',
  type,
});

ruleTester.run('exports-last', rule, {
  valid: [
    ...getTSParsers().map((parser) => test({
      code: 'export interface Props { name: string } function label(props: Props) { return props.name }',
      options: [{ ignoreTypeExports: true }],
      parser,
    })),
    ...getTSParsers().map((parser) => test({
      code: 'export default interface Props { name: string } const label = "name";',
      options: [{ ignoreTypeExports: true }],
      parser,
    })),
    test({
      code: 'export type Props = { name: string }; function label(props: Props) { return props.name }',
      options: [{ ignoreTypeExports: true }],
      parser: parsers.BABEL_OLD || parsers.BABEL_NEW,
    }),
    // Empty file
    test({
      code: '// comment',
    }),
    test({
      // No exports
      code: `
        const foo = 'bar'
        const bar = 'baz'
      `,
    }),
    test({
      code: `
        const foo = 'bar'
        export {foo}
      `,
    }),
    test({
      code: `
        const foo = 'bar'
        export default foo
      `,
    }),
    // Only exports
    test({
      code: `
        export default foo
        export const bar = true
      `,
    }),
    test({
      code: `
        const foo = 'bar'
        export default foo
        export const bar = true
      `,
    }),
    // Multiline export
    test({
      code: `
        const foo = 'bar'
        export default function bar () {
          const very = 'multiline'
        }
        export const baz = true
      `,
    }),
    // Many exports
    test({
      code: `
        const foo = 'bar'
        export default foo
        export const so = 'many'
        export const exports = ':)'
        export const i = 'cant'
        export const even = 'count'
        export const how = 'many'
      `,
    }),
    // Export all
    test({
      code: `
        export * from './foo'
      `,
    }),
  ],
  invalid: [
    ...getTSParsers().map((parser) => test({
      code: 'export type Props = string; function label(props: Props) { return props }',
      parser,
      errors: [error('ExportNamedDeclaration')],
    })),
    ...getTSParsers().map((parser) => test({
      code: 'export const value = 1; export type Props = string; const label = value;',
      options: [{ ignoreTypeExports: true }],
      parser,
      errors: [error('ExportNamedDeclaration')],
    })),
    // Default export before variable declaration
    test({
      code: `
        export default 'bar'
        const bar = true
      `,
      errors: [error('ExportDefaultDeclaration')],
    }),
    // Named export before variable declaration
    test({
      code: `
        export const foo = 'bar'
        const bar = true
      `,
      errors: [error('ExportNamedDeclaration')],
    }),
    // Export all before variable declaration
    test({
      code: `
        export * from './foo'
        const bar = true
      `,
      errors: [error('ExportAllDeclaration')],
    }),
    // Many exports arround variable declaration
    test({
      code: `
        export default 'such foo many bar'
        export const so = 'many'
        const foo = 'bar'
        export const exports = ':)'
        export const i = 'cant'
        export const even = 'count'
        export const how = 'many'
      `,
      errors: [
        error('ExportDefaultDeclaration'),
        error('ExportNamedDeclaration'),
      ],
    }),
  ],
});

if (tsVersionSatisfies('>= 4.5') && typescriptEslintParserSatisfies('>= 5.7.0')) {
  const settings = { parser: parsers.TS_NEW, options: [{ ignoreTypeExports: true }] };
  ruleTester.run('exports-last', rule, {
    valid: [test({
      ...settings,
      code: 'export { type Props } from "./props"; const label = "name";',
    })],
    invalid: [test({
      ...settings,
      code: 'export { type Props, label } from "./props"; const other = "name";',
      errors: [error('ExportNamedDeclaration')],
    })],
  });
}
