import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const HTML = 'Server text must never become HTML. Use UntrustedText.'
const STORAGE = 'Only src/auth/session.ts may store anything, and only in sessionStorage.'

const storage = (name) => [
  { object: 'window', property: name, message: STORAGE },
  { object: 'globalThis', property: name, message: STORAGE },
]

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'src/api/schema.gen.ts'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-console': 'error',
      'no-eval': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: 'JSXAttribute[name.name=/^(dangerouslySetInnerHTML|srcDoc)$/]', message: HTML },
        { selector: 'Property[key.name="dangerouslySetInnerHTML"]', message: HTML },
        {
          selector:
            'MemberExpression[property.name=/^(innerHTML|outerHTML|insertAdjacentHTML|setHTMLUnsafe|parseFromString|createContextualFragment|srcdoc)$/]',
          message: HTML,
        },
        {
          selector: 'MemberExpression[object.name="document"][property.name=/^(write|writeln)$/]',
          message: HTML,
        },
        { selector: 'MemberExpression[object.name="document"][property.name="cookie"]', message: STORAGE },
      ],
      'no-restricted-globals': [
        'error',
        ...['localStorage', 'sessionStorage', 'indexedDB'].map((name) => ({ name, message: STORAGE })),
      ],
      'no-restricted-properties': [
        'error',
        ...['localStorage', 'sessionStorage', 'indexedDB'].flatMap(storage),
      ],
    },
  },
  {
    // The session is the one place that may use sessionStorage. Tests look into every storage.
    files: ['src/auth/session.ts'],
    rules: { 'no-restricted-globals': ['error', { name: 'localStorage', message: STORAGE }] },
  },
  {
    files: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
    rules: { 'no-restricted-globals': 'off', 'no-restricted-syntax': 'off' },
  },
  { files: ['scripts/**', '*.js'], languageOptions: { globals: globals.node } },
)
