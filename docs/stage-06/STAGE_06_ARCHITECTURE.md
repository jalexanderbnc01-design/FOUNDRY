# FOUNDRY — STAGE 6 ARCHITECTURE

Stage 6 expands Foundry into a unified, extensible, local-first intelligent workspace platform coordinating applications, AI assistants, autonomous tasks, approved automations, external MCP tools, and specialized workspace studios.

## Core Architectural Components
1. **Workflow Engine**: Centralized orchestration for multi-step validated workflows (Sequential, Parallel, Conditional, Approval steps).
2. **Agent Manager**: Specialized assistant profiles and controlled execution agents operating over Local Ollama.
3. **Task Execution Engine**: Persistent task queue with priority management, state machine, and recovery.
4. **Automation Manager**: Scheduled and event-driven automation rules.
5. **Plugin Manager**: Extensible sandboxed plugins and manifests.
6. **MCP Integration**: Model Context Protocol client for secure external tool discovery and invocation.
7. **Foundry Application SDK**: Standardized developer interface for custom applications.
8. **Studio Management**: Configurable studio environments (Education, Design, Engineering, Research, Custom).
9. **System Intelligence**: Unified subsystem monitoring, resource tracking, and incident management.
10. **Security & Recovery**: Centralized permission inheritance, approval management, audit logs, and backups.
