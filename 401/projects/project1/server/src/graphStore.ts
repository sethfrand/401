import type { GraphEdge, GraphNode } from "./types.js";

interface GraphSnapshot {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export class GraphStore {
  private jobGraphs = new Map<string, GraphSnapshot>();

  initJob(jobId: string): void {
    this.jobGraphs.set(jobId, { nodes: [], edges: [] });
  }

  addNode(jobId: string, node: GraphNode): void {
    const graph = this.ensureGraph(jobId);
    if (!graph.nodes.some((n) => n.id === node.id)) {
      graph.nodes.push(node);
    }
  }

  addEdge(jobId: string, edge: GraphEdge): void {
    const graph = this.ensureGraph(jobId);
    if (!graph.edges.some((e) => e.id === edge.id)) {
      graph.edges.push(edge);
    }
  }

  getGraph(jobId: string): GraphSnapshot {
    const graph = this.jobGraphs.get(jobId);
    if (!graph) {
      return { nodes: [], edges: [] };
    }

    return {
      nodes: [...graph.nodes],
      edges: [...graph.edges]
    };
  }

  private ensureGraph(jobId: string): GraphSnapshot {
    const graph = this.jobGraphs.get(jobId);
    if (!graph) {
      throw new Error(`No graph initialized for job ${jobId}`);
    }

    return graph;
  }
}
