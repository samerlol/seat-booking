import { createServer, connect, type AddressInfo, type Socket } from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';

/**
 * A network link to a real service. A test can cut it, as if the service went down, or freeze it, as if
 * the service hangs: the connection stays open, but no answer comes back.
 * `delay` makes connecting take longer, in milliseconds.
 */
export async function openLink(host: string, port: number, delay = 0) {
  const sockets = new Set<Socket>();
  const server = createServer((client) => void link(client));
  async function link(client: Socket) {
    if (delay > 0) await pause(delay);
    const upstream = connect(port, host);
    for (const [from, to] of [
      [client, upstream],
      [upstream, client],
    ] as const) {
      sockets.add(from);
      from.pipe(to);
      from.on('error', () => to.destroy());
      from.on('close', () => {
        sockets.delete(from);
        to.destroy();
      });
    }
  }
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    port: (server.address() as AddressInfo).port,
    freeze() {
      for (const socket of sockets) socket.unpipe();
    },
    async cut() {
      if (!server.listening) return;
      const closed = new Promise((resolve) => server.close(resolve));
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}
