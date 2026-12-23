// Flat config with no plugin packages, so linting adds no dependencies.
// The restricted globals enforce the privacy guarantees: no network, no browser storage.

const browser = [
  'window', 'document', 'customElements', 'HTMLElement', 'CustomEvent', 'Event', 'KeyboardEvent',
  'PointerEvent', 'getComputedStyle', 'MutationObserver', 'ResizeObserver', 'requestAnimationFrame',
  'cancelAnimationFrame', 'matchMedia', 'navigator', 'performance', 'DOMParser', 'OffscreenCanvas',
  'CSSStyleSheet', 'ShadowRoot', 'Element', 'Node', 'SVGElement', 'queueMicrotask', 'structuredClone',
  'setTimeout', 'clearTimeout', 'URL', 'Blob', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLButtonElement',
  'SVGSVGElement',
];
const node = ['process', 'URL', 'console', 'globalThis', 'setTimeout', 'clearTimeout'];
const asGlobals = (names) => Object.fromEntries(names.map((n) => [n, 'readonly']));

const noNetworkOrStorage = [
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB',
].map((name) => ({ name, message: 'Plesiosaur makes no network calls and writes no browser storage.' }));

const base = {
  'no-undef': 'error',
  'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  'no-var': 'error',
  'prefer-const': 'error',
  eqeqeq: ['error', 'smart'],
};

export default [
  { ignores: ['dist/', 'node_modules/', 'spikes/', 'coverage/'] },
  {
    files: ['src/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: asGlobals(browser) },
    rules: {
      ...base,
      'no-console': 'error',
      'no-restricted-globals': ['error', ...noNetworkOrStorage],
      'no-restricted-properties': [
        'error',
        { object: 'document', property: 'cookie', message: 'No browser storage.' },
        { object: 'navigator', property: 'sendBeacon', message: 'No network calls.' },
      ],
    },
  },
  {
    files: ['test/**/*.js', '*.config.js', 'examples/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: asGlobals([...browser, ...node]) },
    rules: base,
  },
];
