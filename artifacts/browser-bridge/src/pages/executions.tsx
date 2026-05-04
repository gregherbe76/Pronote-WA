import { useState } from "react";
import { useListExecutions } from "@workspace/api-client-react";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle2, XCircle, Clock, Loader2, ChevronRight } from "lucide-react";

const statusConfig: Record<string, { icon: React.ElementType; color: string; bg: string }> = {
  success: { icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-100 text-emerald-700" },
  failed: { icon: XCircle, color: "text-red-600", bg: "bg-red-100 text-red-700" },
  running: { icon: Loader2, color: "text-blue-600", bg: "bg-blue-100 text-blue-700" },
  pending: { icon: Clock, color: "text-amber-600", bg: "bg-amber-100 text-amber-700" },
};

export default function ExecutionsPage() {
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: executions, isLoading } = useListExecutions(
    statusFilter !== "all"
      ? { status: statusFilter as "pending" | "running" | "success" | "failed", limit: 50 }
      : { limit: 50 }
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Executions</h1>
          <p className="text-muted-foreground mt-1">History of workflow runs</p>
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Filter status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
            <SelectItem value="running">Running</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-lg" />
          ))}
        </div>
      ) : executions && executions.length > 0 ? (
        <div className="space-y-2">
          {executions.map((exec) => {
            const cfg = statusConfig[exec.status] || statusConfig.pending;
            const Icon = cfg.icon;
            return (
              <Link key={exec.id} href={`/executions/${exec.id}`}>
                <Card className="hover:shadow-sm transition-shadow cursor-pointer">
                  <CardContent className="p-4 flex items-center gap-4">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${cfg.color} bg-opacity-10`}>
                      <Icon className={`w-5 h-5 ${cfg.color} ${exec.status === "running" ? "animate-spin" : ""}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium truncate">{exec.workflowName}</p>
                        <Badge variant="secondary" className={cfg.bg}>{exec.status}</Badge>
                        <Badge variant="outline" className="text-xs">{exec.mode}</Badge>
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <span>{new Date(exec.startedAt).toLocaleString()}</span>
                        {exec.duration !== null && exec.duration !== undefined && (
                          <span>{(exec.duration / 1000).toFixed(1)}s</span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-16 h-16 rounded-full bg-accent flex items-center justify-center mx-auto mb-4">
              <Clock className="w-8 h-8 text-accent-foreground" />
            </div>
            <h3 className="font-semibold text-lg">No executions yet</h3>
            <p className="text-muted-foreground mt-1">Run a workflow to see execution history</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
