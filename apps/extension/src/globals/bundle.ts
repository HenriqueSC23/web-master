import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import {
  MAX_ELEMENTS,
  MAX_ELEMENT_DEPTH,
  SUBSET_LIMITS,
  sanitizeAtomicTree,
  type AtomicElement,
  type SubsetRefusal,
} from '../native/atomic-subset';
import {
  parseGlobalsSnapshot,
  type GlobalsSnapshot,
  type SnapshotMetadata,
  type SnapshotNormalization,
  type SnapshotRefusal,
} from './snapshot';

/** Pure validation of one Atomic tree and its exact global dependency closure. No I/O. */
export const BUNDLE_LIMITS: Readonly<PayloadLimits> = Object.freeze({ maxBytes: 80 * 1024, maxNodes: 5000, maxDepth: 48 });

/** The tree shape is Atomic, but g-refs are valid only with this bundle's definitions. */
export interface GlobalAtomicElement extends Omit<AtomicElement, 'elements'> {
  elements: GlobalAtomicElement[];
  /** Known native element metadata; not the export schema, plugin version or editor generation. */
  version?: '0.0';
}

export interface GlobalsBundle {
  tree: GlobalAtomicElement;
  globals: GlobalsSnapshot;
}

export interface TreeNormalization {
  code: 'empty-background-unset';
  /** Ordinals only; no untrusted names, text, CSS or values are echoed. */
  element: number;
  style: number;
  variant: number;
}

export type BundleRefusal =
  | 'limits'
  | 'envelope'
  | 'tree-limits'
  | 'snapshot'
  | 'tree'
  | 'duplicate-element-id'
  | 'element-version'
  | 'too-many-elements'
  | 'too-deep'
  | 'global-class-reference'
  | 'unused-global-class'
  | 'unused-variable'
  | 'local-variable-unsupported'
  | 'internal';

export type BundleResult =
  | {
      ok: true;
      bundle: GlobalsBundle;
      counts: {
        elements: number;
        globalClasses: number;
        variables: number;
        globalClassReferences: number;
        /** References inside class definitions, not multiplied by class applications. */
        variableReferences: number;
      };
      types: string[];
      omitted: string[];
      normalized: { tree: TreeNormalization[]; snapshot: SnapshotNormalization[] };
      metadata: SnapshotMetadata[];
      elementVersions: Array<{ element: number; version: '0.0' }>;
    }
  | { ok: false; code: BundleRefusal; treeCode?: SubsetRefusal; snapshotCode?: SnapshotRefusal };

type Plain = Record<string, unknown>;
const ELEMENT_ID = /^[a-z0-9]{1,16}$/;
const GLOBAL_ID = /^g-[a-z0-9]{1,16}$/;
const MAX_CLASSES_PER_ELEMENT = 4;

class Refusal extends Error {
  constructor(readonly code: BundleRefusal, readonly treeCode?: SubsetRefusal) { super(code); }
}

