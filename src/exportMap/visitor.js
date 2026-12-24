import includes from 'array-includes';
import { SourceCode } from 'eslint';
import { availableDocStyleParsers, captureDoc } from './doc';
import Namespace from './namespace';
import processSpecifier from './specifier';
import { captureDependency, captureDependencyWithSpecifiers } from './captureDependency';
import recursivePatternCapture from './patternCapture';
import { RemotePath } from './remotePath';

/**
 * sometimes legacy support isn't _that_ hard... right?
 */
function makeSourceCode(text, ast) {
  if (SourceCode.length > 1) {
    // ESLint 3
    return new SourceCode(text, ast);
  } else {
    // ESLint 4, 5
    return new SourceCode({ text, ast });
  }
}

const overloadTypes = new Set([
  'TSDeclareFunction', // eslint 6+
  'TSEmptyBodyFunctionDeclaration', // eslint 4-5
]);

export default class ImportExportVisitorBuilder {
  constructor(
    path,
    context,
    exportMap,
    ExportMapBuilder,
    content,
    ast,
    isEsModuleInteropTrue,
    thunkFor,
  ) {
    this.context = context;
    this.namespace = new Namespace(path, context, ExportMapBuilder);
    this.remotePathResolver = new RemotePath(path, context);
    this.source = makeSourceCode(content, ast);
    this.exportMap = exportMap;
    this.ast = ast;
    this.isEsModuleInteropTrue = isEsModuleInteropTrue;
    this.thunkFor = thunkFor;
    this.overloadDocs = new Map();
    const docstyle = this.context.settings && this.context.settings['import/docstyle'] || ['jsdoc'];
    this.docStyleParsers = {};
    docstyle.forEach((style) => {
      this.docStyleParsers[style] = availableDocStyleParsers[style];
    });
  }

