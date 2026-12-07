import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchPipelineExecutions } from '../api';
import type { ActivityFeedItem, MigrationProgress } from '../managerDashboard';
import { buildActivityFeed, buildCloudResourceSummary } from '../managerDashboard';
import {
  estimateModelTokenCost,
  formatModelTokenCost,
  formatTokenCount,
  MODEL_TOKEN_PRICING,
  modelTokenUsageEmptyHint,
  tokenUsageSourceLabel,
} from '../modelUsage';
import type { ManagerCostInputs, MigrationArtifacts } from '../sessionState';
import type { PipelineExecutionListItem } from '../transformationSummaryTypes';
import { ManagerCostPanel } from './ManagerCostPanel';
import { ManagerAtlasLogsPanel } from './ManagerAtlasLogsPanel';
import { ManagerReflectionJobsPanel } from './ManagerReflectionJobsPanel';
import { SchemaImportPanel } from './SchemaImportPanel';
import { CollapsiblePanel } from './CollapsiblePanel';
import type { MigrationPlan } from '../migrationPlanTypes';
import type { Dialect, SqlStructuralModel } from '../types';

type ManagerSidebarProps = {
  model: SqlStructuralModel | null;
  migrationPlan: MigrationPlan | null;
  progress: MigrationProgress;
  artifacts: MigrationArtifacts | null;
  blockerCount: number;
  reviewCount: number;
  profileInfo: { label: string; readPercent: number; writePercent: number } | null;
  managerCostInputs: ManagerCostInputs;
  onManagerCostInputsChange: (inputs: ManagerCostInputs) => void;
  dialects: Dialect[];
  dialect: string;
  ddl: string;
  apiConnected: boolean;
  onDialectChange: (dialect: string) => void;
  onDdlChange: (ddl: string) => void;
  onImportQuery: () => void;
  onAddQuery: () => void;
  onImportLive: (uri: string, database: string, platform: string) => void | Promise<string | void>;
  statusMessage?: string;
  onSchemaFiles: (files: File[]) => void;
  onImportBuiltinExample?: (exampleId: string) => void | Promise<void>;
  onRequestSidebarWidth?: (widthPx: number) => void;
  onOpenReview: () => void;
};

function ProgressRing({ percent }: { percent: number }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <div className="manager-progress-ring" aria-label={`${percent}% schemas mapped`}>
      <svg width="140" height="140" viewBox="0 0 140 140">
        <circle className="manager-progress-ring__track" cx="70" cy="70" r={radius} />
        <circle
          className="manager-progress-ring__fill"
          cx="70"
          cy="70"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 70 70)"
        />
      </svg>
      <div className="manager-progress-ring__label">
        <strong>{percent}%</strong>
        <span>mapped</span>
      </div>
    </div>
  );
}

function formatWhen(timestamp: string): string {
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return timestamp;
  }
}