function plain(value: unknown): value is Plain {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function exact(value: Plain, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function containsGlobalVariable(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsGlobalVariable);
  if (!plain(value)) return false;
  if (typeof value.$$type === 'string' && value.$$type.startsWith('global-')) return true;
  return Object.values(value).some(containsGlobalVariable);
}

/** Only the native empty/unset color wrappers observed in the export are removable. */
function isEmptyBackground(value: unknown): boolean {
  if (!plain(value) || !exact(value, ['$$type', 'value']) || value.$$type !== 'background') return false;
  const inner = value.value;
  if (Array.isArray(inner)) return inner.length === 0;
  return plain(inner) && (Object.keys(inner).length === 0 || (exact(inner, ['color']) && inner.color === null));
}

function parse(input: Plain, globals: GlobalsSnapshot, snapshotResult: Extract<ReturnType<typeof parseGlobalsSnapshot>, { ok: true }>): BundleResult {
  const nodeIds = new Set<string>();
  const classOrders = new Map<string, string[]>();
  const versions = new Map<string, '0.0'>();
  const elementVersions: Array<{ element: number; version: '0.0' }> = [];
  const used = new Set<string>();
  const normalized: TreeNormalization[] = [];
  let elementCount = 0, globalRefCount = 0;

  // This view exists only for the unchanged local-only sanitizer. Nothing from it is exported
  // until the tree has been rebuilt and the original validated g-ref order has been restored.
  const prepare = (raw: unknown, depth: number): unknown => {
    if (!plain(raw)) throw new Refusal('tree', 'not-object');
    const ordinal = elementCount++;
    if (elementCount > MAX_ELEMENTS) throw new Refusal('too-many-elements');
    if (depth > MAX_ELEMENT_DEPTH) throw new Refusal('too-deep');
    if (typeof raw.id !== 'string' || !ELEMENT_ID.test(raw.id)) throw new Refusal('tree', 'element-id');
    if (nodeIds.has(raw.id)) throw new Refusal('duplicate-element-id');
    nodeIds.add(raw.id);
    const view: Plain = { ...raw };
    if (Object.hasOwn(raw, 'version')) {
      if (raw.version !== '0.0') throw new Refusal('element-version');
      versions.set(raw.id, '0.0');
      elementVersions.push({ element: ordinal, version: '0.0' });
      delete view.version;
    }

    if (plain(raw.settings) && Object.hasOwn(raw.settings, 'classes')) {
      const classes = raw.settings.classes;
      if (!plain(classes) || !exact(classes, ['$$type', 'value']) || classes.$$type !== 'classes' ||
          !Array.isArray(classes.value) || classes.value.length > MAX_CLASSES_PER_ELEMENT ||
          classes.value.some(ref => typeof ref !== 'string') || new Set(classes.value).size !== classes.value.length) {
        throw new Refusal('tree', 'classes');
      }
      const local: string[] = [], order: string[] = [];
      for (const ref of classes.value as string[]) {
        order.push(ref);
        if (!ref.startsWith('g-')) { local.push(ref); continue; }
        if (!GLOBAL_ID.test(ref) || !Object.hasOwn(globals.global_classes.items, ref)) throw new Refusal('global-class-reference');
        used.add(ref); globalRefCount++;
      }
      classOrders.set(raw.id, order);
      view.settings = { ...raw.settings, classes: { $$type: 'classes', value: local } };
    }

    if (raw.styles !== undefined) {
      if (containsGlobalVariable(raw.styles)) throw new Refusal('local-variable-unsupported');
      if (plain(raw.styles)) {
        const styles: Plain = {};
        Object.entries(raw.styles).forEach(([key, style], styleOrdinal) => {
          if (!plain(style) || !Array.isArray(style.variants)) { styles[key] = style; return; }
          const variants = style.variants.map((variant, variantOrdinal) => {
            if (!plain(variant) || !plain(variant.props) || !Object.hasOwn(variant.props, 'background') || !isEmptyBackground(variant.props.background)) return variant;
            const { background: _background, ...props } = variant.props;
            normalized.push({ code: 'empty-background-unset', element: ordinal, style: styleOrdinal, variant: variantOrdinal });
            return { ...variant, props };
          });
          styles[key] = { ...style, variants };
        });
        view.styles = styles;
      }
    }
    if (Array.isArray(raw.elements)) view.elements = raw.elements.map(child => prepare(child, depth + 1));
    return view;
  };

  const checked = sanitizeAtomicTree(prepare(input.tree, 1));
  if (!checked.ok) return { ok: false, code: 'tree', treeCode: checked.code };
  if (Object.keys(globals.global_classes.items).some(id => !used.has(id))) return { ok: false, code: 'unused-global-class' };
  if (snapshotResult.unusedVariables.length > 0) return { ok: false, code: 'unused-variable' };

  const restore = (node: AtomicElement): GlobalAtomicElement => {
    const order = classOrders.get(node.id);
    const out: GlobalAtomicElement = {
      ...node,
      settings: { ...node.settings },
      elements: node.elements.map(restore),
    };
    if (order) out.settings.classes = { $$type: 'classes', value: [...order] };
    if (versions.has(node.id)) out.version = '0.0';
    return out;
  };
  return {
    ok: true,
    bundle: { tree: restore(checked.tree), globals },
    counts: {
      elements: checked.elementCount,
      globalClasses: snapshotResult.counts.classes,
      variables: snapshotResult.counts.variables,
      globalClassReferences: globalRefCount,
      variableReferences: snapshotResult.counts.variableRefs,
    },
    types: [...checked.types],
    omitted: [...checked.omitted],
    normalized: { tree: normalized, snapshot: [...snapshotResult.normalized] },
    metadata: [...snapshotResult.metadata],
    elementVersions,
  };
}

/** Fixed limits, no I/O, no mutation, no thrown/echoed input errors. Not authorization or compatibility proof. */
export function parseGlobalBundle(input: unknown): BundleResult {
  try { assertBoundedJsonValue(input, BUNDLE_LIMITS); } catch { return { ok: false, code: 'limits' }; }
  try {
    if (!plain(input) || !exact(input, ['tree', 'globals'])) return { ok: false, code: 'envelope' };
    try { assertBoundedJsonValue(input.tree, SUBSET_LIMITS); } catch { return { ok: false, code: 'tree-limits' }; }
    const snapshot = parseGlobalsSnapshot(input.globals);
    if (!snapshot.ok) return { ok: false, code: 'snapshot', snapshotCode: snapshot.code };
    return parse(input, snapshot.snapshot, snapshot);
  }
  catch (error) {
    if (error instanceof Refusal) return { ok: false, code: error.code, ...(error.treeCode ? { treeCode: error.treeCode } : {}) };
    return { ok: false, code: 'internal' };
  }
}
