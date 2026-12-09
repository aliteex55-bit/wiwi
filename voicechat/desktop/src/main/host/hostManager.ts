/**
 * Hosting on this PC: runs LiveKit (voice and video) and the Voicechat server as child processes,
 * asks the router to let friends in, and reports progress to the hosting screen.
 */
import { utilityProcess, type UtilityProcess } from 'electron';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  chmodSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  type WriteStream,
} from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import type { HostStatus, InviteAddress, RouterStatus } from '../../shared/ipc';
import { DEFAULT_LIVEKIT_PORTS, livekitConfig } from './livekitConfig';
import { fetchPublicIp, findBusyPort, isPublicIPv4, pickLanAddress } from './network';
import { findGateway, type Gateway, type PortMapping } from './upnp';

export interface HostPaths {
  dataDir: string;
  livekitBinary: string;
  webDist: string;
  serverWorker: string;
}

export interface StartOptions {
  port: number;
  /** null: internet if the router opened the ports, otherwise home network. */
  inviteAddress: InviteAddress | null;
}

export interface Started {
  localUrl: string;
  /** /invite/CODE for creating the admin account on a fresh install. */
  firstRunPath: string | null;
}

/** An error whose message is written for the person hosting. */
export class HostError extends Error {}

const MAPPING_LEASE_SECONDS = 2 * 60 * 60;

export class HostManager extends EventEmitter<{ status: [HostStatus] }> {
  status: HostStatus;
  private livekit?: ChildProcess;
  private worker?: UtilityProcess;
  private gateway?: Gateway;
  private mappings: PortMapping[] = [];
  private renewTimer?: NodeJS.Timeout;
  private logs: WriteStream[] = [];
  private starting?: Promise<Started>;
  private stopping = false;

  constructor(private readonly paths: HostPaths) {
    super();
    this.status = { state: 'stopped', port: 0, router: 'unknown', inviteAddress: 'home', ports: { tcp: [], udp: [] } };
  }

  /** Starting or running. */
  get active(): boolean {
    return this.status.state === 'starting' || this.status.state === 'running';
  }

  start(options: StartOptions): Promise<Started> {
    this.starting ??= this.doStart(options).finally(() => (this.starting = undefined));
    return this.starting;
  }

  async stop(): Promise<void> {
    await this.starting?.catch(() => {});
    this.stopping = true;
    try {
      await this.stopProcesses();
      await this.closeRouter();
    } finally {
      this.stopping = false;
      this.update({ state: 'stopped', message: undefined });
    }
  }

  async restart(options: StartOptions): Promise<Started> {
    await this.stop();
    return this.start(options);
  }

  private update(patch: Partial<HostStatus>) {
    this.status = { ...this.status, ...patch };
    this.emit('status', this.status);
  }

  private async doStart({ port, inviteAddress }: StartOptions): Promise<Started> {
    const lk = DEFAULT_LIVEKIT_PORTS;
    const ports = { tcp: [port, lk.signal, lk.tcp], udp: [lk.udp] };
    this.update({
      state: 'starting',
      message: 'Checking this PC…',
      port,
      ports,
      router: 'checking',
      localUrl: undefined,
      homeUrl: undefined,
      internetUrl: undefined,
    });
    try {
      if (!existsSync(this.paths.livekitBinary)) {
        throw new HostError('The voice server is missing from this copy of Voicechat. Reinstall Voicechat.');
      }
      const busy = await findBusyPort(ports.tcp, ports.udp);
      if (busy) {
        throw new HostError(
          `Another program on this PC is already using ${busy.protocol} port ${busy.port}. ` +
            'Close it (or another copy of Voicechat that is hosting) and try again.',
        );
      }

      const lanIp = pickLanAddress(networkInterfaces());
      this.update({ message: 'Asking your router to let friends in…', lanIp: lanIp ?? undefined });
      const { router, publicIp } = await this.openRouter(lanIp, ports);
      const internetUrl = publicIp ? `http://${publicIp}:${port}` : undefined;
      const homeUrl = lanIp ? `http://${lanIp}:${port}` : undefined;
      const chosen: InviteAddress =
        !publicIp || inviteAddress === 'home' ? 'home' : (inviteAddress ?? (router === 'opened' ? 'internet' : 'home'));
      const advertisedIp = chosen === 'internet' && publicIp ? publicIp : (lanIp ?? '127.0.0.1');
      this.update({ router, internetUrl, homeUrl, inviteAddress: chosen });

      mkdirSync(this.paths.dataDir, { recursive: true });
      const keys = this.loadKeys();

      this.update({ message: 'Starting the voice server…' });
      await this.startLiveKit(
        livekitConfig({
          ...keys,
          ports: lk,
          advertisedIp,
          webhookUrl: `http://127.0.0.1:${port}/api/livekit/webhook`,
        }),
        lk.signal,
      );

      this.update({ message: 'Starting Voicechat…' });
      const firstRun = await this.startWorker({
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: String(port),
        DATABASE_PATH: join(this.paths.dataDir, 'voicechat.db'),
        PUBLIC_URL: `http://${advertisedIp}:${port}`,
        WEB_DIST: this.paths.webDist,
        TRUST_PROXY: 'false',
        LIVEKIT_API_KEY: keys.apiKey,
        LIVEKIT_API_SECRET: keys.apiSecret,
        LIVEKIT_API_URL: `http://127.0.0.1:${lk.signal}`,
        LIVEKIT_PUBLIC_URL: '',
        LIVEKIT_PUBLIC_PORT: String(lk.signal),
      });

      const localUrl = `http://localhost:${port}`;
      this.update({ state: 'running', message: undefined, localUrl });
      return { localUrl, firstRunPath: firstRun ? `/invite/${firstRun.code}` : null };
    } catch (error) {
      this.stopping = true;
      await this.stopProcesses().catch(() => {});
      await this.closeRouter().catch(() => {});
      this.stopping = false;
      const message =
        error instanceof HostError
          ? error.message
          : `Hosting could not start: ${error instanceof Error ? error.message : String(error)}`;
      this.update({ state: 'error', message });
      throw error;
    }
  }

