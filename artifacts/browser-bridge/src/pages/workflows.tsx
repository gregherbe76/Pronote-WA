import { useState } from "react";
import { useListWorkflows, useCreateWorkflow, useDeleteWorkflow, getListWorkflowsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, MoreHorizontal, Play, Trash2, Edit, Clock, CheckCircle2, XCircle, Copy } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const statusColors: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-700",
  paused: "bg-amber-100 text-amber-700",
  draft: "bg-gray-100 text-gray-600",
};

export default function WorkflowsPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { data: workflows, isLoading } = useListWorkflows();
  const createWorkflow = useCreateWorkflow();
  const deleteWorkflow = useDeleteWorkflow();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newMode, setNewMode] = useState("server");

  const handleCreate = () => {
    createWorkflow.mutate(
      { data: { name: newName, description: newDesc, executionMode: newMode as "server" | "client" | "both" } },
      {
        onSuccess: (data) => {
          queryClient.invalidateQueries({ queryKey: getListWorkflowsQueryKey() });
          setShowCreate(false);
          setNewName("");
          setNewDesc("");
          navigate(`/workflows/${data.id}`);
        },
      }
    );
  };

  const handleDuplicate = async (id: number) => {
    try {
      const resp = await fetch(`/api/workflows/${id}/duplicate`, { method: "POST", headers: { "Content-Type": "application/json" } });
      if (resp.ok) {
        const data = await resp.json();
        queryClient.invalidateQueries({ queryKey: getListWorkflowsQueryKey() });
        navigate(`/workflows/${data.id}`);
      }
    } catch { /* ignore */ }
  };

  const handleDelete = (id: number) => {
    deleteWorkflow.mutate(
      { workflowId: id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListWorkflowsQueryKey() });
        },
      }
    );
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Workflows</h1>
          <p className="text-muted-foreground mt-1">Manage your browser automations</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="gap-2">
          <Plus className="w-4 h-4" />
          New Workflow
        </Button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i}><CardContent className="p-5"><Skeleton className="h-32 w-full" /></CardContent></Card>
          ))}
        </div>
      ) : workflows && workflows.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {workflows.map((w) => (
            <Card key={w.id} className="group hover:shadow-md transition-shadow cursor-pointer">
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <Link href={`/workflows/${w.id}`} className="block flex-1 min-w-0">
                    <h3 className="font-semibold truncate">{w.name}</h3>
                    <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{w.description}</p>
                  </Link>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => navigate(`/workflows/${w.id}`)}>
                        <Edit className="w-4 h-4 mr-2" /> Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleDuplicate(w.id)}>
                        <Copy className="w-4 h-4 mr-2" /> Dupliquer
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(w.id)}>
                        <Trash2 className="w-4 h-4 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="flex items-center gap-2 mt-4">
                  <Badge variant="secondary" className={statusColors[w.status]}>{w.status}</Badge>
                  <Badge variant="outline" className="text-xs">{w.executionMode}</Badge>
                </div>

                <div className="flex items-center gap-4 mt-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Play className="w-3 h-3" /> {w.stepCount} steps
                  </span>
                  <span className="flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" /> {w.successCount}
                  </span>
                  <span className="flex items-center gap-1">
                    <XCircle className="w-3 h-3 text-red-500" /> {w.failureCount}
                  </span>
                </div>

                {w.lastRunAt && (
                  <p className="text-xs text-muted-foreground/60 mt-2 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Last run: {new Date(w.lastRunAt).toLocaleString()}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-16 h-16 rounded-full bg-accent flex items-center justify-center mx-auto mb-4">
              <Play className="w-8 h-8 text-accent-foreground" />
            </div>
            <h3 className="font-semibold text-lg">No workflows yet</h3>
            <p className="text-muted-foreground mt-1 mb-4">Create your first browser automation workflow</p>
            <Button onClick={() => setShowCreate(true)} className="gap-2">
              <Plus className="w-4 h-4" /> Create Workflow
            </Button>
          </CardContent>
        </Card>
      )}

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Workflow</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Pronote -> WhatsApp" />
            </div>
            <div>
              <Label htmlFor="desc">Description</Label>
              <Input id="desc" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="What does this workflow do?" />
            </div>
            <div>
              <Label>Execution Mode</Label>
              <Select value={newMode} onValueChange={setNewMode}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="server">Server (headless)</SelectItem>
                  <SelectItem value="client">Client (extension)</SelectItem>
                  <SelectItem value="both">Both</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={!newName || !newDesc || createWorkflow.isPending}>
              {createWorkflow.isPending ? "Creating..." : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
