// The original tests reference a tool-install path absent on this machine.
// Resolve that exact framework alias to the project's real installed Playwright.
// No browser API, test body, assertion or result is replaced.
const legacy = '/opt/npm-tools/node_modules/playwright/index.mjs';
const installed = new URL('../node_modules/playwright/index.mjs', import.meta.url).href;
export async function resolve(specifier, context, nextResolve) {
  if (specifier === legacy || specifier === 'file://' + legacy) return nextResolve(installed, context);
  if (specifier.startsWith('/opt/npm-tools/node_modules/') || specifier.startsWith('file:///opt/npm-tools/node_modules/'))
    throw Error('Unsupported legacy framework import: ' + specifier);
  return nextResolve(specifier, context);
}