  build(astNode) {
    return {
      ExportDefaultDeclaration() {
        // A decorated export's doc may sit above the first decorator, outside the export node's range.
        // The export node is checked first, so a doc between decorator and `export` still wins;
        // later decorators are ignored, since a doc between decorators does not document the export.
        const decorators = astNode.declaration.decorators || [];
        const exportMeta = captureDoc(this.source, this.docStyleParsers, astNode, ...decorators.slice(0, 1));
        if (astNode.declaration.type === 'Identifier') {
          this.namespace.add(exportMeta, astNode.declaration);
          // If the export has no JSDoc, look for it on the referenced declaration
          if (!exportMeta.doc) {
            const exportName = astNode.declaration.name;
            const decl = this.ast.body.find((node) => {
              if (node.type === 'VariableDeclaration') {
                return node.declarations.some((d) => d.id.name === exportName);
              }
              return (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration')
                && node.id && node.id.name === exportName;
            });
            if (decl) {
              if (decl.type === 'VariableDeclaration') {
                const varDecl = decl.declarations.find((d) => d.id.name === exportName);
                const varMeta = captureDoc(this.source, this.docStyleParsers, varDecl, decl);
                if (varMeta.doc) { exportMeta.doc = varMeta.doc; }
              } else {
                const fnMeta = captureDoc(this.source, this.docStyleParsers, decl);
                if (fnMeta.doc) { exportMeta.doc = fnMeta.doc; }
              }
            }
          }
        }
        this.setExport('default', exportMeta, astNode.declaration);
      },
      ExportAllDeclaration() {
        const getter = captureDependency(astNode, astNode.exportKind === 'type', this.remotePathResolver, this.exportMap, this.context, this.thunkFor);
        if (astNode.exported) {
          // `export * as ns from './mod'` — named namespace, not a star-export
          processSpecifier(astNode, astNode.exported, this.exportMap, this.namespace);
        } else if (getter) {
          // `export * from './mod'` — star-export flattens into current module
          this.exportMap.dependencies.add(getter);
        }
      },
      /** capture namespaces in case of later export */
      ImportDeclaration() {
        captureDependencyWithSpecifiers(astNode, this.remotePathResolver, this.exportMap, this.context, this.thunkFor);
        const ns = astNode.specifiers.find((s) => s.type === 'ImportNamespaceSpecifier');
        if (ns) {
          this.namespace.rawSet(ns.local.name, astNode.source.value);
        }
      },
      ExportNamedDeclaration() {
        captureDependencyWithSpecifiers(astNode, this.remotePathResolver, this.exportMap, this.context, this.thunkFor);
        // capture declaration
        if (astNode.declaration != null) {
          // A decorated export's doc may sit above the first decorator, outside the export node's range.
          // The export node is checked first, so a doc between decorator and `export` still wins;
          // later decorators are ignored, since a doc between decorators does not document the export.
          const decorators = astNode.declaration.decorators || [];
          switch (astNode.declaration.type) {
            case 'FunctionDeclaration':
            case 'ClassDeclaration':
            case 'TypeAlias': // flowtype with babel-eslint parser
            case 'InterfaceDeclaration':
            case 'DeclareFunction':
            case 'TSDeclareFunction':
            case 'TSEnumDeclaration':
            case 'TSTypeAliasDeclaration':
            case 'TSInterfaceDeclaration':
            case 'TSAbstractClassDeclaration':
            case 'TSModuleDeclaration':
              this.setExport(
                astNode.declaration.id.name,
                captureDoc(this.source, this.docStyleParsers, astNode, ...decorators.slice(0, 1)),
                astNode.declaration,
              );
              break;
            case 'VariableDeclaration':
              astNode.declaration.declarations.forEach((d) => {
                recursivePatternCapture(
                  d.id,
                  (id) => this.exportMap.namespace.set(id.name, captureDoc(this.source, this.docStyleParsers, d, astNode)),
                );
              });
              break;
            default:
          }
        }
        astNode.specifiers.forEach((s) => processSpecifier(s, astNode, this.exportMap, this.namespace));
      },
      TSExportAssignment: () => this.typeScriptExport(astNode),
      ...this.isEsModuleInteropTrue && { TSNamespaceExportDeclaration: () => this.typeScriptExport(astNode) },
    };
  }

  // This doesn't declare anything, but changes what's being exported.
  typeScriptExport(astNode) {
    const exportedName = astNode.type === 'TSNamespaceExportDeclaration'
      ? (astNode.id || astNode.name).name
      : astNode.expression && astNode.expression.name || astNode.expression.id && astNode.expression.id.name || null;
    const declTypes = [
      'VariableDeclaration',
      'ClassDeclaration',
      'TSDeclareFunction',
      'TSEnumDeclaration',
      'TSTypeAliasDeclaration',
      'TSInterfaceDeclaration',
      'TSAbstractClassDeclaration',
      'TSModuleDeclaration',
    ];
    const exportedDecls = this.ast.body.filter(({ type, id, declarations }) => includes(declTypes, type) && (
      id && id.name === exportedName || declarations && declarations.find((d) => d.id.name === exportedName)
    ));
    if (exportedDecls.length === 0) {
      // Export is not referencing any local declaration, must be re-exporting
      this.exportMap.namespace.set('default', captureDoc(this.source, this.docStyleParsers, astNode));
      return;
    }
    if (
      this.isEsModuleInteropTrue // esModuleInterop is on in tsconfig
      && !this.exportMap.namespace.has('default') // and default isn't added already
    ) {
      this.exportMap.namespace.set('default', {}); // add default export
    }
    exportedDecls.forEach((decl) => {
      if (decl.type === 'TSModuleDeclaration') {
        if (decl.body && decl.body.type === 'TSModuleDeclaration') {
          this.exportMap.namespace.set(decl.body.id.name, captureDoc(this.source, this.docStyleParsers, decl.body));
        } else if (decl.body && decl.body.body) {
          decl.body.body.forEach((moduleBlockNode) => {
            // Export-assignment exports all members in the namespace,
            // explicitly exported or not.
            const namespaceDecl = moduleBlockNode.type === 'ExportNamedDeclaration'
              ? moduleBlockNode.declaration
              : moduleBlockNode;

            if (!namespaceDecl) {
              // TypeScript can check this for us; we needn't
            } else if (namespaceDecl.type === 'VariableDeclaration') {
              namespaceDecl.declarations.forEach((d) => recursivePatternCapture(d.id, (id) => this.exportMap.namespace.set(
                id.name,
                captureDoc(this.source, this.docStyleParsers, decl, namespaceDecl, moduleBlockNode),
              )),
              );
            } else {
              this.setExport(
                namespaceDecl.id.name,
                captureDoc(this.source, this.docStyleParsers, moduleBlockNode),
                namespaceDecl,
              );
            }
          });
        }
      } else {
        // Export as default
        this.setExport('default', captureDoc(this.source, this.docStyleParsers, decl), decl);
      }
    });
  }

  /**
   * Overloads of a function are separate declarations of the same export, each with its own doc.
   * The metadata of the last one is kept, along with the docs of all of them.
   */
  setExport(name, metadata, declaration) {
    if (overloadTypes.has(declaration.type)) {
      metadata.overloadDocs = (this.overloadDocs.get(name) || []).concat(metadata.doc);
      this.overloadDocs.set(name, metadata.overloadDocs);
    }
    this.exportMap.namespace.set(name, metadata);
  }
}
