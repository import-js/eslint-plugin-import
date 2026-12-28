import calculateScc from '@rtsao/scc';
import { getPhysicalFilename } from 'eslint-module-utils/contextCompat';
import { hashObject } from 'eslint-module-utils/hash';
import pkgUp from 'eslint-module-utils/pkgUp';
import resolve from 'eslint-module-utils/resolve';
import { isExternalModule } from './core/importType';
import ExportMapBuilder from './exportMap/builder';
import childContext from './exportMap/childContext';

let cache = new Map();

export default class StronglyConnectedComponentsBuilder {
  static clearCache() {
    cache = new Map();
  }

  static get(source, context, ignoreExternal) {
    const path = resolve(source, context);
    if (path == null) { return null; }
    return StronglyConnectedComponentsBuilder.for(childContext(path, context), {
      externalContext: ignoreExternal ? context : undefined,
    });
  }

  static for(context, { externalContext } = {}) {
    // Which imports are external can change across packages in a monorepo.
    const externalPackage = externalContext ? pkgUp({ cwd: getPhysicalFilename(externalContext) }) : null;
    const settingsHash = hashObject({
      settings: context.settings,
      parserOptions: context.parserOptions || context.languageOptions && context.languageOptions.parserOptions,
      parserPath: context.parserPath,
      languageOptions: context.languageOptions,
      externalPackage,
    }).digest('hex');
    const cacheKey = context.path + settingsHash;
    if (cache.has(cacheKey)) {
      return cache.get(cacheKey);
    }
    const scc = StronglyConnectedComponentsBuilder.calculate(context, externalPackage ? externalContext : null);
    const visitedFiles = Object.keys(scc);
    visitedFiles.forEach((filePath) => cache.set(filePath + settingsHash, scc));
    return scc;
  }

  static calculate(context, externalContext) {
    const exportMap = ExportMapBuilder.for(context);
    const adjacencyList = this.exportMapToAdjacencyList(exportMap, externalContext);
    const calculatedScc = calculateScc(adjacencyList);
    return StronglyConnectedComponentsBuilder.calculatedSccToPlainObject(calculatedScc);
  }

  /** @returns {Map<string, Set<string>>} for each dep, what are its direct deps */
  static exportMapToAdjacencyList(initialExportMap, externalContext) {
    const adjacencyList = new Map();
    // BFS
    function visitNode(exportMap) {
      if (!exportMap) {
        return;
      }
      exportMap.imports.forEach((v, importedPath) => {
        const from = exportMap.path;
        const to = importedPath;

        // A module can have both ignored and eligible imports to the same target.
        const shouldTraverse = [...v.declarations].some(({ source, isOnlyImportingTypes }) => !isOnlyImportingTypes
          && (!externalContext || !isExternalModule(source.value, to, externalContext)),
        );
        if (!shouldTraverse) { return; }

        if (!adjacencyList.has(from)) {
          adjacencyList.set(from, new Set());
        }

        if (adjacencyList.get(from).has(to)) {
          return; // prevent endless loop
        }
        adjacencyList.get(from).add(to);
        visitNode(v.getter());
      });
    }
    visitNode(initialExportMap);
    // Fill gaps
    adjacencyList.forEach((values) => {
      values.forEach((value) => {
        if (!adjacencyList.has(value)) {
          adjacencyList.set(value, new Set());
        }
      });
    });
    return adjacencyList;
  }

  /** @returns {Record<string, number>} for each key, its SCC's index */
  static calculatedSccToPlainObject(sccs) {
    const obj = {};
    sccs.forEach((scc, index) => {
      scc.forEach((node) => {
        obj[node] = index;
      });
    });
    return obj;
  }
}
