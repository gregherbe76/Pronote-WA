import { useParams, useLocation } from "wouter";
import { useGetExecution, getGetExecutionQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, CheckCircle2, XCircle, Clock, Loader2, ChevronDown, ChevronUp, Brain, Send } from "lucide-react";
import { useState } from "react";

const statusConfig: Record<string, { icon: React.ElementType; color: string; bg: string }> = {
  success: { icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-100 text-emerald-700" },
  failed: { icon: XCircle, color: "text-red-600", bg: "bg-red-100 text-red-700" },
  running: { icon: Loader2, color: "text-blue-600", bg: "bg-blue-100 text-blue-700" },
  pending: { icon: Clock, color: "text-amber-600", bg: "bg-amber-100 text-amber-700" },
  skipped: { icon: Clock, color: "text-gray-500", bg: "bg-gray-100 text-gray-600" },
};

function StepLogsList({ logs }: { logs: Array<{ id: number; stepLabel: string; status: string; output?: unknown; error?: string | null; startedAt: string }> }) {
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    const initial = new Set<number>();
    logs?.forEach(l => {
      const out = l.output as Record<string, unknown> | undefined;
      if (out?.preview && typeof out.preview === "string" && out.preview.length > 50) {
        initial.add(l.id);
      }
    });
    return initial;
  });

  const toggle = (id: number) => setExpanded(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  if (!logs || logs.length === 0) return <p className="text-muted-foreground text-sm">No logs available</p>;

  return (
    <div className="space-y-3">
      {logs.map((log, idx) => {
        const logCfg = statusConfig[log.status] || statusConfig.pending;
        const LogIcon = logCfg.icon;
        const out = log.output as Record<string, unknown> | undefined;
        const preview = out?.preview as string | undefined;
        const hasPreview = preview && preview.length > 50;
        const isExpanded = expanded.has(log.id);
        const isAI = (out?.variable as string)?.length > 0;
        const isSend = log.stepLabel.toLowerCase().includes("envoyer");

        return (
          <div key={log.id} className="flex items-start gap-3 relative">
            {idx < logs.length - 1 && (
              <div className="absolute left-[18px] top-[36px] w-0.5 h-[calc(100%+4px)] bg-border" />
            )}
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${logCfg.color} bg-opacity-10 z-10 bg-card border border-border`}>
              {isAI ? <Brain className={`w-4 h-4 ${logCfg.color}`} /> : isSend ? <Send className={`w-4 h-4 ${logCfg.color}`} /> : <LogIcon className={`w-4 h-4 ${logCfg.color}`} />}
            </div>
            <div className="flex-1 min-w-0 pb-3">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">{log.stepLabel}</p>
                <Badge variant="secondary" className={`text-xs ${logCfg.bg}`}>{log.status}</Badge>
                {hasPreview && (
                  <button onClick={() => toggle(log.id)} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5">
                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    {isExpanded ? "masquer" : "voir le message"}
                  </button>
                )}
              </div>
              {out && (
                <p className="text-xs text-muted-foreground mt-1">
                  {out.message as string || JSON.stringify(out)}
                </p>
              )}
              {hasPreview && isExpanded && (
                <div className="mt-2 p-3 rounded-lg bg-muted/50 border border-border">
                  <pre className="text-sm whitespace-pre-wrap font-sans leading-relaxed">{preview}</pre>
                </div>
              )}
              {log.error && (
                <p className="text-xs text-red-500 mt-1">{log.error}</p>
              )}
              <p className="text-xs text-muted-foreground/60 mt-0.5">
                {new Date(log.startedAt).toLocaleTimeString()}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function ExecutionDetailPage() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const executionId = Number(params.id);

  const { data: execution, isLoading } = useGetExecution(executionId, {
    query: { enabled: !!executionId, queryKey: getGetExecutionQueryKey(executionId) },
  });

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!execution) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">Execution not found</p>
      </div>
    );
  }

  const cfg = statusConfig[execution.status] || statusConfig.pending;
  const StatusIcon = cfg.icon;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate("/executions")}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">{execution.workflowName}</h1>
            <Badge variant="secondary" className={cfg.bg}>{execution.status}</Badge>
          </div>
          <p className="text-muted-foreground mt-1">Execution #{execution.id}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Status</p>
            <div className="flex items-center gap-2 mt-1">
              <StatusIcon className={`w-4 h-4 ${cfg.color}`} />
              <p className="font-medium capitalize">{execution.status}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Mode</p>
            <p className="font-medium mt-1 capitalize">{execution.mode}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Duration</p>
            <p className="font-medium mt-1">
              {execution.duration !== null && execution.duration !== undefined
                ? `${(execution.duration / 1000).toFixed(1)}s`
                : "N/A"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Started</p>
            <p className="font-medium mt-1 text-sm">{new Date(execution.startedAt).toLocaleString()}</p>
          </CardContent>
        </Card>
      </div>

      {execution.error && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="p-4">
            <p className="text-sm font-medium text-red-700">Error</p>
            <p className="text-sm text-red-600 mt-1">{execution.error}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Step Logs</CardTitle>
        </CardHeader>
        <CardContent>
          <StepLogsList logs={execution.logs} />
        </CardContent>
      </Card>
    </div>
  );
}
