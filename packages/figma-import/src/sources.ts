/**
 * Primary sources that justify every field this package reads or writes.
 * Consulted 2026-12-01. Source in a repository branch/tag is evidence of
 * implementation, not a public API nor the version installed in a lab.
 */
export const SOURCES = {
  elementor: {
    repository: 'https://github.com/elementor/elementor',
    commit: 'ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9',
    tag: '4.5.0-latest-1796155799',
    files: [
      'modules/atomic-widgets/elements/flexbox/flexbox.php',
      'modules/atomic-widgets/elements/atomic-heading/atomic-heading.php',
      'modules/atomic-widgets/elements/atomic-paragraph/atomic-paragraph.php',
      'modules/atomic-widgets/elements/atomic-button/atomic-button.php',
      'modules/atomic-widgets/prop-types/escaped-html-prop-type.php',
      'modules/atomic-widgets/prop-types/dimensions-prop-type.php',
      'modules/atomic-widgets/styles/style-schema.php',
      'modules/atomic-widgets/styles/size-constants.php',
      'tests/elements-regression/tests/templates/atomic/e_heading.json',
      'tests/elements-regression/tests/templates/atomic/e_paragraph.json',
      'tests/elements-regression/tests/templates/atomic/e_button.json',
    ],
    docs: [
      'https://developers.elementor.com/docs/data-structure/atomic-elements',
      'https://developers.elementor.com/docs/data-structure/atomic-styles',
    ],
  },
  bridge: {
    repository: 'https://github.com/gethopp/figma-mcp-bridge',
    commit: '17c62e44236aed32e1f180f35549287a7b17f253',
    declaredVersion: '0.0.29',
    files: ['plugin/src/main/serializer.ts', 'plugin/src/main/code.ts'],
  },
} as const;

export function sourceNotes(): string[] {
  return [
    `Estrutura Atomic baseada em elementor/elementor@${SOURCES.elementor.commit} (tag ${SOURCES.elementor.tag}); fonte de repositório, não versão instalada no laboratório.`,
    `Formato de nó baseado no serializer de gethopp/figma-mcp-bridge@${SOURCES.bridge.commit} (declara ${SOURCES.bridge.declaredVersion}).`,
  ];
}
