import { isWithinMessageLimits, runtimeMessageSchema } from './protocol';

export interface RuntimeSender {
  id?: string;
  tab?: unknown;
  frameId?: number;
}

export type RuntimeReply = { ok: true; open: boolean } | { ok: false; reason: 'rejected' };

/**
 * Aceita somente `toggle-panel` vindo do service worker desta extensão. Mensagens de outros
 * content scripts têm `sender.tab` e são recusadas; sem `externally_connectable`, páginas e
 * outras extensões não alcançam este listener.
 */
export function handleRuntimeMessage(
  message: unknown,
  sender: RuntimeSender,
  deps: { extensionId: string; toggle: () => boolean },
): RuntimeReply {
  if (sender.id !== deps.extensionId || sender.tab !== undefined) return { ok: false, reason: 'rejected' };
  if (!isWithinMessageLimits(message) || !runtimeMessageSchema.safeParse(message).success) return { ok: false, reason: 'rejected' };
  return { ok: true, open: deps.toggle() };
}
