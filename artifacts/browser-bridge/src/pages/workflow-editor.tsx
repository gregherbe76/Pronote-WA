import { useState, useCallback, useMemo, useEffect } from "react";
import { useParams, useLocation } from "wouter";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Node,
  type Edge,
  Handle,
  Position,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  useGetWorkflow,
  useCreateStep,
  useUpdateStep,
  useDeleteStep,
  useExecuteWorkflow,
  useUpdateWorkflow,
  getGetWorkflowQueryKey,
  getListWorkflowsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Globe,
  MousePointer2,
  Keyboard,
  Download,
  Clock,
  Camera,
  GitBranch,
  Repeat,
  MessageSquare,
  Play,
  ArrowLeft,
  Save,
  Trash2,
  X,
  GripVertical,
} from "lucide-react";

const stepTypeConfig: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  navigate: { icon: Globe, color: "bg-blue-500", label: "Navigate" },
  click: { icon: MousePointer2, color: "bg-purple-500", label: "Click" },
  type: { icon: Keyboard, color: "bg-indigo-500", label: "Type" },
  extract: { icon: Download, color: "bg-emerald-500", label: "Extract" },
  wait: { icon: Clock, color: "bg-amber-500", label: "Wait" },
  screenshot: { icon: Camera, color: "bg-pink-500", label: "Screenshot" },
  condition: { icon: GitBranch, color: "bg-orange-500", label: "Condition" },
  loop: { icon: Repeat, color: "bg-cyan-500", label: "Loop" },
  send_message: { icon: MessageSquare, color: "bg-green-500", label: "Send Message" },
};

function StepNode({ data, selected }: NodeProps) {
  const config = stepTypeConfig[data.stepType as string] || stepTypeConfig.navigate;
  const Icon = config.icon;

  return (
    <div className={`bg-card border-2 rounded-xl shadow-sm px-4 py-3 min-w-[180px] transition-all ${
      selected ? "border-primary shadow-md" : "border-border"
    }`}>
      <Handle type="target" position={Position.Top} className="!w-3 !h-3 !bg-primary !border-2 !border-white" />
      <div className="flex items-center gap-2.5">
        <div className={`w-8 h-8 rounded-lg ${config.color} flex items-center justify-center`}>
          <Icon className="w-4 h-4 text-white" />
        </div>
        <div>
          <p className="text-sm font-medium leading-tight">{data.label as string}</p>
          <p className="text-xs text-muted-foreground">{config.label}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!w-3 !h-3 !bg-primary !border-2 !border-white" />
    </div>
  );
}

const nodeTypes = { stepNode: StepNode };

function StepPalette({ onDragStart }: { onDragStart: (type: string, label: string) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-1">Step Types</p>
      {Object.entries(stepTypeConfig).map(([type, cfg]) => {
        const Icon = cfg.icon;
        return (
          <div
            key={type}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("stepType", type);
              e.dataTransfer.setData("stepLabel", cfg.label);
              onDragStart(type, cfg.label);
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-border/60 bg-card cursor-grab hover:shadow-sm hover:border-border transition-all active:cursor-grabbing"
          >
            <div className={`w-7 h-7 rounded-md ${cfg.color} flex items-center justify-center`}>
              <Icon className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-sm font-medium">{cfg.label}</span>
            <GripVertical className="w-3.5 h-3.5 text-muted-foreground/40 ml-auto" />
          </div>
        );
      })}
    </div>
  );
}

