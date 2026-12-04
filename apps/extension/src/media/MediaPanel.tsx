import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { MediaClient } from './client';
import type { MediaCode, MediaReply } from './protocol';

const FAILURE_TEXT: Record<MediaCode, string> = {
  rejected: 'Página ou pedido não autorizado para mídia.',
  busy: 'Há uma operação em andamento ou o limite desta sessão foi atingido.',
  uncertain: 'Resultado incerto: confira o editor e a biblioteca antes de outra tentativa. Recarregar não desfaz o upload.',
  expired: 'Nenhuma captura de imagem disponível. Capture novamente na origem.',
  selection: 'Selecione um contêiner com exatamente uma imagem PNG local.',
  unsupported: 'Componente fora do recorte de imagem suportado.',
  image: 'Imagem recusada na validação dos bytes.',
  fetch: 'Falha ao recuperar ou validar a imagem pública local.',
  upload: 'O WordPress não confirmou o upload; nada foi inserido.',
  target: 'Prepare um destino válido antes de transportar.',
  readback: 'O resultado divergiu; confira a mídia e o documento antes de outra tentativa.',
  exception: 'Falha inesperada.',
};

function resultText(reply: MediaReply): string {
  if (!reply.ok) {
    const detail = reply.detail ? ` ${reply.detail}` : '';
    const attachment = reply.attachmentId ? ` Mídia possivelmente criada: ${reply.attachmentId}.` : '';
    return `Recusado: ${FAILURE_TEXT[reply.code]}${detail}${attachment}`;
  }

  const meta = reply.meta;
  if (reply.type === 'capture') {
    return `Captura de imagem pronta: ${meta.elementCount} elementos, PNG ${meta.width}×${meta.height}, ${meta.bytes} bytes, origem ${meta.sourceOrigin}, mídia ${meta.sourceAttachmentId}. SHA-256 ${meta.sha256}. Expira em 5 minutos, só nesta instância da extensão.`;
  }
  if (reply.type === 'prepare') {
    const target = reply.target?.kind === 'container' ? `contêiner ${reply.target.id}` : 'fim do documento';
    return `Destino de imagem preparado: ${target}. Origem ${meta.sourceOrigin}, SHA-256 ${meta.sha256}. Confira e clique em Transportar imagem.`;
  }
  return `Imagem transportada e conferida: raiz ${reply.rootId}, mídia local ${reply.attachmentId}, ${meta.width}×${meta.height}, bytes SHA-256 ${meta.sha256}. Nada foi salvo; use Publicar/Atualizar do Elementor.`;
}

export function MediaPanel({ client }: { client: MediaClient }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [, redraw] = useState(0);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  const run = (kind: 'capture' | 'prepare' | 'insert') => async (event: MouseEvent<HTMLButtonElement>) => {
    // Synthetic events must not change the pending UI or call the privileged client.
    if (event.nativeEvent.isTrusted !== true) return;
    setBusy(true);
    try {
      const result = await client[kind](true);
      if (live.current) setMessage(resultText(result));
    } finally {
      if (live.current) {
        setBusy(false);
        redraw(value => value + 1);
      }
    }
  };

  return (
    <section className="wm-media" aria-labelledby="wm-media-title" aria-busy={busy}>
      <h3 id="wm-media-title">Transportar imagem (piloto)</h3>
      <p>Uma imagem PNG local, RGB/RGBA, até 64 KiB e 512×512. A captura fica em memória por 5 minutos e é compartilhada entre as abas de laboratório pela extensão; não usa clipboard.</p>
      <p>Na origem, selecione o contêiner e capture. No outro site, prepare o destino e transporte. O WordPress cria uma nova mídia local. Desfazer elementos não apaga essa mídia da biblioteca.</p>
      <div className="wm-row">
        <button type="button" className="wm-button" disabled={busy} onClick={run('capture')}>Capturar com imagem</button>
        <button type="button" className="wm-button" disabled={busy} onClick={run('prepare')}>Preparar destino da imagem</button>
        <button type="button" className="wm-button" disabled={busy || !client.canInsert()} onClick={run('insert')}>Transportar imagem</button>
      </div>
      <p className="wm-media-status" role="status" aria-live="polite" aria-atomic="true" id="wm-media-status">{message}</p>
    </section>
  );
}
