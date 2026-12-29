/**
 * @fileOverview Ensures that modules contain exports and/or all
 * modules are consumed within other modules.
 * @author René Fermann
 */

import {
  getCWD,
  getPhysicalFilename,
} from 'eslint-module-utils/contextCompat';
import { getFileExtensions } from 'eslint-module-utils/ignore';
import resolve from 'eslint-module-utils/resolve';
import visit from 'eslint-module-utils/visit';
import { dirname, join } from 'path';
import readPkgUp from 'eslint-module-utils/readPkgUp';
import values from 'object.values';
import includes from 'array-includes';
import flatMap from 'array.prototype.flatmap';

import ExportMapBuilder from '../exportMap/builder';
import recursivePatternCapture from '../exportMap/patternCapture';
import listFilesToProcess from '../core/listFilesToProcess';
import docsUrl from '../docsUrl';

const EXPORT_DEFAULT_DECLARATION = 'ExportDefaultDeclaration';
const EXPORT_NAMED_DECLARATION = 'ExportNamedDeclaration';
const EXPORT_ALL_DECLARATION = 'ExportAllDeclaration';
const IMPORT_DECLARATION = 'ImportDeclaration';
const IMPORT_NAMESPACE_SPECIFIER = 'ImportNamespaceSpecifier';
const IMPORT_DEFAULT_SPECIFIER = 'ImportDefaultSpecifier';
const VARIABLE_DECLARATION = 'VariableDeclaration';
const FUNCTION_DECLARATION = 'FunctionDeclaration';
const CLASS_DECLARATION = 'ClassDeclaration';
const IDENTIFIER = 'Identifier';
const OBJECT_PATTERN = 'ObjectPattern';
const ARRAY_PATTERN = 'ArrayPattern';
const TS_INTERFACE_DECLARATION = 'TSInterfaceDeclaration';
const TS_TYPE_ALIAS_DECLARATION = 'TSTypeAliasDeclaration';
const TS_ENUM_DECLARATION = 'TSEnumDeclaration';
const DEFAULT = 'default';

function forEachDeclarationIdentifier(declaration, cb) {
  if (declaration) {
    const isTypeDeclaration = declaration.type === TS_INTERFACE_DECLARATION
      || declaration.type === TS_TYPE_ALIAS_DECLARATION
      || declaration.type === TS_ENUM_DECLARATION;

    if (
      declaration.type === FUNCTION_DECLARATION
      || declaration.type === CLASS_DECLARATION
      || isTypeDeclaration
    ) {
      cb(declaration.id.name, isTypeDeclaration);
    } else if (declaration.type === VARIABLE_DECLARATION) {
      declaration.declarations.forEach(({ id }) => {
        if (id.type === OBJECT_PATTERN) {
          recursivePatternCapture(id, (pattern) => {
            if (pattern.type === IDENTIFIER) {
              cb(pattern.name, false);
            }
          });
        } else if (id.type === ARRAY_PATTERN) {
          id.elements.forEach(({ name }) => {
            cb(name, false);
          });
        } else {
          cb(id.name, false);
        }
      });
    }
  }
}

/**
 * List of imports per file.
 *
 * Represented by a two-level Map to a Set of identifiers. The upper-level Map
 * keys are the paths to the modules containing the imports, while the
 * lower-level Map keys are the paths to the files which are being imported
 * from. Lastly, the Set of identifiers contains either names being imported
 * or a special AST node name listed above (e.g ImportDefaultSpecifier).
 *
 * For example, if we have a file named foo.js containing:
 *
 *   import { o2 } from './bar.js';
 *
 * Then we will have a structure that looks like:
 *
 *   Map { 'foo.js' => Map { 'bar.js' => Set { 'o2' } } }
 *
 * @type {Map<string, Map<string, Set<string>>>}
 */
const importList = new Map();

// File -> explicit exported names. Star re-exports are tracked as import edges.
const exportList = new Map();

// The reverse of importList, including names forwarded through star re-exports.
const importers = new Map();

