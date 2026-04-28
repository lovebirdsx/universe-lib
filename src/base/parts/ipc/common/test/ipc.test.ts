/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { describe, it, beforeEach, afterEach, expect } from 'vitest';
import { timeout } from '../../../../common/async';
import { VSBuffer } from '../../../../common/buffer';
import { CancellationToken, CancellationTokenSource } from '../../../../common/cancellation';
import { CancellationError, isCancellationError } from '../../../../common/errors';
import { Emitter, Event } from '../../../../common/event';
import {
	BufferReader,
	BufferWriter,
	ClientConnectionEvent,
	deserialize,
	IChannel,
	IMessagePassingProtocol,
	IPCClient,
	IPCServer,
	IServerChannel,
	ProxyChannel,
	serialize,
} from '../ipc';

class QueueProtocol implements IMessagePassingProtocol {
	private buffering = true;
	private buffers: VSBuffer[] = [];

	private readonly _onMessage = new Emitter<VSBuffer>({
		onDidAddFirstListener: () => {
			for (const buffer of this.buffers) {
				this._onMessage.fire(buffer);
			}

			this.buffers = [];
			this.buffering = false;
		},
		onDidRemoveLastListener: () => {
			this.buffering = true;
		},
	});

	readonly onMessage = this._onMessage.event;
	other!: QueueProtocol;

	send(buffer: VSBuffer): void {
		this.other.receive(buffer);
	}

	protected receive(buffer: VSBuffer): void {
		if (this.buffering) {
			this.buffers.push(buffer);
		} else {
			this._onMessage.fire(buffer);
		}
	}
}

function createProtocolPair(): [IMessagePassingProtocol, IMessagePassingProtocol] {
	const one = new QueueProtocol();
	const other = new QueueProtocol();
	one.other = other;
	other.other = one;

	return [one, other];
}

class TestIPCClient extends IPCClient<string> {
	private readonly _onDidDisconnect = new Emitter<void>();
	readonly onDidDisconnect = this._onDidDisconnect.event;

	constructor(protocol: IMessagePassingProtocol, id: string) {
		super(protocol, id);
	}

	override dispose(): void {
		this._onDidDisconnect.fire();
		super.dispose();
	}
}

class TestIPCServer extends IPCServer<string> {
	private readonly onDidClientConnect: Emitter<ClientConnectionEvent>;

	constructor() {
		const onDidClientConnect = new Emitter<ClientConnectionEvent>();
		super(onDidClientConnect.event);
		this.onDidClientConnect = onDidClientConnect;
	}

	createConnection(id: string): IPCClient<string> {
		const [pc, ps] = createProtocolPair();
		const client = new TestIPCClient(pc, id);

		this.onDidClientConnect.fire({
			protocol: ps,
			onDidClientDisconnect: client.onDidDisconnect,
		});

		return client;
	}
}

const TestChannelId = 'testchannel';

interface ITestService {
	marco(): Promise<string>;
	error(message: string): Promise<void>;
	neverComplete(): Promise<void>;
	neverCompleteCT(cancellationToken: CancellationToken): Promise<void>;
	buffersLength(buffers: VSBuffer[]): Promise<number>;
	context(): Promise<unknown>;

	onPong: Event<string>;
}

class TestService implements ITestService {
	private readonly _onPong = new Emitter<string>();
	readonly onPong = this._onPong.event;

	marco(): Promise<string> {
		return Promise.resolve('polo');
	}

	error(message: string): Promise<void> {
		return Promise.reject(new Error(message));
	}

	neverComplete(): Promise<void> {
		return new Promise((_) => {});
	}

	neverCompleteCT(cancellationToken: CancellationToken): Promise<void> {
		if (cancellationToken.isCancellationRequested) {
			return Promise.reject(new CancellationError());
		}

		return new Promise((_, e) => cancellationToken.onCancellationRequested(() => e(new CancellationError())));
	}

	buffersLength(buffers: VSBuffer[]): Promise<number> {
		return Promise.resolve(buffers.reduce((r, b) => r + b.buffer.length, 0));
	}

	ping(msg: string): void {
		this._onPong.fire(msg);
	}

	context(context?: unknown): Promise<unknown> {
		return Promise.resolve(context);
	}
}

class TestChannel implements IServerChannel {
	constructor(private service: ITestService) {}