  /** LiveKit's API key and secret for this PC, created on first use and kept in the data folder. */
  private loadKeys(): { apiKey: string; apiSecret: string } {
    const file = join(this.paths.dataDir, 'livekit-keys.json');
    try {
      const keys = JSON.parse(readFileSync(file, 'utf8'));
      if (typeof keys.apiKey === 'string' && typeof keys.apiSecret === 'string' && keys.apiSecret.length >= 32)
        return keys;
    } catch {
      // create below
    }
    const keys = { apiKey: `API${randomBytes(6).toString('hex')}`, apiSecret: randomBytes(32).toString('hex') };
    writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
    return keys;
  }

  private log(name: string): WriteStream {
    const stream = createWriteStream(join(this.paths.dataDir, name), { flags: 'w' });
    this.logs.push(stream);
    return stream;
  }

  private async startLiveKit(config: string, signalPort: number): Promise<void> {
    const binary = this.paths.livekitBinary;
    if (process.platform !== 'win32') {
      try {
        chmodSync(binary, 0o755);
      } catch {
        // read-only install: it is executable already
      }
    }
    if (process.platform === 'darwin') {
      // A downloaded app's files are quarantined; the voice server inside it must not be.
      await new Promise((resolve) => execFile('xattr', ['-d', 'com.apple.quarantine', binary], () => resolve(null)));
    }
    const log = this.log('livekit.log');
    const child = spawn(binary, [], {
      env: { ...process.env, LIVEKIT_CONFIG: config },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.livekit = child;
    child.stdout?.pipe(log);
    child.stderr?.pipe(log);
    const exited = new Promise<never>((_, reject) => {
      child.once('error', (e) => reject(new HostError(`The voice server could not start: ${e.message}`)));
      child.once('exit', () =>
        reject(
          new HostError(`The voice server stopped while starting. Details: ${join(this.paths.dataDir, 'livekit.log')}`),
        ),
      );
    });
    exited.catch(() => {});
    child.once('exit', () => this.unexpectedExit(child, 'The voice server stopped unexpectedly.'));

    const deadline = Date.now() + 20_000;
    const ready = (async () => {
      while (Date.now() < deadline) {
        try {
          const res = await fetch(`http://127.0.0.1:${signalPort}/`, { signal: AbortSignal.timeout(1000) });
          if (res.ok) return;
        } catch {
          // not listening yet
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      throw new HostError('The voice server did not start in time.');
    })();
    await Promise.race([ready, exited]);
  }

  private startWorker(env: Record<string, string>): Promise<{ code: string } | null> {
    const log = this.log('server.log');
    const worker = utilityProcess.fork(this.paths.serverWorker, [], {
      env: { ...process.env, ...env },
      stdio: 'pipe',
      serviceName: 'Voicechat server',
    });
    this.worker = worker;
    worker.stdout?.pipe(log);
    worker.stderr?.pipe(log);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new HostError('Voicechat did not start in time.')), 30_000);
      worker.on('message', (message: { type: string; firstRunInvite?: { code: string } | null; message?: string }) => {
        if (message.type === 'ready') {
          clearTimeout(timer);
          resolve(message.firstRunInvite ?? null);
        } else if (message.type === 'error') {
          clearTimeout(timer);
          reject(new HostError(`Voicechat could not start: ${message.message}`));
        }
      });
      worker.once('exit', () => {
        clearTimeout(timer);
        reject(new HostError(`Voicechat stopped while starting. Details: ${join(this.paths.dataDir, 'server.log')}`));
        this.unexpectedExit(worker, 'Voicechat stopped unexpectedly.');
      });
    });
  }