export function ManagerSidebar({
  model,
  migrationPlan,
  progress,
  artifacts,
  blockerCount,
  reviewCount,
  profileInfo,
  managerCostInputs,
  onManagerCostInputsChange,
  dialects,
  dialect,
  ddl,
  apiConnected,
  onDialectChange,
  onDdlChange,
  onImportQuery,
  onAddQuery,
  onImportLive,
  statusMessage,
  onSchemaFiles,
  onImportBuiltinExample,
  onRequestSidebarWidth,
  onOpenReview,
}: ManagerSidebarProps) {
  const [sidebarTab, setSidebarTab] = useState<'overview' | 'configure'>('overview');
  const [activity, setActivity] = useState<ActivityFeedItem[]>([]);
  const [executions, setExecutions] = useState<PipelineExecutionListItem[]>([]);

  const refreshActivity = useCallback(async () => {
    try {
      const data = await fetchPipelineExecutions(15);
      setExecutions(data.executions);
      setActivity(buildActivityFeed(artifacts, data.executions));
    } catch {
      setExecutions([]);
      setActivity(buildActivityFeed(artifacts, []));
    }
  }, [artifacts]);

  useEffect(() => {
    void refreshActivity();
  }, [refreshActivity]);

  const cloudSummary = useMemo(
    () => buildCloudResourceSummary(artifacts, executions, profileInfo),
    [artifacts, executions, profileInfo],
  );
  const modelTokenCost = useMemo(
    () => estimateModelTokenCost(cloudSummary.modelTokenUsage),
    [cloudSummary.modelTokenUsage],
  );

  const modelApiUsageHint = useMemo(() => {
    const usage = cloudSummary.modelTokenUsage;
    if (!usage || usage.totalTokens === 0) return undefined;
    return `${formatTokenCount(usage.totalTokens)} tokens`;
  }, [cloudSummary.modelTokenUsage]);

  const workloadImportsHint = useMemo(() => {
    if (cloudSummary.documentsImported !== null && cloudSummary.documentsImported > 0) {
      return `${cloudSummary.documentsImported.toLocaleString()} docs`;
    }
    if (cloudSummary.profileLabel) return cloudSummary.profileLabel;
    if (cloudSummary.pipelineRunsRecorded > 0) {
      return `${cloudSummary.pipelineRunsRecorded} run${cloudSummary.pipelineRunsRecorded === 1 ? '' : 's'}`;
    }
    return undefined;
  }, [cloudSummary]);

  return (
    <div className="manager-sidebar sidebar-scroll">
      {!model ? (
        <SchemaImportPanel
          dialects={dialects}
          dialect={dialect}
          ddl={ddl}
          apiConnected={apiConnected}
          onDialectChange={onDialectChange}
          onDdlChange={onDdlChange}
          onImportQuery={onImportQuery}
          onAddQuery={onAddQuery}
            onImportLive={onImportLive}
            status={statusMessage}
            onSchemaFiles={onSchemaFiles}
          onImportBuiltinExample={onImportBuiltinExample}
          onRequestSidebarWidth={onRequestSidebarWidth}
          compact
        />
      ) : (
        <div className="manager-sidebar-tabs" role="tablist" aria-label="Manager sidebar">
          <button
            type="button"
            role="tab"
            aria-selected={sidebarTab === 'overview'}
            className={sidebarTab === 'overview' ? 'active' : ''}
            onClick={() => setSidebarTab('overview')}
          >
            Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sidebarTab === 'configure'}
            className={sidebarTab === 'configure' ? 'active' : ''}
            onClick={() => setSidebarTab('configure')}
          >
            Configuration
          </button>
        </div>
      )}

      {model && sidebarTab === 'overview' ? (
        <>
          <CollapsiblePanel title="Migration Progress" defaultOpen>
            <div className="manager-progress-block">
              <ProgressRing percent={progress.percent} />
              <p className="manager-progress-summary">
                <strong>{progress.mappedCount}</strong> of <strong>{progress.totalCount}</strong> entities mapped
              </p>
              <ul className="manager-progress-breakdown">
                <li><span className="dot dot--ready" /> {progress.readyCount} ready</li>
                <li><span className="dot dot--review" /> {reviewCount} need review</li>
                <li><span className="dot dot--blocked" /> {progress.blockedCount} blocked</li>
                <li><span className="dot dot--pending" /> {progress.pendingCount} pending</li>
              </ul>
            </div>
          </CollapsiblePanel>

          {(blockerCount > 0 || reviewCount > 0) && (
            <CollapsiblePanel title="Attention Needed" defaultOpen className="panel-dropdown--alert">
              {reviewCount > 0 ? (
                <>
                  <p className="manager-hint">
                    {reviewCount} collection(s) have recommended design changes — review and accept before sign-off.
                  </p>
                  <button type="button" className="primary manager-review-cta" onClick={onOpenReview}>
                    Review recommended changes
                  </button>
                </>
              ) : null}
              {blockerCount > 0 ? (
                <p className="manager-hint">{blockerCount} entity(ies) are blocked and must be resolved before sign-off.</p>
              ) : null}
            </CollapsiblePanel>
          )}

          <CollapsiblePanel
            title="Activity"
            headerActions={
              <button type="button" className="tertiary manager-refresh" onClick={() => void refreshActivity()}>
                Refresh
              </button>
            }
          >
            {activity.length === 0 ? (
              <p className="manager-hint">No activity yet. Run design or the full pipeline to populate this feed.</p>
            ) : (
              <ul className="manager-activity">
                {activity.map((item) => (
                  <li key={item.id} className={`manager-activity__item manager-activity__item--${item.tone}`}>
                    <span className="manager-activity__message">{item.message}</span>
                    <time className="manager-activity__time">{formatWhen(item.timestamp)}</time>
                  </li>
                ))}
              </ul>
            )}
          </CollapsiblePanel>
        </>
      ) : null}

      {model && sidebarTab === 'configure' ? (
        <>
          <ManagerCostPanel
            variant="manager"
            model={model}
            migrationPlan={migrationPlan}
            inputs={managerCostInputs}
            onChange={onManagerCostInputsChange}
          />

          <ManagerReflectionJobsPanel />

          <CollapsiblePanel title="Model API Usage" collapsedHint={modelApiUsageHint}>
            {!cloudSummary.modelTokenUsage || cloudSummary.modelTokenUsage.totalTokens === 0 ? (
              <>
                <p className="manager-hint">{modelTokenUsageEmptyHint(cloudSummary.retrievalStrategy)}</p>
                {cloudSummary.retrievalStrategy ? (
                  <dl className="manager-metrics manager-token-metrics">
                    <div>
                      <dt>Retrieval mode</dt>
                      <dd className="manager-token-strategy">{cloudSummary.retrievalStrategy}</dd>
                    </div>
                  </dl>
                ) : null}
              </>
            ) : (
              <>
                <dl className="manager-metrics manager-token-metrics">
                  <div>
                    <dt>Session total</dt>
                    <dd className="manager-token-total">
                      {formatTokenCount(cloudSummary.modelTokenUsage.totalTokens)} tokens
                      {cloudSummary.modelTokenUsage.estimated ? (
                        <span className="manager-token-estimated" title="Some values were estimated from text length">
                          est.
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt>Estimated token cost</dt>
                    <dd className="manager-token-total">{formatModelTokenCost(modelTokenCost.totalUsd)}</dd>
                  </div>
                  <div>
                    <dt>Embeddings ({MODEL_TOKEN_PRICING.embeddingModel})</dt>
                    <dd>
                      {formatTokenCount(cloudSummary.modelTokenUsage.embeddingTokens)} ·{' '}
                      {formatModelTokenCost(modelTokenCost.embeddingUsd)}
                    </dd>
                  </div>
                  <div>
                    <dt>Rerank ({MODEL_TOKEN_PRICING.rerankModel})</dt>
                    <dd>
                      {formatTokenCount(cloudSummary.modelTokenUsage.rerankTokens)} ·{' '}
                      {formatModelTokenCost(modelTokenCost.rerankUsd)}
                    </dd>
                  </div>
                  <div>
                    <dt>API calls</dt>
                    <dd>{cloudSummary.modelTokenUsage.apiCalls.toLocaleString()}</dd>
                  </div>
                  {cloudSummary.retrievalStrategy ? (
                    <div>
                      <dt>Retrieval mode</dt>
                      <dd className="manager-token-strategy">{cloudSummary.retrievalStrategy}</dd>
                    </div>
                  ) : null}
                </dl>
                <p className="manager-hint manager-token-footnote">{tokenUsageSourceLabel(cloudSummary.modelTokenUsage)}</p>
                <p className="manager-hint manager-token-footnote">
                  Pricing: {MODEL_TOKEN_PRICING.embeddingModel} $
                  {MODEL_TOKEN_PRICING.embeddingUsdPerMillionTokens.toFixed(2)} / 1M tokens;{' '}
                  {MODEL_TOKEN_PRICING.rerankModel} ${MODEL_TOKEN_PRICING.rerankUsdPerMillionTokens.toFixed(2)} / 1M
                  tokens. MongoDB lists {formatTokenCount(MODEL_TOKEN_PRICING.freeTokensPerModel)} free tokens for each
                  model; estimates show list price before Atlas organization-level free tier credits.
                </p>
              </>
            )}
          </CollapsiblePanel>

          <CollapsiblePanel title="Workload & Atlas Imports" collapsedHint={workloadImportsHint}>
            {!cloudSummary.profileLabel && !cloudSummary.hasImportData && cloudSummary.pipelineRunsRecorded === 0 ? (
              <p className="manager-hint">
                No pipeline data yet. Run the full pipeline to record Atlas import counts and workload settings.
              </p>
            ) : (
              <dl className="manager-metrics">
                {cloudSummary.profileLabel ? (
                  <div>
                    <dt>Workload profile</dt>
                    <dd>{cloudSummary.profileLabel}</dd>
                  </div>
                ) : null}
                {cloudSummary.readWriteRatio ? (
                  <div>
                    <dt>Read / write ratio</dt>
                    <dd>{cloudSummary.readWriteRatio}</dd>
                  </div>
                ) : null}
                {cloudSummary.documentsImported !== null ? (
                  <div>
                    <dt>Documents imported</dt>
                    <dd>{cloudSummary.documentsImported.toLocaleString()}</dd>
                  </div>
                ) : null}
                {cloudSummary.hasImportData ? (
                  <div>
                    <dt>Collections imported</dt>
                    <dd>
                      {cloudSummary.collectionsSucceeded} succeeded
                      {cloudSummary.collectionsFailed > 0
                        ? ` · ${cloudSummary.collectionsFailed} failed`
                        : ''}
                    </dd>
                  </div>
                ) : null}
                {cloudSummary.targetDatabase ? (
                  <div>
                    <dt>Target database</dt>
                    <dd>{cloudSummary.targetDatabase}</dd>
                  </div>
                ) : null}
                {cloudSummary.pipelineRunsRecorded > 0 ? (
                  <div>
                    <dt>Pipeline runs recorded</dt>
                    <dd>{cloudSummary.pipelineRunsRecorded}</dd>
                  </div>
                ) : null}
                {cloudSummary.lastPipelineAt ? (
                  <div>
                    <dt>Last pipeline run</dt>
                    <dd>{formatWhen(cloudSummary.lastPipelineAt)}</dd>
                  </div>
                ) : null}
                {cloudSummary.retrievalStrategy ? (
                  <div>
                    <dt>Design retrieval</dt>
                    <dd>{cloudSummary.retrievalStrategy}</dd>
                  </div>
                ) : null}
              </dl>
            )}
          </CollapsiblePanel>

          <ManagerAtlasLogsPanel apiConnected={apiConnected} />
        </>
      ) : null}
    </div>
  );
}