	call(_: unknown, command: string, arg: any, cancellationToken: CancellationToken): Promise<any> {
		switch (command) {
			case 'marco':
				return this.service.marco();
			case 'error':
				return this.service.error(arg);
			case 'neverComplete':
				return this.service.neverComplete();
			case 'neverCompleteCT':
				return this.service.neverCompleteCT(cancellationToken);
			case 'buffersLength':
				return this.service.buffersLength(arg);
			default:
				return Promise.reject(new Error('not implemented'));
		}
	}

	listen(_: unknown, event: string, _arg?: any): Event<any> {
		switch (event) {
			case 'onPong':
				return this.service.onPong;
			default:
				throw new Error('not implemented');
		}
	}
}

class TestChannelClient implements ITestService {
	get onPong(): Event<string> {
		return this.channel.listen('onPong');
	}

	constructor(private channel: IChannel) {}

	marco(): Promise<string> {
		return this.channel.call('marco');
	}

	error(message: string): Promise<void> {
		return this.channel.call('error', message);
	}

	neverComplete(): Promise<void> {
		return this.channel.call('neverComplete');
	}

	neverCompleteCT(cancellationToken: CancellationToken): Promise<void> {
		return this.channel.call('neverCompleteCT', undefined, cancellationToken);
	}

	buffersLength(buffers: VSBuffer[]): Promise<number> {
		return this.channel.call('buffersLength', buffers);
	}

	context(): Promise<unknown> {
		return this.channel.call('context');
	}
}