function addImport(imports, target, name) {
  if (!target) { return; }
  let specifiers = imports.get(target);
  if (!specifiers) {
    specifiers = new Set();
    imports.set(target, specifiers);
  }
  specifiers.add(name === DEFAULT ? IMPORT_DEFAULT_SPECIFIER : name);
}

function setImports(file, imports) {
  const previous = importList.get(file);
  if (previous) {
    previous.forEach((_, target) => {
      const targetImporters = importers.get(target);
      targetImporters.delete(file);
      if (!targetImporters.size) { importers.delete(target); }
    });
  }
  imports.forEach((specifiers, target) => {
    let targetImporters = importers.get(target);
    if (!targetImporters) {
      targetImporters = new Map();
      importers.set(target, targetImporters);
    }
    targetImporters.set(file, specifiers);
  });
  importList.set(file, imports);
}

const visitorKeyMap = new Map();

/** @type {Set<string>} */
const ignoredFiles = new Set();
const filesOutsideSrc = new Set();

const isNodeModule = (path) => (/\/(node_modules)\//).test(path);

/**
 * read all files matching the patterns in src and ignoreExports
 *
 * return all files matching src pattern, which are not matching the ignoreExports pattern
 * @type {(src: string, ignoreExports: string, context: import('eslint').Rule.RuleContext) => Set<string>}
 */
function resolveFiles(src, ignoreExports, context) {
  const extensions = Array.from(getFileExtensions(context.settings));

  const cwd = getCWD(context);

  const srcFileList = listFilesToProcess(src, extensions, { cwd });

  // prepare list of ignored files
  const ignoredFilesList = listFilesToProcess(ignoreExports, extensions, { cwd });

  // The modern api will return a list of file paths, rather than an object
  if (ignoredFilesList.length && typeof ignoredFilesList[0] === 'string') {
    ignoredFilesList.forEach((filename) => ignoredFiles.add(filename));
  } else {
    ignoredFilesList.forEach(({ filename }) => ignoredFiles.add(filename));
  }

  // prepare list of source files, don't consider files from node_modules
  const resolvedFiles = srcFileList.length && typeof srcFileList[0] === 'string'
    ? srcFileList.filter((filePath) => !isNodeModule(filePath))
    : flatMap(srcFileList, ({ filename }) => isNodeModule(filename) ? [] : filename);

  return new Set(resolvedFiles);
}

/**
 * parse all source files and build up 2 maps containing the existing imports and exports
 */
const prepareImportsAndExports = (srcFiles, context) => {
  srcFiles.forEach((file) => {
    const exports = new Set();
    const imports = new Map();
    const currentExports = ExportMapBuilder.get(file, context);
    if (currentExports) {
      const {
        dependencies,
        reexports,
        imports: localImportList,
        namespace,
        visitorKeys,
      } = currentExports;

      visitorKeyMap.set(file, visitorKeys);
      dependencies.forEach((getDependency) => {
        const dependency = getDependency();
        if (dependency) {
          addImport(imports, dependency.path, EXPORT_ALL_DECLARATION);
        }
      });

      reexports.forEach((value, key) => {
        exports.add(key);
        const reexport = value.getImport();
        if (reexport) {
          addImport(imports, reexport.path, value.local);
        }
      });

      localImportList.forEach((value, target) => {
        if (isNodeModule(target)) { return; }
        value.declarations.forEach(({ importedSpecifiers }) => {
          importedSpecifiers.forEach((specifier) => addImport(imports, target, specifier));
        });
      });

      namespace.forEach((_, name) => exports.add(name));
    }

    setImports(file, imports);
    exportList.set(file, exports);
  });
};

const getSrc = (src) => {
  if (src) {
    return src;
  }
  return [process.cwd()];
};

/**
 * prepare the lists of existing imports and exports - should only be executed once at
 * the start of a new eslint run
 */
/** @type {Set<string>} */
let srcFiles;
let lastPrepareKey;
const doPreparation = (src, ignoreExports, context) => {
  const prepareKey = JSON.stringify({
    src: Array.from(src || []).sort(),
    ignoreExports: Array.from(ignoreExports || []).sort(),
    extensions: Array.from(getFileExtensions(context.settings)).sort(),
  });
  if (prepareKey === lastPrepareKey) {
    return;
  }

  importList.clear();
  importers.clear();
  exportList.clear();
  ignoredFiles.clear();
  filesOutsideSrc.clear();

  srcFiles = resolveFiles(getSrc(src), ignoreExports, context);
  prepareImportsAndExports(srcFiles, context);
  lastPrepareKey = prepareKey;
};

const fileIsInPkg = (file) => {
  const { path, pkg } = readPkgUp({ cwd: file });
  if (!path || !pkg || pkg.private === true) { return false; }

  const basePath = dirname(path);

  const checkPkgFieldString = (pkgField) => {
    if (join(basePath, pkgField) === file) {
      return true;
    }
  };

  const checkPkgFieldObject = (pkgField) => {
    const pkgFieldFiles = flatMap(values(pkgField), (value) => typeof value === 'boolean' ? [] : join(basePath, value));

    if (includes(pkgFieldFiles, file)) {
      return true;
    }
  };

  const checkPkgField = (pkgField) => {
    if (typeof pkgField === 'string') {
      return checkPkgFieldString(pkgField);
    }

    if (typeof pkgField === 'object') {
      return checkPkgFieldObject(pkgField);
    }
  };

  if (pkg.bin) {
    if (checkPkgField(pkg.bin)) {
      return true;
    }
  }

  if (pkg.browser) {
    if (checkPkgField(pkg.browser)) {
      return true;
    }
  }

  if (pkg.main) {
    if (checkPkgFieldString(pkg.main)) {
      return true;
    }
  }

  return false;
};

const isExportUsed = (file, name) => {
  const key = name === DEFAULT ? IMPORT_DEFAULT_SPECIFIER : name;
  const reachable = new Set([file]);
  for (const target of reachable) {
    const targetImporters = importers.get(target);
    if (!targetImporters) { continue; }

    for (const [importer, specifiers] of targetImporters) {
      if (specifiers.has(key) || specifiers.has(IMPORT_NAMESPACE_SPECIFIER)) {
        return true;
      }

      // A star re-export does not forward default or override an explicit export.
      if (
        key !== IMPORT_DEFAULT_SPECIFIER
        && specifiers.has(EXPORT_ALL_DECLARATION)
        && !reachable.has(importer)
        && !exportList.get(importer).has(name)
      ) {
        if (ignoredFiles.has(importer) || fileIsInPkg(importer)) {
          return true;
        }
        reachable.add(importer);
      }
    }
  }
  return false;
};

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      category: 'Helpful warnings',
      description: 'Forbid modules without exports, or exports without matching import in another module.',
      url: docsUrl('no-unused-modules'),
    },
    schema: [{
      properties: {
        src: {
          description: 'files/paths to be analyzed (only for unused exports)',
          type: 'array',
          uniqueItems: true,
          items: {
            type: 'string',
            minLength: 1,
          },
        },
        ignoreExports: {
          description: 'files/paths for which unused exports will not be reported (e.g module entry points)',
          type: 'array',
          uniqueItems: true,
          items: {
            type: 'string',
            minLength: 1,
          },
        },
        missingExports: {
          description: 'report modules without any exports',
          type: 'boolean',
        },
        unusedExports: {
          description: 'report exports without any usage',
          type: 'boolean',
        },
        ignoreUnusedTypeExports: {
          description: 'ignore type exports without any usage',
          type: 'boolean',
        },
      },
      anyOf: [
        {
          properties: {
            unusedExports: { enum: [true] },
            src: {
              minItems: 1,
            },
          },
          required: ['unusedExports'],
        },
        {
          properties: {
            missingExports: { enum: [true] },
          },
          required: ['missingExports'],
        },
      ],
    }],
  },

  create(context) {
    const {
      src,
      ignoreExports = [],
      missingExports,
      unusedExports,
      ignoreUnusedTypeExports,
    } = context.options[0] || {};

    if (unusedExports) {
      doPreparation(src, ignoreExports, context);
    }

    const file = getPhysicalFilename(context);

    const checkExportPresence = (node) => {
      if (!missingExports) {
        return;
      }

      if (ignoredFiles.has(file)) {
        return;
      }

      if (!exportList.get(file).size) {
        // node.body[0] is undefined when the file contains only comments.
        context.report(node.body[0] || node, 'No exports found');
      }
    };

    const checkUsage = (node, exportedValue, isTypeExport) => {
      if (!unusedExports) {
        return;
      }

      if (isTypeExport && ignoreUnusedTypeExports) {
        return;
      }

      if (ignoredFiles.has(file)) {
        return;
      }

      if (fileIsInPkg(file)) {
        return;
      }

      if (filesOutsideSrc.has(file)) {
        return;
      }

      // make sure file to be linted is included in source files
      if (!srcFiles.has(file)) {
        srcFiles = resolveFiles(getSrc(src), ignoreExports, context);
        if (!srcFiles.has(file)) {
          filesOutsideSrc.add(file);
          return;
        }
      }

      if (!isExportUsed(file, exportedValue)) {
        const name = exportedValue === IMPORT_DEFAULT_SPECIFIER ? DEFAULT : exportedValue;
        context.report(node, `exported declaration '${name}' not used within other modules`);
      }
    };

    const updateExportUsage = (node) => {
      const exports = new Set();

      node.body.forEach(({ type, declaration, specifiers, exported }) => {
        if (type === EXPORT_DEFAULT_DECLARATION) {
          exports.add(DEFAULT);
        }
        if (type === EXPORT_NAMED_DECLARATION) {
          specifiers.forEach(({ exported }) => {
            if (exported) { exports.add(exported.name || exported.value); }
          });
          forEachDeclarationIdentifier(declaration, (name) => exports.add(name));
        }
        if (type === EXPORT_ALL_DECLARATION && exported) {
          exports.add(exported.name || exported.value);
        }
      });
      exportList.set(file, exports);
    };

    /**
     * Refresh the dependency snapshot when an editor lints a changed module.
     */
    const updateImportUsage = (node) => {
      if (!unusedExports) {
        return;
      }

      const imports = new Map();

      function processDynamicImport(source) {
        if (source.type === 'Literal') {
          addImport(imports, resolve(source.value, context), IMPORT_NAMESPACE_SPECIFIER);
        }
      }

      visit(node, visitorKeyMap.get(file), {
        ImportExpression(child) {
          processDynamicImport(child.source);
        },
        CallExpression(child) {
          if (child.callee.type === 'Import') {
            processDynamicImport(child.arguments[0]);
          }
        },
      });

      node.body.forEach(({ type, specifiers, source, exported }) => {
        if (!source) { return; }

        const target = resolve(source.value, context);
        if (!target || isNodeModule(target)) { return; }

        if (type === EXPORT_ALL_DECLARATION) {
          addImport(
            imports,
            target,
            exported ? IMPORT_NAMESPACE_SPECIFIER : EXPORT_ALL_DECLARATION,
          );
        } else if (type === EXPORT_NAMED_DECLARATION) {
          specifiers.forEach(({ local }) => {
            addImport(imports, target, local ? local.name || local.value : IMPORT_NAMESPACE_SPECIFIER);
          });
        } else if (type === IMPORT_DECLARATION) {
          specifiers.forEach(({ type: specifierType, imported }) => {
            addImport(imports, target, imported ? imported.name || imported.value : specifierType);
          });
        }
      });

      setImports(file, imports);
    };

    return {
      'Program:exit'(node) {
        updateExportUsage(node);
        updateImportUsage(node);
        checkExportPresence(node);
      },
      ExportDefaultDeclaration(node) {
        checkUsage(node, IMPORT_DEFAULT_SPECIFIER, false);
      },
      ExportNamedDeclaration(node) {
        node.specifiers.forEach((specifier) => {
          checkUsage(specifier, specifier.exported.name || specifier.exported.value, false);
        });
        forEachDeclarationIdentifier(node.declaration, (name, isTypeExport) => {
          checkUsage(node, name, isTypeExport);
        });
      },
    };
  },
};
