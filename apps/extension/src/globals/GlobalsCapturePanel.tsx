import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { GlobalsCaptureClient, GlobalsCaptureCode, GlobalsCaptureResult } from './client';

/** Textos fechados por código. Nenhum texto vindo do worker ou da página é exibido. */
const FAILURE_TEXT: Partial<Record<GlobalsCaptureCode, string>> = {
  'protected-post': 'Página não autorizada para esta captura.',
  rejected: 'Pedido ou página fora do escopo permitido.',
  'in-flight': 'Já há uma captura em andamento.',
  busy: 'Há uma operação em andamento neste documento.',
  uncertain: 'Documento com operação incerta; confira o editor.',
  dirty: 'Salve ou descarte as alterações do editor antes de capturar.',
  selection: 'Selecione exatamente um contêiner Flexbox/Div block.',
  unsupported: 'Seleção fora do recorte suportado.',
  'too-large': 'A seleção excede os limites de captura.',
  location: 'A página não é mais o editor deste post.',
  document: 'O documento aberto não é o esperado.',
  capability: 'O editor não expõe as funções esperadas.',
  navigated: 'O editor mudou durante a leitura; tente de novo.',
  timeout: 'Sem resposta dentro do tempo limite.',
  readback: 'A leitura das definições globais falhou.',
  unreachable: 'A extensão não respondeu.',
  'invalid-reply': 'Resposta inválida da extensão; nada foi aceito.',
};

function resultText(result: GlobalsCaptureResult): string {
  if (!result.ok) return `Recusado: ${FAILURE_TEXT[result.code] ?? 'falha inesperada.'}`;
  const v = result.value;
  const omitted = v.omitted.length ? v.omitted.join(', ') : 'nenhuma';
  return `Capturado: ${v.elements} elementos, ${v.globalClasses} ${v.globalClasses === 1 ? 'classe' : 'classes'}, ${v.variables} ${v.variables === 1 ? 'variável' : 'variáveis'}. Digest ${v.digest}. Omissões: ${omitted}. Temporário na extensão; nada enviado nem importado.`;
}

export function GlobalsCapturePanel({ client, isTrustedGesture }: {
  client: GlobalsCaptureClient;
  /** Somente testes. Produção usa `event.nativeEvent.isTrusted`. */
  isTrustedGesture?: (event: MouseEvent<HTMLButtonElement>) => boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const live = useRef(true);
  const pending = useRef(false);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  const onClick = async (event: MouseEvent<HTMLButtonElement>) => {
    const trusted = isTrustedGesture ? isTrustedGesture(event) : event.nativeEvent.isTrusted === true;
    // Evento sintético ou reentrada: nenhuma mudança de estado e nenhum pedido.
    if (!trusted || pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage('Capturando…');
    try {
      const result = await client.capture(true);
      if (live.current) setMessage(resultText(result));
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };

  // aria-disabled (não `disabled`): o foco fica no botão durante e depois da resposta.
  return (
    <section className="wm-globals" aria-labelledby="wm-globals-title" aria-busy={busy}>
      <h3 id="wm-globals-title">Capturar com estilos globais</h3>
      <p>Somente leitura. Selecione um contêiner com classe global.</p>
      <button type="button" className="wm-button" aria-disabled={busy} aria-describedby="wm-globals-status" onClick={onClick}>
        Capturar com globais
      </button>
      <p className="wm-status" id="wm-globals-status" role="status" aria-live="polite" aria-atomic="true">{message}</p>
    </section>
  );
}