describe('Base IPC', () => {
	it('createProtocolPair', async () => {
		const [clientProtocol, serverProtocol] = createProtocolPair();

		const b1 = VSBuffer.alloc(0);
		clientProtocol.send(b1);

		const b3 = VSBuffer.alloc(0);
		serverProtocol.send(b3);

		const b2 = await Event.toPromise(serverProtocol.onMessage);
		const b4 = await Event.toPromise(clientProtocol.onMessage);

		expect(b1).toBe(b2);
		expect(b3).toBe(b4);
	});

	describe('one to one', () => {
		let server: IPCServer;
		let client: IPCClient;
		let service: TestService;
		let ipcService: ITestService;

		beforeEach(() => {
			service = new TestService();
			const testServer = new TestIPCServer();
			server = testServer;

			server.registerChannel(TestChannelId, new TestChannel(service));

			client = testServer.createConnection('client1');
			ipcService = new TestChannelClient(client.getChannel(TestChannelId));
		});

		afterEach(() => {
			client.dispose();
			server.dispose();
		});

		it('call success', async () => {
			const r = await ipcService.marco();
			return expect(r).toBe('polo');
		});

		it('call error', async () => {
			try {
				await ipcService.error('nice error');
				return expect.unreachable('should not reach here');
			} catch (err) {
				return expect((err as Error).message).toBe('nice error');
			}
		});

		it('cancel call with cancelled cancellation token', async () => {
			try {
				await ipcService.neverCompleteCT(CancellationToken.Cancelled);
				return expect.unreachable('should not reach here');
			} catch (err) {
				return expect(isCancellationError(err)).toBeTruthy();
			}
		});

		it('cancel call with cancellation token (sync)', () => {
			const cts = new CancellationTokenSource();
			const promise = ipcService.neverCompleteCT(cts.token).then(
				(_) => expect.unreachable('should not reach here'),
				(err) => expect(err.message).toBe('Canceled'),
			);

			cts.cancel();

			return promise;
		});

		it('cancel call with cancellation token (async)', () => {
			const cts = new CancellationTokenSource();
			const promise = ipcService.neverCompleteCT(cts.token).then(
				(_) => expect.unreachable('should not reach here'),
				(err) => expect(err.message).toBe('Canceled'),
			);

			setTimeout(() => cts.cancel());

			return promise;
		});

		it('listen to events', async () => {
			const messages: string[] = [];

			ipcService.onPong((msg) => messages.push(msg));
			await timeout(0);

			expect(messages).toEqual([]);
			service.ping('hello');
			await timeout(0);

			expect(messages).toEqual(['hello']);
			service.ping('world');
			await timeout(0);

			expect(messages).toEqual(['hello', 'world']);
		});

		it('buffers in arrays', async () => {
			const r = await ipcService.buffersLength([VSBuffer.alloc(2), VSBuffer.alloc(3)]);
			return expect(r).toBe(5);
		});

		it('round trips numbers', () => {
			const input = [0, 1, -1, 12345, -12345, 42.6, 123412341234];

			const writer = new BufferWriter();
			serialize(writer, input);
			expect(deserialize(new BufferReader(writer.buffer))).toEqual(input);
		});
	});

	describe('one to one (proxy)', () => {
		let server: IPCServer;
		let client: IPCClient;
		let service: TestService;
		let ipcService: ITestService;

		beforeEach(() => {
			service = new TestService();
			const testServer = new TestIPCServer();
			server = testServer;

			server.registerChannel(TestChannelId, ProxyChannel.fromService(service));

			client = testServer.createConnection('client1');
			ipcService = ProxyChannel.toService(client.getChannel(TestChannelId));
		});

		afterEach(() => {
			client.dispose();
			server.dispose();
		});

		it('call success', async () => {
			const r = await ipcService.marco();
			return expect(r).toBe('polo');
		});

		it('call error', async () => {
			try {
				await ipcService.error('nice error');
				return expect.unreachable('should not reach here');
			} catch (err) {
				return expect((err as Error).message).toBe('nice error');
			}
		});

		it('listen to events', async () => {
			const messages: string[] = [];

			ipcService.onPong((msg) => messages.push(msg));
			await timeout(0);

			expect(messages).toEqual([]);
			service.ping('hello');
			await timeout(0);

			expect(messages).toEqual(['hello']);
			service.ping('world');
			await timeout(0);

			expect(messages).toEqual(['hello', 'world']);
		});

		it('buffers in arrays', async () => {
			const r = await ipcService.buffersLength([VSBuffer.alloc(2), VSBuffer.alloc(3)]);
			return expect(r).toBe(5);
		});
	});

	describe('one to one (proxy, extra context)', () => {
		let server: IPCServer;
		let client: IPCClient;
		let service: TestService;
		let ipcService: ITestService;

		beforeEach(() => {
			service = new TestService();
			const testServer = new TestIPCServer();
			server = testServer;

			server.registerChannel(TestChannelId, ProxyChannel.fromService(service));

			client = testServer.createConnection('client1');
			ipcService = ProxyChannel.toService(client.getChannel(TestChannelId), { context: 'Super Context' });
		});

		afterEach(() => {
			client.dispose();
			server.dispose();
		});

		it('call extra context', async () => {
			const r = await ipcService.context();
			return expect(r).toBe('Super Context');
		});
	});

	describe('one to many', () => {
		it('all clients get pinged', async () => {
			const service = new TestService();
			const channel = new TestChannel(service);
			const server = new TestIPCServer();
			server.registerChannel('channel', channel);

			let client1GotPinged = false;
			const client1 = server.createConnection('client1');
			const ipcService1 = new TestChannelClient(client1.getChannel('channel'));
			ipcService1.onPong(() => (client1GotPinged = true));

			let client2GotPinged = false;
			const client2 = server.createConnection('client2');
			const ipcService2 = new TestChannelClient(client2.getChannel('channel'));
			ipcService2.onPong(() => (client2GotPinged = true));

			await timeout(1);
			service.ping('hello');

			await timeout(1);
			expect(client1GotPinged).toBeTruthy();
			expect(client2GotPinged).toBeTruthy();

			client1.dispose();
			client2.dispose();
			server.dispose();
		});

		it('server gets pings from all clients (broadcast channel)', async () => {
			const server = new TestIPCServer();

			const client1 = server.createConnection('client1');
			const clientService1 = new TestService();
			const clientChannel1 = new TestChannel(clientService1);
			client1.registerChannel('channel', clientChannel1);

			const pings: string[] = [];
			const channel = server.getChannel('channel', () => true);
			const service = new TestChannelClient(channel);
			service.onPong((msg) => pings.push(msg));

			await timeout(1);
			clientService1.ping('hello 1');

			await timeout(1);
			expect(pings).toEqual(['hello 1']);

			const client2 = server.createConnection('client2');
			const clientService2 = new TestService();
			const clientChannel2 = new TestChannel(clientService2);
			client2.registerChannel('channel', clientChannel2);

			await timeout(1);
			clientService2.ping('hello 2');

			await timeout(1);
			expect(pings).toEqual(['hello 1', 'hello 2']);

			client1.dispose();
			clientService1.ping('hello 1');

			await timeout(1);
			expect(pings).toEqual(['hello 1', 'hello 2']);

			await timeout(1);
			clientService2.ping('hello again 2');

			await timeout(1);
			expect(pings).toEqual(['hello 1', 'hello 2', 'hello again 2']);

			client2.dispose();
			server.dispose();
		});
	});
});
