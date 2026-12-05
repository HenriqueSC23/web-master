import { MediaPanel } from '../media/MediaPanel';
import type { MediaClient } from '../media/client';
import { GlobalsCapturePanel } from '../globals/GlobalsCapturePanel';
import type { GlobalsCaptureClient } from '../globals/client';
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent } from 'react';
import type { BridgeResult } from '../bridge-client';
import type { BaselineValue, CaptureValue, ClientFailure, ClientResult, ClipboardValue, CopyValue, InspectValue, InsertValue, NativeClient, PasteValue, VerifyValue } from '../native/client';
import { FIXTURE_LABELS } from '../native/fixtures';
import { OBSERVED_GLOBALS, OBSERVED_MEMBERS, OBSERVED_VERSIONS, type Observation, type ObservedVersion } from '../protocol';

export interface PanelProps {
  postId: number;
  onClose: () => void;
  diagnose: () => Promise<BridgeResult>;
  /** Canal privilegiado (content script → worker). Ausente: operações indisponíveis. */
  native?: NativeClient;
  media?: MediaClient;
  /** Captura de globals somente leitura; ausente com o gate desligado. */
  globals?: GlobalsCaptureClient;
  /** Somente testes. Produção usa `event.nativeEvent.isTrusted`, que a página não forja. */
  isTrustedGesture?: (event: MouseEvent<HTMLButtonElement>) => boolean;
  /** Somente testes. Produção usa `event.nativeEvent.isTrusted` do evento `paste`. */
  isTrustedPaste?: (event: ClipboardEvent<HTMLInputElement>) => boolean;
}

type DiagnosisState = { phase: 'idle' } | { phase: 'running' } | { phase: 'done'; result: BridgeResult };
type Op<T> = { phase: 'idle' } | { phase: 'running' } | { phase: 'done'; result: ClientResult<T> };

const FAILURE_TEXT: Record<Exclude<BridgeResult['status'], 'ok'>, string> = {
  error: 'A ponte respondeu com erro interno ao observar a página.',
  timeout: 'Sem resposta da ponte dentro do tempo limite. O script da página pode não ter carregado.',
  busy: 'Já há observações pendentes. Aguarde e tente novamente.',
  disposed: 'O painel foi encerrado (extensão recarregada ou página saindo).',
  unavailable: 'Origem da página indisponível para a ponte.',
};

/** Textos por código fechado. Estados terminais distintos: falhou, incerto, navegou. */
export const NATIVE_FAILURE_TEXT: Record<ClientFailure, string> = {
  'untrusted-gesture': 'Recusado: o clique não veio de um gesto real do usuário.',
  'in-flight': 'Já há uma operação em andamento.',
  'no-target': 'Leia o destino antes de inserir.',
  'already-done': 'Esta operação já foi executada. Leia o destino de novo para inserir outra vez.',
  'no-capture': 'Nenhuma captura nesta aba.',
  unreachable: 'Falhou: a extensão não respondeu (recarregada ou desativada).',
  'invalid-reply': 'Falhou: resposta inválida da extensão.',
  rejected: 'Recusado: pedido ou página fora do escopo permitido.',
  'protected-post': 'Recusado: esta página é protegida ou não foi autorizada para o piloto. Use uma página de teste autorizada.',
  busy: 'Já há uma inserção em andamento neste documento.',
  uncertain: 'Incerto: confira suas alterações no Elementor e recarregue o editor antes de outra operação. Consultar o destino não cancela a operação anterior.',
  location: 'Falhou: a página não é mais o editor deste post.',
  capability: 'Falhou: o editor não expõe as funções nativas esperadas (Elementor 4.4.2).',
  'style-hook': 'Falhou: o remapeamento nativo de estilos locais não está disponível; nada foi inserido.',
  document: 'Falhou: o documento aberto no editor não é o esperado.',
  target: 'Falhou: o destino não existe mais ou não é um contêiner aceito. Leia o destino de novo.',
  navigated: 'Incerto: o editor mudou de documento durante a operação. Confira o documento.',
  'no-change': 'Falhou: nenhum novo elemento foi confirmado. Confira o editor antes de outra operação.',
  readback: 'Falhou na conferência: o documento mudou, mas não como esperado. Confira e use desfazer se preciso.',
  timeout: 'Incerto: sem resposta dentro do tempo limite. Nada será reenviado; confira o documento.',
  injection: 'Incerto: a execução no editor não pôde ser confirmada (navegação ou recarga?). Confira o documento.',
  unsupported: 'Recusado: conteúdo fora do subconjunto suportado.',
  selection: 'Selecione exatamente um elemento no editor.',
  'too-large': 'Recusado: a seleção excede os limites de captura.',
  exception: 'Falhou: erro inesperado no editor.',
  'clipboard-write': 'Falhou: o navegador não permitiu escrever na área de transferência. Clique de novo em Copiar captura com a aba em foco.',
  'clipboard-invalid': 'Recusado: o conteúdo colado não é um elemento Elementor suportado nesta versão (uma raiz Atomic com título, parágrafo, botão e estilos locais; sem imagem, fonte, classe global, link ou CSS).',
  'no-paste': 'Cole primeiro um conteúdo válido no campo de colagem.',
  'no-baseline': 'Use Preparar conferência antes de colar pelo Elementor. Inserir ou colar pelo WebMaster descarta a preparação.',
  'copy-unavailable': 'Cópia entre sites indisponível: a URL REST desta página não é a instalada no laboratório (abra o editor por http://127.0.0.1:porta). A captura continua disponível para reinserir.',
  'not-pasted': 'Nada colado desde a preparação. Cole pelo Elementor (Paste from other site) e confira de novo.',
  diverged: 'Divergente: o documento mudou de forma diferente de uma única colagem (outra alteração, colagem dupla ou estilos repetidos). Confira no Elementor; nada foi desfeito.',
};

