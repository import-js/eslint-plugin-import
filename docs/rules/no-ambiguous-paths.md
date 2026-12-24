# import/no-ambiguous-paths

<!-- end auto-generated rule header -->

If you split `widget.js` into a `widget/` directory and leave the original file in place, imports of `./widget` can still load the old code.

This rule reports a relative import when the configured resolver finds a file by adding an extension and resolves the same path with a trailing slash to a different module.
It leaves the choice of module to you.

## Examples

Given these files in the same project:

```text
main.js
widget.js
widget/index.js
```

The following import in `main.js` is ambiguous:

```js
import widget from './widget';
```

Make the intended target explicit with one of these paths:

```js
import widget from './widget.js';
import folder from './widget/';
```

If only one target resolves, the rule allows `./widget`.

## Options

The rule checks ES module imports and re-exports by default.
Set `commonjs` or `amd` to `true` to check those module systems too.
Set `esmodule` to `false` to skip ES modules.
Use `ignore` to skip paths matching any of the supplied regular expressions.

```json
{
  "import/no-ambiguous-paths": ["error", { "commonjs": true }]
}
```
