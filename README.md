# universe-lib

Shared infrastructure library providing event system, lifecycle management, IPC communication, dependency injection, and URI utilities. Extracted from [VS Code](https://github.com/microsoft/vscode) architecture.

## Install

```bash
npm install universe-lib
```

## Entry Points

| Import path                         | Description                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `universe-lib`          | Stable common API (event, lifecycle, async, buffer, URI, IPC protocol)      |
| `universe-lib/common`   | Explicit common exports (same as root)                                      |
| `universe-lib/node`     | Common + Node.js IPC (`connect()`, `serve()`, named pipe support)           |
| `universe-lib/platform` | DI & platform services (`createDecorator`, `InstantiationService`, logging) |

## Usage

```ts
import { Emitter, Event, Disposable } from 'universe-lib';

// Event system
const emitter = new Emitter<string>();
const disposable = emitter.event((msg) => console.log(msg));
emitter.fire('hello');
disposable.dispose();
```

```ts
import { ProxyChannel } from 'universe-lib';
import { connect, serve } from 'universe-lib/node';

// IPC server
const server = await serve('\\\\.\\pipe\\my-app');
server.registerChannel('myChannel', ProxyChannel.fromService(myService));

// IPC client
const client = await connect('\\\\.\\pipe\\my-app', 'my-client');
const channel = client.getChannel('myChannel');
const proxy = ProxyChannel.toService(channel);
```

```ts
import { createDecorator, InstantiationService, ServiceCollection, SyncDescriptor } from 'universe-lib/platform';

// Dependency injection
const IMyService = createDecorator<IMyService>('myService');
const services = new ServiceCollection();
services.set(IMyService, new SyncDescriptor(MyServiceImpl));
```

## API Overview

### Event System (`Emitter`, `Event`)
- `Emitter<T>` — Core event emitter with `fire()`, `event`, `dispose()`
- `Event` namespace — Composition operators: `map`, `filter`, `debounce`, `buffer`, `chain`, `reduce`, `once`

### Lifecycle (`IDisposable`, `Disposable`, `DisposableStore`)
- Deterministic resource cleanup via `IDisposable` pattern
- `DisposableStore` for managing multiple disposables

### IPC Communication
- `ChannelClient` / `ChannelServer` — RPC protocol abstraction
- `Protocol` — Message-based network transport
- `ProxyChannel` — Automatic service proxy generation
- `connect()` / `serve()` — Node.js named pipe connections

### Dependency Injection
- `createDecorator<T>(id)` — Create service identifier & parameter decorator
- `InstantiationService` — Service container with lazy instantiation
- `SyncDescriptor` / `AsyncDescriptor` — Deferred service creation

### Utilities
- `URI` — Cross-platform URI parsing and manipulation
- `VSBuffer` — Buffer abstraction
- `CancellationToken` — Cooperative cancellation
- Async helpers, string utilities, path abstraction, hash functions

## Requirements

- Node.js >= 18
- TypeScript >= 5.0 (for type definitions)

## License

[MIT](./LICENSE)

This library is derived from the [VS Code](https://github.com/microsoft/vscode) codebase, which is also MIT licensed.
