/**
 * Primary sources that justify every field this package reads or writes.
 * Consulted 2026-12-01. Source at a tag is evidence of implementation, not a
 * public API nor proof that a lab installation behaves the same.
 */
export const SOURCES = {
  elementor: {
    repository: 'https://github.com/elementor/elementor',
    /** Stable target chosen by the lab front (WP 7.1.5 / PHP 8.3; PRO Elements 4.4.2 is separate). */
    tag: '4.4.2',
    /** Annotated tag object cf90870 dereferenced to this commit; GitHub release 4.4.2, prerelease false, 2026-11-24. */
    commit: 'a4bf8aaca49ab55efa90791063d06ebfb86d33ae',
    tagObject: 'cf90870989ca9384169e7cbb0bf3a0e4b05e56c2',
    /** Earlier pin. Every file below is byte-identical between both commits except atomic-element-base.php (editor config only). */
    comparedNightly: { tag: '4.5.0-latest-1796155799', commit: 'ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9' },
    files: [
      'modules/atomic-widgets/elements/flexbox/flexbox.php',
      'modules/atomic-widgets/elements/atomic-heading/atomic-heading.php',
      'modules/atomic-widgets/elements/atomic-paragraph/atomic-paragraph.php',
      'modules/atomic-widgets/elements/atomic-button/atomic-button.php',
      'modules/atomic-widgets/elements/base/atomic-widget-base.php',
      'modules/atomic-widgets/elements/base/html-tag-computer.php',
      'modules/atomic-widgets/prop-types/escaped-html-prop-type.php',
      'modules/atomic-widgets/prop-types/html-prop-type.php',
      'modules/atomic-widgets/prop-types/dimensions-prop-type.php',
      'modules/atomic-widgets/prop-types/{size,color,background,classes,font-family,layout-direction}-prop-type.php',
      'modules/atomic-widgets/styles/style-schema.php',
      'modules/atomic-widgets/styles/size-constants.php',
      'migrations/operations/html-v3-to-escaped-html.json',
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
    /** Installed locally per FIGMA_INTEGRATION; not audited against the commit above. */
    installedVersion: '0.0.22',
    files: ['plugin/src/main/serializer.ts', 'plugin/src/main/code.ts'],
  },
} as const;

export function sourceNotes(): string[] {
  return [
    `Estrutura Atomic auditada em elementor/elementor ${SOURCES.elementor.tag} (${SOURCES.elementor.commit}); subconjunto idêntico ao nightly ${SOURCES.elementor.comparedNightly.commit.slice(0, 7)}. Fonte de tag, não laboratório executado.`,
    `Formato de nó do serializer gethopp/figma-mcp-bridge@${SOURCES.bridge.commit} (declara ${SOURCES.bridge.declaredVersion}); instalação local ${SOURCES.bridge.installedVersion} não auditada.`,
  ];
}
