import { randomBytes } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

import sinon from 'sinon';
import { expect } from 'chai';
import StronglyConnectedComponentsBuilder from '../../src/scc';
import ExportMapBuilder from '../../src/exportMap/builder';

function exportMapFixtureBuilder(path, imports, isOnlyImportingTypes = false) {
  return {
    path,
    imports: new Map(imports.map((imp) => [imp.path, { getter: () => imp, declarations: [{ isOnlyImportingTypes }] }])),
  };
}

describe('Strongly Connected Components Builder', () => {
  afterEach(() => ExportMapBuilder.for.restore());
  afterEach(() => StronglyConnectedComponentsBuilder.clearCache());

  describe('When getting an SCC', () => {
    const source = '';
    const context = {
      settings: {},
      parserOptions: {},
      parserPath: '',
    };

    describe('Given two files', () => {
      describe('When they don\'t value-cycle', () => {
        it('Should return foreign SCCs', () => {
          sinon.stub(ExportMapBuilder, 'for').returns(
            exportMapFixtureBuilder('foo.js', [exportMapFixtureBuilder('bar.js', [])]),
          );
          const actual = StronglyConnectedComponentsBuilder.for(source, context);
          expect(actual).to.deep.equal({ 'foo.js': 1, 'bar.js': 0 });
        });
      });

      describe('When they do value-cycle', () => {
        it('Should return same SCC', () => {
          sinon.stub(ExportMapBuilder, 'for').returns(
            exportMapFixtureBuilder('foo.js', [
              exportMapFixtureBuilder('bar.js', [
                exportMapFixtureBuilder('foo.js', [exportMapFixtureBuilder('bar.js', [])]),
              ]),
            ]),
          );
          const actual = StronglyConnectedComponentsBuilder.for(source, context);
          expect(actual).to.deep.equal({ 'foo.js': 0, 'bar.js': 0 });
        });
      });

      describe('When they type-cycle', () => {
        it('Should return foreign SCCs', () => {
          sinon.stub(ExportMapBuilder, 'for').returns(
            exportMapFixtureBuilder('foo.js', [
              exportMapFixtureBuilder('bar.js', [
                exportMapFixtureBuilder('foo.js', []),
              ], true),
            ]),
          );
          const actual = StronglyConnectedComponentsBuilder.for(source, context);
          expect(actual).to.deep.equal({ 'foo.js': 1, 'bar.js': 0 });
        });
      });
    });

    describe('Given three files', () => {
      describe('When they form a line', () => {
        describe('When A -> B -> C', () => {
          it('Should return foreign SCCs', () => {
            sinon.stub(ExportMapBuilder, 'for').returns(
              exportMapFixtureBuilder('foo.js', [
                exportMapFixtureBuilder('bar.js', [
                  exportMapFixtureBuilder('buzz.js', []),
                ]),
              ]),
            );
            const actual = StronglyConnectedComponentsBuilder.for(source, context);
            expect(actual).to.deep.equal({ 'foo.js': 2, 'bar.js': 1, 'buzz.js': 0 });
          });
        });

        describe('When A -> B <-> C', () => {
          it('Should return 2 SCCs, A on its own', () => {
            sinon.stub(ExportMapBuilder, 'for').returns(
              exportMapFixtureBuilder('foo.js', [
                exportMapFixtureBuilder('bar.js', [
                  exportMapFixtureBuilder('buzz.js', [
                    exportMapFixtureBuilder('bar.js', []),
                  ]),
                ]),
              ]),
            );
            const actual = StronglyConnectedComponentsBuilder.for(source, context);
            expect(actual).to.deep.equal({ 'foo.js': 1, 'bar.js': 0, 'buzz.js': 0 });
          });
        });

        describe('When A <-> B -> C', () => {
          it('Should return 2 SCCs, C on its own', () => {
            sinon.stub(ExportMapBuilder, 'for').returns(
              exportMapFixtureBuilder('foo.js', [
                exportMapFixtureBuilder('bar.js', [
                  exportMapFixtureBuilder('buzz.js', []),
                  exportMapFixtureBuilder('foo.js', []),
                ]),
              ]),
            );
            const actual = StronglyConnectedComponentsBuilder.for(source, context);
            expect(actual).to.deep.equal({ 'foo.js': 1, 'bar.js': 1, 'buzz.js': 0 });
          });
        });

        describe('When A <-> B <-> C', () => {
          it('Should return same SCC', () => {
            sinon.stub(ExportMapBuilder, 'for').returns(
              exportMapFixtureBuilder('foo.js', [
                exportMapFixtureBuilder('bar.js', [
                  exportMapFixtureBuilder('foo.js', []),
                  exportMapFixtureBuilder('buzz.js', [
                    exportMapFixtureBuilder('bar.js', []),
                  ]),
                ]),
              ]),
            );
            const actual = StronglyConnectedComponentsBuilder.for(source, context);
            expect(actual).to.deep.equal({ 'foo.js': 0, 'bar.js': 0, 'buzz.js': 0 });
          });
        });
      });

      describe('When they form a loop', () => {
        it('Should return same SCC', () => {
          sinon.stub(ExportMapBuilder, 'for').returns(
            exportMapFixtureBuilder('foo.js', [
              exportMapFixtureBuilder('bar.js', [
                exportMapFixtureBuilder('buzz.js', [
                  exportMapFixtureBuilder('foo.js', []),
                ]),
              ]),
            ]),
          );
          const actual = StronglyConnectedComponentsBuilder.for(source, context);
          expect(actual).to.deep.equal({ 'foo.js': 0, 'bar.js': 0, 'buzz.js': 0 });
        });
      });

      describe('When they form a Y', () => {
        it('Should return 3 distinct SCCs', () => {
          sinon.stub(ExportMapBuilder, 'for').returns(
            exportMapFixtureBuilder('foo.js', [
              exportMapFixtureBuilder('bar.js', []),
              exportMapFixtureBuilder('buzz.js', []),
            ]),
          );
          const actual = StronglyConnectedComponentsBuilder.for(source, context);
          expect(actual).to.deep.equal({ 'foo.js': 2, 'bar.js': 0, 'buzz.js': 1 });
        });
      });

      describe('When they form a Mercedes', () => {
        it('Should return 1 SCC', () => {
          sinon.stub(ExportMapBuilder, 'for').returns(
            exportMapFixtureBuilder('foo.js', [
              exportMapFixtureBuilder('bar.js', [
                exportMapFixtureBuilder('foo.js', []),
                exportMapFixtureBuilder('buzz.js', []),
              ]),
              exportMapFixtureBuilder('buzz.js', [
                exportMapFixtureBuilder('foo.js', []),
                exportMapFixtureBuilder('bar.js', []),
              ]),
            ]),
          );
          const actual = StronglyConnectedComponentsBuilder.for(source, context);
          expect(actual).to.deep.equal({ 'foo.js': 0, 'bar.js': 0, 'buzz.js': 0 });
        });
      });
    });

    describe('Given several linted files', () => {
      let expansions;
      let files;

      function linkFiles(from, to) {
        from.imports.set(to.path, {
          getter() {
            expansions[to.path] = (expansions[to.path] || 0) + 1;
            return to;
          },
          declarations: [{ isOnlyImportingTypes: false }],
        });
      }

      function file(path, imports = []) {
        const exportMap = { path, imports: new Map() };
        files[path] = exportMap;
        imports.forEach((imported) => linkFiles(exportMap, imported));
        return exportMap;
      }

      function contextFor(path, overrides) {
        return { ...context, path, ...overrides };
      }

      beforeEach(() => {
        expansions = {};
        files = {};
      });

      describe('When files that cannot reach each other share a dependency cycle', () => {
        it('Should share one graph, and expand each dependency once', () => {
          // a -> c, b -> c, c <-> d
          const d = file('d.js');
          const c = file('c.js', [d]);
          linkFiles(d, c);
          const a = file('a.js', [c]);
          const b = file('b.js', [c]);
          sinon.stub(ExportMapBuilder, 'for').callsFake((ctx) => files[ctx.path]);

          const fromA = StronglyConnectedComponentsBuilder.for(contextFor(a.path));
          const fromB = StronglyConnectedComponentsBuilder.for(contextFor(b.path));

          expect(fromB).to.equal(fromA);
          expect(fromB['c.js']).to.equal(fromB['d.js']);
          expect(new Set([fromB['a.js'], fromB['b.js'], fromB['c.js']]).size).to.equal(3);
          expect(expansions['d.js']).to.equal(1);
        });
      });

      describe('When a file was already reached from an earlier linted file', () => {
        it('Should not build its export map again', () => {
          // a -> b
          file('b.js');
          file('a.js', [files['b.js']]);
          sinon.stub(ExportMapBuilder, 'for').callsFake((ctx) => files[ctx.path]);

          const first = StronglyConnectedComponentsBuilder.for(contextFor('a.js'));
          const second = StronglyConnectedComponentsBuilder.for(contextFor('b.js'));

          expect(second).to.equal(first);
          expect(ExportMapBuilder.for.callCount).to.equal(1);
        });
      });

      describe('When a later file forms a cycle next to files that already have an SCC', () => {
        it('Should only put the new cycle together, and keep the earlier files apart', () => {
          // a -> c, then b <-> d with d -> c
          const c = file('c.js');
          file('a.js', [c]);
          const d = file('d.js', [c]);
          const b = file('b.js', [d]);
          linkFiles(d, b);
          sinon.stub(ExportMapBuilder, 'for').callsFake((ctx) => files[ctx.path]);

          StronglyConnectedComponentsBuilder.for(contextFor('a.js'));
          const actual = StronglyConnectedComponentsBuilder.for(contextFor('b.js'));

          expect(actual['b.js']).to.equal(actual['d.js']);
          expect(new Set([actual['a.js'], actual['b.js'], actual['c.js']]).size).to.equal(3);
        });
      });

      describe('When a later file is a cycle with a file only reached through an earlier one', () => {
        it('Should keep SCC ids unique across linted files', () => {
          // a -> c, b -> e, e <-> f: the second file adds new SCCs, and their ids must not reuse the first file's
          file('c.js');
          file('a.js', [files['c.js']]);
          const f = file('f.js');
          const e = file('e.js', [f]);
          linkFiles(f, e);
          file('b.js', [e]);
          sinon.stub(ExportMapBuilder, 'for').callsFake((ctx) => files[ctx.path]);

          StronglyConnectedComponentsBuilder.for(contextFor('a.js'));
          const actual = StronglyConnectedComponentsBuilder.for(contextFor('b.js'));

          expect(actual['e.js']).to.equal(actual['f.js']);
          expect(new Set(['a.js', 'b.js', 'c.js', 'e.js'].map((name) => actual[name])).size).to.equal(4);
        });
      });

      it('discards partial edges when a dependency getter throws', () => {
        const c = file('c.js');
        const b = file('b.js', [c]);
        const a = file('a.js', [b]);
        linkFiles(c, a);
        const edge = b.imports.get(c.path);
        const getC = edge.getter;
        const error = new Error('failed to load dependency');
        const getter = sinon.stub().callsFake(getC);
        getter.onFirstCall().throws(error);
        edge.getter = getter;
        sinon.stub(ExportMapBuilder, 'for').callsFake((ctx) => files[ctx.path]);

        expect(() => StronglyConnectedComponentsBuilder.for(contextFor(a.path))).to.throw(error);
        const result = StronglyConnectedComponentsBuilder.for(contextFor(a.path));
        expect(Object.keys(result)).to.have.lengthOf(3);
        expect(result[a.path]).to.equal(result[b.path]);
        expect(result[a.path]).to.equal(result[c.path]);
      });

      describe('When the settings differ', () => {
        it('Should keep a separate graph for each', () => {
          file('b.js');
          file('a.js', [files['b.js']]);
          sinon.stub(ExportMapBuilder, 'for').callsFake((ctx) => files[ctx.path]);

          const first = StronglyConnectedComponentsBuilder.for(contextFor('a.js', { parserPath: 'one' }));
          const second = StronglyConnectedComponentsBuilder.for(contextFor('a.js', { parserPath: 'two' }));

          expect(second).not.to.equal(first);
          expect(second).to.deep.equal(first);
        });
      });
    });
  });
});

