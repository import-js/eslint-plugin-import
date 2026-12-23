import findLastIndex from 'array.prototype.findlastindex';

import docsUrl from '../docsUrl';

function isNonExportStatement({ type }) {
  return type !== 'ExportDefaultDeclaration'
    && type !== 'ExportNamedDeclaration'
    && type !== 'ExportAllDeclaration';
}

function isTypeExport({ declaration, exportKind, specifiers }) {
  if (declaration && (declaration.type === 'TSInterfaceDeclaration' || declaration.type === 'TSTypeAliasDeclaration')) {
    return true;
  }
  return exportKind === 'type'
    || specifiers && specifiers.length > 0 && specifiers.every((specifier) => specifier.exportKind === 'type');
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      category: 'Style guide',
      description: 'Ensure all exports appear after other statements.',
      url: docsUrl('exports-last'),
    },
    schema: [{
      type: 'object',
      properties: {
        ignoreTypeExports: { type: 'boolean' },
      },
      additionalProperties: false,
    }],
  },

  create(context) {
    const { ignoreTypeExports = false } = context.options[0] || {};
    return {
      Program({ body }) {
        const lastNonExportStatementIndex = findLastIndex(body, isNonExportStatement);

        if (lastNonExportStatementIndex !== -1) {
          body.slice(0, lastNonExportStatementIndex).forEach((node) => {
            if (!isNonExportStatement(node) && !(ignoreTypeExports && isTypeExport(node))) {
              context.report({
                node,
                message: 'Export statements should appear at the end of the file',
              });
            }
          });
        }
      },
    };
  },
};
