import asyncio

import click

from qbrixlog import configure_logging

from cortexsvc.config import CortexSettings
from cortexsvc.server import serve


@click.command()
@click.option("--host", default="0.0.0.0", help="gRPC server host")
@click.option("--port", default=50052, type=int, help="gRPC server port")
def run(host: str, port: int) -> None:
    configure_logging("cortex")
    settings = CortexSettings(grpc_host=host, grpc_port=port)
    asyncio.run(serve(settings))


if __name__ == "__main__":
    run()
