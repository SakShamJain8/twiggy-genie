"""Read-only protocol smoke test after provisioning a fresh evaluation user."""

import asyncio
import sys

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client


async def main(base):
    async with httpx.AsyncClient() as client:
        response = await client.post(
            base + "/api/eval/token",
            json={
                "diet": "veg",
                "allergens": ["peanut"],
                "city": "Bengaluru",
                "budget": 500,
            },
        )
        response.raise_for_status()
        client.headers["Authorization"] = "Bearer " + response.json()["token"]
        async with streamable_http_client(base + "/mcp", http_client=client) as streams:
            async with ClientSession(*streams[:2]) as session:
                await session.initialize()
                tools = (await session.list_tools()).tools
                assert len(tools) == 8 and all(
                    t.inputSchema and t.outputSchema for t in tools
                )
                menu = await session.call_tool("get_menu", {"restaurant_id": "R001"})
                assert not menu.isError
                assert any(i["id"] == "D0001" for i in menu.structuredContent["dishes"])
                print("Eight typed tools and R001 menu verified")


if __name__ == "__main__":
    asyncio.run(
        main(sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8000")
    )