function failureText(result: Extract<ClientResult<unknown>, { ok: false }>): string {
  const base = NATIVE_FAILURE_TEXT[result.code] ?? NATIVE_FAILURE_TEXT.exception;
  return result.detail ? `${base} (${result.detail})` : base;
}

function versionText(v: ObservedVersion): string {
  if (v.state === 'present') return v.value;
  return v.state === 'absent' ? 'ausente' : 'formato não aceito';
}

function ObservationTable({ observation }: { observation: Observation }) {
  return (
    <table className="wm-table">
      <caption>Observado na página (não verificado)</caption>
      <tbody>
        {OBSERVED_GLOBALS.map(key => (
          <tr key={key}>
            <th scope="row"><code>{key}</code></th>
            <td>{observation.globals[key]}</td>
          </tr>
        ))}
        {OBSERVED_MEMBERS.map(key => (
          <tr key={key}>
            <th scope="row"><code>{key}</code></th>
            <td>{observation.members[key]}</td>
          </tr>
        ))}
        {OBSERVED_VERSIONS.map(key => (
          <tr key={key}>
            <th scope="row"><code>{key}</code></th>
            <td>{versionText(observation.versions[key])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function targetText(value: InspectValue): string {
  const t = value.target;
  const where = t.kind === 'document'
    ? `fim do documento (${t.childCount} ${t.childCount === 1 ? 'item' : 'itens'} na raiz)`
    : `dentro do contêiner ${t.elType} ${t.id}, no fim (${t.childCount} ${t.childCount === 1 ? 'filho' : 'filhos'})`;
  const note = value.selection === 'unsupported'
    ? ' A seleção atual não é um contêiner aceito; usado o documento.'
    : value.selection === 'multiple' ? ' Há mais de um elemento selecionado; usado o documento.' : '';
  return `Destino: ${where}.${note}`;
}

function insertText(value: InsertValue): string {
  return `Inserido e conferido no modelo: raiz ${value.rootId}, posição ${value.index}, ${value.elementIds.length} elementos com IDs novos e ${value.styleIds.length} estilos locais remapeados. Nada foi salvo; use Publicar/Atualizar do Elementor.`;
}

function captureText(value: CaptureValue): string {
  const omitted = value.omitted.length ? ` Descartado do editor: ${value.omitted.join(', ')}.` : '';
  const copy = value.copyable ? '' : ' Cópia entre sites indisponível neste endereço (use http://127.0.0.1:porta).';
  return `Capturado: ${value.elementCount} elementos (${value.types.join(', ')}). Impressão do conteúdo: ${value.digest}. Fica só nesta aba, sem envio.${copy}${omitted}`;
}

function copyText(value: CopyValue): string {
  return `O navegador aceitou a cópia: ${value.elementCount} elementos de ${value.sourceOrigin} (${value.bytes} bytes). Impressão do conteúdo: ${value.digest}. Cole no outro site e confira.`;
}

function baselineText(value: BaselineValue): string {
  return `Pronto para conferir (${value.elementCount} elementos no documento). Agora cole pelo Elementor: botão direito na área de adicionar seção, Paste from other site, Ctrl+V. Inserir ou colar pelo WebMaster descarta esta preparação.`;
}

function verifyText(value: VerifyValue): string {
  const where = value.parent === 'document' ? 'no documento' : `no contêiner ${value.parent}`;
  const omitted = value.omitted.length ? ` Descartado do editor: ${value.omitted.join(', ')}.` : '';
  return `Estrutura conferida: uma raiz nova ${value.rootId} ${where}, posição ${value.index}; ${value.elementCount} elementos (${value.types.join(', ')}) e ${value.styleCount} estilos locais com IDs novos; irmãos preservados. O WebMaster não identifica qual ação criou essa raiz. Conteúdo: compare a impressão ${value.digest} com a mostrada na cópia. Nada foi salvo.${omitted}`;
}

function clipboardText(value: ClipboardValue): string {
  const where = value.otherSite ? 'outro site' : 'este site';
  const omitted = value.omitted.length ? ` Descartado do editor: ${value.omitted.join(', ')}.` : '';
  return `Conteúdo válido: ${value.elementCount} elementos (${value.types.join(', ')}) de ${value.sourceOrigin} (${where}). Leia o destino e use Colar no destino.${omitted}`;
}

function pasteText(value: PasteValue): string {
  const via = value.crossSite ? ' A origem difere da URL REST deste site; nesse caso o comando nativo usa a importação import_from_json (chamada não observada pelo WebMaster).' : '';
  return `Colado e conferido no modelo: raiz ${value.rootId}, posição ${value.index}, ${value.elementIds.length} elementos com IDs novos e ${value.styleIds.length} estilos locais remapeados.${via} Nada foi salvo; use Publicar/Atualizar do Elementor.`;
}

function Status<T>({ id, op, ok }: { id: string; op: Op<T>; ok: (v: T) => string }) {
  return (
    <div id={id} role="status" className="wm-status">
      {op.phase === 'running' && 'Executando…'}
      {op.phase === 'done' && (op.result.ok ? ok(op.result.value) : failureText(op.result))}
    </div>
  );
}

export function Panel({ postId, onClose, diagnose, native, media, globals, isTrustedGesture, isTrustedPaste }: PanelProps) {
  const rootRef = useRef<HTMLElement>(null);
  const [state, setState] = useState<DiagnosisState>({ phase: 'idle' });
  const [inspectOp, setInspectOp] = useState<Op<InspectValue>>({ phase: 'idle' });
  const [insertOp, setInsertOp] = useState<Op<InsertValue>>({ phase: 'idle' });
  const [captureOp, setCaptureOp] = useState<Op<CaptureValue>>({ phase: 'idle' });
  const [copyOp, setCopyOp] = useState<Op<CopyValue>>({ phase: 'idle' });
  const [clipboardOp, setClipboardOp] = useState<Op<ClipboardValue>>({ phase: 'idle' });
  const [pasteOp, setPasteOp] = useState<Op<PasteValue>>({ phase: 'idle' });
  const [baselineOp, setBaselineOp] = useState<Op<BaselineValue>>({ phase: 'idle' });
  const [verifyOp, setVerifyOp] = useState<Op<VerifyValue>>({ phase: 'idle' });
  const [, setVersion] = useState(0);
  const mounted = useRef(true);
  const trusted = (event: MouseEvent<HTMLButtonElement>) =>
    isTrustedGesture ? isTrustedGesture(event) : event.nativeEvent.isTrusted === true;

  useEffect(() => {
    mounted.current = true;
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      mounted.current = false;
    };
  }, []);

  const runDiagnosis = async () => {
    setState({ phase: 'running' });
    const result = await diagnose();
    if (mounted.current) setState({ phase: 'done', result });
  };

  function runner<T>(set: (op: Op<T>) => void, task: (isTrusted: boolean) => Promise<ClientResult<T>>, before?: () => void) {
    return async (event: MouseEvent<HTMLButtonElement>) => {
      const isTrusted = trusted(event);
      if (isTrusted) {
        before?.();
        set({ phase: 'running' });
      }
      const result = await task(isTrusted);
      if (!mounted.current) return;
      set({ phase: 'done', result });
      setVersion(v => v + 1);
    };
  }

  // Somente evento `paste` real (Ctrl+V/menu de contexto no campo). Não lê o clipboard por API
  // nem fora de gesto; o texto é validado no mundo isolado antes de qualquer envio ao worker.
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    event.nativeEvent.stopPropagation();
    if (!native) return;
    const isTrusted = isTrustedPaste ? isTrustedPaste(event) : event.nativeEvent.isTrusted === true;
    let text: unknown = undefined;
    if (isTrusted) {
      const data = event.clipboardData;
      text = data && Array.from(data.types ?? []).includes('text/plain') ? data.getData('text/plain') : undefined;
    }
    const result = native.acceptPaste(text, isTrusted);
    setClipboardOp({ phase: 'done', result });
    setPasteOp({ phase: 'idle' });
    setVersion(v => v + 1);
  };

  // Escrita do WebMaster invalida a preparação no cliente; o status antigo não pode sugerir o contrário.
  const clearVerify = () => {
    setBaselineOp({ phase: 'idle' });
    setVerifyOp({ phase: 'idle' });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  const running = [inspectOp, insertOp, captureOp, pasteOp, baselineOp, verifyOp].some(op => op.phase === 'running');
  const canInsert = !!native && native.hasPrepared() && !running;
  const canReinsert = canInsert && native!.hasCapture();
  const canCopy = !!native && native.canCopy() && !running && copyOp.phase !== 'running';
  const canPaste = canInsert && native!.hasPaste();

  return (
    <section
      ref={rootRef}
      className="wm-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="wm-title"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <header className="wm-header">
        <h2 id="wm-title">WebMaster</h2>
        <button type="button" className="wm-button" onClick={onClose}>
          Fechar
        </button>
      </header>

      <div className="wm-body">
        <p>Editor local, post {postId}. Inserção só por clique seu; nada é salvo ou publicado pela extensão.</p>

        <h3>Ambiente do editor</h3>
        <p>
          Lê a presença de objetos globais em uma lista fixa. A página pode forjar a resposta; isto não
          comprova compatibilidade, versão instalada nem provider (Free, PRO Elements ou Pro oficial).
        </p>
        <button
          type="button"
          className="wm-button"
          onClick={runDiagnosis}
          disabled={state.phase === 'running'}
          aria-describedby="wm-diagnosis-status"
        >
          Observar ambiente
        </button>
        <div id="wm-diagnosis-status" role="status" className="wm-status">
          {state.phase === 'running' && 'Observando…'}
          {state.phase === 'done' && state.result.status !== 'ok' && FAILURE_TEXT[state.result.status]}
        </div>
        {state.phase === 'done' && state.result.status === 'ok' && (
          <ObservationTable observation={state.result.observation} />
        )}

        <h3>Inserir componente</h3>
        {native ? (
          <>
            <p>{FIXTURE_LABELS.f01}. Selecione um contêiner Flexbox/Div block no editor ou nada (fim do documento) e leia o destino.</p>
            <div className="wm-row">
              <button
                type="button"
                className="wm-button"
                disabled={running}
                aria-describedby="wm-target-status"
                onClick={runner(setInspectOp, t => native.inspect(t), () => setInsertOp({ phase: 'idle' }))}
              >
                Ler destino
              </button>
              <button
                type="button"
                className="wm-button"
                disabled={!canInsert}
                aria-describedby="wm-insert-status"
                onClick={runner(setInsertOp, t => native.insert({ kind: 'fixture', fixtureId: 'f01' }, t), clearVerify)}
              >
                Inserir F01
              </button>
            </div>
            <Status id="wm-target-status" op={inspectOp} ok={targetText} />
            <Status id="wm-insert-status" op={insertOp} ok={insertText} />

            <h3>Capturar seleção</h3>
            <p>
              Somente contêiner Flexbox/Div block, título, parágrafo e botão com estilos locais. Imagem, link,
              classe global, fonte, CSS customizado e outros widgets são recusados.
            </p>
            <div className="wm-row">
              <button
                type="button"
                className="wm-button"
                disabled={running}
                aria-describedby="wm-capture-status"
                onClick={runner(setCaptureOp, t => native.capture(t))}
              >
                Capturar seleção
              </button>
              <button
                type="button"
                className="wm-button"
                disabled={!canReinsert}
                aria-describedby="wm-insert-status"
                onClick={runner(setInsertOp, t => native.insert({ kind: 'capture' }, t), clearVerify)}
              >
                Reinserir captura
              </button>
            </div>
            <Status id="wm-capture-status" op={captureOp} ok={captureText} />

            <h3>Copiar e colar entre sites</h3>
            <p>
              Copiar captura grava o elemento capturado como conteúdo Elementor, com a URL REST deste site, na
              área de transferência. No outro site, use Preparar conferência, cole pelo próprio Elementor (botão
              direito na área de adicionar seção, Paste from other site, Ctrl+V) e use Conferir colagem. O
              WebMaster não lê a área de transferência nessa colagem.
            </p>
            <p>
              No Elementor 4.4.2, refazer duas colagens nativas pode compartilhar os estilos entre as cópias.
              A conferência não impede essa alteração; revise o resultado antes de salvar.
            </p>
            <button
              type="button"
              className="wm-button"
              disabled={!canCopy}
              aria-describedby="wm-copy-status"
              onClick={runner(setCopyOp, t => native.copyCapture(t))}
            >
              Copiar captura
            </button>
            <Status id="wm-copy-status" op={copyOp} ok={copyText} />
            <div className="wm-row">
              <button
                type="button"
                className="wm-button"
                disabled={running}
                aria-describedby="wm-baseline-status"
                onClick={runner(setBaselineOp, t => native.prepareVerify(t), () => setVerifyOp({ phase: 'idle' }))}
              >
                Preparar conferência
              </button>
              <button
                type="button"
                className="wm-button"
                disabled={running || !native.hasBaseline()}
                aria-describedby="wm-verify-status"
                onClick={runner(setVerifyOp, t => native.verifyPaste(t))}
              >
                Conferir colagem
              </button>
            </div>
            <Status id="wm-baseline-status" op={baselineOp} ok={baselineText} />
            <Status id="wm-verify-status" op={verifyOp} ok={verifyText} />

            <h3>Colagem assistida (alternativa)</h3>
            <p>
              Alternativa à colagem do Elementor: o WebMaster valida o texto colado neste campo e chama a colagem
              nativa no destino lido. Não é a colagem pelo diálogo do Elementor.
            </p>
            <label className="wm-label" htmlFor="wm-paste-input">Campo de colagem (Ctrl+V)</label>
            <input
              id="wm-paste-input"
              className="wm-input"
              type="text"
              value=""
              onChange={() => {}}
              onPaste={onPaste}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="wm-clipboard-status"
            />
            <Status id="wm-clipboard-status" op={clipboardOp} ok={clipboardText} />
            <button
              type="button"
              className="wm-button"
              disabled={!canPaste}
              aria-describedby="wm-paste-status"
              onClick={runner(setPasteOp, t => native.paste(t), clearVerify)}
            >
              Colar no destino
            </button>
            <Status id="wm-paste-status" op={pasteOp} ok={pasteText} />
          </>
        ) : (
          <p>As operações de componentes não estão disponíveis nesta página.</p>
        )}
        {media ? <MediaPanel client={media} /> : null}
        {globals ? <GlobalsCapturePanel client={globals} isTrustedGesture={isTrustedGesture} /> : null}
      </div>
    </section>
  );
}