describe('Strongly Connected Components Builder after a file edit', () => {
  let dir;

  beforeEach(() => {
    // Node 4 has neither mkdtempSync nor rmSync.
    const candidate = path.join(os.tmpdir(), `import-scc-${randomBytes(16).toString('hex')}`);
    fs.mkdirSync(candidate, 0o700);
    dir = candidate;
    StronglyConnectedComponentsBuilder.clearCache();
  });

  afterEach(() => {
    if (dir) {
      fs.readdirSync(dir).forEach((entry) => fs.unlinkSync(path.join(dir, entry)));
      fs.rmdirSync(dir);
      dir = undefined;
    }
    StronglyConnectedComponentsBuilder.clearCache();
  });

  function write(name, contents) {
    const filename = path.join(dir, name);
    fs.writeFileSync(filename, contents);
    return filename;
  }

  function graph(filename) {
    return StronglyConnectedComponentsBuilder.for({
      path: filename,
      settings: {},
      parserPath: require.resolve('espree'),
      parserOptions: { ecmaVersion: 6, sourceType: 'module' },
    });
  }

  function editA() {
    const a = write('a.js', 'import { c } from "./c.js"; export const a = c;');
    fs.utimesSync(a, new Date(0), new Date(0));
    return a;
  }

  it('rebuilds when a new root reaches an edited cached file', () => {
    write('b.js', 'export const b = 1;');
    const a = write('a.js', 'import { b } from "./b.js"; export const a = b;');
    const old = graph(a);
    const c = write('c.js', 'import { a } from "./a.js"; export const c = a;');
    editA();

    const result = graph(c);
    expect(result).not.to.equal(old);
    expect(Object.keys(result)).to.have.lengthOf(2);
    expect(result[a]).to.equal(result[c]);
    expect(graph(a)).to.equal(result);
  });

  function checkAgainstFresh(root) {
    const result = graph(root);
    StronglyConnectedComponentsBuilder.clearCache();
    const fresh = graph(root);
    // Compare component membership, since the IDs can differ across traversals.
    const files = Object.keys(fresh);
    const members = (scc, file) => files.filter((other) => scc[other] === scc[file]);
    files.forEach((file) => {
      expect(result).to.have.property(file);
      expect(members(result, file)).to.deep.equal(members(fresh, file));
    });
    return result;
  }

  it('detects a cycle through an unchanged cached file', () => {
    const b = write('b.js', 'export const b = 1;');
    const a = write('a.js', 'import { b } from "./b.js"; export const a = b;');
    const old = graph(a);
    expect(old[a]).not.to.equal(old[b]);

    write('b.js', 'import { c } from "./c.js"; export const b = c;');
    fs.utimesSync(b, new Date(0), new Date(0));
    const c = write('c.js', 'import { a } from "./a.js"; export const c = a;');

    const result = checkAgainstFresh(c);
    expect(Object.keys(result)).to.have.lengthOf(3);
    expect(result[c]).to.equal(result[a]);
    expect(result[c]).to.equal(result[b]);
  });

  it('matches a fresh traversal when a deeper edit splits a cached cycle', () => {
    const a = write('a.js', 'import { b } from "./b.js"; export const a = b;');
    const b = write('b.js', 'import { d } from "./d.js"; export const b = d;');
    const d = write('d.js', 'import { b } from "./b.js"; export const d = b;');
    const old = graph(a);
    expect(old[b]).to.equal(old[d]);

    write('d.js', 'export const d = 1;');
    fs.utimesSync(d, new Date(0), new Date(0));
    const c = write('c.js', 'import { a } from "./a.js"; export const c = a;');

    const result = checkAgainstFresh(c);
    expect(result[b]).not.to.equal(result[d]);
  });

  it('rebuilds when the file being linted was itself edited', () => {
    write('b.js', 'export const b = 1;');
    const a = write('a.js', 'import { b } from "./b.js"; export const a = b;');
    const old = graph(a);
    const c = write('c.js', 'import { a } from "./a.js"; export const c = a;');
    editA();

    const result = graph(a);
    expect(result).not.to.equal(old);
    expect(Object.keys(result)).to.have.lengthOf(2);
    expect(result[a]).to.equal(result[c]);
  });
});
