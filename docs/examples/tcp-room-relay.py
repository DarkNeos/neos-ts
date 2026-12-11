"""Fixed-target WSS relay for the TCP-only duel server experiment."""

import argparse
import asyncio
import ssl

from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed


WRITE_TIMEOUT = 5


async def to_tcp(ws, writer):
    async for message in ws:
        if isinstance(message, str):
            await ws.close(1003, "Binary messages required")
            return
        writer.write(message)
        await asyncio.wait_for(writer.drain(), timeout=WRITE_TIMEOUT)


async def to_browser(reader, ws):
    while True:
        try:
            prefix = await reader.readexactly(2)
        except asyncio.IncompleteReadError as error:
            if error.partial:
                raise ValueError("Incomplete YGOPro length") from error
            return
        length = int.from_bytes(prefix, "little")
        if length == 0:
            raise ValueError("Missing YGOPro opcode")
        body = await reader.readexactly(length)
        await asyncio.wait_for(ws.send(prefix + body), timeout=WRITE_TIMEOUT)


async def run(args):
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(args.cert, args.key)

    async def session(ws):
        if ws.request.path != "/duel":
            await ws.close(1008, "Unknown room route")
            return
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(args.upstream, args.tcp_port), timeout=5
            )
        except OSError:
            await ws.close(1011, "TCP room unavailable")
            return

        upload = asyncio.create_task(to_tcp(ws, writer))
        tasks = [
            upload,
            asyncio.create_task(to_browser(reader, ws)),
            asyncio.create_task(ws.wait_closed()),
        ]
        try:
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
        except ConnectionClosed:
            pass
        except TimeoutError:
            await ws.close(1011, "Peer write timed out")
        except (ValueError, asyncio.IncompleteReadError, OSError):
            await ws.close(1011, "Invalid or interrupted upstream stream")
        finally:
            # A clean WebSocket close may leave complete messages in its receive queue.
            if ws.close_code in (1000, 1001, 1005) and not upload.done():
                await asyncio.wait([upload], timeout=2)
            for task in tasks:
                task.cancel()
            writer.close()
            await asyncio.gather(*tasks, return_exceptions=True)
            try:
                await asyncio.wait_for(writer.wait_closed(), timeout=2)
            except (TimeoutError, OSError):
                writer.transport.abort()

    async with serve(
        session,
        args.listen,
        args.port,
        ssl=tls,
        origins=[args.origin],
        close_timeout=2,
        compression=None,
        max_size=65537,
    ) as server:
        await server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--listen", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=19443)
    parser.add_argument("--upstream", required=True)
    parser.add_argument("--tcp-port", type=int, required=True)
    parser.add_argument("--origin", required=True)
    parser.add_argument("--cert", required=True)
    parser.add_argument("--key", required=True)
    asyncio.run(run(parser.parse_args()))
