import sinon from 'sinon';
import { expect } from 'chai';
import { dirname } from 'path';
import StronglyConnectedComponentsBuilder from '../../src/scc';
import ExportMapBuilder from '../../src/exportMap/builder';
import { testFilePath } from './utils';

function exportMapFixtureBuilder(path, imports, isOnlyImportingTypes = false) {
  return {
    path,
    imports: new Map(imports.map((imp) => [imp.path, { getter: () => imp, declarations: [{ isOnlyImportingTypes }] }])),
  };
}

describe('Strongly Connected Components Builder', () => {
  afterEach(() => ExportMapBuilder.for.restore());
  afterEach(() => StronglyConnectedComponentsBuilder.clearCache());

  describe('when external imports can be ignored', () => {
    const from = testFilePath('./cycles/depth-zero.js');
    const local = testFilePath('./cycles/depth-one.js');
    const to = testFilePath('./cycles/external/depth-one.js');
    const settings = { 'import/external-module-folders': [dirname(to)] };
    const context = { path: from, settings };
    const externalContext = { physicalFilename: from, settings };

    function stubGraph(name) {
      const external = exportMapFixtureBuilder(to, []);
      const getter = sinon.spy(() => external);
      const graph = {
        path: from,
        imports: new Map([
          [local, {
            getter: () => exportMapFixtureBuilder(local, []),
            declarations: [{ source: { value: './depth-one.js' } }],
          }],
          [to, { getter, declarations: [{ source: { value: name } }] }],
        ]),
      };
      sinon.stub(ExportMapBuilder, 'for').returns(graph);
      return getter;
    }

    it('does not load the external module and keeps the unfiltered cache separate', () => {
      const getter = stubGraph('external-package');

      const filtered = StronglyConnectedComponentsBuilder.for(context, { externalContext });
      expect(filtered).to.have.property(local);
      expect(filtered).not.to.have.property(to);
      expect(getter.callCount).to.equal(0);

      const unfiltered = StronglyConnectedComponentsBuilder.for(context);
      expect(unfiltered).to.have.property(to);
      expect(getter.callCount).to.equal(1);

      expect(StronglyConnectedComponentsBuilder.for(context, { externalContext })).to.equal(filtered);
    });

    it('still loads relative imports into a configured external folder', () => {
      const getter = stubGraph('./external/depth-one.js');

      const graph = StronglyConnectedComponentsBuilder.for(context, { externalContext });
      expect(graph).to.have.property(to);
      expect(getter.callCount).to.equal(1);
    });
  });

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
  });
});
