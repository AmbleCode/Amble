import {
  ContainerActionSchema,
  ContainerToolRequestSchema,
  TemporaryContainerIdSchema,
  TemporaryContainerImageSchema,
  TemporaryContainerNameSchema,
  type ContainerActionResult,
  type ContainerToolRequest,
  type ContainerToolResult,
  type TemporaryContainerCreateResult,
  type TemporaryContainerListResult,
  type TemporaryContainerListScope,
  type TemporaryContainerRemoveResult,
  type TemporaryContainerStatus,
} from "@getpaseo/protocol/temporary-containers";
import type { RuntimeContainerRecord, TemporaryContainersRuntime } from "./runtime.js";

export interface TemporaryContainersServiceOptions {
  readonly runtime: TemporaryContainersRuntime;
}

function bounded(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function toProtocolContainer(record: RuntimeContainerRecord): TemporaryContainerStatus {
  const ports = record.ports ?? null;
  return {
    id: bounded(record.id, 128),
    name: bounded(record.name, 63),
    image: bounded(record.image, 200),
    state: bounded(record.state, 40),
    status: bounded(record.status, 200),
    ...(ports && ports.length > 0 ? { ports: bounded(ports, 200) } : {}),
    ...(record.command ? { command: bounded(record.command, 500) } : {}),
    ...(record.size ? { size: bounded(record.size, 120) } : {}),
    ...(record.cpuPercent !== null && record.cpuPercent !== undefined
      ? { cpuPercent: record.cpuPercent }
      : {}),
    ...(record.memoryUsage ? { memoryUsage: bounded(record.memoryUsage, 120) } : {}),
    ...(record.memoryPercent !== null && record.memoryPercent !== undefined
      ? { memoryPercent: record.memoryPercent }
      : {}),
    createdAt: record.createdAt === null ? null : bounded(record.createdAt, 40),
    expiresAt: record.expiresAt === null ? null : bounded(record.expiresAt, 40),
  };
}

/**
 * Feature service for temporary containers. It owns input validation and the
 * mapping to protocol records; the runtime adapter owns the container engine.
 */
export class TemporaryContainersService {
  private readonly runtime: TemporaryContainersRuntime;

  constructor(options: TemporaryContainersServiceOptions) {
    this.runtime = options.runtime;
  }

  async list(scope?: TemporaryContainerListScope): Promise<TemporaryContainerListResult> {
    const result = await this.runtime.list(scope ?? "temporary");
    return {
      runtime: result.status,
      containers: result.containers.map(toProtocolContainer),
      ...(result.diagnostic ? { diagnostic: result.diagnostic } : {}),
    };
  }

  async create(input: {
    image: string;
    name?: string | undefined;
    ttlMinutes: number;
  }): Promise<TemporaryContainerCreateResult> {
    const image = TemporaryContainerImageSchema.parse(input.image);
    const name = input.name ? TemporaryContainerNameSchema.parse(input.name) : "";
    const record = await this.runtime.create({ image, name, ttlMinutes: input.ttlMinutes });
    return { container: toProtocolContainer(record) };
  }

  async remove(input: { containerId: string }): Promise<TemporaryContainerRemoveResult> {
    const containerId = TemporaryContainerIdSchema.parse(input.containerId);
    const removed = await this.runtime.remove(containerId);
    return { containerId, removed };
  }

  async action(input: { containerId: string; action: unknown }): Promise<ContainerActionResult> {
    const containerId = TemporaryContainerIdSchema.parse(input.containerId);
    const action = ContainerActionSchema.parse(input.action);
    const succeeded = await this.runtime.action(containerId, action);
    return { containerId, action, succeeded };
  }

  async tool(
    input: Omit<ContainerToolRequest, "type" | "requestId">,
  ): Promise<ContainerToolResult> {
    const parsed = ContainerToolRequestSchema.parse({
      type: "sandbox.container.tool.request",
      requestId: "validate",
      ...input,
    });
    const result = await this.runtime.tool(parsed);
    return {
      containerId: parsed.containerId,
      operation: parsed.operation,
      output: bounded(result.output, 128 * 1024),
      truncated: result.truncated || result.output.length > 128 * 1024,
    };
  }
}
