import { basename } from 'path';
import moduleVisitor, { makeOptionsSchema } from 'eslint-module-utils/moduleVisitor';
import resolve from 'eslint-module-utils/resolve';
import docsUrl from '../docsUrl';

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      category: 'Static analysis',
      description: 'Forbid relative imports that could refer to both a file and a directory.',
      url: docsUrl('no-ambiguous-paths'),
    },
    schema: [makeOptionsSchema()],
  },

  create(context) {
    return moduleVisitor((source, node, moduleSystem) => {
      const { value } = source;
      const isRelative = value.startsWith('./') || value.startsWith('../');
      if (!isRelative || value.endsWith('/')) {
        return;
      }

      const file = resolve(value, context, moduleSystem);
      const name = basename(value);
      const filename = file && basename(file);
      if (!filename || !filename.startsWith(`${name}.`)) {
        return;
      }

      const directory = resolve(`${value}/`, context, moduleSystem);
      if (directory && directory !== file) {
        const extension = filename.slice(name.length);
        context.report({
          node: source,
          message: `Ambiguous import "${value}". Use "${value}${extension}" for the file or "${value}/" for the directory.`,
        });
      }
    }, context.options[0]);
  },
};
