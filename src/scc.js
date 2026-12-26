import fs from 'fs';

import calculateScc from '@rtsao/scc';
import { hashObject } from 'eslint-module-utils/hash';
import resolve from 'eslint-module-utils/resolve';
import ExportMapBuilder from './exportMap/builder';
import childContext from './exportMap/childContext';

// Share one dependency graph per settings hash while the files we encounter are unchanged.
let cache = new Map();

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const newGraph = () => ({
  adjacencyList: new Map(),
  versions: new Map(),
  scc: {},
  sccCount: 0,
});
const staleGraph = {};

export default class StronglyConnectedComponentsBuilder {
  static clearCache() {
    cache = new Map();
  }

  static get(source, context) {
    const path = resolve(source, context);
    if (path == null) { return null; }
    return StronglyConnectedComponentsBuilder.for(childContext(path, context));
  }

  static for(context) {
    const settingsHash = hashObject({
      settings: context.settings,
      parserOptions: context.parserOptions || context.languageOptions && context.languageOptions.parserOptions,
      parserPath: context.parserPath,
      languageOptions: context.languageOptions,
    }).digest('hex');
    let graph = cache.get(settingsHash) || newGraph();
    try {
      if (hasOwn(graph.scc, context.path)) {
        const mtime = graph.versions.get(context.path);
        if (mtime == null || +fs.statSync(context.path).mtime === mtime) {
          return graph.scc;
        }
        graph = newGraph();
      }

      try {
        StronglyConnectedComponentsBuilder.calculate(context, graph);
      } catch (error) {
        if (error !== staleGraph) { throw error; }
        // An already expanded file has changed. Its edges can now merge or split old components.
        graph = newGraph();
        StronglyConnectedComponentsBuilder.calculate(context, graph);
      }
      cache.set(settingsHash, graph);
      return graph.scc;
    } catch (error) {
      // Traversal can leave partly expanded nodes behind. Never reuse that graph after a failure.
      cache.delete(settingsHash);
      throw error;
    }
  }

  /**
   * Adds everything reachable from the context's file to the shared graph, and assigns an SCC to each new file.
   * While unchanged, files in `graph.scc` are final: they can only reach files that already have an SCC (otherwise those
   * files would have been reachable from them when they were added), so they can never share an SCC with a new file.
   * That lets us run the SCC algorithm over just the new files, instead of over the whole graph for every root.
   */
  static calculate(context, graph = newGraph()) {
    const exportMap = ExportMapBuilder.for(context);
    const checked = new Set();
    StronglyConnectedComponentsBuilder.exportMapToAdjacencyList(
      exportMap,
      graph.adjacencyList,
      (dependency, path) => {
        // Keep only timestamps (or a null/undefined marker), not export maps.
        let version = null;
        if (dependency) { version = dependency.mtime == null ? undefined : +dependency.mtime; }
        if (graph.versions.has(path) && graph.versions.get(path) !== version) {
          throw staleGraph;
        }
        graph.versions.set(path, version);
        if (!hasOwn(graph.scc, path)) { return true; }
        checked.add(path);
        return false;
      },
    );
    if (!exportMap || !graph.adjacencyList.has(exportMap.path)) { return graph.scc; }

    // An unchanged cached file can still reach an edited file. Start at the joins
    // checked above. Set.forEach also visits newly added paths, once per calculation.
    checked.forEach((path) => {
      const dependencies = graph.adjacencyList.get(path);
      if (!dependencies) { return; }
      dependencies.forEach((dependency) => {
        if (checked.has(dependency)) { return; }
        const mtime = graph.versions.get(dependency);
        if (mtime != null && +fs.statSync(dependency).mtime !== mtime) { throw staleGraph; }
        checked.add(dependency);
      });
    });

    const unassigned = new Map();
    const toVisit = [exportMap.path];
    while (toVisit.length > 0) {
      const node = toVisit.pop();
      if (unassigned.has(node) || hasOwn(graph.scc, node)) { continue; }
      const dependencies = graph.adjacencyList.get(node) || new Set();
      unassigned.set(node, new Set([...dependencies].filter((dependency) => !hasOwn(graph.scc, dependency))));
      toVisit.push(...dependencies);
    }

    const calculatedScc = calculateScc(unassigned);
    StronglyConnectedComponentsBuilder.calculatedSccToPlainObject(calculatedScc, graph.scc, graph.sccCount);
    graph.sccCount += calculatedScc.length;
    return graph.scc;
  }

  /** @returns {Map<string, Set<string>>} for each dep, what are its direct deps. Files without deps may have no entry. */
  static exportMapToAdjacencyList(initialExportMap, adjacencyList = new Map(), observe = null) {
    function visitNode(exportMap, path) {
      if (observe && !observe(exportMap, path)) { return; }
      if (!exportMap) {
        return;
      }
      exportMap.imports.forEach((v, importedPath) => {
        const from = exportMap.path;
        const to = importedPath;

        // Ignore type-only imports, because we care only about SCCs of value imports
        const toTraverse = [...v.declarations].filter(({ isOnlyImportingTypes }) => !isOnlyImportingTypes);
        if (toTraverse.length === 0) { return; }

        if (!adjacencyList.has(from)) {
          adjacencyList.set(from, new Set());
        }

        if (adjacencyList.get(from).has(to)) {
          return; // prevent endless loop
        }
        adjacencyList.get(from).add(to);
        visitNode(v.getter(), to);
      });
    }
    if (initialExportMap) { visitNode(initialExportMap, initialExportMap.path); }
    return adjacencyList;
  }

  /** @returns {Record<string, number>} for each key, its SCC's index (plus `offset`) */
  static calculatedSccToPlainObject(sccs, obj = {}, offset = 0) {
    sccs.forEach((scc, index) => {
      scc.forEach((node) => {
        obj[node] = offset + index;
      });
    });
    return obj;
  }
}