  private unexpectedExit(proc: ChildProcess | UtilityProcess, message: string) {
    if (this.stopping || this.status.state !== 'running') return;
    if (proc !== this.livekit && proc !== this.worker) return;
    this.stopping = true;
    void this.stopProcesses()
      .finally(() => this.closeRouter())
      .finally(() => {
        this.stopping = false;
        this.update({ state: 'error', message: `${message} Start hosting again.` });
      });
  }

  private async stopProcesses(): Promise<void> {
    const worker = this.worker;
    const livekit = this.livekit;
    this.worker = undefined;
    this.livekit = undefined;
    if (worker && worker.pid !== undefined) {
      const done = new Promise((r) => worker.once('exit', r));
      worker.postMessage({ type: 'stop' });
      await Promise.race([done, new Promise((r) => setTimeout(r, 4000))]);
      if (worker.pid !== undefined) worker.kill();
    }
    if (livekit && livekit.exitCode === null && livekit.signalCode === null) {
      const done = new Promise((r) => livekit.once('exit', r));
      livekit.kill();
      await Promise.race([done, new Promise((r) => setTimeout(r, 4000))]);
      if (livekit.exitCode === null && livekit.signalCode === null) livekit.kill('SIGKILL');
    }
    for (const log of this.logs.splice(0)) log.end();
  }

  /** Asks the router (UPnP) to forward the ports to this PC, and finds the public address. */
  private async openRouter(
    lanIp: string | null,
    ports: { tcp: number[]; udp: number[] },
  ): Promise<{ router: RouterStatus; publicIp: string | null }> {
    if (!lanIp) return { router: 'unknown', publicIp: await fetchPublicIp() };
    const gateway = await findGateway({ localAddress: lanIp, timeoutMs: 2500 }).catch(() => null);
    if (!gateway) return { router: 'no-upnp', publicIp: await fetchPublicIp() };

    const routerIp = await gateway.externalIp().catch(() => null);
    if (routerIp && !isPublicIPv4(routerIp)) {
      // The router's own internet address is private: the provider (or a second router) shares it.
      return { router: 'shared-ip', publicIp: await fetchPublicIp() };
    }
    const mappings: PortMapping[] = [
      ...ports.tcp.map((port) => ({ protocol: 'TCP' as const, port })),
      ...ports.udp.map((port) => ({ protocol: 'UDP' as const, port })),
    ].map((m) => ({ ...m, internalClient: lanIp, description: 'Voicechat', leaseSeconds: MAPPING_LEASE_SECONDS }));
    try {
      for (const m of mappings) {
        await gateway.addPortMapping(m);
        this.mappings.push(m);
      }
    } catch {
      await this.closeRouter(gateway);
      return { router: 'no-upnp', publicIp: routerIp ?? (await fetchPublicIp()) };
    }
    this.gateway = gateway;
    // Leases expire so a crashed app does not leave ports open forever; renew while hosting.
    this.renewTimer = setInterval(
      () => void Promise.all(mappings.map((m) => gateway.addPortMapping(m).catch(() => {}))),
      (MAPPING_LEASE_SECONDS / 2) * 1000,
    );
    return { router: 'opened', publicIp: routerIp ?? (await fetchPublicIp()) };
  }

  private async closeRouter(gateway = this.gateway): Promise<void> {
    clearInterval(this.renewTimer);
    this.renewTimer = undefined;
    const mappings = this.mappings.splice(0);
    this.gateway = undefined;
    if (!gateway) return;
    await Promise.race([
      Promise.all(mappings.map((m) => gateway.deletePortMapping(m.protocol, m.port).catch(() => {}))),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  }
}