export default function WorkflowEditorPage() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const workflowId = Number(params.id);
  const queryClient = useQueryClient();

  const { data: workflow, isLoading } = useGetWorkflow(workflowId, {
    query: { enabled: !!workflowId, queryKey: getGetWorkflowQueryKey(workflowId) },
  });

  const createStep = useCreateStep();
  const updateStep = useUpdateStep();
  const deleteStep = useDeleteStep();
  const executeWorkflow = useExecuteWorkflow();
  const updateWorkflow = useUpdateWorkflow();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editConfig, setEditConfig] = useState<Record<string, string>>({});

  useEffect(() => {
    if (workflow?.steps) {
      const n: Node[] = workflow.steps.map((s, i) => ({
        id: String(s.id),
        type: "stepNode",
        position: { x: s.position.x, y: s.position.y },
        data: { label: s.label, stepType: s.type, stepId: s.id, config: s.config },
      }));

      const e: Edge[] = [];
      for (let i = 1; i < workflow.steps.length; i++) {
        e.push({
          id: `e-${workflow.steps[i - 1].id}-${workflow.steps[i].id}`,
          source: String(workflow.steps[i - 1].id),
          target: String(workflow.steps[i].id),
          type: "smoothstep",
          animated: true,
          style: { stroke: "hsl(var(--primary))", strokeWidth: 2 },
        });
      }
      setNodes(n);
      setEdges(e);
    }
  }, [workflow?.steps]);

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) =>
        addEdge(
          { ...connection, type: "smoothstep", animated: true, style: { stroke: "hsl(var(--primary))", strokeWidth: 2 } },
          eds
        )
      );
    },
    [setEdges]
  );

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("stepType");
      const label = event.dataTransfer.getData("stepLabel");
      if (!type) return;

      const bounds = (event.target as HTMLElement).closest(".react-flow")?.getBoundingClientRect();
      if (!bounds) return;

      const position = {
        x: event.clientX - bounds.left - 90,
        y: event.clientY - bounds.top - 25,
      };

      createStep.mutate(
        {
          workflowId,
          data: {
            type: type as any,
            label,
            config: {},
            position,
            order: nodes.length,
          },
        },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getGetWorkflowQueryKey(workflowId) });
          },
        }
      );
    },
    [workflowId, nodes.length, createStep, queryClient]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
    setEditLabel(node.data.label as string);
    const cfg = (node.data.config as Record<string, unknown>) || {};
    const stringCfg: Record<string, string> = {};
    for (const [k, v] of Object.entries(cfg)) {
      stringCfg[k] = String(v ?? "");
    }
    setEditConfig(stringCfg);
  }, []);

  const handleSaveStep = () => {
    if (!selectedNode) return;
    const stepId = selectedNode.data.stepId as number;
    updateStep.mutate(
      {
        workflowId,
        stepId,
        data: {
          label: editLabel,
          config: editConfig,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetWorkflowQueryKey(workflowId) });
          setSelectedNode(null);
        },
      }
    );
  };

  const handleDeleteStep = () => {
    if (!selectedNode) return;
    const stepId = selectedNode.data.stepId as number;
    deleteStep.mutate(
      { workflowId, stepId },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetWorkflowQueryKey(workflowId) });
          setSelectedNode(null);
        },
      }
    );
  };

  const handleExecute = () => {
    executeWorkflow.mutate(
      { workflowId },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetWorkflowQueryKey(workflowId) });
          queryClient.invalidateQueries({ queryKey: getListWorkflowsQueryKey() });
        },
      }
    );
  };

  const handleStatusToggle = () => {
    if (!workflow) return;
    const newStatus = workflow.status === "active" ? "paused" : "active";
    updateWorkflow.mutate(
      { workflowId, data: { status: newStatus } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetWorkflowQueryKey(workflowId) });
          queryClient.invalidateQueries({ queryKey: getListWorkflowsQueryKey() });
        },
      }
    );
  };

  if (isLoading) {
    return <div className="p-6"><p className="text-muted-foreground">Loading workflow...</p></div>;
  }

  if (!workflow) {
    return <div className="p-6"><p className="text-muted-foreground">Workflow not found</p></div>;
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-5 py-3 border-b flex items-center justify-between bg-card shrink-0">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/workflows")}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-lg font-semibold">{workflow.name}</h1>
            <p className="text-xs text-muted-foreground">{workflow.description}</p>
          </div>
          <Badge
            variant="secondary"
            className={`ml-2 cursor-pointer ${
              workflow.status === "active" ? "bg-emerald-100 text-emerald-700" :
              workflow.status === "paused" ? "bg-amber-100 text-amber-700" :
              "bg-gray-100 text-gray-600"
            }`}
            onClick={handleStatusToggle}
          >
            {workflow.status}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            className="gap-2"
            onClick={handleExecute}
            disabled={executeWorkflow.isPending}
          >
            <Play className="w-4 h-4" />
            {executeWorkflow.isPending ? "Running..." : "Execute"}
          </Button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="w-56 border-r bg-card p-4 overflow-y-auto shrink-0">
          <StepPalette onDragStart={() => {}} />
        </div>

        <div className="flex-1 relative" onDrop={onDrop} onDragOver={onDragOver}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            nodeTypes={nodeTypes}
            fitView
            className="bg-background"
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} size={1} color="hsl(var(--border))" />
            <Controls className="!shadow-md !border-border !rounded-lg" />
            <MiniMap
              className="!bg-card !border-border !rounded-lg !shadow-md"
              maskColor="hsl(var(--muted) / 0.5)"
              nodeColor="hsl(var(--primary))"
            />
          </ReactFlow>
        </div>

        {selectedNode && (
          <div className="w-72 border-l bg-card p-4 overflow-y-auto shrink-0">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-sm">Step Configuration</h3>
              <Button variant="ghost" size="icon" onClick={() => setSelectedNode(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <Separator className="mb-4" />

            <div className="space-y-4">
              <div>
                <Label className="text-xs">Label</Label>
                <Input value={editLabel} onChange={(e) => setEditLabel(e.target.value)} className="mt-1" />
              </div>

              <div>
                <Label className="text-xs">Type</Label>
                <p className="text-sm mt-1 capitalize">{selectedNode.data.stepType as string}</p>
              </div>

              <Separator />

              <div>
                <Label className="text-xs mb-2 block">Configuration</Label>
                {Object.entries(editConfig).map(([key, value]) => (
                  <div key={key} className="mb-2">
                    <Label className="text-xs text-muted-foreground">{key}</Label>
                    <Input
                      value={value}
                      onChange={(e) => setEditConfig((prev) => ({ ...prev, [key]: e.target.value }))}
                      className="mt-1"
                    />
                  </div>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full mt-2"
                  onClick={() => {
                    const key = prompt("Property name:");
                    if (key) setEditConfig((prev) => ({ ...prev, [key]: "" }));
                  }}
                >
                  Add Property
                </Button>
              </div>

              <Separator />

              <div className="flex gap-2">
                <Button size="sm" className="flex-1 gap-1" onClick={handleSaveStep} disabled={updateStep.isPending}>
                  <Save className="w-3.5 h-3.5" />
                  Save
                </Button>
                <Button size="sm" variant="destructive" className="gap-1" onClick={handleDeleteStep} disabled={deleteStep.isPending}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
