import { useGetDashboardSummary, useGetRecentActivity, useGetExecutionStats } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Workflow, CheckCircle2, XCircle, Clock, TrendingUp, Activity } from "lucide-react";
import { Link } from "wouter";

function StatCard({ title, value, icon: Icon, subtitle, variant }: {
  title: string;
  value: string | number;
  icon: React.ElementType;
  subtitle?: string;
  variant?: "default" | "success" | "danger";
}) {
  const colors = {
    default: "text-primary bg-accent",
    success: "text-emerald-600 bg-emerald-50",
    danger: "text-red-600 bg-red-50",
  };
  const c = colors[variant ?? "default"];

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className="text-2xl font-bold mt-1">{value}</p>
            {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
          </div>
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${c}`}>
            <Icon className="w-5 h-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { data: summary, isLoading: summaryLoading } = useGetDashboardSummary();
  const { data: activity, isLoading: activityLoading } = useGetRecentActivity({ limit: 8 });
  const { data: stats, isLoading: statsLoading } = useGetExecutionStats({ days: 7 });

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground mt-1">Overview of your browser automations</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}><CardContent className="p-5"><Skeleton className="h-16 w-full" /></CardContent></Card>
          ))
        ) : summary ? (
          <>
            <StatCard title="Total Workflows" value={summary.totalWorkflows} icon={Workflow} subtitle={`${summary.activeWorkflows} active`} />
            <StatCard title="Total Executions" value={summary.totalExecutions} icon={Activity} subtitle={`${summary.executionsToday} today`} />
            <StatCard title="Success Rate" value={`${summary.successRate}%`} icon={CheckCircle2} variant="success" />
            <StatCard title="Failures Today" value={summary.failuresToday} icon={XCircle} variant={summary.failuresToday > 0 ? "danger" : "default"} />
          </>
        ) : null}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="w-4 h-4" />
              Execution Activity (7 days)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : stats && stats.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={stats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} tickFormatter={(v) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid hsl(var(--border))",
                      boxShadow: "var(--shadow-md)",
                    }}
                  />
                  <Bar dataKey="success" fill="hsl(160, 65%, 45%)" radius={[4, 4, 0, 0]} name="Success" />
                  <Bar dataKey="failed" fill="hsl(0, 72%, 51%)" radius={[4, 4, 0, 0]} name="Failed" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-64 flex items-center justify-center text-muted-foreground">
                No execution data yet
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="w-4 h-4" />
              Recent Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {activityLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            ) : activity && activity.length > 0 ? (
              <div className="space-y-3">
                {activity.map((item) => (
                  <Link key={item.id} href={`/workflows/${item.workflowId}`} className="block">
                    <div className="flex items-start gap-3 p-2 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer">
                      <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                        item.type === "execution_completed" ? "bg-emerald-500" :
                        item.type === "execution_failed" ? "bg-red-500" :
                        "bg-blue-500"
                      }`} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.workflowName}</p>
                        <p className="text-xs text-muted-foreground truncate">{item.message}</p>
                        <p className="text-xs text-muted-foreground/60 mt-0.5">
                          {new Date(item.timestamp).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">
                No activity yet
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
