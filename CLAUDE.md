# CLAUDE.md

## Overview

`universe-lib` is the shared foundational library for Universe Editor, extracted from the VS Code architecture. It provides infrastructure for event systems, lifecycle management, IPC communication, dependency injection (DI), logging, and more.

## Common Commands

```bash
npm run build          # Bundle with tsup, outputs a single file to dist/
npm run dev            # Run vitest in --watch mode for development
npm test               # Run all tests with vitest
npm run typecheck      # Type-check with tsc --noEmit
npm run lint           # Run eslint checks
npm run lint:fix       # Auto-fix eslint issues
npm run check          # typecheck + lint + test
```

## Architecture

### Module Export Structure

- `src/index.ts` — Root entry, exports only stable common APIs
- `src/common.ts` — Explicit common entry point
- `src/node.ts` — Node entry, exports common + node IPC
- `src/platform.ts` — Platform services entry point
- `src/base/` — Base utility layer:
  - `index.common.ts` — Cross-platform public exports (uri, event, async, lifecycle, ipc, etc.)
  - `index.browser.ts` — Browser environment (= common)
  - `index.node.ts` — Node environment (= common + node IPC implementation)
- `src/platform/` — Platform services layer (DI, logging, IPC service interfaces)

### Dependency Injection System (`platform/instantiation/`)

Uses VS Code-style DI:
- `createDecorator<T>(id)` creates a service identifier that also acts as a parameter decorator for injection
- `InstantiationService` manages the service container, supports lazy instantiation (via `SyncDescriptor`'s `supportsDelayedInstantiation`)
- `ServiceCollection` stores service registrations; `Graph` handles dependency topological sorting

### IPC Communication (`base/parts/ipc/`)

- `common/ipc.ts` — Channel/Client/Server protocol abstractions (`IChannel`, `IServerChannel`, `ChannelClient`, `ChannelServer`)
- `common/ipc.net.ts` — Message-protocol-based network transport layer (`Protocol`, `BufferedEmitter`)
- `node/ipc.net.ts` — Node.js Socket/NamedPipe implementation (`NodeSocket`, `Server`, `connect`)

### Event System (`base/common/event.ts`)

`Emitter<T>` is the core event emitter. The `Event` namespace provides rich composition operations (map, filter, debounce, buffer, chain, etc.). All event listeners manage their lifecycle via `IDisposable`.

## Code Style

- TypeScript, tab indentation, strict mode
- Chinese comments are allowed
- Test files go in the `test/` subdirectory of the corresponding module, named `*.test.ts`

## Other

- After completing a feature, run `npm run check` to validate
