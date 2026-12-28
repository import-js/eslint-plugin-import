import minimatch from 'minimatch';
import path from 'path';

import resolve from 'eslint-module-utils/resolve';
import importType from '../core/importType';
import moduleVisitor from 'eslint-module-utils/moduleVisitor';
import docsUrl from '../docsUrl';

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      category: 'Static analysis',
      description: 'Forbid importing the submodules of other modules.',
      url: docsUrl('no-internal-modules'),
    },

    schema: [
      {
        anyOf: [
          {
            type: 'object',
            properties: {
              allow: {
                type: 'array',
                items: {
                  type: 'string',
                },
              },
            },
            additionalProperties: false,
          },
          {
            type: 'object',
            properties: {
              forbid: {
                type: 'array',
                items: {
                  type: 'string',
                },
              },
            },
            additionalProperties: false,
          },
        ],
      },
    ],
  },

  create: function noReachingInside(context) {
    const options = context.options[0] || {};
    const allowRegexps = (options.allow || []).map((p) => minimatch.makeRe(p));
    const forbidRegexps = (options.forbid || []).map((p) => minimatch.makeRe(p));

    // minimatch patterns are expected to use / path separators, like import
    // statements, so normalize paths to use the same
    function normalizeSep(somePath) {
      return somePath.split('\\').join('/');
    }

    function toSteps(somePath) {
      return normalizeSep(somePath)
        .split('/')
        .filter((step) => step && step !== '.')
        .reduce((acc, step) => {
          if (step === '..') {
            return acc.slice(0, -1);
          }
          return acc.concat(step);
        }, []);
    }

    function matchesImportPath(importPath, steps, matches) {
      const justSteps = steps.join('/');
      if (matches(justSteps) || matches(`/${justSteps}`)) { return true; }

      const specifier = normalizeSep(importPath);
      if (!(/^\.\.?\//).test(specifier)) { return false; }

      // Keep the relative prefix for patterns such as "./**", after resolving
      // any ".." segments that might take the import outside this directory.
      const relative = path.posix.normalize(specifier);
      return matches(relative === '..' || relative.indexOf('../') === 0 ? relative : `./${relative}`);
    }

    // test if reaching to this destination is allowed
    function reachingAllowed(importPath) {
      return allowRegexps.some((re) => re.test(importPath));
    }

    // test if reaching to this destination is forbidden
    function reachingForbidden(importPath) {
      return forbidRegexps.some((re) => re.test(importPath));
    }

    function isAllowViolation(importPath, moduleSystem) {
      const steps = toSteps(importPath);

      const nonScopeSteps = steps.filter((step) => step.indexOf('@') !== 0);
      if (nonScopeSteps.length <= 1) { return false; }

      // before trying to resolve, see if the raw import (with relative
      // segments resolved) matches an allowed pattern
      if (matchesImportPath(importPath, steps, reachingAllowed)) { return false; }

      // if the import statement doesn't match directly, try to match the
      // resolved path if the import is resolvable
      const resolved = resolve(importPath, context, moduleSystem);
      if (!resolved || reachingAllowed(normalizeSep(resolved))) { return false; }

      // this import was not allowed by the allowed paths, and reaches
      // so it is a violation
      return true;
    }

    function isForbidViolation(importPath, moduleSystem) {
      const steps = toSteps(importPath);

      // before trying to resolve, see if the raw import (with relative
      // segments resolved) matches a forbidden pattern
      if (matchesImportPath(importPath, steps, reachingForbidden)) { return true; }

      // if the import statement doesn't match directly, try to match the
      // resolved path if the import is resolvable
      const resolved = resolve(importPath, context, moduleSystem);
      if (resolved && reachingForbidden(normalizeSep(resolved))) { return true; }

      // this import was not forbidden by the forbidden paths so it is not a violation
      return false;
    }

    // find a directory that is being reached into, but which shouldn't be
    const isReachViolation = options.forbid ? isForbidViolation : isAllowViolation;

    function checkImportForReaching(importPath, node, moduleSystem) {
      const potentialViolationTypes = ['parent', 'index', 'sibling', 'external', 'internal'];
      if (
        potentialViolationTypes.indexOf(importType(importPath, context)) !== -1
        && isReachViolation(importPath, moduleSystem)
      ) {
        context.report({
          node,
          message: `Reaching to "${importPath}" is not allowed.`,
        });
      }
    }

    return moduleVisitor(
      (source, node, moduleSystem) => {
        checkImportForReaching(source.value, source, moduleSystem);
      },
      { commonjs: true },
    );
  },
};
