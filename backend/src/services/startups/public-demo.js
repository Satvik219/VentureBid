export function demoVisibility(includeDemos, approvedDemoIds = []) {
  if (includeDemos) return {};
  return { OR: [{ isDemo: false }, { isDemo: true, id: { in: approvedDemoIds } }] };
}
