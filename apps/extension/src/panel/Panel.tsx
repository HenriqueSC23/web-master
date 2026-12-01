import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { BridgeResult } from '../bridge-client';
import { OBSERVED_GLOBALS, OBSERVED_MEMBERS, OBSERVED_VERSIONS, type Observation, type ObservedVersion } from '../protocol';

export interface PanelProps {
  postId: number;
  onClose: () => void;
  diagnose: () => Promise<BridgeResult>;
}

type DiagnosisState = { phase: 'idle' } | { phase: 'running' } | { phase: 'done'; result: BridgeResult };

const FAILURE_TEXT: Record<Exclude<BridgeResult['status'], 'ok'>, string> = {
  error: 'A ponte respondeu com erro interno ao observar a página.',
  timeout: 'Sem resposta da ponte dentro do tempo limite. O script da página pode não ter carregado.',
  busy: 'Já há observações pendentes. Aguarde e tente novamente.',
  disposed: 'O painel foi encerrado (extensão recarregada ou página saindo).',
  unavailable: 'Origem da página indisponível para a ponte.',
};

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

export function Panel({ postId, onClose, diagnose }: PanelProps) {
  const rootRef = useRef<HTMLElement>(null);
  const [state, setState] = useState<DiagnosisState>({ phase: 'idle' });
  const mounted = useRef(true);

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

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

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
        <p>Editor local, post {postId}. Somente diagnóstico; nada é alterado.</p>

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

        <h3>Operações</h3>
        <dl className="wm-ops">
          <dt>Inserir componente</dt>
          <dd>Indisponível: nenhum mecanismo nativo de inserção foi validado em laboratório.</dd>
          <dt>Capturar seleção</dt>
          <dd>Indisponível: nenhum mecanismo nativo de captura foi validado em laboratório.</dd>
        </dl>
      </div>
    </section>
  );
}
