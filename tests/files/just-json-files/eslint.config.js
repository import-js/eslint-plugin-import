var jsonPlugin = require('./fixture-json-plugin');

module.exports = [
  {
    files: ['tests/files/just-json-files/*.json'],
    plugins: {
      json: jsonPlugin,
    },
    processor: 'json/json',
    rules: Object.assign(
      {},
      {
        'import/no-unused-modules': [
          'error',
          {
            'src': ['tests/files/just-json-files'],
            'missingExports': false,
            'unusedExports': true,
          },
        ],
      },
      jsonPlugin.configs.recommended.rules
    ),
  },
];
