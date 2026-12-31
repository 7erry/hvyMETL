import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { compilePipeline } from '../aggregation/compilePipeline';
import { importPipeline } from '../aggregation/importPipeline';
import { createStage, newId, type PipelineStage } from '../aggregation/types';
import { assistAggregation, describeApiError, fetchCopilotStatus } from '../api';
import { useT } from '../i18n/LocaleContext';
import type { MessageKey } from '../i18n/messages';

type Summary = { explanation: string; mcpTools: string[] };

type Snapshot = { stages: PipelineStage[]; summary: Summary | null };

type AggregationAssistantBarProps = {
  uri: string;
  database: string;
  collection: string;
  stages: PipelineStage[];
  onApply: (stages: PipelineStage[], run: boolean) => void;
};

export function AggregationAssistantBar(props: AggregationAssistantBarProps): ReactElement {
  const [unavailable, setUnavailable] = useState<MessageKey | null>(null);

  useEffect(() => {
    let cancelled = false;
    const markUnavailable = (reason: MessageKey): void => {
      if (!cancelled) setUnavailable(reason);
    };
    fetchCopilotStatus().then(
      (status) => {
        if (!status.configured) markUnavailable('aggregation.assist.noModel');
        else if (!status.mongoInspect?.available) markUnavailable('aggregation.assist.noMcp');
      },
      () => markUnavailable('aggregation.assist.unavailable'),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // A new key per target drops the conversation and any in-flight response.
  return (
    <AssistantSession
      key={JSON.stringify([props.uri, props.database, props.collection])}
      {...props}
      unavailable={unavailable}
    />
  );
}

function AssistantSession({
  uri,
  database,
  collection,
  stages,
  onApply,
  unavailable,
}: AggregationAssistantBarProps & { unavailable: MessageKey | null }): ReactElement {
  const t = useT();
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [sessionId, setSessionId] = useState(() => newId());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const hasTarget = Boolean(uri && database && collection);
  const disabled = busy || !hasTarget || unavailable !== null;
  const refining = summary !== null;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const text = prompt.trim();
    if (disabled || !text) return;
    let currentPipeline: Record<string, unknown>[] = [];
    if (refining) {
      const compiled = compilePipeline(stages);
      if (!compiled.ok) {
        setError(compiled.error);
        return;
      }
      currentPipeline = compiled.pipeline;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await assistAggregation({ uri, database, collection, prompt: text, currentPipeline, sessionId });
      if (!mounted.current) return;
      const next = importPipeline(result.pipeline);
      setUndoStack((stack) => [...stack, { stages, summary }]);
      setSummary({ explanation: result.explanation, mcpTools: result.mcpTools });
      setPrompt('');
      onApply(next, true);
    } catch (err) {
      if (mounted.current) setError(describeApiError(err));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const undo = (): void => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) return;
    setUndoStack(undoStack.slice(0, -1));
    setSummary(previous.summary);
    setError(null);
    onApply(previous.stages, previous.summary !== null);
  };

  const startOver = (): void => {
    setUndoStack((stack) => [...stack, { stages, summary }]);
    setSummary(null);
    setPrompt('');
    setError(null);
    setSessionId(newId());
    onApply([createStage('match')], false);
  };

  return (
    <div className="agg-assist">
      <form className="agg-assist__form" onSubmit={(event) => void submit(event)}>
        <input
          className="agg-assist__input"
          value={prompt}
          maxLength={4000}
          disabled={disabled}
          aria-label={t('aggregation.assist.label')}
          placeholder={t(refining ? 'aggregation.assist.refinePlaceholder' : 'aggregation.assist.placeholder')}
          onChange={(event) => setPrompt(event.target.value)}
        />
        <button type="submit" className="primary" disabled={disabled || !prompt.trim()}>
          {t(
            busy
              ? 'aggregation.assist.working'
              : refining
                ? 'aggregation.assist.refine'
                : 'aggregation.assist.generate',
          )}
        </button>
        <button type="button" className="secondary" disabled={busy || undoStack.length === 0} onClick={undo}>
          {t('aggregation.assist.undo')}
        </button>
        <button type="button" className="secondary" disabled={busy || !refining} onClick={startOver}>
          {t('aggregation.assist.new')}
        </button>
      </form>
      <div className="agg-assist__status" aria-live="polite">
        {unavailable ? <p>{t(unavailable)}</p> : null}
        {error ? <p className="agg-assist__error">{error}</p> : null}
        {summary && !error ? (
          <p>
            {summary.explanation}{' '}
            <span className="agg-assist__tools">MCP: {summary.mcpTools.join(', ')}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
