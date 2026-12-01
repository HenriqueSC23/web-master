import type { MessageWindow } from '../message-window';

type Listener = (event: MessageEvent) => void;

/** Janela falsa: entrega síncrona e controlável de MessageEvent (sem navegador real). */
export class FakeWindow implements MessageWindow {
  location = { origin: 'http://localhost:8080' };
  readonly posted: Array<{ message: unknown; targetOrigin: string }> = [];
  private readonly listeners = new Set<Listener>();
  /** Quando true, postMessage entrega a todos os listeners (simula o mesmo window). */
  loopback = false;

  postMessage(message: unknown, targetOrigin: string): void {
    this.posted.push({ message, targetOrigin });
    if (this.loopback) this.deliver(structuredClone(message));
  }
  addEventListener(_type: 'message', listener: Listener): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: 'message', listener: Listener): void {
    this.listeners.delete(listener);
  }
  listenerCount(): number {
    return this.listeners.size;
  }
  deliver(data: unknown, init: { origin?: string; source?: unknown } = {}): void {
    const event = { data, origin: init.origin ?? this.location.origin, source: 'source' in init ? init.source : this };
    for (const listener of [...this.listeners]) listener(event as unknown as MessageEvent);
  }
}
